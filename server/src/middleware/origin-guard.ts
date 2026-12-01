import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (cookies are already SameSite=Strict): reject
 * state-changing requests whose Origin header is present but is neither an
 * allowed origin nor this server's own origin.
 */
export function originGuard(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const origin = req.get('origin');
    if (SAFE_METHODS.has(req.method) || origin === undefined || allowed.has(origin)) {
      next();
      return;
    }
    try {
      if (new URL(origin).host === req.get('host')) {
        next();
        return;
      }
    } catch {
      // Malformed Origin header: fall through and reject.
    }
    throw new HttpError(403, 'FORBIDDEN_ORIGIN', 'Cross-site request blocked');
  };
}
