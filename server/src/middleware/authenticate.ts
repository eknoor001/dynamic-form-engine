import type { UserRole } from '@dfe/shared';
import type { Request, RequestHandler } from 'express';
import type { AuthUser } from '../modules/auth/auth.types.js';
import { toAuthUser } from '../modules/auth/auth.service.js';
import { ACCESS_COOKIE } from '../modules/auth/cookies.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { UserModel } from '../modules/auth/user.model.js';
import { HttpError } from './errors.js';

const unauthenticated = () => new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue');

/**
 * Require a valid access token. The user is re-read from the database so a
 * deleted account or a changed role takes effect immediately, not only when
 * the token expires.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[ACCESS_COOKIE];
  if (typeof token !== 'string' || token === '') throw unauthenticated();

  const claims = await verifyAccessToken(token);
  if (claims === null) throw unauthenticated();

  const user = await UserModel.findById(claims.userId);
  if (user === null) throw unauthenticated();

  req.user = toAuthUser(user);
  next();
};

/** The signed-in user of a request that went through `authenticate`. */
export function currentUser(req: Request): AuthUser {
  if (req.user === undefined) throw unauthenticated();
  return req.user;
}

/** Allow only the given roles. Use after `authenticate`. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (req.user === undefined) throw unauthenticated();
    if (!roles.includes(req.user.role)) {
      throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to do this');
    }
    next();
  };
}
