import type { Answers } from '@dfe/shared';
import { Schema, Types, model, type InferSchemaType } from 'mongoose';
import { WRITE_QUERIES, cleanJson } from '../../db/plugins.js';

/**
 * A submitted form. Pinned to the exact published version it was filled in
 * against, so it is always shown with that version's labels and options.
 * Immutable: created once, never updated or deleted.
 */
const submissionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    formId: { type: Types.ObjectId, ref: 'Form', required: true },
    versionId: { type: Types.ObjectId, ref: 'FormVersion', required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    /** { [fieldId]: value }, only fields of that version, empty answers dropped. */
    answers: { type: Schema.Types.Mixed, required: true },
    submittedAt: { type: Date, required: true, default: () => new Date() },
  },
  { minimize: false },
);

submissionSchema.index({ userId: 1, submittedAt: -1 });
submissionSchema.index({ formId: 1, submittedAt: -1 });

submissionSchema.pre(WRITE_QUERIES, { document: false, query: true }, function () {
  throw new Error('Submissions are immutable');
});
submissionSchema.pre('save', function () {
  if (!this.isNew) throw new Error('Submissions are immutable');
});

cleanJson(submissionSchema);

export type Submission = Omit<InferSchemaType<typeof submissionSchema>, 'answers'> & {
  answers: Answers;
};
export const SubmissionModel = model('Submission', submissionSchema);
