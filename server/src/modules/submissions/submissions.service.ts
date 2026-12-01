import {
  getFieldTypeInfo,
  listFields,
  pickAnswers,
  validateAnswers,
  type Answers,
  type FileRef,
} from '@dfe/shared';
import mongoose, { Types } from 'mongoose';
import { HttpError } from '../../middleware/errors.js';
import type { AuthUser } from '../auth/auth.types.js';
import { DraftModel } from '../drafts/draft.model.js';
import { formUpdated } from '../drafts/drafts.service.js';
import { getAvailableForm, versionJson } from '../forms/available-forms.js';
import { FormVersionModel } from '../forms/form-version.model.js';
import { FormModel } from '../forms/form.model.js';
import { UploadModel } from '../uploads/upload.model.js';
import { resolveFileRefs } from '../uploads/uploads.service.js';
import { SubmissionModel } from './submission.model.js';

const submissionNotFound = () => new HttpError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');

/**
 * Submit the user's draft, in one transaction: the draft must be on the
 * latest published version and pass full validation (required fields, valid
 * values, allowed files). The submission is stored with only that version's
 * fields, its files are marked as attached, and the draft is deleted.
 */
export async function submitDraft(
  user: AuthUser,
  formId: Types.ObjectId,
  input: { versionId: string; revision: number },
) {
  return mongoose.connection.transaction(async (session) => {
    const { version, versionNumber, definition } = await getAvailableForm(formId, session);
    const draft = await DraftModel.findOne({ userId: user.id, formId }).session(session);
    if (draft === null) {
      throw new HttpError(404, 'DRAFT_NOT_FOUND', 'There is nothing to submit for this form');
    }
    if (
      String(draft.versionId) !== String(version._id) ||
      input.versionId !== String(version._id)
    ) {
      throw formUpdated();
    }
    if (draft.revision !== input.revision) {
      throw new HttpError(
        409,
        'REVISION_CONFLICT',
        'Your answers changed in another window. Reload and submit again.',
        {
          currentRevision: draft.revision,
        },
      );
    }

    const answers = pickAnswers(definition, draft.answers as Answers);
    const validation = validateAnswers(definition, answers);
    if (!validation.valid) {
      throw new HttpError(422, 'INCOMPLETE', 'Some answers are missing or invalid', {
        errors: validation.errors,
      });
    }

    // Re-check that every attached file still exists and belongs to this user and field.
    const uploadIds: string[] = [];
    for (const { field } of listFields(definition)) {
      const value = answers[field.id];
      if (getFieldTypeInfo(field.type).valueKind !== 'files' || value === undefined) continue;
      const files = await resolveFileRefs(value as FileRef[], {
        userId: user.id,
        formId,
        fieldId: field.id,
      });
      answers[field.id] = files;
      uploadIds.push(...files.map((f) => f.uploadId));
    }

    const [submission] = await SubmissionModel.create(
      [
        {
          userId: user.id,
          formId,
          versionId: version._id,
          versionNumber,
          answers,
        },
      ],
      { session },
    );
    if (submission === undefined) throw new Error('Submission was not created');

    if (uploadIds.length > 0) {
      await UploadModel.updateMany(
        { _id: { $in: uploadIds.map((id) => new Types.ObjectId(id)) }, ownerId: user.id },
        { $set: { status: 'attached', submissionId: submission._id } },
        { session },
      );
    }
    const removed = await DraftModel.deleteOne(
      { _id: draft._id, revision: draft.revision },
      { session },
    );
    if (removed.deletedCount !== 1) {
      throw new HttpError(
        409,
        'REVISION_CONFLICT',
        'Your answers changed in another window. Reload and submit again.',
      );
    }
    return submission.toJSON();
  });
}

/** The user's own submissions, newest first (without answers). */
export async function listMySubmissions(user: AuthUser) {
  const submissions = await SubmissionModel.find({ userId: user.id })
    .sort({ submittedAt: -1 })
    .select('formId versionNumber submittedAt');
  const forms = await FormModel.find({ _id: { $in: submissions.map((s) => s.formId) } }).select(
    'title',
  );
  const titles = new Map(forms.map((f) => [String(f._id), f.title]));
  return submissions.map((s) => ({
    id: s.id as string,
    formId: String(s.formId),
    formTitle: titles.get(String(s.formId)) ?? 'Form',
    versionNumber: s.versionNumber,
    submittedAt: s.submittedAt,
  }));
}

/**
 * One submission with the exact version it was submitted against, so it is
 * shown with that version's labels and options. Users see only their own;
 * admins see any.
 */
export async function getSubmission(submissionId: string, user: AuthUser) {
  if (!/^[0-9a-f]{24}$/i.test(submissionId)) throw submissionNotFound();
  const submission = await SubmissionModel.findById(submissionId).populate<{
    userId: { _id: Types.ObjectId; name: string; email: string } | null;
  }>('userId', 'name email');
  if (submission === null) throw submissionNotFound();
  const owner = submission.userId;
  if (user.role !== 'admin' && String(owner?._id) !== user.id) throw submissionNotFound();

  const [version, form] = await Promise.all([
    FormVersionModel.findById(submission.versionId),
    FormModel.findById(submission.formId).select('title description'),
  ]);
  if (version === null) throw submissionNotFound();

  return {
    submission: {
      id: submission.id as string,
      formId: String(submission.formId),
      versionNumber: submission.versionNumber,
      answers: submission.answers as Answers,
      submittedAt: submission.submittedAt,
      submittedBy:
        owner === null ? null : { id: String(owner._id), name: owner.name, email: owner.email },
    },
    form: {
      id: String(submission.formId),
      title: form?.title ?? 'Form',
      description: form?.description ?? '',
    },
    version: versionJson(version),
  };
}

/** Admin: all submissions of a form, newest first. */
export async function listFormSubmissions(formId: Types.ObjectId) {
  const submissions = await SubmissionModel.find({ formId })
    .sort({ submittedAt: -1 })
    .select('userId versionNumber submittedAt')
    .populate<{ userId: { _id: Types.ObjectId; name: string; email: string } | null }>(
      'userId',
      'name email',
    );
  return submissions.map((s) => ({
    id: s.id as string,
    versionNumber: s.versionNumber,
    submittedAt: s.submittedAt,
    submittedBy:
      s.userId === null
        ? null
        : { id: String(s.userId._id), name: s.userId.name, email: s.userId.email },
  }));
}
