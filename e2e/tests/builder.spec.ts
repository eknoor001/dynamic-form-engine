import { expect, test } from '@playwright/test';
import {
  ADMIN,
  RUN,
  USER_PASSWORD,
  apiSession,
  archiveCreatedForms,
  getDefinition,
  registerUser,
  trackForm,
} from '../support/api';
import { signIn, waitForSaved } from '../support/ui';

test.afterAll(async ({ baseURL }) => archiveCreatedForms(baseURL!));

test('an admin builds, previews and publishes a form; users then see it', async ({
  page,
  browser,
  baseURL,
}) => {
  const title = `E2E builder ${RUN}`;
  await signIn(page, ADMIN.email, ADMIN.password);

  // Create the form.
  await page.goto('/admin');
  await page.getByRole('button', { name: 'New form' }).click();
  await page.getByRole('textbox', { name: /^Title/ }).fill(title);
  await page.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page).toHaveURL(/\/admin\/forms\/[0-9a-f]{24}$/);
  const formId = page.url().split('/').pop()!;
  trackForm(formId);

  // An empty form cannot be published; the problem is explained.
  await expect(page.getByText(/has no fields/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Publish v1' }).click();
  const blocked = page.getByRole('dialog', { name: 'Publish version 1' });
  await expect(blocked.getByText('Fix these first')).toBeVisible();
  await expect(blocked.getByRole('button', { name: 'Publish version 1' })).toBeDisabled();
  await blocked.getByRole('button', { name: 'Cancel' }).click();

  // Step 1: a required short-text question.
  await page.getByRole('button', { name: 'Add question' }).click();
  await page.getByRole('menuitem', { name: 'Short text' }).click();
  await page.getByRole('textbox', { name: /^Question/ }).fill('Attendee name');
  await page.getByRole('switch', { name: 'Required' }).check();

  // Step 2, titled "Preferences", with a long-text question.
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByRole('textbox', { name: /^Title/ }).fill('Preferences');
  await page.getByRole('button', { name: 'Add question' }).nth(1).click();
  await page.getByRole('menuitem', { name: 'Long text' }).click();
  await page.getByRole('textbox', { name: /^Question/ }).fill('Dietary needs');
  await expect(page.getByText(/thing needs? fixing/)).toHaveCount(0);

  // Reorder the steps with the keyboard: focus the handle, Space, ArrowUp, Space.
  const handle = page.getByRole('button', { name: 'Drag to reorder Preferences' });
  // dnd-kit measures positions on animation frames, so keys are pressed at a human pace.
  await handle.focus();
  for (const key of ['Space', 'ArrowUp', 'Space']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
  }

  // The new order is autosaved (the status may already read "saved" from before).
  const adminApi = await apiSession(baseURL!, ADMIN.email, ADMIN.password);
  await expect
    .poll(async () => (await getDefinition(adminApi, formId)).steps.map((s) => s.title))
    .toEqual(['Preferences', 'Step 1']);
  await waitForSaved(page);
  const saved = await getDefinition(adminApi, formId);
  expect(saved.steps[1]!.sections[0]!.fields[0]).toMatchObject({
    label: 'Attendee name',
    name: 'attendee_name',
    required: true,
  });
  await adminApi.dispose();

  // Preview shows the draft as users will see it.
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: `Preview: ${title}` });
  await expect(preview.getByRole('heading', { name: 'Preferences' })).toBeVisible();
  await expect(preview.getByRole('textbox', { name: 'Dietary needs' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Publish version 1.
  await page.getByRole('button', { name: 'Publish v1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish version 1' });
  await dialog.getByRole('button', { name: 'Publish version 1' }).click();
  await expect(page.getByText('Version 1 is live')).toBeVisible();
  await expect(page.getByText('Live · v1')).toBeVisible();
  await page.getByRole('tab', { name: /Versions/ }).click();
  await expect(page.getByRole('cell', { name: 'v1 Live' })).toBeVisible();

  // Users can now fill it in.
  const user = await registerUser(baseURL!, 'attendee');
  const userContext = await browser.newContext();
  const userPage = await userContext.newPage();
  await signIn(userPage, user.email, USER_PASSWORD);
  await userPage.goto('/forms');
  await expect(userPage.getByRole('heading', { name: title })).toBeVisible();
  await userContext.close();
});
