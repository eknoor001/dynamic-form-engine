import type { z } from 'zod';
import { HttpError } from './errors.js';

/** Parse a request body with a Zod schema, or fail with 400 and per-field details. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Some fields are invalid',
      result.error.issues.map((issue) => ({
        path: issue.path.filter((p) => typeof p !== 'symbol').join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}
