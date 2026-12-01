import type { FieldDefinition } from '@dfe/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { DraftModel } from '../src/modules/drafts/draft.model.js';
import { FormModel } from '../src/modules/forms/form.model.js';
import { createForm } from '../src/modules/forms/forms.service.js';
import { SubmissionModel } from '../src/modules/submissions/submission.model.js';
import { useTestDatabase } from './helpers/db.js';
import { publishNewForm, publishVersion, stepsOf } from './helpers/forms.js';
import { createUserWithCookie } from './helpers/users.js';

useTestDatabase();

const app = createApp();

const as = (cookie: string) => ({
  get: (path: string) => request(app).get(`/api/v1${path}`).set('Cookie', cookie),
  put: (path: string, body: object) =>
    request(app).put(`/api/v1${path}`).set('Cookie', cookie).send(body),
  post: (path: string, body: object = {}) =>
    request(app).post(`/api/v1${path}`).set('Cookie', cookie).send(body),
  delete: (path: string) => request(app).delete(`/api/v1${path}`).set('Cookie', cookie),
});

// --- The form used for the assignment scenario -------------------------------

const company: FieldDefinition = {
  id: 'fld_company',
  name: 'company',
  label: 'Company name',
  type: 'text',
  required: true,
};
const size: FieldDefinition = {
  id: 'fld_size',
  name: 'size',
  label: 'Company size',
  type: 'select',
  required: true,
  options: [
    { id: 'opt_small', label: 'Small', value: 'small' },
    { id: 'opt_large', label: 'Large', value: 'large' },
  ],
};
const fax: FieldDefinition = {
  id: 'fld_fax',
  name: 'fax',
  label: 'Fax number',
  type: 'text',
  required: false,
};
const staff: FieldDefinition = {
  id: 'fld_staff',
  name: 'staff',
  label: 'Employees',
  type: 'text',
  required: false,
};
const email: FieldDefinition = {
  id: 'fld_email',
  name: 'email',
  label: 'Email',
  type: 'email',
  required: true,
};
const vat: FieldDefinition = {
  id: 'fld_vat',
  name: 'vat',
  label: 'VAT number',
  type: 'text',
  required: true,
};

const v1 = stepsOf([company, size, fax, staff], [email]);
// v2: company renamed and moved to step 2; "Large" removed; fax removed;
// staff becomes a number; a new required VAT field.
const v2 = stepsOf(
  [{ ...size, options: [size.options![0]!] }, { ...staff, type: 'number' }, vat],
  [{ ...company, name: 'legal_name', label: 'Legal company name' }, email],
);
// v3: fax comes back.
const v3 = stepsOf(v2.steps[0]!.sections[0]!.fields, [...v2.steps[1]!.sections[0]!.fields, fax]);

let admin: Awaited<ReturnType<typeof createUserWithCookie>>;
let supplier: Awaited<ReturnType<typeof createUserWithCookie>>;

beforeEach(async () => {
  admin = await createUserWithCookie('admin');
  supplier = await createUserWithCookie('user');
});

const adminId = () => admin.user.id as string;

async function openDraft(formId: string, cookie = supplier.cookie) {
  const res = await as(cookie).get(`/forms/${formId}/draft`);
  expect(res.status).toBe(200);
  return res.body as {
    form: { title: string };
    draft: {
      versionId: string;
      versionNumber: number;
      revision: number;
      answers: Record<string, unknown>;
      notices: unknown[];
    };
    version: { id: string; versionNumber: number; definition: unknown };
    migration: null | { fromVersion: number; toVersion: number; summary: Record<string, string[]> };
  };
}

async function save(formId: string, answers: object, cookie = supplier.cookie) {
  const { draft } = await openDraft(formId, cookie);
  const res = await as(cookie).put(`/forms/${formId}/draft`, {
    answers,
    versionId: draft.versionId,
    revision: draft.revision,
  });
  expect(res.status).toBe(200);
  return res.body.draft;
}

describe('the assignment scenario, end to end', () => {
  it('migrates a draft across versions without losing data, then keeps the submission frozen', async () => {
    const formId = await publishNewForm(adminId(), v1, 'Supplier onboarding');

    // The supplier fills in part of v1 and leaves.
    await save(formId, {
      fld_company: 'Acme Ltd',
      fld_size: 'opt_large',
      fld_fax: '0123 456',
      fld_staff: '42',
      fld_email: 'ops@acme.test',
    });

    // The admin publishes v2.
    await publishVersion(adminId(), formId, v2);

    // The supplier comes back: the draft moves to v2.
    const opened = await openDraft(formId);
    expect(opened.draft.versionNumber).toBe(2);
    expect(opened.migration).toMatchObject({ fromVersion: 1, toVersion: 2 });
    expect(opened.form.title).toBe('Supplier onboarding');

    // A renamed (and moved) field keeps its value; text → number is converted.
    expect(opened.draft.answers).toEqual({
      fld_company: 'Acme Ltd',
      fld_staff: 42,
      fld_email: 'ops@acme.test',
    });
    // The user is shown what's new and what to fix.
    expect(opened.draft.notices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'NEEDS_FIX',
          fieldId: 'fld_size',
          previousDisplay: 'Large',
        }),
        { kind: 'NEW_FIELD', fieldId: 'fld_vat', required: true },
      ]),
    );
    // A removed field's value is hidden from the user, but not destroyed.
    expect(opened.draft).not.toHaveProperty('retiredAnswers');
    const stored = await DraftModel.findOne({ formId }).lean();
    expect(stored?.retiredAnswers).toMatchObject({ fld_fax: { value: '0123 456' } });

    // The new required field and the broken choice block submitting.
    const blocked = await as(supplier.cookie).post(`/forms/${formId}/submit`, {
      versionId: opened.draft.versionId,
      revision: opened.draft.revision,
    });
    expect(blocked.status).toBe(422);
    expect(Object.keys(blocked.body.error.details.errors).sort()).toEqual(['fld_size', 'fld_vat']);

    // v3 brings the fax field back: its old value is restored.
    await publishVersion(adminId(), formId, v3);
    const reopened = await openDraft(formId);
    expect(reopened.draft.answers.fld_fax).toBe('0123 456');
    expect(reopened.draft.notices).toContainEqual({ kind: 'RESTORED', fieldId: 'fld_fax' });

    // The supplier fixes everything; resolved notices disappear.
    const fixed = await save(formId, {
      ...reopened.draft.answers,
      fld_size: 'opt_small',
      fld_vat: 'GB123456789',
    });
    expect(fixed.notices).toEqual([{ kind: 'RESTORED', fieldId: 'fld_fax' }]);

    const submitted = await as(supplier.cookie).post(`/forms/${formId}/submit`, {
      versionId: fixed.versionId,
      revision: fixed.revision,
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.submission.versionNumber).toBe(3);
    expect(await DraftModel.countDocuments({ formId })).toBe(0);

    // Later the admin relabels a field and removes an option in v4...
    await publishVersion(
      adminId(),
      formId,
      stepsOf(
        [
          {
            ...size,
            label: 'Organisation size',
            options: [{ id: 'opt_mid', label: 'Medium', value: 'mid' }],
          },
          vat,
        ],
        [{ ...company, name: 'legal_name', label: 'Registered name' }, email],
      ),
    );

    // ...but the submission still shows the version it was submitted with.
    const view = await as(supplier.cookie).get(`/submissions/${submitted.body.submission.id}`);
    expect(view.status).toBe(200);
    expect(view.body.submission.versionNumber).toBe(3);
    expect(view.body.version.versionNumber).toBe(3);
    const fields = view.body.version.definition.steps.flatMap(
      (s: { sections: { fields: FieldDefinition[] }[] }) => s.sections.flatMap((c) => c.fields),
    ) as FieldDefinition[];
    expect(fields.find((f) => f.id === 'fld_company')?.label).toBe('Legal company name');
    expect(fields.find((f) => f.id === 'fld_size')?.options?.map((o) => o.label)).toEqual([
      'Small',
    ]);
    expect(view.body.submission.answers).toEqual({
      fld_company: 'Acme Ltd',
      fld_size: 'opt_small',
      fld_staff: 42,
      fld_vat: 'GB123456789',
      fld_email: 'ops@acme.test',
      fld_fax: '0123 456',
    });
  });
});

describe('browsing forms', () => {
  it("lists only published, active forms, with the user's progress", async () => {
    const published = await publishNewForm(adminId(), stepsOf([company]), 'Published');
    await createForm({ title: 'Never published' }, adminId());
    const archived = await publishNewForm(adminId(), stepsOf([company]), 'Archived');
    await FormModel.updateOne({ _id: archived }, { archivedAt: new Date() });

    await save(published, { fld_company: 'x' });
    await publishVersion(adminId(), published, stepsOf([{ ...company, label: 'Changed' }]));

    const res = await as(supplier.cookie).get('/forms');
    expect(res.status).toBe(200);
    expect(res.body.forms).toHaveLength(1);
    expect(res.body.forms[0]).toMatchObject({
      title: 'Published',
      latestVersionNumber: 2,
      draft: { versionNumber: 1, formChangedSince: true },
      submissions: { count: 0, lastSubmittedAt: null },
    });

    expect((await as(supplier.cookie).get(`/forms/${archived}`)).status).toBe(404);
    expect((await as(supplier.cookie).get(`/forms/${archived}/draft`)).status).toBe(404);
  });

  it('serves the latest published version of a form', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    const res = await as(supplier.cookie).get(`/forms/${formId}`);
    expect(res.body.version).toMatchObject({ versionNumber: 1, definition: stepsOf([company]) });
  });

  it('requires signing in', async () => {
    expect((await request(app).get('/api/v1/forms')).status).toBe(401);
  });
});

describe('autosave', () => {
  it('drops unknown keys and rejects values of the wrong shape', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company, size]));
    const saved = await save(formId, { fld_company: 'half-typed', fld_unknown: 'x' });
    expect(saved.answers).toEqual({ fld_company: 'half-typed' });

    const { draft } = await openDraft(formId);
    const bad = await as(supplier.cookie).put(`/forms/${formId}/draft`, {
      answers: { fld_company: 42, fld_size: ['opt_small'] },
      versionId: draft.versionId,
      revision: draft.revision,
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'answers.fld_company',
      'answers.fld_size',
    ]);
  });

  it('refuses a save from another window (old revision)', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    const { draft } = await openDraft(formId);
    const body = {
      answers: { fld_company: 'a' },
      versionId: draft.versionId,
      revision: draft.revision,
    };
    expect((await as(supplier.cookie).put(`/forms/${formId}/draft`, body)).status).toBe(200);
    const stale = await as(supplier.cookie).put(`/forms/${formId}/draft`, body);
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('REVISION_CONFLICT');
  });

  it('tells the client to reload when a new version was published', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    const { draft } = await openDraft(formId);
    await publishVersion(adminId(), formId, stepsOf([company, vat]));

    const res = await as(supplier.cookie).put(`/forms/${formId}/draft`, {
      answers: { fld_company: 'a' },
      versionId: draft.versionId,
      revision: draft.revision,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FORM_UPDATED');
  });

  it('remembers the current step when it exists', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company], [email]));
    const { draft } = await openDraft(formId);
    const res = await as(supplier.cookie).put(`/forms/${formId}/draft`, {
      answers: {},
      currentStepId: 'stp_2',
      versionId: draft.versionId,
      revision: draft.revision,
    });
    expect(res.body.draft.currentStepId).toBe('stp_2');
  });

  it('starts over when the draft is deleted', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    await save(formId, { fld_company: 'x' });
    expect((await as(supplier.cookie).delete(`/forms/${formId}/draft`)).status).toBe(204);
    expect((await openDraft(formId)).draft.answers).toEqual({});
  });
});

describe('submitting', () => {
  it('validates fully on submit (e.g. email format)', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([email]));
    const draft = await save(formId, { fld_email: 'not-an-email' });
    const res = await as(supplier.cookie).post(`/forms/${formId}/submit`, {
      versionId: draft.versionId,
      revision: draft.revision,
    });
    expect(res.status).toBe(422);
    expect(res.body.error.details.errors).toEqual({ fld_email: 'Enter a valid email address' });
    expect(await SubmissionModel.countDocuments()).toBe(0);
  });

  it('refuses to submit a draft for an outdated version', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    const draft = await save(formId, { fld_company: 'x' });
    await publishVersion(adminId(), formId, stepsOf([{ ...company, label: 'New label' }]));
    const res = await as(supplier.cookie).post(`/forms/${formId}/submit`, {
      versionId: draft.versionId,
      revision: draft.revision,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FORM_UPDATED');
  });

  it('allows submitting the same form again later', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    for (const name of ['First', 'Second']) {
      const draft = await save(formId, { fld_company: name });
      const res = await as(supplier.cookie).post(`/forms/${formId}/submit`, {
        versionId: draft.versionId,
        revision: draft.revision,
      });
      expect(res.status).toBe(201);
    }
    const list = (await as(supplier.cookie).get('/submissions')).body.submissions;
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ formTitle: 'Test form', versionNumber: 1 });
  });
});

describe('who can see submissions', () => {
  async function submitAs(cookie: string, formId: string) {
    const draft = await save(formId, { fld_company: 'Mine' }, cookie);
    const res = await as(cookie).post(`/forms/${formId}/submit`, {
      versionId: draft.versionId,
      revision: draft.revision,
    });
    return res.body.submission.id as string;
  }

  it('users see only their own; admins see all', async () => {
    const formId = await publishNewForm(adminId(), stepsOf([company]));
    const other = await createUserWithCookie('user');
    const mine = await submitAs(supplier.cookie, formId);
    await submitAs(other.cookie, formId);

    expect((await as(supplier.cookie).get('/submissions')).body.submissions).toHaveLength(1);
    const peek = await as(other.cookie).get(`/submissions/${mine}`);
    expect(peek.status).toBe(404);

    const asAdmin = await as(admin.cookie).get(`/submissions/${mine}`);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.submission.submittedBy.email).toBe(supplier.user.email);

    const all = await as(admin.cookie).get(`/admin/forms/${formId}/submissions`);
    expect(all.body.submissions).toHaveLength(2);
    expect((await as(supplier.cookie).get(`/admin/forms/${formId}/submissions`)).status).toBe(403);
  });
});
