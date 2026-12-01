import {
  createEmptyFormSchema,
  deepEqualJson,
  parseFormSchema,
  type FormSchema,
  type SchemaIssue,
} from '@dfe/shared';
import mongoose, { type Types } from 'mongoose';
import { isDuplicateKeyError } from '../../lib/ids.js';
import { HttpError } from '../../middleware/errors.js';
import { FormModel, type FormDocument } from './form.model.js';
import { FormVersionModel, type FormVersionDocument } from './form-version.model.js';

export const formNotFound = () => new HttpError(404, 'FORM_NOT_FOUND', 'Form not found');
const versionNotFound = () => new HttpError(404, 'VERSION_NOT_FOUND', 'Form version not found');

const revisionConflict = (currentRevision: number) =>
  new HttpError(
    409,
    'REVISION_CONFLICT',
    'This form was changed by someone else. Reload to see the latest version.',
    { currentRevision },
  );

function issueDetails(issues: SchemaIssue[]) {
  return issues.map((issue) => ({
    path: issue.path.join('.'),
    code: issue.code,
    message: issue.message,
  }));
}

type FormDoc = FormDocument;
type VersionDoc = FormVersionDocument;

async function findForm(formId: Types.ObjectId): Promise<FormDoc> {
  const form = await FormModel.findById(formId);
  if (form === null) throw formNotFound();
  return form;
}

/** The form's draft version. Every form gets one on creation; recreate it if it is missing. */
async function findDraft(form: FormDoc): Promise<VersionDoc> {
  const draft = await FormVersionModel.findOne({ formId: form._id, status: 'draft' });
  if (draft !== null) return draft;
  const latest = await latestPublishedDefinition(form);
  return FormVersionModel.create({
    formId: form._id,
    status: 'draft',
    definition: latest ?? createEmptyFormSchema(),
    basedOnVersionNumber: form.latestVersionNumber || null,
    updatedBy: form.createdBy,
  });
}

async function latestPublishedDefinition(form: FormDoc): Promise<FormSchema | null> {
  if (form.latestPublishedVersionId === null) return null;
  const latest = await FormVersionModel.findById(form.latestPublishedVersionId).select(
    'definition',
  );
  return (latest?.definition as FormSchema | undefined) ?? null;
}

function draftJson(draft: VersionDoc, latest: FormSchema | null) {
  return {
    ...(draft.toJSON() as Record<string, unknown>),
    hasUnpublishedChanges: latest === null || !deepEqualJson(draft.definition, latest),
  };
}

// ---------------------------------------------------------------------------
// Forms

export async function listForms(options: { includeArchived: boolean }) {
  const forms = await FormModel.find(options.includeArchived ? {} : { archivedAt: null }).sort({
    updatedAt: -1,
  });
  const formIds = forms.map((f) => f._id);
  const [drafts, latest] = await Promise.all([
    FormVersionModel.find({ formId: { $in: formIds }, status: 'draft' }).select(
      'formId definition revision updatedAt',
    ),
    FormVersionModel.find({
      _id: { $in: forms.map((f) => f.latestPublishedVersionId).filter((id) => id !== null) },
    }).select('formId definition'),
  ]);
  const draftByForm = new Map(drafts.map((d) => [String(d.formId), d]));
  const latestByForm = new Map(latest.map((v) => [String(v.formId), v.definition as FormSchema]));

  return forms.map((form) => {
    const draft = draftByForm.get(String(form._id));
    const published = latestByForm.get(String(form._id)) ?? null;
    return {
      ...(form.toJSON() as Record<string, unknown>),
      draftRevision: draft?.revision ?? 0,
      lastEditedAt: draft?.updatedAt ?? form.updatedAt,
      hasUnpublishedChanges:
        draft !== undefined && (published === null || !deepEqualJson(draft.definition, published)),
    };
  });
}

export async function createForm(
  input: { title: string; description?: string | undefined },
  adminId: string,
) {
  return mongoose.connection.transaction(async (session) => {
    const [form] = await FormModel.create(
      [{ title: input.title, description: input.description ?? '', createdBy: adminId }],
      { session },
    );
    if (form === undefined) throw new Error('Form was not created');
    const [draft] = await FormVersionModel.create(
      [
        {
          formId: form._id,
          status: 'draft',
          definition: createEmptyFormSchema(),
          updatedBy: adminId,
        },
      ],
      { session },
    );
    if (draft === undefined) throw new Error('Draft was not created');
    return { form: form.toJSON(), draft: draftJson(draft, null) };
  });
}

export async function getFormDetail(formId: Types.ObjectId) {
  const form = await findForm(formId);
  const [draft, latest, versions] = await Promise.all([
    findDraft(form),
    latestPublishedDefinition(form),
    listVersions(formId),
  ]);
  return { form: form.toJSON(), draft: draftJson(draft, latest), versions };
}

export async function updateFormDetails(
  formId: Types.ObjectId,
  patch: { title?: string | undefined; description?: string | undefined },
) {
  const form = await FormModel.findByIdAndUpdate(
    formId,
    { $set: patch },
    { returnDocument: 'after', runValidators: true },
  );
  if (form === null) throw formNotFound();
  return form.toJSON();
}

export async function setArchived(formId: Types.ObjectId, archived: boolean) {
  const form = await FormModel.findByIdAndUpdate(
    formId,
    { $set: { archivedAt: archived ? new Date() : null } },
    { returnDocument: 'after' },
  );
  if (form === null) throw formNotFound();
  return form.toJSON();
}

// ---------------------------------------------------------------------------
// The admin's draft version

export async function getDraft(formId: Types.ObjectId) {
  const form = await findForm(formId);
  const [draft, latest] = await Promise.all([findDraft(form), latestPublishedDefinition(form)]);
  return draftJson(draft, latest);
}

/** Replace the draft's whole tree, if nobody saved in between (optimistic lock). */
export async function saveDraft(
  formId: Types.ObjectId,
  input: { definition: unknown; revision: number },
  adminId: string,
) {
  const parsed = parseFormSchema(input.definition, 'draft');
  if (!parsed.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'The form definition is invalid',
      issueDetails(parsed.issues),
    );
  }
  return writeDraft(formId, parsed.data, input.revision, adminId);
}

/** Throw away unpublished changes: reset the draft to the latest published version. */
export async function discardDraft(formId: Types.ObjectId, revision: number, adminId: string) {
  const form = await findForm(formId);
  const latest = await latestPublishedDefinition(form);
  if (latest === null) {
    throw new HttpError(409, 'NOTHING_PUBLISHED', 'This form has never been published');
  }
  return writeDraft(formId, latest, revision, adminId);
}

async function writeDraft(
  formId: Types.ObjectId,
  definition: FormSchema,
  revision: number,
  adminId: string,
) {
  const form = await findForm(formId);
  await findDraft(form);
  const draft = await FormVersionModel.findOneAndUpdate(
    { formId, status: 'draft', revision },
    { $set: { definition, updatedBy: adminId }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  );
  if (draft === null) {
    const current = await FormVersionModel.findOne({ formId, status: 'draft' }).select('revision');
    throw revisionConflict(current?.revision ?? 0);
  }
  return draftJson(draft, await latestPublishedDefinition(form));
}

// ---------------------------------------------------------------------------
// Publishing and versions

/**
 * Publish the draft as version N+1, in one transaction: check the revision,
 * validate strictly, refuse if nothing changed, create the immutable version,
 * point the form at it, and bump the draft's revision. If two admins publish
 * at once, exactly one succeeds and the other gets 409.
 */
export async function publishDraft(formId: Types.ObjectId, revision: number, adminId: string) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const form = await FormModel.findById(formId).session(session);
      if (form === null) throw formNotFound();
      if (form.archivedAt !== null) {
        throw new HttpError(409, 'FORM_ARCHIVED', 'Unarchive the form before publishing');
      }

      const draft = await FormVersionModel.findOne({ formId, status: 'draft' }).session(session);
      if (draft === null) throw formNotFound();
      if (draft.revision !== revision) throw revisionConflict(draft.revision);

      const parsed = parseFormSchema(draft.definition, 'publish');
      if (!parsed.success) {
        throw new HttpError(
          422,
          'NOT_PUBLISHABLE',
          'Fix the problems in the form before publishing',
          issueDetails(parsed.issues),
        );
      }

      if (form.latestPublishedVersionId !== null) {
        const latest = await FormVersionModel.findById(form.latestPublishedVersionId)
          .select('definition')
          .session(session);
        if (latest !== null && deepEqualJson(latest.definition, parsed.data)) {
          throw new HttpError(409, 'NOTHING_TO_PUBLISH', 'There are no changes to publish');
        }
      }

      const versionNumber = form.latestVersionNumber + 1;
      const now = new Date();
      const [version] = await FormVersionModel.create(
        [
          {
            formId,
            status: 'published',
            versionNumber,
            definition: parsed.data,
            updatedBy: adminId,
            publishedAt: now,
            publishedBy: adminId,
          },
        ],
        { session },
      );
      if (version === undefined) throw new Error('Version was not created');

      const formUpdate = await FormModel.updateOne(
        { _id: formId, latestVersionNumber: form.latestVersionNumber },
        { $set: { latestPublishedVersionId: version._id, latestVersionNumber: versionNumber } },
        { session },
      );
      const draftUpdate = await FormVersionModel.updateOne(
        { _id: draft._id, revision },
        { $set: { basedOnVersionNumber: versionNumber }, $inc: { revision: 1 } },
        { session },
      );
      if (formUpdate.matchedCount === 0 || draftUpdate.matchedCount === 0) {
        throw publishConflict();
      }

      return { version: version.toJSON(), draftRevision: revision + 1 };
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw publishConflict();
    throw err;
  }
}

const publishConflict = () =>
  new HttpError(
    409,
    'PUBLISH_CONFLICT',
    'Someone else published this form at the same time. Reload and try again.',
  );

export async function listVersions(formId: Types.ObjectId) {
  const versions = await FormVersionModel.find({ formId, status: 'published' })
    .sort({ versionNumber: -1 })
    .select('formId versionNumber publishedAt publishedBy')
    .populate('publishedBy', 'name email');
  return versions.map((v) => v.toJSON());
}

export async function getVersion(formId: Types.ObjectId, versionNumber: number) {
  await findForm(formId);
  const version = await FormVersionModel.findOne({ formId, status: 'published', versionNumber });
  if (version === null) throw versionNotFound();
  return version.toJSON();
}
