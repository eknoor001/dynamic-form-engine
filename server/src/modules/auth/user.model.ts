import { USER_ROLES } from '@dfe/shared';
import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { cleanJson } from '../../db/plugins.js';

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    /** scrypt hash; never selected unless asked for explicitly. */
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, required: true, default: 'user' },
  },
  { timestamps: true },
);
cleanJson(userSchema, ['passwordHash']);

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;
export const UserModel = model('User', userSchema);
