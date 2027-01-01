import type { NextFunction, Request, Response } from 'express';
import { OwnerModel } from '../models/Owner.js';
import { SESSION_COOKIE_NAME, clearAuthCookies } from '../security/cookies.js';
import { findActiveSession } from '../security/sessions.js';
import type { ServerConfig } from '../config.js';

export interface AuthenticatedOwner {
  id: string;
  username: string;
  createdAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      auth?: {
        owner: AuthenticatedOwner;
        sessionId: string;
        expiresAt: Date;
      };
    }
  }
}

export function createRequireAuth(config: ServerConfig) {
  return async function requireAuth(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token !== 'string' || !token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const session = await findActiveSession(token);
    if (!session) {
      clearAuthCookies(res, config);
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const owner = await OwnerModel.findById(session.ownerId).lean();
    if (!owner) {
      clearAuthCookies(res, config);
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    req.auth = {
      owner: {
        id: owner._id,
        username: owner.username,
        createdAt: owner.createdAt,
      },
      sessionId: session.sessionId.toString(),
      expiresAt: session.expiresAt,
    };
    next();
  };
}
