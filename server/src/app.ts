import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import type { ServerConfig } from './config.js';
import { createErrorHandler, notFoundHandler } from './middleware/errors.js';
import { createOriginGuard } from './middleware/origin.js';
import { createAuthRouter } from './routes/auth.js';
import { createWorkspaceRouter } from './routes/workspace.js';

function normalizedOriginSet(origins: readonly string[]): Set<string> {
  const result = new Set<string>();
  for (const origin of origins) {
    try {
      result.add(new URL(origin).origin);
    } catch {
      // Invalid origins are rejected by config loading; ignore defensively here.
    }
  }
  return result;
}

export function createApp(config: ServerConfig): Express {
  const app = express();
  const allowedOrigins = normalizedOriginSet(config.allowedOrigins);

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, false);
          return;
        }
        try {
          callback(null, allowedOrigins.has(new URL(origin).origin));
        } catch {
          callback(null, false);
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
      maxAge: 600,
    })
  );
  app.use(createOriginGuard(config.allowedOrigins));
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  // Fast cross-device sync polls the cheap revision endpoint every few
  // seconds per open tab, so it gets its own generous limiter and is skipped
  // by the general API limiter (two devices on one IP would otherwise burn
  // through the shared general quota just by polling).
  app.use(
    '/api/workspace/revision',
    rateLimit({
      windowMs: config.apiRateLimitWindowMs,
      limit: Math.max(config.apiRateLimitMax * 6, 3000),
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ error: 'Too many requests. Please try again later.' });
      },
    })
  );

  app.use(
    '/api',
    rateLimit({
      windowMs: config.apiRateLimitWindowMs,
      limit: config.apiRateLimitMax,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: (req) => req.originalUrl.split('?')[0] === '/api/workspace/revision',
      handler: (_req, res) => {
        res.status(429).json({ error: 'Too many requests. Please try again later.' });
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      status: connected ? 'ok' : 'degraded',
      database: connected ? 'connected' : 'disconnected',
    });
  });

  app.use('/api/auth', createAuthRouter(config));
  app.use('/api/workspace', createWorkspaceRouter(config));

  app.use(notFoundHandler);
  app.use(createErrorHandler(config));
  return app;
}
