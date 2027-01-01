import type { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeOrigin(value: string): string | null {
  try {
    const parsed = new URL(value);
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Rejects state-changing requests whose Origin (or Referer fallback) is not
 * explicitly allowed. Combined with SameSite=Strict cookies and the CSRF
 * double-submit check this blocks cross-site request forgery.
 */
export function createOriginGuard(allowedOrigins: readonly string[]) {
  const allowed = new Set(allowedOrigins.map((origin) => normalizeOrigin(origin)).filter(Boolean));

  return function originGuard(req: Request, res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    let candidate = req.get('origin') ?? undefined;
    if (!candidate) {
      const referer = req.get('referer');
      if (referer) {
        candidate = normalizeOrigin(referer) ?? undefined;
      }
    }

    const normalized = candidate ? normalizeOrigin(candidate) : null;
    if (!normalized || !allowed.has(normalized)) {
      res.status(403).json({ error: 'Origin check failed.' });
      return;
    }
    next();
  };
}
