import type { FieldDefinition } from '@dfe/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UploadModel } from '../src/modules/uploads/upload.model.js';
import { cleanupStaleUploads, sanitizeFileName } from '../src/modules/uploads/uploads.service.js';
import { useTestDatabase } from './helpers/db.js';
import { publishNewForm, stepsOf } from './helpers/forms.js';
import { createUserWithCookie } from './helpers/users.js';

useTestDatabase();

const app = createApp();

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const FAKE_PDF = Buffer.from('this is plain text, not a PDF');

const doc: FieldDefinition = {
  id: 'fld_doc',
  name: 'doc',
  label: 'Document',
  type: 'file',
  required: true,
  file: { accept: ['application/pdf', 'image/png'], maxSizeMB: 1, maxFiles: 2 },
};
const name: FieldDefinition = {
  id: 'fld_name',
  name: 'name',
  label: 'Name',
  type: 'text',
  required: false,
};

let admin: Awaited<ReturnType<typeof createUserWithCookie>>;
let supplier: Awaited<ReturnType<typeof createUserWithCookie>>;
let formId = '';

beforeEach(async () => {
  admin = await createUserWithCookie('admin');
  supplier = await createUserWithCookie('user');
  formId = await publishNewForm(admin.user.id as string, stepsOf([doc, name]));
});

function upload(cookie: string, file: Buffer, filename: string, fieldId = 'fld_doc') {
  return request(app)
    .post('/api/v1/uploads')
    .set('Cookie', cookie)
    .field('formId', formId)
    .field('fieldId', fieldId)
    .attach('file', file, filename);
}

describe('uploading', () => {
  it('accepts an allowed file type, detected from its content', async () => {
    const res = await upload(supplier.cookie, PNG, 'logo.png');
    expect(res.status).toBe(201);
    expect(res.body.file).toEqual({
      uploadId: expect.any(String),
      name: 'logo.png',
      size: PNG.length,
      mimeType: 'image/png',
    });
  });

  it('rejects a file whose content does not match an allowed type, whatever its name', async () => {
    const fake = await upload(supplier.cookie, FAKE_PDF, 'contract.pdf');
    expect(fake.status).toBe(415);
    expect(fake.body.error).toEqual({
      code: 'UNSUPPORTED_FILE_TYPE',
      message: 'Allowed file types: PDF, PNG image',
    });

    const jpeg = await upload(supplier.cookie, JPEG, 'photo.png');
    expect(jpeg.status).toBe(415);
    expect(await UploadModel.countDocuments()).toBe(0);
  });

  it('enforces the field size limit', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]);
    const res = await upload(supplier.cookie, big, 'big.png');
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('only accepts files for file questions of available forms', async () => {
    expect((await upload(supplier.cookie, PNG, 'a.png', 'fld_name')).body.error.code).toBe(
      'INVALID_FIELD',
    );
    const missing = await request(app)
      .post('/api/v1/uploads')
      .set('Cookie', supplier.cookie)
      .field('formId', formId)
      .field('fieldId', 'fld_doc');
    expect(missing.body.error.code).toBe('NO_FILE');
    expect((await request(app).post('/api/v1/uploads')).status).toBe(401);
  });

  it('limits how many files one account can upload in a short time', async () => {
    for (let i = 0; i < 60; i += 1) {
      expect((await upload(supplier.cookie, PNG, `f${i}.png`)).status).toBe(201);
    }
    const blocked = await upload(supplier.cookie, PNG, 'one-too-many.png');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_UPLOADS');
    // Another account is not affected.
    expect((await upload(admin.cookie, PNG, 'admin.png')).status).toBe(201);
  });

  it('keeps only the base name of the file', async () => {
    const res = await upload(supplier.cookie, PNG, '../../etc/evil.png');
    expect(res.status).toBe(201);
    expect(res.body.file.name).toBe('evil.png');
  });

  it('answers a malformed upload with 400, not a server error', async () => {
    const res = await upload(supplier.cookie, PNG, 'bad\u0007name.png');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_UPLOAD');
  });

  it('cleans file names', () => {
    expect(sanitizeFileName('C:\\Users\\me\\report.pdf')).toBe('report.pdf');
    expect(sanitizeFileName('in\u0000voice\u007f.pdf')).toBe('invoice.pdf');
    expect(sanitizeFileName('   ')).toBe('file');
    expect(sanitizeFileName(`${'a'.repeat(300)}.pdf`)).toHaveLength(255);
  });
});

describe('downloading and deleting', () => {
  it('lets the owner and admins download, nobody else', async () => {
    const { uploadId } = (await upload(supplier.cookie, PNG, 'logo.png')).body.file;

    const own = await request(app)
      .get(`/api/v1/uploads/${uploadId}`)
      .set('Cookie', supplier.cookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('image/png');
    expect(own.headers['content-disposition']).toMatch(/^attachment; filename="?logo\.png"?$/);
    expect(Buffer.compare(own.body as Buffer, PNG)).toBe(0);

    const other = await createUserWithCookie('user');
    expect(
      (await request(app).get(`/api/v1/uploads/${uploadId}`).set('Cookie', other.cookie)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/uploads/${uploadId}`).set('Cookie', admin.cookie)).status,
    ).toBe(200);
  });

  it('deletes a file that is not submitted yet', async () => {
    const { uploadId } = (await upload(supplier.cookie, PNG, 'logo.png')).body.file;
    const del = await request(app)
      .delete(`/api/v1/uploads/${uploadId}`)
      .set('Cookie', supplier.cookie);
    expect(del.status).toBe(204);
    expect(
      (await request(app).get(`/api/v1/uploads/${uploadId}`).set('Cookie', supplier.cookie)).status,
    ).toBe(404);
  });
});

describe('files in drafts and submissions', () => {
  async function openDraft(cookie = supplier.cookie) {
    return (await request(app).get(`/api/v1/forms/${formId}/draft`).set('Cookie', cookie)).body
      .draft;
  }

  it('stores trusted file details, ignoring what the client claims', async () => {
    const file = (await upload(supplier.cookie, PNG, 'logo.png')).body.file;
    const draft = await openDraft();
    const res = await request(app)
      .put(`/api/v1/forms/${formId}/draft`)
      .set('Cookie', supplier.cookie)
      .send({
        answers: { fld_doc: [{ uploadId: file.uploadId, mimeType: 'application/pdf', size: 1 }] },
        versionId: draft.versionId,
        revision: draft.revision,
      });
    expect(res.status).toBe(200);
    expect(res.body.draft.answers.fld_doc).toEqual([file]);
  });

  it("refuses someone else's upload in a draft", async () => {
    const other = await createUserWithCookie('user');
    const theirs = (await upload(other.cookie, PNG, 'theirs.png')).body.file;
    const draft = await openDraft();
    const res = await request(app)
      .put(`/api/v1/forms/${formId}/draft`)
      .set('Cookie', supplier.cookie)
      .send({
        answers: { fld_doc: [{ uploadId: theirs.uploadId }] },
        versionId: draft.versionId,
        revision: draft.revision,
      });
    expect(res.status).toBe(400);
  });

  it('attaches files on submit; attached files can no longer be deleted', async () => {
    const file = (await upload(supplier.cookie, PNG, 'logo.png')).body.file;
    let draft = await openDraft();
    draft = (
      await request(app)
        .put(`/api/v1/forms/${formId}/draft`)
        .set('Cookie', supplier.cookie)
        .send({
          answers: { fld_doc: [file] },
          versionId: draft.versionId,
          revision: draft.revision,
        })
    ).body.draft;

    const submitted = await request(app)
      .post(`/api/v1/forms/${formId}/submit`)
      .set('Cookie', supplier.cookie)
      .send({ versionId: draft.versionId, revision: draft.revision });
    expect(submitted.status).toBe(201);

    const stored = await UploadModel.findById(file.uploadId);
    expect(stored?.status).toBe('attached');
    expect(String(stored?.submissionId)).toBe(submitted.body.submission.id);
    const del = await request(app)
      .delete(`/api/v1/uploads/${file.uploadId}`)
      .set('Cookie', supplier.cookie);
    expect(del.status).toBe(409);
  });

  it('cleans up old uploads that no draft uses', async () => {
    const unused = (await upload(supplier.cookie, PNG, 'unused.png')).body.file;
    const used = (await upload(supplier.cookie, PNG, 'used.png')).body.file;
    const draft = await openDraft();
    await request(app)
      .put(`/api/v1/forms/${formId}/draft`)
      .set('Cookie', supplier.cookie)
      .send({ answers: { fld_doc: [used] }, versionId: draft.versionId, revision: draft.revision });

    expect(await cleanupStaleUploads()).toBe(0); // nothing is old enough yet
    const tomorrow = new Date(Date.now() + 48 * 60 * 60 * 1000);
    expect(await cleanupStaleUploads(tomorrow)).toBe(1);

    expect(await UploadModel.exists({ _id: unused.uploadId })).toBeNull();
    expect(await UploadModel.exists({ _id: used.uploadId })).not.toBeNull();
  });
});
