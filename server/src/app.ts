import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { authenticate, requireRole } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { originGuard } from './middleware/origin-guard.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { adminFormsRouter } from './modules/forms/admin-forms.routes.js';
import { userFormsRouter } from './modules/forms/user-forms.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { submissionsRouter } from './modules/submissions/submissions.routes.js';
import { uploadsRouter } from './modules/uploads/uploads.routes.js';

export interface AppOptions {
  /** Login/register attempts allowed per IP per 15 minutes. */
  authAttemptsPerWindow?: number;
}

export function createApp(options: AppOptions = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));
  app.use(originGuard(env.CORS_ORIGIN));

  const api = express.Router();
  api.use('/health', healthRouter);
  api.use('/auth', createAuthRouter({ attemptsPerWindow: options.authAttemptsPerWindow ?? 20 }));

  const admin = express.Router();
  admin.use(authenticate, requireRole('admin'));
  admin.use('/forms', adminFormsRouter);
  api.use('/admin', admin);

  api.use('/forms', authenticate, userFormsRouter);
  api.use('/submissions', authenticate, submissionsRouter);
  api.use('/uploads', authenticate, uploadsRouter);
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
