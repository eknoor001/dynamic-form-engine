import { existsSync } from 'node:fs';
import { z } from 'zod';

// Load server/.env when present (Node >= 22 built-in loader). Real env vars win.
if (existsSync('.env') && process.env.NODE_ENV !== 'test') {
  process.loadEnvFile('.env');
}

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z
      .string()
      .min(1)
      .default('mongodb://localhost:27018/dynamic-form-engine?directConnection=true'),
    CORS_ORIGIN: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    /** Signs access tokens. Must be long and random outside development/test. */
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    /** Send cookies only over HTTPS. Defaults to true in production. */
    COOKIE_SECURE: booleanString,

    /** Directory for uploaded files (created if missing). */
    UPLOAD_DIR: z.string().min(1).default('uploads'),
    /** Uploads not used by any draft or submission are deleted after this many hours. */
    UPLOAD_TEMP_TTL_HOURS: z.coerce.number().positive().default(24),

    /** Create the seed accounts on startup if they do not exist. */
    SEED_ON_START: booleanString,
    SEED_ADMIN_EMAIL: z.email().optional(),
    SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
    SEED_USER_EMAIL: z.email().optional(),
    SEED_USER_PASSWORD: z.string().min(8).optional(),
  })
  .transform((e, ctx) => {
    let jwtSecret = e.JWT_SECRET;
    if (jwtSecret === undefined) {
      if (e.NODE_ENV === 'production') {
        ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'JWT_SECRET is required' });
        return z.NEVER;
      }
      jwtSecret = 'insecure-development-only-secret-change-me!!';
    }
    return {
      ...e,
      JWT_SECRET: jwtSecret,
      COOKIE_SECURE: e.COOKIE_SECURE ?? e.NODE_ENV === 'production',
      SEED_ON_START: e.SEED_ON_START ?? false,
    };
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n' + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
