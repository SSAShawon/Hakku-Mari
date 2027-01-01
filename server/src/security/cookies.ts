import type { CookieOptions, Response } from 'express';
import type { ServerConfig } from '../config.js';

export const SESSION_COOKIE_NAME = 'hakku_session';
export const CSRF_COOKIE_NAME = 'hakku_csrf';

function baseCookieOptions(config: ServerConfig): CookieOptions {
  return {
    secure: config.cookieSecure,
    sameSite: 'strict',
    path: '/',
  };
}

export function setAuthCookies(
  res: Response,
  config: ServerConfig,
  sessionToken: string,
  csrfToken: string
): void {
  res.cookie(SESSION_COOKIE_NAME, sessionToken, {
    ...baseCookieOptions(config),
    httpOnly: true,
    maxAge: config.sessionTtlMs,
  });
  // Double-submit CSRF token must be readable by the frontend to echo in a header.
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...baseCookieOptions(config),
    httpOnly: false,
    maxAge: config.sessionTtlMs,
  });
}

export function clearAuthCookies(res: Response, config: ServerConfig): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    ...baseCookieOptions(config),
    httpOnly: true,
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...baseCookieOptions(config),
    httpOnly: false,
  });
}
