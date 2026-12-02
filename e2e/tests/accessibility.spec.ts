import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN,
  PDF,
  RUN,
  USER_PASSWORD,
  apiSession,
  archiveCreatedForms,
  createPublishedForm,
  registerUser,
  type Definition,
} from '../support/api';
import { signIn } from '../support/ui';

test.afterAll(async ({ baseURL }) => archiveCreatedForms(baseURL!));

/** Fail on serious or critical WCAG 2.1 A/AA problems, listing them readably. */
async function expectAccessible(page: Page, name: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const problems = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes
          .slice(0, 3)
          .map((n) => `${n.target.join(' ')} ${n.html.slice(0, 160)}`)
          .join('\n    ')}`,
    );
  expect(problems, `${name}:\n${problems.join('\n')}`).toEqual([]);
}

const definition: Definition = {
  steps: [
    {
      id: 'stp_1',
      title: 'About you',
      sections: [
        {
          id: 'sec_1',
          title: 'Details',
          fields: [
            { id: 'fld_name', name: 'name', label: 'Full name', type: 'text', required: true },
            { id: 'fld_age', name: 'age', label: 'Age', type: 'number', required: false },
            {
              id: 'fld_size',
              name: 'size',
              label: 'Team size',
              type: 'radio',
              required: false,
              options: [
                { id: 'opt_s', label: 'Small', value: 's' },
                { id: 'opt_l', label: 'Large', value: 'l' },
              ],
            },
            {
              id: 'fld_kind',
              name: 'kind',
              label: 'Kind',
              type: 'select',
              required: false,
              options: [{ id: 'opt_a', label: 'A', value: 'a' }],
            },
            { id: 'fld_ok', name: 'ok', label: 'I agree', type: 'checkbox', required: true },
            {
              id: 'fld_file',
              name: 'file',
              label: 'Document',
              type: 'file',
              required: false,
              file: { accept: ['application/pdf'], maxSizeMB: 1, maxFiles: 1 },
            },
          ],
        },
      ],
    },
  ],
};

// The app follows the system colour scheme, so both schemes are checked.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    test('signed-out pages are accessible', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
      await expectAccessible(page, 'login');
      await page.goto('/register');
      await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
      await expectAccessible(page, 'register');
    });

    test('user pages are accessible', async ({ page, baseURL }) => {
      const admin = await apiSession(baseURL!, ADMIN.email, ADMIN.password);
      const formId = await createPublishedForm(admin, `E2E a11y ${scheme} ${RUN}`, definition);
      await admin.dispose();
      const user = await registerUser(baseURL!, `a11y-${scheme}`);
      await signIn(page, user.email, USER_PASSWORD);

      await page.goto('/forms');
      await expect(page.getByRole('heading', { name: 'Forms' })).toBeVisible();
      await expectAccessible(page, 'forms list');

      await page.goto(`/forms/${formId}`);
      await expect(page.getByRole('textbox', { name: /^Full name/ })).toBeVisible();
      await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'doc.pdf', mimeType: 'application/pdf', buffer: PDF });
      await expect(page.getByRole('link', { name: 'doc.pdf' })).toBeVisible();
      // Required questions are unanswered, so moving on shows validation errors.
      await page.getByRole('button', { name: 'Review' }).last().click();
      await expect(page.getByText('This field is required').first()).toBeVisible();
      await expectAccessible(page, 'form with errors');

      await page.goto('/submissions');
      await expect(page.getByRole('heading', { name: 'My submissions' })).toBeVisible();
      await expectAccessible(page, 'my submissions');
    });

    test('admin pages are accessible', async ({ page, baseURL }) => {
      const admin = await apiSession(baseURL!, ADMIN.email, ADMIN.password);
      const formId = await createPublishedForm(
        admin,
        `E2E a11y admin ${scheme} ${RUN}`,
        definition,
      );
      await admin.dispose();
      await signIn(page, ADMIN.email, ADMIN.password);

      await page.goto('/admin');
      await expect(page.getByRole('heading', { name: 'Form templates' })).toBeVisible();
      await expectAccessible(page, 'form templates');

      await page.goto(`/admin/forms/${formId}`);
      await page.getByRole('button', { name: 'Edit question Team size' }).click();
      await expect(page.getByRole('textbox', { name: /^Question/ })).toBeVisible();
      await expectAccessible(page, 'builder');
    });
  });
}
