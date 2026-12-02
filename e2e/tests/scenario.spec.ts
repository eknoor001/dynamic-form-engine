import { expect, test } from '@playwright/test';
import {
  ADMIN,
  PDF,
  RUN,
  USER_PASSWORD,
  apiSession,
  archiveCreatedForms,
  createPublishedForm,
  getDefinition,
  publishVersion,
  registerUser,
  type Definition,
} from '../support/api';
import { signIn, treeAction, waitForSaved } from '../support/ui';

test.afterAll(async ({ baseURL }) => archiveCreatedForms(baseURL!));

/**
 * The scenario from the assignment, through the real UI:
 * a supplier starts a form, the admin changes it in the builder and
 * publishes, the supplier's draft moves to the new version without losing
 * data, and the submission stays frozen when the form changes again.
 */

const v1: Definition = {
  steps: [
    {
      id: 'stp_company',
      title: 'Company',
      sections: [
        {
          id: 'sec_company',
          title: 'About the company',
          fields: [
            {
              id: 'fld_company',
              name: 'company',
              label: 'Company name',
              type: 'text',
              required: true,
            },
            {
              id: 'fld_size',
              name: 'size',
              label: 'Company size',
              type: 'radio',
              required: true,
              options: [
                { id: 'opt_small', label: 'Small', value: 'small' },
                { id: 'opt_medium', label: 'Medium', value: 'medium' },
                { id: 'opt_large', label: 'Large', value: 'large' },
              ],
            },
            { id: 'fld_fax', name: 'fax', label: 'Fax number', type: 'text', required: false },
            { id: 'fld_staff', name: 'staff', label: 'Employees', type: 'text', required: false },
          ],
        },
      ],
    },
    {
      id: 'stp_docs',
      title: 'Documents',
      sections: [
        {
          id: 'sec_docs',
          title: '',
          fields: [
            {
              id: 'fld_certificate',
              name: 'certificate',
              label: 'Certificate of incorporation',
              type: 'file',
              required: true,
              file: { accept: ['application/pdf', 'image/png'], maxSizeMB: 2, maxFiles: 1 },
            },
            {
              id: 'fld_email',
              name: 'email',
              label: 'Contact email',
              type: 'email',
              required: true,
            },
          ],
        },
      ],
    },
  ],
};

test('a draft survives a new version, and the submission stays frozen', async ({
  browser,
  baseURL,
}) => {
  const title = `E2E supplier onboarding ${RUN}`;
  const adminApi = await apiSession(baseURL!, ADMIN.email, ADMIN.password);
  const formId = await createPublishedForm(adminApi, title, v1);
  const supplier = await registerUser(baseURL!, 'supplier');

  // --- 1. The supplier starts filling in version 1, then leaves. -------------
  const supplierContext = await browser.newContext();
  const page = await supplierContext.newPage();
  await signIn(page, supplier.email, USER_PASSWORD);
  await page.goto('/forms');
  const card = page.locator('.mantine-Card-root', { hasText: title });
  await card.getByRole('link', { name: /Start/ }).click();

  await expect(page.getByText('Version 1', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: /^Company name/ }).fill('Acme Ltd');
  await page.getByRole('radio', { name: 'Medium' }).check();
  await page.getByRole('textbox', { name: /^Fax number/ }).fill('0123 456');
  await page.getByRole('textbox', { name: /^Employees/ }).fill('42');
  await page.getByRole('button', { name: 'Next' }).click();

  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'certificate.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(page.getByRole('link', { name: 'certificate.pdf' })).toBeVisible();
  await waitForSaved(page);

  // --- 2. The admin changes the form in the builder and publishes v2. --------
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await signIn(adminPage, ADMIN.email, ADMIN.password);
  await adminPage.goto(`/admin/forms/${formId}`);

  // Rename a question.
  await adminPage.getByRole('button', { name: 'Edit question Company name' }).click();
  await adminPage.getByRole('textbox', { name: /^Question/ }).fill('Legal company name');
  // Remove a question.
  await treeAction(adminPage, 'Fax number', 'Delete question');
  // Change a question's type.
  await adminPage.getByRole('button', { name: 'Edit question Employees' }).click();
  await adminPage.getByRole('combobox', { name: 'Type' }).click();
  await adminPage.getByRole('option', { name: 'Number' }).click();
  // Remove the option the supplier chose.
  await adminPage.getByRole('button', { name: 'Edit question Company size' }).click();
  await adminPage.getByRole('button', { name: 'Remove option Medium' }).click();
  // Add a new required question.
  await adminPage.getByRole('button', { name: 'Add question' }).first().click();
  await adminPage.getByRole('menuitem', { name: 'Short text' }).click();
  await adminPage.getByRole('textbox', { name: /^Question/ }).fill('VAT number');
  await adminPage.getByRole('switch', { name: 'Required' }).check();
  await waitForSaved(adminPage);

  await adminPage.getByRole('button', { name: 'Publish v2' }).click();
  const dialog = adminPage.getByRole('dialog', { name: 'Publish version 2' });
  await expect(dialog.getByText('1 added')).toBeVisible();
  await expect(dialog.getByText('1 removed')).toBeVisible();
  await expect(dialog.getByText('3 changed')).toBeVisible();
  await dialog.getByRole('button', { name: 'Publish version 2' }).click();
  await expect(adminPage.getByText('Version 2 is live')).toBeVisible();

  // --- 3. The supplier comes back: the draft moved to v2 without losing data. --
  await page.goto(`/forms/${formId}`);
  await expect(page.getByText('Version 2', { exact: true })).toBeVisible();
  await expect(page.getByText('This form has changed since you last worked on it')).toBeVisible();
  await expect(page.getByText(/moved from version 1 to version 2/)).toBeVisible();

  // The supplier left on step 2, and comes back there. Step 1 needs attention.
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible();
  await expect(page.getByText('Needs attention')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();

  // Renamed question keeps its value; text "42" became the number 42.
  await expect(page.getByRole('textbox', { name: /^Legal company name/ })).toHaveValue('Acme Ltd');
  await expect(page.getByRole('textbox', { name: /^Employees/ })).toHaveValue('42');
  // The removed question is gone from the form.
  await expect(page.getByText('Fax number')).toHaveCount(0);
  // The removed option: the supplier is asked to fix it and sees their old answer.
  await expect(page.getByText(/no longer available/)).toBeVisible();
  await expect(page.getByText('Your previous answer:')).toBeVisible();
  // The new required question is announced and blocks progress.
  await expect(page.getByText(/New · required/)).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('This field is required').first()).toBeVisible();

  await page.getByRole('radio', { name: 'Small' }).check();
  await page.getByRole('textbox', { name: /^VAT number/ }).fill('GB123456789');
  // The error messages clear as the answers are fixed (as a user would see).
  await expect(page.getByText('This field is required')).toHaveCount(0);
  await expect(page.getByText(/^Fixed:/)).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  // The uploaded file is still attached.
  await expect(page.getByRole('link', { name: 'certificate.pdf' })).toBeVisible();
  await page.getByRole('textbox', { name: /^Contact email/ }).fill('ops@acme.test');
  // The stepper also has a "Review" step; the navigation button is the last match.
  await page.getByRole('button', { name: 'Review' }).last().click();
  await expect(page.getByRole('heading', { name: 'Review your answers' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(/\/submissions\/[0-9a-f]{24}$/);
  await expect(page.getByText(/on version 2/)).toBeVisible();
  const submissionUrl = page.url();

  // --- 4. The admin changes the form again (v3)... --------------------------
  const v2 = await getDefinition(adminApi, formId);
  const size = v2.steps[0]!.sections[0]!.fields.find((f) => f.id === 'fld_size')!;
  size.label = 'Organisation size';
  await publishVersion(adminApi, formId, v2);

  // ...but the submission still shows the version it was submitted with.
  await page.goto(submissionUrl);
  await expect(page.getByText('Company size')).toBeVisible();
  await expect(page.getByText('Organisation size')).toHaveCount(0);
  await expect(page.getByText('Legal company name')).toBeVisible();
  await expect(page.getByText('Acme Ltd')).toBeVisible();
  await expect(page.getByText('Small', { exact: true })).toBeVisible();

  // --- 5. Other users cannot see it; admins can. ----------------------------
  const other = await registerUser(baseURL!, 'other');
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await signIn(otherPage, other.email, USER_PASSWORD);
  await otherPage.goto(submissionUrl);
  await expect(otherPage.getByText('Submission not found').first()).toBeVisible();

  await adminPage.goto(`/admin/forms/${formId}`);
  await adminPage.getByRole('tab', { name: 'Submissions' }).click();
  await expect(adminPage.getByRole('link', { name: supplier.name })).toBeVisible();

  await Promise.all([
    supplierContext.close(),
    adminContext.close(),
    otherContext.close(),
    adminApi.dispose(),
  ]);
});
