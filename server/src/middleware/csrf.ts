import type { NextFunction, Request, Response } from 'express';
import { CSRF_COOKIE_NAME } from '../security/cookies.js';
import { safeEqualToken } from '../security/tokens.js';

/**
 * Double-submit CSRF verification: the X-CSRF-Token header must match the
 * non-HttpOnly hakku_csrf cookie. Origin/Referer validation is enforced globally
 * for unsafe methods as an additional layer.
 */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get('x-csrf-token');
  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    headerToken.length < 32 ||
    !safeEqualToken(cookieToken, headerToken)
  ) {
    res.status(403).json({ error: 'CSRF check failed.' });
    return;
  }
  next();
}
