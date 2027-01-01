import { Router, type Response } from 'express';
import { z } from 'zod';
import type { ServerConfig } from '../config.js';
import { createRequireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import {
  applyWorkspaceCommandRequest,
  getWorkspaceSnapshot,
  getWorkspaceRevision,
  importWorkspaceRequest,
  putWorkspaceSnapshot,
  reconcileWorkspaceRequest,
  type WorkspaceMutationResult,
} from '../workspace/service.js';

const requestIdSchema = z.string().trim().min(1).max(128);
const expectedRevisionSchema = z.number().int().min(0);

const commandBodySchema = z.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
  command: z.object({
    type: z.string().trim().min(1).max(80),
    payload: z.unknown().optional(),
  }),
});

const reconcileBodySchema = z.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
  announceBlockedCap: z.boolean().optional(),
});

const resetBodySchema = z.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
});

const importBodySchema = z.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
  jsonText: z.string().min(1).max(2_000_000),
});

const putBodySchema = z.object({
  expectedRevision: expectedRevisionSchema,
  state: z.record(z.string(), z.unknown()),
});

function sendValidationError(res: Response, error: z.ZodError): void {
  res.status(400).json({
    error: 'Invalid request body.',
    details: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });
}

function sendMutationResult(res: Response, result: WorkspaceMutationResult): void {
  if (result.kind === 'rejected') {
    res.status(result.status).json({ error: result.message, code: result.code });
    return;
  }
  if (result.kind === 'conflict') {
    res.status(409).json({
      code: 'WORKSPACE_CONFLICT',
      error: 'Workspace revision conflict. Reload the latest workspace state.',
      revision: result.snapshot.revision,
      state: result.snapshot.state,
      todayKey: result.snapshot.todayKey,
      updatedAt: result.snapshot.updatedAt,
    });
    return;
  }
  res.json({
    revision: result.snapshot.revision,
    state: result.snapshot.state,
    todayKey: result.snapshot.todayKey,
    updatedAt: result.snapshot.updatedAt,
    result: result.result,
    toasts: result.toasts,
    replayed: result.replayed,
    changed: result.changed,
  });
}

export function createWorkspaceRouter(config: ServerConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);

  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const ownerId = req.auth!.owner.id;
    const snapshot = await getWorkspaceSnapshot(ownerId);
    res.json(snapshot);
  });

  // Lightweight revision probe for fast cross-device sync polling.
  router.get('/revision', async (req, res) => {
    const ownerId = req.auth!.owner.id;
    const revision = await getWorkspaceRevision(ownerId);
    res.set('Cache-Control', 'no-store').json(revision);
  });

  router.post('/commands', requireCsrf, async (req, res) => {
    const parsed = commandBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await applyWorkspaceCommandRequest(req.auth!.owner.id, parsed.data);
    sendMutationResult(res, result);
  });

  router.post('/reconcile', requireCsrf, async (req, res) => {
    const parsed = reconcileBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await reconcileWorkspaceRequest(req.auth!.owner.id, parsed.data);
    sendMutationResult(res, result);
  });

  router.post('/reset', requireCsrf, async (req, res) => {
    const parsed = resetBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await applyWorkspaceCommandRequest(req.auth!.owner.id, {
      requestId: parsed.data.requestId,
      expectedRevision: parsed.data.expectedRevision,
      command: { type: 'workspace/reset-clean', payload: {} },
    });
    sendMutationResult(res, result);
  });

  router.post('/import', requireCsrf, async (req, res) => {
    const parsed = importBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await importWorkspaceRequest(req.auth!.owner.id, parsed.data);
    sendMutationResult(res, result);
  });

  router.put('/', requireCsrf, async (req, res) => {
    const parsed = putBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await putWorkspaceSnapshot(req.auth!.owner.id, parsed.data);
    sendMutationResult(res, result);
  });

  return router;
}
