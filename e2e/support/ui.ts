import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /^Email/ }).fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: /^Account menu for/ })).toBeVisible();
}

/** Wait until the form page reports that everything is saved. */
export async function waitForSaved(page: Page) {
  await expect(
    page.getByRole('status').filter({ hasText: /Saved|All changes saved/ }),
  ).toBeVisible();
}

/** Open the ⋯ menu of a tree item in the builder and pick an action. */
export async function treeAction(page: Page, itemLabel: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${itemLabel}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action }).click();
}
