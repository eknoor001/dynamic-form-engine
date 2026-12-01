import type { FormSchema } from '@dfe/shared';
import {
  Schema,
  Types,
  model,
  type HydratedDocument,
  type InferSchemaType,
  type Query,
} from 'mongoose';
import { WRITE_QUERIES, cleanJson } from '../../db/plugins.js';

export const FORM_VERSION_STATUSES = ['draft', 'published'] as const;
export type FormVersionStatus = (typeof FORM_VERSION_STATUSES)[number];

/**
 * A form version. Each form has at most one `draft` (the admin's working copy,
 * edited in place, guarded by `revision`) and any number of `published`
 * versions, which are immutable snapshots numbered 1, 2, 3...
 *
 * The steps → sections → fields tree is embedded in `definition` and is
 * validated by the shared Zod schema in the service layer before saving.
 * (`schema` would be the natural name, but Mongoose reserves it.)
 */
const formVersionSchema = new Schema(
  {
    formId: { type: Types.ObjectId, ref: 'Form', required: true },
    status: { type: String, enum: FORM_VERSION_STATUSES, required: true },
    /** Set when published; null for the draft. */
    versionNumber: { type: Number, default: null, min: 1 },
    definition: { type: Schema.Types.Mixed, required: true },
    /** Optimistic-lock counter for the draft. */
    revision: { type: Number, required: true, default: 0 },
    /** For the draft: the published version it was last copied from or published as. */
    basedOnVersionNumber: { type: Number, default: null },
    updatedBy: { type: Types.ObjectId, ref: 'User', required: true },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, minimize: false },
);

// Exactly one draft per form; unique version numbers among published versions.
formVersionSchema.index(
  { formId: 1 },
  { unique: true, partialFilterExpression: { status: 'draft' }, name: 'one_draft_per_form' },
);
formVersionSchema.index(
  { formId: 1, versionNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'published' },
    name: 'unique_published_version_number',
  },
);

/**
 * Published versions are immutable: every update or delete query is narrowed
 * so it can never match a published version, and re-saving a loaded published
 * document throws.
 */
formVersionSchema.pre(
  WRITE_QUERIES,
  { document: false, query: true },
  function (this: Query<unknown, unknown>) {
    this.where({ status: { $ne: 'published' } });
  },
);
formVersionSchema.pre('save', async function () {
  if (this.isNew) return;
  const wasPublished = await FormVersionModel.exists({ _id: this._id, status: 'published' });
  if (wasPublished) throw new Error('Published form versions are immutable');
});

cleanJson(formVersionSchema);

export type FormVersion = Omit<InferSchemaType<typeof formVersionSchema>, 'definition'> & {
  definition: FormSchema;
};
export type FormVersionDocument = HydratedDocument<InferSchemaType<typeof formVersionSchema>>;
export const FormVersionModel = model('FormVersion', formVersionSchema);
