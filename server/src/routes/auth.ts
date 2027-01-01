import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { ServerConfig } from '../config.js';
import { createRequireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { OWNER_SINGLETON_ID, OwnerModel } from '../models/Owner.js';
import { hashPassword, verifyPassword } from '../security/passwords.js';
import {
  SESSION_COOKIE_NAME,
  clearAuthCookies,
  setAuthCookies,
} from '../security/cookies.js';
import { createSession, findActiveSession, revokeSessionByToken } from '../security/sessions.js';
import { generateOpaqueToken, safeEqualSecret } from '../security/tokens.js';

const usernameSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, and hyphens.')
  .transform((value) => value.toLowerCase());

const setupSchema = z.object({
  setupSecret: z.string().min(1).max(512),
  username: usernameSchema.optional(),
  password: z.string().min(12, 'Password must be at least 12 characters.').max(128),
});

const loginSchema = z.object({
  username: usernameSchema.optional(),
  password: z.string().min(1).max(128),
});

interface PublicOwnerInput {
  _id: string;
  username: string;
  createdAt: Date | string;
}

function toPublicUser(owner: PublicOwnerInput) {
  return {
    id: owner._id,
    username: owner.username,
    createdAt:
      owner.createdAt instanceof Date ? owner.createdAt.toISOString() : new Date(owner.createdAt).toISOString(),
  };
}

function sendValidationError(res: Response, error: z.ZodError): void {
  res.status(400).json({
    error: 'Invalid request body.',
    details: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
  );
}

function normalizedLoginAccountKey(req: { body?: unknown }): string {
  const body = req.body;
  if (body && typeof body === 'object' && 'username' in body) {
    const raw = (body as { username?: unknown }).username;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 64);
      if (normalized) return `account:${normalized}`;
    }
  }
  return 'account:owner';
}

export function createAuthRouter(config: ServerConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);

  const rateLimitHandler = (_req: unknown, res: Response) => {
    res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
  };

  const sharedLimiterOptions = {
    windowMs: config.authRateLimitWindowMs,
    limit: config.authRateLimitMax,
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    handler: rateLimitHandler,
  };

  const setupLimiter = rateLimit({ ...sharedLimiterOptions });
  const loginIpLimiter = rateLimit({ ...sharedLimiterOptions });
  const loginAccountLimiter = rateLimit({
    ...sharedLimiterOptions,
    keyGenerator: (req) => normalizedLoginAccountKey(req),
    skipSuccessfulRequests: true,
  });

  router.get('/status', async (req, res) => {
    const owner = await OwnerModel.findById(OWNER_SINGLETON_ID).lean();
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const session =
      owner && typeof token === 'string' ? await findActiveSession(token) : null;

    if (owner && typeof token === 'string' && !session) {
      clearAuthCookies(res, config);
    }

    const authenticated = Boolean(owner && session);
    res.json({
      setupRequired: !owner,
      authenticated,
      user: owner && authenticated ? toPublicUser(owner) : null,
    });
  });

  router.post('/setup', setupLimiter, async (req, res) => {
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    if (!safeEqualSecret(parsed.data.setupSecret, config.ownerSetupSecret)) {
      res.status(403).json({ error: 'Invalid setup secret.' });
      return;
    }

    // Fast-path check; the unique singleton _id is the race-condition guard below.
    if (await OwnerModel.exists({ _id: OWNER_SINGLETON_ID })) {
      res.status(409).json({ error: 'Owner setup is already complete.' });
      return;
    }

    const username = parsed.data.username ?? 'owner';
    const passwordHash = await hashPassword(parsed.data.password);

    let owner;
    try {
      owner = await OwnerModel.create({
        _id: OWNER_SINGLETON_ID,
        username,
        passwordHash,
        passwordAlgorithm: 'argon2id',
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        res.status(409).json({ error: 'Owner setup is already complete.' });
        return;
      }
      throw error;
    }

    const session = await createSession(OWNER_SINGLETON_ID, config.sessionTtlMs);
    const csrfToken = generateOpaqueToken();
    setAuthCookies(res, config, session.token, csrfToken);
    res.status(201).json({ user: toPublicUser(owner) });
  });

  router.post('/login', loginIpLimiter, loginAccountLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const owner = await OwnerModel.findById(OWNER_SINGLETON_ID)
      .select('+passwordHash')
      .lean();
    if (!owner) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const suppliedUsername = parsed.data.username ?? owner.username;
    const passwordOk = await verifyPassword(owner.passwordHash, parsed.data.password);
    const usernameMatches = suppliedUsername === owner.username;
    if (!usernameMatches || !passwordOk) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const session = await createSession(OWNER_SINGLETON_ID, config.sessionTtlMs);
    const csrfToken = generateOpaqueToken();
    setAuthCookies(res, config, session.token, csrfToken);
    res.json({ user: toPublicUser(owner) });
  });

  router.post('/logout', requireAuth, requireCsrf, async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    await revokeSessionByToken(typeof token === 'string' ? token : undefined);
    clearAuthCookies(res, config);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const user = req.auth.owner;
    res.json({
      user: {
        id: user.id,
        username: user.username,
        createdAt: user.createdAt.toISOString(),
      },
    });
  });

  return router;
}
