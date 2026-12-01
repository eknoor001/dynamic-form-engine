import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { ensureSeedAccounts } from '../src/db/seed.js';
import { SessionModel } from '../src/modules/auth/session.model.js';
import { UserModel } from '../src/modules/auth/user.model.js';
import { DraftModel } from '../src/modules/drafts/draft.model.js';
import { FormVersionModel } from '../src/modules/forms/form-version.model.js';
import { SubmissionModel } from '../src/modules/submissions/submission.model.js';
import { useTestDatabase } from './helpers/db.js';

useTestDatabase();

const definition = { steps: [] };
const ids = () => ({ formId: new Types.ObjectId(), updatedBy: new Types.ObjectId() });

describe('form versions', () => {
  it('published versions cannot be updated, replaced or deleted', async () => {
    const version = await FormVersionModel.create({
      ...ids(),
      status: 'published',
      versionNumber: 1,
      definition,
    });

    const update = await FormVersionModel.updateOne(
      { _id: version._id },
      { $set: { definition: { steps: [{ hacked: true }] } } },
    );
    expect(update.matchedCount).toBe(0);
    expect(
      await FormVersionModel.findOneAndUpdate({ _id: version._id }, { versionNumber: 9 }),
    ).toBeNull();
    expect((await FormVersionModel.deleteOne({ _id: version._id })).deletedCount).toBe(0);

    version.set('versionNumber', 2);
    await expect(version.save()).rejects.toThrow('Published form versions are immutable');

    const stored = await FormVersionModel.findById(version._id).lean();
    expect(stored?.versionNumber).toBe(1);
    expect(stored?.definition).toEqual(definition);
  });

  it('the draft version can be edited', async () => {
    const draft = await FormVersionModel.create({ ...ids(), status: 'draft', definition });
    const res = await FormVersionModel.updateOne({ _id: draft._id }, { $inc: { revision: 1 } });
    expect(res.modifiedCount).toBe(1);
  });

  it('allows only one draft per form', async () => {
    const shared = ids();
    await FormVersionModel.create({ ...shared, status: 'draft', definition });
    await expect(
      FormVersionModel.create({ ...shared, status: 'draft', definition }),
    ).rejects.toThrow(/duplicate key/);
  });

  it('allows each version number only once per form', async () => {
    const shared = ids();
    await FormVersionModel.create({ ...shared, status: 'published', versionNumber: 1, definition });
    await FormVersionModel.create({ ...shared, status: 'published', versionNumber: 2, definition });
    await expect(
      FormVersionModel.create({ ...shared, status: 'published', versionNumber: 2, definition }),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe('submissions', () => {
  it('cannot be changed or deleted once created', async () => {
    const submission = await SubmissionModel.create({
      userId: new Types.ObjectId(),
      formId: new Types.ObjectId(),
      versionId: new Types.ObjectId(),
      versionNumber: 1,
      answers: { fld_a: 'original' },
    });

    await expect(
      SubmissionModel.updateOne({ _id: submission._id }, { answers: {} }),
    ).rejects.toThrow('Submissions are immutable');
    await expect(SubmissionModel.deleteOne({ _id: submission._id })).rejects.toThrow(
      'Submissions are immutable',
    );
    submission.set('answers', { fld_a: 'changed' });
    await expect(submission.save()).rejects.toThrow('Submissions are immutable');

    const stored = await SubmissionModel.findById(submission._id).lean();
    expect(stored?.answers).toEqual({ fld_a: 'original' });
  });
});

describe('drafts', () => {
  it('allows one draft per user per form and keeps empty objects', async () => {
    const key = { userId: new Types.ObjectId(), formId: new Types.ObjectId() };
    const base = { ...key, versionId: new Types.ObjectId(), versionNumber: 1 };
    const draft = await DraftModel.create(base);

    const stored = await DraftModel.findById(draft._id).lean();
    expect(stored?.answers).toEqual({});
    expect(stored?.retiredAnswers).toEqual({});
    await expect(DraftModel.create(base)).rejects.toThrow(/duplicate key/);
  });
});

describe('users and sessions', () => {
  it('serialise without internal fields', async () => {
    const user = await UserModel.create({
      email: 'X@Example.com',
      name: 'X',
      passwordHash: 'scrypt$secret',
    });
    expect(user.toJSON()).toEqual({
      id: user.id,
      email: 'x@example.com',
      name: 'X',
      role: 'user',
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it('expire sessions automatically through a TTL index', async () => {
    const indexes = await SessionModel.collection.indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
  });
});

describe('seed accounts', () => {
  it('creates the configured admin and user once, without resetting passwords', async () => {
    await ensureSeedAccounts();
    await ensureSeedAccounts();

    const users = await UserModel.find().sort({ role: 1 }).lean();
    expect(users.map((u) => [u.email, u.role])).toEqual([
      ['seed-admin@example.com', 'admin'],
      ['seed-user@example.com', 'user'],
    ]);
  });
});
