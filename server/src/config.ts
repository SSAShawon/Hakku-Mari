import { z } from 'zod';

export type NodeEnv = 'development' | 'production' | 'test';

export interface ServerConfig {
  nodeEnv: NodeEnv;
  port: number;
  mongodbUri: string;
  mongodbDbName?: string;
  ownerSetupSecret: string;
  sessionTtlMs: number;
  cookieSecure: boolean;
  allowedOrigins: string[];
  trustProxy: boolean | number;
  authRateLimitWindowMs: number;
  authRateLimitMax: number;
  apiRateLimitWindowMs: number;
  apiRateLimitMax: number;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().trim().min(1, 'MONGODB_URI is required.'),
  MONGODB_DB_NAME: z.string().trim().min(1).max(64).optional(),
  OWNER_SETUP_SECRET: z
    .string()
    .min(16, 'OWNER_SETUP_SECRET must be at least 16 characters (32+ recommended).')
    .max(512),
  SESSION_TTL_HOURS: z.coerce.number().min(1).max(720).default(168),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  TRUST_PROXY: z.string().optional(),
  AUTH_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().min(1).max(1440).default(15),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10000).default(10),
  API_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().min(1).max(1440).default(15),
  API_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100000).default(600),
});

function normalizeOrigin(origin: string): string {
  const trimmed = origin.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
    return parsed.origin;
  } catch {
    throw new Error(`Invalid origin in CORS_ORIGINS: ${origin}`);
  }
}

function parseAllowedOrigins(raw: string): string[] {
  const origins = raw
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
  const unique = Array.from(new Set(origins));
  if (unique.length === 0) {
    throw new Error('CORS_ORIGINS must include at least one valid http(s) origin.');
  }
  if (unique.includes('*')) {
    throw new Error('CORS_ORIGINS cannot be a wildcard when credentials are enabled.');
  }
  return unique;
}

function parseTrustProxy(raw: string | undefined): boolean | number {
  if (raw === undefined || raw.trim() === '' || raw === 'false' || raw === '0') return false;
  // Reject `true`: trusting every proxy hop allows clients to spoof X-Forwarded-For
  // and defeats IP-based rate limiting. Require an explicit hop count instead.
  if (raw === 'true') {
    throw new Error('TRUST_PROXY must be false or a positive integer hop count (e.g. 1).');
  }
  const asNumber = Number(raw);
  if (Number.isInteger(asNumber) && asNumber > 0) return asNumber;
  throw new Error('TRUST_PROXY must be false or a positive integer hop count (e.g. 1).');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${details}`);
  }
  const value = parsed.data;

  // Never allow the documented placeholder to be used as a real secret.
  if (value.OWNER_SETUP_SECRET.startsWith('replace-with-')) {
    throw new Error('OWNER_SETUP_SECRET must be changed from the placeholder value.');
  }

  const allowedOrigins = parseAllowedOrigins(value.CORS_ORIGINS);
  const cookieSecure =
    value.COOKIE_SECURE !== undefined
      ? value.COOKIE_SECURE === 'true'
      : value.NODE_ENV === 'production';

  return {
    nodeEnv: value.NODE_ENV,
    port: value.PORT,
    mongodbUri: value.MONGODB_URI,
    mongodbDbName: value.MONGODB_DB_NAME,
    ownerSetupSecret: value.OWNER_SETUP_SECRET,
    sessionTtlMs: Math.round(value.SESSION_TTL_HOURS * 60 * 60 * 1000),
    cookieSecure,
    allowedOrigins,
    trustProxy: parseTrustProxy(value.TRUST_PROXY),
    authRateLimitWindowMs: Math.round(value.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000),
    authRateLimitMax: value.AUTH_RATE_LIMIT_MAX,
    apiRateLimitWindowMs: Math.round(value.API_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000),
    apiRateLimitMax: value.API_RATE_LIMIT_MAX,
  };
}
