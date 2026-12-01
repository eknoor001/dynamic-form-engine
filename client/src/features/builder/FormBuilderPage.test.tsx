import type { FormSchema } from '@dfe/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockApi, type Routes } from '../../test/mock-api';
import { renderRoute } from '../../test/render';

afterEach(() => vi.unstubAllGlobals());

const admin = { id: 'a1', email: 'ada@example.com', name: 'Ada Admin', role: 'admin' };

const published: FormSchema = {
  steps: [
    {
      id: 'stp_1',
      title: 'Details',
      sections: [
        {
          id: 'sec_1',
          title: 'About you',
          fields: [
            { id: 'fld_name', name: 'name', label: 'Full name', type: 'text', required: true },
          ],
        },
      ],
    },
  ],
};

function detail(definition: FormSchema, latestVersionNumber = 1) {
  return {
    form: {
      id: 'f1',
      title: 'Event registration',
      description: '',
      latestVersionNumber,
      latestPublishedVersionId: latestVersionNumber ? 'v1' : null,
      archivedAt: null,
    },
    draft: {
      id: 'd1',
      formId: 'f1',
      status: 'draft',
      definition,
      revision: 4,
      basedOnVersionNumber: latestVersionNumber || null,
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasUnpublishedChanges: false,
    },
    versions: latestVersionNumber
      ? [
          {
            id: 'v1',
            versionNumber: 1,
            publishedAt: '2026-12-01T09:00:00.000Z',
            publishedBy: { id: 'a1', name: 'Ada Admin', email: 'ada@example.com' },
          },
        ]
      : [],
  };
}

function setup(routes: Routes = {}, definition: FormSchema = published) {
  const calls = mockApi({
    'GET /auth/me': { body: { user: admin } },
    'GET /admin/forms/f1': { body: detail(definition) },
    'GET /admin/forms/f1/versions/1': {
      body: { version: { id: 'v1', versionNumber: 1, definition: published } },
    },
    'PUT /admin/forms/f1/draft': ({ body }) => ({
      body: {
        draft: {
          ...detail(definition).draft,
          ...(body as object),
          revision: (body as { revision: number }).revision + 1,
        },
      },
    }),
    ...routes,
  });
  const utils = renderRoute('/admin/forms/f1');
  return { calls, user: userEvent.setup(), ...utils };
}

async function addQuestion(user: ReturnType<typeof userEvent.setup>, typeLabel: string) {
  await user.click(await screen.findByRole('button', { name: 'Add question' }));
  await user.click(await screen.findByRole('menuitem', { name: typeLabel }));
}

describe('form builder', () => {
  it('shows the structure and edits a question in the properties panel', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Edit question Full name' }));

    const label = screen.getByRole('textbox', { name: /^Question/ });
    expect(label).toHaveValue('Full name');
    expect(screen.getByText(/This question is live/)).toBeInTheDocument();

    await user.clear(label);
    await user.type(label, 'Your name');
    expect(screen.getByRole('button', { name: 'Edit question Your name' })).toBeInTheDocument();
  });

  it('autosaves the whole tree with the revision it was based on', async () => {
    const { user, calls } = setup();
    await addQuestion(user, 'Email');

    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true), {
      timeout: 3000,
    });
    const put = calls.find((c) => c.method === 'PUT')?.body as {
      definition: FormSchema;
      revision: number;
    };
    expect(put.revision).toBe(4);
    expect(put.definition.steps[0]?.sections[0]?.fields.map((f) => f.type)).toEqual([
      'text',
      'email',
    ]);
    expect(await screen.findByText('All changes saved')).toBeInTheDocument();
  });

  it('holds back saving and lists what blocks publishing', async () => {
    const { user, calls } = setup();
    await user.click(await screen.findByRole('button', { name: 'Edit question Full name' }));
    await user.clear(screen.getByRole('textbox', { name: /^Question/ }));

    expect(await screen.findByText('Not saved: fix the highlighted problem')).toBeInTheDocument();
    expect(screen.getAllByText('Write the question').length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 1200));
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('publishes after showing what changes for users', async () => {
    const { user, calls } = setup({
      'POST /admin/forms/f1/publish': {
        status: 201,
        body: { version: { id: 'v2', versionNumber: 2, definition: published }, draftRevision: 6 },
      },
    });
    await addQuestion(user, 'Number');
    await user.click(await screen.findByRole('button', { name: 'Publish v2' }));

    const dialog = await screen.findByRole('dialog', { name: 'Publish version 2' });
    expect(within(dialog).getByText('1 added')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Users with a draft are moved to version 2/),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Publish version 2' }));
    expect(await screen.findByText('Version 2 is live')).toBeInTheDocument();
    const publish = calls.find((c) => c.path === '/admin/forms/f1/publish');
    expect(publish?.body).toEqual({ revision: 5 });
  });

  it('warns when another admin saved in between', async () => {
    const { user } = setup({
      'PUT /admin/forms/f1/draft': apiError(409, 'REVISION_CONFLICT', 'Changed elsewhere'),
    });
    await addQuestion(user, 'Date');
    expect(
      await screen.findByText('Someone else changed this form', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Publish/ })).toBeDisabled();
  });

  it('undoes and redoes edits', async () => {
    const { user } = setup();
    await addQuestion(user, 'Checkbox');
    expect(
      screen.getByRole('button', { name: /Edit question New checkbox question/ }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      screen.queryByRole('button', { name: /Edit question New checkbox question/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(
      screen.getByRole('button', { name: /Edit question New checkbox question/ }),
    ).toBeInTheDocument();
  });
});

describe('form templates list', () => {
  it('creates a form and opens it in the builder', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: admin } },
      'GET /admin/forms': { body: { forms: [] } },
      'POST /admin/forms': { status: 201, body: { form: { id: 'f1' }, draft: {} } },
      'GET /admin/forms/f1': {
        body: detail(
          { steps: [{ id: 's', title: 'Step 1', sections: [{ id: 'c', title: '', fields: [] }] }] },
          0,
        ),
      },
    });
    const { router } = renderRoute('/admin');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'New form' }));
    await user.type(await screen.findByRole('textbox', { name: /Title/ }), 'Event registration');
    await user.click(screen.getByRole('button', { name: 'Create and edit' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/forms/f1'));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'Event registration',
      description: '',
    });
    expect(await screen.findByText('Not published')).toBeInTheDocument();
  });
});
