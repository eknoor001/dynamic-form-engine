import { Schema, Types, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { cleanJson } from '../../db/plugins.js';

export const UPLOAD_STATUSES = ['temp', 'attached'] as const;

/**
 * Metadata of an uploaded file. The bytes live in file storage under
 * `storageKey`. Uploads start as `temp` (referenced only by a draft) and
 * become `attached` when the form is submitted; stale temp uploads are
 * cleaned up.
 */
const uploadSchema = new Schema(
  {
    ownerId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    formId: { type: Types.ObjectId, ref: 'Form', required: true },
    fieldId: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    originalName: { type: String, required: true, maxlength: 255 },
    /** Detected from the file content, not taken from the client. */
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    status: { type: String, enum: UPLOAD_STATUSES, required: true, default: 'temp' },
    submissionId: { type: Types.ObjectId, ref: 'Submission', default: null },
  },
  { timestamps: true },
);

uploadSchema.index({ status: 1, createdAt: 1 });
cleanJson(uploadSchema, ['storageKey']);

export type Upload = InferSchemaType<typeof uploadSchema>;
export type UploadDocument = HydratedDocument<Upload>;
export const UploadModel = model('Upload', uploadSchema);
