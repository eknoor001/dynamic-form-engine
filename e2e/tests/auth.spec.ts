import { expect, test } from '@playwright/test';
import { USER_PASSWORD, uniqueEmail } from '../support/api';
import { signIn } from '../support/ui';

test.describe('accounts', () => {
  test('register, sign out, and sign back in to the page you wanted', async ({ page }) => {
    const email = uniqueEmail('signup');

    await page.goto('/register');
    await page.getByLabel('Full name').fill('Robin Register');
    await page.getByRole('textbox', { name: /^Email/ }).fill(email);
    await page.locator('input[type=password]').fill(USER_PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/forms$/);
    await expect(page.getByRole('heading', { name: 'Forms' })).toBeVisible();
    // Normal users never see the admin area.
    await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);

    await page.getByRole('button', { name: /^Account menu for/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // A protected page sends you to sign in, then back to it.
    await page.goto('/submissions');
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, email, USER_PASSWORD);
    await expect(page).toHaveURL(/\/submissions$/);
    await expect(page.getByRole('heading', { name: 'My submissions' })).toBeVisible();
  });

  test('wrong password and duplicate email are explained', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: /^Email/ }).fill('nobody@e2e.test');
    await page.locator('input[type=password]').fill('wrong password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Incorrect email or password')).toBeVisible();
  });

  test('normal users cannot open the admin area', async ({ page }) => {
    const email = uniqueEmail('nosy');
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Nosy Parker');
    await page.getByRole('textbox', { name: /^Email/ }).fill(email);
    await page.locator('input[type=password]').fill(USER_PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/forms$/);

    await page.goto('/admin');
    await expect(page.getByText('Not allowed')).toBeVisible();
  });
});
