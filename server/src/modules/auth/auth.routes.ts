import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { HttpError } from '../../middleware/errors.js';
import { parseBody } from '../../middleware/validate.js';
import {
  checkCredentials,
  endSession,
  registerUser,
  rotateSession,
  startSession,
  toAuthUser,
} from './auth.service.js';
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from './cookies.js';

const email = z.email('Enter a valid email address').max(254);

const registerBody = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

const loginBody = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(128),
});

export interface AuthRouterOptions {
  /** Login/register attempts allowed per IP per 15 minutes. */
  attemptsPerWindow: number;
}

export function createAuthRouter({ attemptsPerWindow }: AuthRouterOptions): Router {
  const router = Router();

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: attemptsPerWindow,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Count only failed attempts (wrong password, taken email...): guessing is
    // what needs slowing down; people signing in successfully never get locked out.
    skipSuccessfulRequests: true,
    handler: (_req, _res, next) => {
      next(
        new HttpError(
          429,
          'TOO_MANY_REQUESTS',
          'Too many attempts. Please wait a few minutes and try again.',
        ),
      );
    },
  });

  router.post('/register', limiter, async (req, res) => {
    const body = parseBody(registerBody, req.body);
    const user = await registerUser(body);
    const tokens = await startSession(user, req.get('user-agent'));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.status(201).json({ user: toAuthUser(user) });
  });

  router.post('/login', limiter, async (req, res) => {
    const body = parseBody(loginBody, req.body);
    const user = await checkCredentials(body.email, body.password);
    if (user === null) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    }
    const tokens = await startSession(user, req.get('user-agent'));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.json({ user: toAuthUser(user) });
  });

  router.post('/refresh', async (req, res) => {
    const token: unknown = req.cookies?.[REFRESH_COOKIE];
    if (typeof token !== 'string' || token === '') {
      throw new HttpError(401, 'INVALID_SESSION', 'Your session has ended. Please sign in again.');
    }
    try {
      const { user, accessToken, refreshToken } = await rotateSession(token);
      setAuthCookies(res, accessToken, refreshToken);
      res.json({ user: toAuthUser(user) });
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  });

  router.post('/logout', async (req, res) => {
    const token: unknown = req.cookies?.[REFRESH_COOKIE];
    await endSession(typeof token === 'string' ? token : undefined);
    clearAuthCookies(res);
    res.status(204).end();
  });

  router.get('/me', authenticate, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
