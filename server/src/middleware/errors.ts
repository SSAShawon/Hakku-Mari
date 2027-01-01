import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from '../config.js';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Not found.' });
}

export function createErrorHandler(config: ServerConfig) {
  return function errorHandler(
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction
  ): void {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }

    if (error && typeof error === 'object') {
      const typed = error as { type?: string; status?: number };
      if (typed.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      if (typed.type === 'entity.too.large' || typed.status === 413) {
        res.status(413).json({ error: 'Request body is too large.' });
        return;
      }
    }

    if (config.nodeEnv !== 'test') {
      console.error('[server] Unhandled request error:', error);
    }
    res.status(500).json({ error: 'Internal server error.' });
  };
}
