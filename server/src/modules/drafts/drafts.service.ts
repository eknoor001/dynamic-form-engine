import {
  migrateDraft,
  pruneNotices,
  type Answers,
  type DraftNotice,
  type FormSchema,
  type MigrationSummary,
  type RetiredAnswer,
} from '@dfe/shared';
import type { Types } from 'mongoose';
import { isDuplicateKeyError } from '../../lib/ids.js';
import { HttpError } from '../../middleware/errors.js';
import type { AuthUser } from '../auth/auth.types.js';
import { getAvailableForm, versionJson } from '../forms/available-forms.js';
import { FormVersionModel } from '../forms/form-version.model.js';
import { sanitizeAnswers } from './answers-input.js';
import { DraftModel, type DraftDocument } from './draft.model.js';

type DraftDoc = DraftDocument;

export const formUpdated = () =>
  new HttpError(
    409,
    'FORM_UPDATED',
    'This form has been updated. Your answers are kept; reload to see what changed.',
  );

/** What the user sees of their draft. Retired answers stay hidden on the server. */
export function draftJson(draft: DraftDoc) {
  return {
    id: draft.id as string,
    formId: String(draft.formId),
    versionId: String(draft.versionId),
    versionNumber: draft.versionNumber,
    answers: draft.answers as Answers,
    notices: draft.notices as DraftNotice[],
    currentStepId: draft.currentStepId,
    revision: draft.revision,
    updatedAt: draft.updatedAt,
  };
}

export interface DraftMigrationInfo {
  fromVersion: number;
  toVersion: number;
  summary: MigrationSummary;
}

/**
 * Open the user's draft for a form, creating it on first open. If a newer
 * version was published since it was last saved, the draft is migrated to
 * it first (see migrateDraft) and `migration` says what changed.
 */
export async function openDraft(user: AuthUser, formId: Types.ObjectId) {
  const available = await getAvailableForm(formId);
  let draft = await findOrCreateDraft(user, formId, available.version._id, available.versionNumber);
  let migration: DraftMigrationInfo | null = null;

  if (String(draft.versionId) !== String(available.version._id)) {
    const fromVersion = await FormVersionModel.findById(draft.versionId).select('definition');
    const fromDefinition = (fromVersion?.definition as FormSchema | undefined) ?? { steps: [] };
    const result = migrateDraft(
      {
        answers: draft.answers as Answers,
        retiredAnswers: draft.retiredAnswers as Record<string, RetiredAnswer>,
        notices: draft.notices as DraftNotice[],
      },
      fromDefinition,
      available.definition,
      { fromVersion: draft.versionNumber },
    );

    const migrated = await DraftModel.findOneAndUpdate(
      { _id: draft._id, versionId: draft.versionId, revision: draft.revision },
      {
        $set: {
          versionId: available.version._id,
          versionNumber: available.versionNumber,
          answers: result.answers,
          retiredAnswers: result.retiredAnswers,
          notices: result.notices,
          currentStepId: available.definition.steps.some((s) => s.id === draft.currentStepId)
            ? draft.currentStepId
            : null,
        },
        $inc: { revision: 1 },
      },
      { returnDocument: 'after' },
    );

    if (migrated !== null) {
      migration = {
        fromVersion: draft.versionNumber,
        toVersion: migrated.versionNumber,
        summary: result.summary,
      };
      draft = migrated;
    } else {
      // Another tab migrated or saved it at the same moment; use what is stored now.
      const current = await DraftModel.findById(draft._id);
      if (current === null) throw new HttpError(409, 'DRAFT_CHANGED', 'Please reload the form');
      draft = current;
    }
  }

  return {
    form: {
      id: available.form.id as string,
      title: available.form.title,
      description: available.form.description,
    },
    draft: draftJson(draft),
    version: versionJson(available.version),
    migration,
  };
}

async function findOrCreateDraft(
  user: AuthUser,
  formId: Types.ObjectId,
  versionId: Types.ObjectId,
  versionNumber: number,
): Promise<DraftDoc> {
  const existing = await DraftModel.findOne({ userId: user.id, formId });
  if (existing !== null) return existing;
  try {
    return await DraftModel.create({ userId: user.id, formId, versionId, versionNumber });
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
    const raced = await DraftModel.findOne({ userId: user.id, formId });
    if (raced === null) throw err;
    return raced;
  }
}

/**
 * Autosave. Refused with 409 FORM_UPDATED when a newer version has been
 * published (the client reopens the draft, which migrates it), and with
 * 409 REVISION_CONFLICT when another tab saved in between.
 */
export async function saveDraft(
  user: AuthUser,
  formId: Types.ObjectId,
  input: { answers: unknown; currentStepId: string | null; versionId: string; revision: number },
) {
  const available = await getAvailableForm(formId);
  if (input.versionId !== String(available.version._id)) throw formUpdated();

  const existing = await DraftModel.findOne({ userId: user.id, formId });
  if (existing === null) {
    throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Open the form again to continue');
  }
  if (String(existing.versionId) !== input.versionId) throw formUpdated();

  const answers = await sanitizeAnswers(available.definition, input.answers, {
    userId: user.id,
    formId,
  });
  const stepIds = new Set(available.definition.steps.map((s) => s.id));
  const currentStepId =
    input.currentStepId !== null && stepIds.has(input.currentStepId) ? input.currentStepId : null;
  const notices = pruneNotices(available.definition, answers, existing.notices as DraftNotice[]);

  const saved = await DraftModel.findOneAndUpdate(
    { _id: existing._id, versionId: existing.versionId, revision: input.revision },
    { $set: { answers, notices, currentStepId }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  );
  if (saved === null) {
    throw new HttpError(
      409,
      'REVISION_CONFLICT',
      'Your answers were changed in another window. Reload to continue.',
      { currentRevision: existing.revision },
    );
  }
  return draftJson(saved);
}

/** Start over: delete the user's draft for this form. */
export async function deleteDraft(user: AuthUser, formId: Types.ObjectId): Promise<void> {
  await DraftModel.deleteOne({ userId: user.id, formId });
}
