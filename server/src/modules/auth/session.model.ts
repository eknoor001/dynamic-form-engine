import { Schema, Types, model, type InferSchemaType } from 'mongoose';

/**
 * One login session = one refresh token. Only a SHA-256 hash of the token is
 * stored. On refresh the token is rotated and the old hash is kept as
 * `previousTokenHash`, so a stolen, already-used token can be detected.
 */
const sessionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    previousTokenHash: { type: String, index: { sparse: true } },
    userAgent: { type: String, maxlength: 500 },
    /** MongoDB deletes the session automatically once this date passes. */
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

export type Session = InferSchemaType<typeof sessionSchema>;
export const SessionModel = model('Session', sessionSchema);
