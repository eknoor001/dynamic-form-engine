import type { FormSchema } from '@dfe/shared';
import { Types } from 'mongoose';
import { FormVersionModel } from '../../src/modules/forms/form-version.model.js';
import { createForm, publishDraft, saveDraft } from '../../src/modules/forms/forms.service.js';

/** Create a form and publish `definition` as version 1. Returns the form id. */
export async function publishNewForm(
  adminId: string,
  definition: FormSchema,
  title = 'Test form',
): Promise<string> {
  const { form } = await createForm({ title }, adminId);
  const formId = String((form as unknown as { id: string }).id);
  await publishVersion(adminId, formId, definition);
  return formId;
}

/** Save `definition` into the form's draft and publish it as the next version. */
export async function publishVersion(
  adminId: string,
  formId: string,
  definition: FormSchema,
): Promise<void> {
  const id = new Types.ObjectId(formId);
  const draft = await FormVersionModel.findOne({ formId: id, status: 'draft' });
  const saved = await saveDraft(id, { definition, revision: draft?.revision ?? 0 }, adminId);
  await publishDraft(id, (saved as unknown as { revision: number }).revision, adminId);
}

/** One step per argument, each with a single section. */
export function stepsOf(
  ...steps: FormSchema['steps'][number]['sections'][number]['fields'][]
): FormSchema {
  return {
    steps: steps.map((fields, i) => ({
      id: `stp_${i + 1}`,
      title: `Step ${i + 1}`,
      sections: [{ id: `sec_${i + 1}`, title: '', fields }],
    })),
  };
}
