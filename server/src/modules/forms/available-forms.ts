import type { FormSchema } from '@dfe/shared';
import type { ClientSession, Types } from 'mongoose';
import { HttpError } from '../../middleware/errors.js';
import { FormModel, type FormDocument } from './form.model.js';
import { FormVersionModel, type FormVersionDocument } from './form-version.model.js';

export const formNotAvailable = () => new HttpError(404, 'FORM_NOT_FOUND', 'Form not found');

export interface AvailableForm {
  form: FormDocument;
  version: FormVersionDocument;
  /** Always set for published versions. */
  versionNumber: number;
  definition: FormSchema;
}

/**
 * A form users can fill in: published at least once and not archived, with
 * its latest published version. Anything else is a 404 for users.
 */
export async function getAvailableForm(
  formId: Types.ObjectId,
  session?: ClientSession,
): Promise<AvailableForm> {
  const form = await FormModel.findOne({
    _id: formId,
    archivedAt: null,
    latestPublishedVersionId: { $ne: null },
  }).session(session ?? null);
  if (form === null) throw formNotAvailable();

  const version = await FormVersionModel.findById(form.latestPublishedVersionId).session(
    session ?? null,
  );
  if (version === null || version.versionNumber === null || version.versionNumber === undefined) {
    throw formNotAvailable();
  }
  return {
    form,
    version,
    versionNumber: version.versionNumber,
    definition: version.definition as FormSchema,
  };
}

/** The public shape of a published version: what a user fills in. */
export function versionJson(version: FormVersionDocument) {
  return {
    id: version.id as string,
    formId: String(version.formId),
    versionNumber: version.versionNumber,
    definition: version.definition as FormSchema,
    publishedAt: version.publishedAt,
  };
}
