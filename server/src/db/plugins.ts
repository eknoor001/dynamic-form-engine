import type { MongooseQueryOrDocumentMiddleware, Schema } from 'mongoose';

/**
 * API-friendly JSON: `id` instead of `_id`, no `__v`, and any listed private
 * paths removed. Apply to every schema whose documents are sent to clients.
 */
export function cleanJson(schema: Schema, privatePaths: string[] = []): void {
  schema.set('toJSON', {
    virtuals: false,
    versionKey: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      for (const path of privatePaths) delete ret[path];
      return ret;
    },
  });
}

/** Query middleware names that modify or remove documents. */
export const WRITE_QUERIES: MongooseQueryOrDocumentMiddleware[] = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];
