import type { FormSchema } from '@dfe/shared';
import { Types } from 'mongoose';
import { logger } from '../config/logger.js';
import { UserModel } from '../modules/auth/user.model.js';
import { FormModel } from '../modules/forms/form.model.js';
import { createForm, publishDraft, saveDraft } from '../modules/forms/forms.service.js';

/** A realistic demo form that uses every field type. Ids are fixed and readable. */
export const SAMPLE_FORM_DEFINITION: FormSchema = {
  steps: [
    {
      id: 'stp_company',
      title: 'Company details',
      description: 'Tell us about your business.',
      sections: [
        {
          id: 'sec_company_basics',
          title: 'Basics',
          fields: [
            {
              id: 'fld_company_name',
              name: 'company_name',
              label: 'Registered company name',
              type: 'text',
              required: true,
              validation: { maxLength: 150 },
            },
            {
              id: 'fld_registration_number',
              name: 'registration_number',
              label: 'Company registration number',
              type: 'text',
              required: true,
              validation: { minLength: 4, maxLength: 30 },
            },
            {
              id: 'fld_company_type',
              name: 'company_type',
              label: 'Type of company',
              type: 'select',
              required: true,
              options: [
                {
                  id: 'opt_private_limited',
                  label: 'Private limited company',
                  value: 'private_limited',
                },
                {
                  id: 'opt_public_limited',
                  label: 'Public limited company',
                  value: 'public_limited',
                },
                { id: 'opt_partnership', label: 'Partnership', value: 'partnership' },
                { id: 'opt_sole_trader', label: 'Sole trader', value: 'sole_trader' },
              ],
            },
            {
              id: 'fld_incorporation_date',
              name: 'incorporation_date',
              label: 'Date of incorporation',
              type: 'date',
              required: false,
            },
            {
              id: 'fld_employee_count',
              name: 'employee_count',
              label: 'Number of employees',
              type: 'number',
              required: false,
              validation: { min: 1, max: 1_000_000 },
            },
          ],
        },
      ],
    },
    {
      id: 'stp_contact',
      title: 'Contact',
      sections: [
        {
          id: 'sec_primary_contact',
          title: 'Primary contact',
          fields: [
            {
              id: 'fld_contact_name',
              name: 'contact_name',
              label: 'Full name',
              type: 'text',
              required: true,
            },
            {
              id: 'fld_contact_email',
              name: 'contact_email',
              label: 'Work email',
              type: 'email',
              required: true,
            },
            {
              id: 'fld_preferred_contact',
              name: 'preferred_contact',
              label: 'Preferred way to contact you',
              type: 'radio',
              required: false,
              options: [
                { id: 'opt_contact_email', label: 'Email', value: 'email' },
                { id: 'opt_contact_phone', label: 'Phone', value: 'phone' },
              ],
            },
            {
              id: 'fld_address',
              name: 'address',
              label: 'Business address',
              type: 'textarea',
              required: false,
              validation: { maxLength: 500 },
            },
          ],
        },
      ],
    },
    {
      id: 'stp_compliance',
      title: 'Compliance',
      description: 'Certifications and supporting documents.',
      sections: [
        {
          id: 'sec_certifications',
          title: 'Certifications',
          fields: [
            {
              id: 'fld_certifications',
              name: 'certifications',
              label: 'Certifications you hold',
              type: 'checkboxGroup',
              required: false,
              options: [
                { id: 'opt_iso_9001', label: 'ISO 9001 (quality)', value: 'iso_9001' },
                { id: 'opt_iso_14001', label: 'ISO 14001 (environment)', value: 'iso_14001' },
                {
                  id: 'opt_iso_27001',
                  label: 'ISO 27001 (information security)',
                  value: 'iso_27001',
                },
              ],
            },
          ],
        },
        {
          id: 'sec_documents',
          title: 'Documents',
          fields: [
            {
              id: 'fld_incorporation_certificate',
              name: 'incorporation_certificate',
              label: 'Certificate of incorporation',
              helpText: 'PDF or image, up to 5 MB.',
              type: 'file',
              required: true,
              file: {
                accept: ['application/pdf', 'image/png', 'image/jpeg'],
                maxSizeMB: 5,
                maxFiles: 1,
              },
            },
            {
              id: 'fld_accept_terms',
              name: 'accept_terms',
              label: 'I confirm the information provided is accurate',
              type: 'checkbox',
              required: true,
            },
          ],
        },
      ],
    },
  ],
};

/**
 * Create and publish the sample form (version 1) when the database has no
 * forms yet. Runs on startup with SEED_ON_START, after the seed accounts.
 */
export async function ensureSampleForm(): Promise<void> {
  if ((await FormModel.estimatedDocumentCount()) > 0) return;
  const admin = await UserModel.findOne({ role: 'admin' }).sort({ createdAt: 1 });
  if (admin === null) return;

  const adminId = admin.id as string;
  const { form } = await createForm(
    {
      title: 'Supplier onboarding',
      description: 'Information we need before we can work with a new supplier.',
    },
    adminId,
  );
  // toJSON() renames _id to id at runtime; its static type does not know that.
  const formId = new Types.ObjectId(String((form as unknown as { id: string }).id));
  await saveDraft(formId, { definition: SAMPLE_FORM_DEFINITION, revision: 0 }, adminId);
  await publishDraft(formId, 1, adminId);
  logger.info({ formId: String(formId) }, 'Created and published the sample form');
}
