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

const definition: Definition = {
  steps: [
    {
      id: 'stp_1',
      title: 'Documents',
      sections: [
        {
          id: 'sec_1',
          title: '',
          fields: [
            {
              id: 'fld_doc',
              name: 'doc',
              label: 'Proof of address',
              type: 'file',
              required: true,
              file: { accept: ['application/pdf', 'image/png'], maxSizeMB: 1, maxFiles: 1 },
            },
          ],
        },
      ],
    },
  ],
};

async function openForm(page: Page, baseURL: string, title: string) {
  const user = await registerUser(baseURL, 'uploader');
  await signIn(page, user.email, USER_PASSWORD);
  await page.goto('/forms');
  await page
    .locator('.mantine-Card-root', { hasText: title })
    .getByRole('link', { name: /Start/ })
    .click();
  await expect(page.getByText('Proof of address')).toBeVisible();
}

test('only allowed file types and sizes can be uploaded', async ({ page, baseURL }) => {
  const title = `E2E uploads ${RUN}`;
  const admin = await apiSession(baseURL!, ADMIN.email, ADMIN.password);
  await createPublishedForm(admin, title, definition);
  await admin.dispose();
  await openForm(page, baseURL!, title);
  const input = page.locator('input[type=file]');

  // A text file renamed to .pdf is rejected by the server after checking its content.
  await input.setInputFiles({
    name: 'fake.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('just text'),
  });
  await expect(page.getByText('Allowed file types: PDF, PNG image')).toBeVisible();

  // Too large: rejected before uploading.
  await input.setInputFiles({
    name: 'huge.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.concat([PDF, Buffer.alloc(1.5 * 1024 * 1024)]),
  });
  await expect(page.getByText('"huge.pdf" is larger than 1 MB.')).toBeVisible();

  // A real PDF is accepted, can be downloaded, and removed again.
  await input.setInputFiles({ name: 'utility-bill.pdf', mimeType: 'application/pdf', buffer: PDF });
  const link = page.getByRole('link', { name: 'utility-bill.pdf' });
  await expect(link).toBeVisible();
  const download = await page.request.get(await link.getAttribute('href').then((h) => h!));
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toBe('application/pdf');

  // Only one file is allowed, so the add button is gone until it is removed.
  await expect(page.getByRole('button', { name: /Choose file|Add another file/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove utility-bill.pdf' }).click();
  await expect(link).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeVisible();
});

test('filling in a form works on a phone @mobile', async ({ page, baseURL }) => {
  const title = `E2E phone ${RUN}`;
  const admin = await apiSession(baseURL!, ADMIN.email, ADMIN.password);
  await createPublishedForm(admin, title, definition);
  await admin.dispose();
  await openForm(page, baseURL!, title);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bill.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(page.getByRole('link', { name: 'bill.pdf' })).toBeVisible();
  await page.getByRole('button', { name: 'Review' }).last().click();
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page).toHaveURL(/\/submissions\/[0-9a-f]{24}$/);
  await expect(page.getByText(/on version 1/)).toBeVisible();
});
