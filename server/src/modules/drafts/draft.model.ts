import type { Answers, DraftNotice, RetiredAnswer } from '@dfe/shared';
import { Schema, Types, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { cleanJson } from '../../db/plugins.js';

/**
 * A user's in-progress answers for one form. `versionId` is the published
 * version the answers were last saved against; when a newer version exists
 * the draft is migrated on open (see migrateDraft in @dfe/shared).
 */
const draftSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    formId: { type: Types.ObjectId, ref: 'Form', required: true },
    versionId: { type: Types.ObjectId, ref: 'FormVersion', required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    /** { [fieldId]: value } */
    answers: { type: Schema.Types.Mixed, required: true, default: () => ({}) },
    /** Answers of removed fields: hidden from the form, never deleted. */
    retiredAnswers: { type: Schema.Types.Mixed, required: true, default: () => ({}) },
    notices: { type: [Schema.Types.Mixed], default: [] },
    currentStepId: { type: String, default: null },
    /** Optimistic-lock counter, sent back by the client on every autosave. */
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, minimize: false },
);

draftSchema.index({ userId: 1, formId: 1 }, { unique: true, name: 'one_draft_per_user_form' });
cleanJson(draftSchema);

export type Draft = Omit<
  InferSchemaType<typeof draftSchema>,
  'answers' | 'retiredAnswers' | 'notices'
> & {
  answers: Answers;
  retiredAnswers: Record<string, RetiredAnswer>;
  notices: DraftNotice[];
};
export type DraftDocument = HydratedDocument<InferSchemaType<typeof draftSchema>>;
export const DraftModel = model('Draft', draftSchema);
