import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authenticate, requireRole } from '../src/middleware/authenticate.js';
import { errorHandler } from '../src/middleware/errors.js';
import { hashPassword, verifyPassword } from '../src/modules/auth/password.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import { UserModel } from '../src/modules/auth/user.model.js';
import { useTestDatabase } from './helpers/db.js';

useTestDatabase();

function appWithAdminRoute() {
  const app = express();
  app.use(cookieParser());
  app.get('/admin-only', authenticate, requireRole('admin'), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

async function cookieFor(role: 'admin' | 'user') {
  const user = await UserModel.create({
    email: `${role}@example.com`,
    name: role,
    role,
    passwordHash: 'unused',
  });
  return `dfe_at=${await signAccessToken({ userId: user.id as string, role })}`;
}

describe('requireRole', () => {
  it('lets admins through', async () => {
    const res = await request(appWithAdminRoute())
      .get('/admin-only')
      .set('Cookie', await cookieFor('admin'));
    expect(res.status).toBe(200);
  });

  it('forbids normal users', async () => {
    const res = await request(appWithAdminRoute())
      .get('/admin-only')
      .set('Cookie', await cookieFor('user'));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('uses the role stored in the database, not the one in the token', async () => {
    const user = await UserModel.create({
      email: 'demoted@example.com',
      name: 'Demoted',
      role: 'user',
      passwordHash: 'unused',
    });
    const staleAdminToken = await signAccessToken({ userId: user.id as string, role: 'admin' });
    const res = await request(appWithAdminRoute())
      .get('/admin-only')
      .set('Cookie', `dfe_at=${staleAdminToken}`);
    expect(res.status).toBe(403);
  });

  it('asks anonymous callers to sign in', async () => {
    expect((await request(appWithAdminRoute()).get('/admin-only')).status).toBe(401);
  });
});

describe('password hashing', () => {
  it('verifies the right password only, with a fresh salt each time', async () => {
    const a = await hashPassword('s3cret password');
    const b = await hashPassword('s3cret password');
    expect(a).not.toBe(b);
    expect(await verifyPassword('s3cret password', a)).toBe(true);
    expect(await verifyPassword('s3cret passworD', a)).toBe(false);
    expect(await verifyPassword('s3cret password', 'garbage')).toBe(false);
  });
});
