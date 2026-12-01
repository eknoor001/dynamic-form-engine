import { Types } from 'mongoose';
import type { HttpError } from '../middleware/errors.js';

/**
 * Parse a route parameter as a MongoDB ObjectId. Anything that is not a
 * canonical 24-character hex id is treated as "not found", so malformed ids
 * get the same 404 as unknown ones.
 */
export function parseObjectId(value: unknown, notFound: () => HttpError): Types.ObjectId {
  if (typeof value !== 'string' || !/^[0-9a-f]{24}$/i.test(value)) throw notFound();
  return new Types.ObjectId(value);
}

/** True for MongoDB duplicate-key errors (unique index violations). */
export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}
