import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockApi } from '../test/mock-api';
import { renderRoute } from '../test/render';

afterEach(() => vi.unstubAllGlobals());

const supplier = { id: 'u1', email: 'sam@example.com', name: 'Sam Supplier', role: 'user' };
const admin = { ...supplier, id: 'u2', name: 'Ada Admin', role: 'admin' };
const form = {
  id: 'f1',
  title: 'Supplier onboarding',
  description: 'Tell us about you',
  latestVersionNumber: 3,
  draft: { versionNumber: 2, updatedAt: '2026-12-01T10:00:00.000Z', formChangedSince: true },
  submissions: { count: 1, lastSubmittedAt: '2026-11-30T10:00:00.000Z' },
};

describe('signing in', () => {
  it('sends signed-out visitors to the login page', async () => {
    mockApi({
      'GET /auth/me': apiError(401, 'UNAUTHENTICATED'),
      'POST /auth/refresh': apiError(401, 'INVALID_SESSION'),
    });
    const { router } = renderRoute('/forms');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('signs in and returns to the page the user wanted', async () => {
    let signedIn = false;
    const calls = mockApi({
      'GET /auth/me': () =>
        signedIn ? { body: { user: supplier } } : apiError(401, 'UNAUTHENTICATED'),
      'POST /auth/refresh': apiError(401, 'INVALID_SESSION'),
      'POST /auth/login': () => {
        signedIn = true;
        return { body: { user: supplier } };
      },
      'GET /submissions': { body: { submissions: [] } },
    });
    const { router } = renderRoute('/submissions');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/Email/), 'sam@example.com');
    await user.type(screen.getByLabelText(/Password/), 'secret password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'My submissions' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions');
    expect(calls.find((c) => c.path === '/auth/login')?.body).toEqual({
      email: 'sam@example.com',
      password: 'secret password',
    });
  });

  it('shows the server message for wrong credentials', async () => {
    mockApi({
      'GET /auth/me': apiError(401, 'UNAUTHENTICATED'),
      'POST /auth/refresh': apiError(401, 'INVALID_SESSION'),
      'POST /auth/login': apiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password'),
    });
    renderRoute('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Email/), 'sam@example.com');
    await user.type(screen.getByLabelText(/Password/), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Incorrect email or password')).toBeInTheDocument();
  });

  it('shows field errors from registration', async () => {
    mockApi({
      'GET /auth/me': apiError(401, 'UNAUTHENTICATED'),
      'POST /auth/refresh': apiError(401, 'INVALID_SESSION'),
      'POST /auth/register': apiError(
        409,
        'EMAIL_TAKEN',
        'An account with this email already exists',
      ),
    });
    renderRoute('/register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Full name/), 'Sam');
    await user.type(screen.getByLabelText(/Email/), 'sam@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'long enough');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(
      await screen.findByText('An account with this email already exists'),
    ).toBeInTheDocument();
  });
});

describe('forms list', () => {
  it("shows each form with the user's progress", async () => {
    mockApi({
      'GET /auth/me': { body: { user: supplier } },
      'GET /forms': { body: { forms: [form] } },
    });
    renderRoute('/forms');

    expect(await screen.findByRole('heading', { name: 'Supplier onboarding' })).toBeInTheDocument();
    expect(screen.getByText('Draft · form updated')).toBeInTheDocument();
    expect(screen.getByText('Submitted once')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Continue/ })).toHaveAttribute('href', '/forms/f1');
  });

  it('only shows the admin area to admins', async () => {
    mockApi({
      'GET /auth/me': { body: { user: supplier } },
      'GET /forms': { body: { forms: [] } },
    });
    const { unmount } = renderRoute('/forms');
    expect(await screen.findByText('No forms yet')).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: /Admin/ })).toHaveLength(0);
    unmount();

    mockApi({ 'GET /auth/me': { body: { user: admin } }, 'GET /forms': { body: { forms: [] } } });
    renderRoute('/forms');
    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: /Admin/ }).length).toBeGreaterThan(0),
    );
  });

  it('blocks normal users from the admin page', async () => {
    mockApi({ 'GET /auth/me': { body: { user: supplier } } });
    renderRoute('/admin');
    expect(await screen.findByText('Not allowed')).toBeInTheDocument();
  });
});

describe('viewing a submission', () => {
  it("uses the labels of the submission's own version", async () => {
    mockApi({
      'GET /auth/me': { body: { user: supplier } },
      'GET /submissions/s1': {
        body: {
          submission: {
            id: 's1',
            formId: 'f1',
            versionNumber: 2,
            answers: { fld_size: 'opt_large', fld_name: 'Acme' },
            submittedAt: '2026-12-01T10:00:00.000Z',
            submittedBy: null,
          },
          form: { id: 'f1', title: 'Supplier onboarding', description: '' },
          version: {
            id: 'v2',
            formId: 'f1',
            versionNumber: 2,
            publishedAt: '2026-11-01T10:00:00.000Z',
            definition: {
              steps: [
                {
                  id: 'stp_1',
                  title: 'Company',
                  sections: [
                    {
                      id: 'sec_1',
                      title: '',
                      fields: [
                        {
                          id: 'fld_name',
                          name: 'name',
                          label: 'Legal name (v2 label)',
                          type: 'text',
                          required: true,
                        },
                        {
                          id: 'fld_size',
                          name: 'size',
                          label: 'Size',
                          type: 'radio',
                          required: false,
                          options: [
                            { id: 'opt_large', label: 'Large (v2 option)', value: 'large' },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    });
    renderRoute('/submissions/s1');

    expect(await screen.findByText('Legal name (v2 label)')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
    expect(screen.getByText('Large (v2 option)')).toBeInTheDocument();
    expect(screen.getByText(/on version 2/)).toBeInTheDocument();
  });
});
