import type { FormSchema } from '@dfe/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { SAMPLE_FORM_DEFINITION, ensureSampleForm } from '../src/db/sample-form.js';
import { FormVersionModel } from '../src/modules/forms/form-version.model.js';
import { FormModel } from '../src/modules/forms/form.model.js';
import { useTestDatabase } from './helpers/db.js';
import { createUserWithCookie } from './helpers/users.js';

useTestDatabase();

const app = createApp();
let adminCookie = '';

beforeEach(async () => {
  adminCookie = (await createUserWithCookie('admin')).cookie;
});

const as = (cookie: string) => ({
  get: (path: string) => request(app).get(`/api/v1${path}`).set('Cookie', cookie),
  post: (path: string, body: object = {}) =>
    request(app).post(`/api/v1${path}`).set('Cookie', cookie).send(body),
  put: (path: string, body: object) =>
    request(app).put(`/api/v1${path}`).set('Cookie', cookie).send(body),
  patch: (path: string, body: object) =>
    request(app).patch(`/api/v1${path}`).set('Cookie', cookie).send(body),
});
const admin = () => as(adminCookie);

function definitionWith(label: string): FormSchema {
  return {
    steps: [
      {
        id: 'stp_1',
        title: 'Step one',
        sections: [
          {
            id: 'sec_1',
            title: '',
            fields: [{ id: 'fld_name', name: 'name', label, type: 'text', required: true }],
          },
        ],
      },
    ],
  };
}

async function createForm(title = 'Vendor form') {
  const res = await admin().post('/admin/forms', { title });
  expect(res.status).toBe(201);
  return res.body.form.id as string;
}

async function saveAndPublish(formId: string, definition: FormSchema) {
  const draft = (await admin().get(`/admin/forms/${formId}/draft`)).body.draft;
  const saved = await admin().put(`/admin/forms/${formId}/draft`, {
    definition,
    revision: draft.revision,
  });
  expect(saved.status).toBe(200);
  return admin().post(`/admin/forms/${formId}/publish`, { revision: saved.body.draft.revision });
}

describe('access', () => {
  it('requires an admin', async () => {
    expect((await request(app).get('/api/v1/admin/forms')).status).toBe(401);
    const { cookie } = await createUserWithCookie('user');
    const res = await as(cookie).get('/admin/forms');
    expect(res.status).toBe(403);
    expect((await as(cookie).post('/admin/forms', { title: 'x' })).status).toBe(403);
  });

  it('answers 404 for malformed and unknown form ids', async () => {
    for (const id of ['not-an-id', '64b7f0000000000000000000']) {
      const res = await admin().get(`/admin/forms/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('FORM_NOT_FOUND');
    }
  });
});

describe('creating and listing forms', () => {
  it('creates a form with an empty draft and no published version', async () => {
    const res = await admin().post('/admin/forms', {
      title: '  Vendor form ',
      description: 'For vendors',
    });

    expect(res.status).toBe(201);
    expect(res.body.form).toMatchObject({
      title: 'Vendor form',
      description: 'For vendors',
      latestVersionNumber: 0,
      latestPublishedVersionId: null,
    });
    expect(res.body.draft).toMatchObject({
      status: 'draft',
      revision: 0,
      hasUnpublishedChanges: true,
    });
    expect(res.body.draft.definition.steps).toHaveLength(1);
  });

  it('validates the title', async () => {
    const res = await admin().post('/admin/forms', { title: ' ' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('title');
  });

  it('lists forms, hiding archived ones unless asked', async () => {
    const a = await createForm('A');
    await createForm('B');
    await admin().post(`/admin/forms/${a}/archive`);

    const active = (await admin().get('/admin/forms')).body.forms;
    expect(active.map((f: { title: string }) => f.title)).toEqual(['B']);

    const all = (await admin().get('/admin/forms?includeArchived=true')).body.forms;
    expect(all).toHaveLength(2);
    expect(all[0]).toHaveProperty('hasUnpublishedChanges', true);
  });

  it('renames a form and edits its description', async () => {
    const id = await createForm();
    const res = await admin().patch(`/admin/forms/${id}`, { title: 'Renamed' });
    expect(res.status).toBe(200);
    expect(res.body.form.title).toBe('Renamed');
    expect((await admin().patch(`/admin/forms/${id}`, {})).status).toBe(400);
  });
});

describe('editing the draft', () => {
  it('saves the whole tree and bumps the revision', async () => {
    const id = await createForm();
    const res = await admin().put(`/admin/forms/${id}/draft`, {
      definition: definitionWith('Name'),
      revision: 0,
    });

    expect(res.status).toBe(200);
    expect(res.body.draft.revision).toBe(1);
    expect(res.body.draft.definition).toEqual(definitionWith('Name'));
  });

  it('allows incomplete drafts (e.g. an empty section)', async () => {
    const id = await createForm();
    const incomplete = {
      steps: [{ id: 'stp_1', title: 'S', sections: [{ id: 'sec_1', title: '', fields: [] }] }],
    };
    const res = await admin().put(`/admin/forms/${id}/draft`, {
      definition: incomplete,
      revision: 0,
    });
    expect(res.status).toBe(200);
  });

  it('rejects malformed definitions with field paths', async () => {
    const id = await createForm();
    const bad = definitionWith('Name');
    (bad.steps[0]!.sections[0]!.fields[0] as { name: string }).name = '1 bad name';
    const res = await admin().put(`/admin/forms/${id}/draft`, { definition: bad, revision: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('steps.0.sections.0.fields.0.name');
  });

  it('refuses a save based on an old revision (two admins editing)', async () => {
    const id = await createForm();
    await admin().put(`/admin/forms/${id}/draft`, {
      definition: definitionWith('First'),
      revision: 0,
    });
    const stale = await admin().put(`/admin/forms/${id}/draft`, {
      definition: definitionWith('Second'),
      revision: 0,
    });

    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({
      code: 'REVISION_CONFLICT',
      details: { currentRevision: 1 },
    });
    const draft = (await admin().get(`/admin/forms/${id}/draft`)).body.draft;
    expect(draft.definition.steps[0].sections[0].fields[0].label).toBe('First');
  });
});

describe('publishing', () => {
  it('publishes version 1 and points the form at it', async () => {
    const id = await createForm();
    const res = await saveAndPublish(id, definitionWith('Name'));

    expect(res.status).toBe(201);
    expect(res.body.version).toMatchObject({
      status: 'published',
      versionNumber: 1,
      definition: definitionWith('Name'),
    });
    expect(res.body.draftRevision).toBe(2);

    const detail = (await admin().get(`/admin/forms/${id}`)).body;
    expect(detail.form.latestVersionNumber).toBe(1);
    expect(detail.form.latestPublishedVersionId).toBe(res.body.version.id);
    expect(detail.draft.hasUnpublishedChanges).toBe(false);
    expect(detail.draft.basedOnVersionNumber).toBe(1);
  });

  it('refuses to publish an incomplete form, listing the problems', async () => {
    const id = await createForm();
    const draft = (await admin().get(`/admin/forms/${id}/draft`)).body.draft;
    const res = await admin().post(`/admin/forms/${id}/publish`, { revision: draft.revision });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('NOT_PUBLISHABLE');
    expect(res.body.error.details).toContainEqual(
      expect.objectContaining({ code: 'EMPTY_SECTION', path: 'steps.0.sections.0' }),
    );
    expect(await FormVersionModel.countDocuments({ status: 'published' })).toBe(0);
  });

  it('refuses to publish when nothing changed', async () => {
    const id = await createForm();
    await saveAndPublish(id, definitionWith('Name'));
    const draft = (await admin().get(`/admin/forms/${id}/draft`)).body.draft;
    const res = await admin().post(`/admin/forms/${id}/publish`, { revision: draft.revision });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOTHING_TO_PUBLISH');
  });

  it('refuses to publish an archived form or a stale revision', async () => {
    const id = await createForm();
    await admin().put(`/admin/forms/${id}/draft`, {
      definition: definitionWith('Name'),
      revision: 0,
    });

    expect(
      (await admin().post(`/admin/forms/${id}/publish`, { revision: 0 })).body.error.code,
    ).toBe('REVISION_CONFLICT');
    await admin().post(`/admin/forms/${id}/archive`);
    expect(
      (await admin().post(`/admin/forms/${id}/publish`, { revision: 1 })).body.error.code,
    ).toBe('FORM_ARCHIVED');
  });

  it('keeps earlier versions exactly as they were', async () => {
    const id = await createForm();
    const v1 = (await saveAndPublish(id, definitionWith('Company name'))).body.version;
    const v2 = (await saveAndPublish(id, definitionWith('Legal company name'))).body.version;

    expect(v2.versionNumber).toBe(2);
    const stored1 = (await admin().get(`/admin/forms/${id}/versions/1`)).body.version;
    expect(stored1.id).toBe(v1.id);
    expect(stored1.definition).toEqual(definitionWith('Company name'));

    const list = (await admin().get(`/admin/forms/${id}/versions`)).body.versions;
    expect(list.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([2, 1]);
    expect(list[0].publishedBy).toMatchObject({ name: expect.any(String) });
    expect(list[0]).not.toHaveProperty('definition');
  });

  it('lets exactly one of two simultaneous publishes win', async () => {
    const id = await createForm();
    await admin().put(`/admin/forms/${id}/draft`, {
      definition: definitionWith('Name'),
      revision: 0,
    });

    const results = await Promise.all([
      admin().post(`/admin/forms/${id}/publish`, { revision: 1 }),
      admin().post(`/admin/forms/${id}/publish`, { revision: 1 }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await FormVersionModel.countDocuments({ status: 'published' })).toBe(1);
    expect((await FormModel.findById(id))?.latestVersionNumber).toBe(1);
  });

  it('404s for versions that do not exist', async () => {
    const id = await createForm();
    for (const n of ['1', '0', 'abc']) {
      const res = await admin().get(`/admin/forms/${id}/versions/${n}`);
      expect(res.status).toBe(404);
    }
  });
});

describe('discarding draft changes', () => {
  it('resets the draft to the latest published version', async () => {
    const id = await createForm();
    await saveAndPublish(id, definitionWith('Published label'));
    let draft = (await admin().get(`/admin/forms/${id}/draft`)).body.draft;
    draft = (
      await admin().put(`/admin/forms/${id}/draft`, {
        definition: definitionWith('Unpublished edit'),
        revision: draft.revision,
      })
    ).body.draft;
    expect(draft.hasUnpublishedChanges).toBe(true);

    const res = await admin().post(`/admin/forms/${id}/draft/discard`, {
      revision: draft.revision,
    });
    expect(res.status).toBe(200);
    expect(res.body.draft.definition).toEqual(definitionWith('Published label'));
    expect(res.body.draft.hasUnpublishedChanges).toBe(false);
  });

  it('cannot discard before the first publish', async () => {
    const id = await createForm();
    const res = await admin().post(`/admin/forms/${id}/draft/discard`, { revision: 0 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOTHING_PUBLISHED');
  });
});

describe('sample form', () => {
  it('is created and published once when there are no forms', async () => {
    await ensureSampleForm();
    await ensureSampleForm();

    const forms = await FormModel.find();
    expect(forms).toHaveLength(1);
    expect(forms[0]?.latestVersionNumber).toBe(1);
    const version = await FormVersionModel.findOne({ status: 'published' }).lean();
    expect(version?.definition).toEqual(SAMPLE_FORM_DEFINITION);
  });
});
