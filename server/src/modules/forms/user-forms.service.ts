import { Types } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import { DraftModel } from '../drafts/draft.model.js';
import { SubmissionModel } from '../submissions/submission.model.js';
import { getAvailableForm, versionJson } from './available-forms.js';
import { FormModel } from './form.model.js';

/**
 * Forms the user can fill in, with their own progress on each: whether they
 * have a draft (and whether the form changed since), and how many times they
 * have submitted it.
 */
export async function listAvailableForms(user: AuthUser) {
  const forms = await FormModel.find({ archivedAt: null, latestPublishedVersionId: { $ne: null } })
    .sort({ title: 1 })
    .select('title description latestVersionNumber');
  const formIds = forms.map((f) => f._id);

  const [drafts, counts] = await Promise.all([
    DraftModel.find({ userId: user.id, formId: { $in: formIds } }).select(
      'formId versionNumber updatedAt',
    ),
    SubmissionModel.aggregate<{ _id: Types.ObjectId; count: number; last: Date }>([
      { $match: { userId: new Types.ObjectId(user.id), formId: { $in: formIds } } },
      { $group: { _id: '$formId', count: { $sum: 1 }, last: { $max: '$submittedAt' } } },
    ]),
  ]);
  const draftByForm = new Map(drafts.map((d) => [String(d.formId), d]));
  const countByForm = new Map(counts.map((c) => [String(c._id), c]));

  return forms.map((form) => {
    const draft = draftByForm.get(String(form._id));
    const submitted = countByForm.get(String(form._id));
    return {
      id: form.id as string,
      title: form.title,
      description: form.description,
      latestVersionNumber: form.latestVersionNumber,
      draft:
        draft === undefined
          ? null
          : {
              versionNumber: draft.versionNumber,
              updatedAt: draft.updatedAt,
              formChangedSince: draft.versionNumber < form.latestVersionNumber,
            },
      submissions: { count: submitted?.count ?? 0, lastSubmittedAt: submitted?.last ?? null },
    };
  });
}

/** A form and its latest published version, for users. */
export async function getFormForUser(formId: Types.ObjectId) {
  const { form, version } = await getAvailableForm(formId);
  return {
    form: { id: form.id as string, title: form.title, description: form.description },
    version: versionJson(version),
  };
}
