import { Schema, Types, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { cleanJson } from '../../db/plugins.js';

/** A form template. Its content lives in versions (see form-version.model.ts). */
const formSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    /** The version users fill in; null until the first publish. */
    latestPublishedVersionId: { type: Types.ObjectId, ref: 'FormVersion', default: null },
    /** Number of the latest published version; 0 until the first publish. */
    latestVersionNumber: { type: Number, required: true, default: 0, min: 0 },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
cleanJson(formSchema);

export type Form = InferSchemaType<typeof formSchema>;
export type FormDocument = HydratedDocument<Form>;
export const FormModel = model('Form', formSchema);
