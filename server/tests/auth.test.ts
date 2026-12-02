import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { SessionModel } from '../src/modules/auth/session.model.js';
import { UserModel } from '../src/modules/auth/user.model.js';
import { useTestDatabase } from './helpers/db.js';
import { getCookies } from './helpers/http.js';

useTestDatabase();

const app = createApp({ authAttemptsPerWindow: 1000 });
const credentials = { name: 'Ada Supplier', email: 'Ada@Example.com', password: 'correct horse' };

async function register(agent = request.agent(app), body = credentials) {
  const res = await agent.post('/api/v1/auth/register').send(body);
  return { agent, res };
}

describe('register', () => {
  it('creates a normal user, signs them in with httpOnly SameSite cookies', async () => {
    const { agent, res } = await register();

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'ada@example.com',
      name: 'Ada Supplier',
      role: 'user',
    });

    const cookies = getCookies(res);
    for (const name of ['dfe_at', 'dfe_rt']) {
      expect(cookies[name]?.attributes).toMatch(/HttpOnly/);
      expect(cookies[name]?.attributes).toMatch(/SameSite=Strict/);
    }
    expect(cookies.dfe_rt?.attributes).toMatch(/Path=\/api\/v1\/auth/);

    const me = await agent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('ada@example.com');
  });

  it('never lets a caller choose their own role', async () => {
    const { res } = await register(undefined, { ...credentials, role: 'admin' } as never);
    expect(res.body.user.role).toBe('user');
  });

  it('stores only a password hash', async () => {
    await register();
    const stored = await UserModel.findOne({ email: 'ada@example.com' }).select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^scrypt\$/);
    expect(stored?.passwordHash).not.toContain(credentials.password);
    expect(JSON.stringify(stored?.toJSON())).not.toContain('passwordHash');
  });

  it('rejects a duplicate email regardless of case', async () => {
    await register();
    const { res } = await register(undefined, { ...credentials, email: 'ADA@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('reports invalid fields', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: '', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'email',
      'name',
      'password',
    ]);
  });
});

describe('login and me', () => {
  it('signs in with the right password (email is case-insensitive)', async () => {
    await register();
    const agent = request.agent(app);
    const res = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'ADA@example.com', password: credentials.password });

    expect(res.status).toBe(200);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await register();
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: 'wrong password' });
    const unknown = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong password' });

    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect email or password',
      });
      expect(getCookies(res).dfe_at).toBeUndefined();
    }
  });

  it('rejects requests without a valid access token', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);

    const { res } = await register();
    const token = getCookies(res).dfe_at?.value ?? '';
    const tampered = `${token.slice(0, -2)}xx`;
    const me = await request(app).get('/api/v1/auth/me').set('Cookie', `dfe_at=${tampered}`);
    expect(me.status).toBe(401);
    expect(me.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('applies role changes and account deletion immediately', async () => {
    const { agent, res } = await register();
    const id = res.body.user.id as string;

    await UserModel.updateOne({ _id: id }, { role: 'admin' });
    expect((await agent.get('/api/v1/auth/me')).body.user.role).toBe('admin');

    await UserModel.deleteOne({ _id: id });
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });
});

describe('refresh tokens', () => {
  const refresh = (token: string) =>
    request(app).post('/api/v1/auth/refresh').set('Cookie', `dfe_rt=${token}`);

  it('rotates the refresh token and issues a new access token', async () => {
    const { res } = await register();
    const first = getCookies(res).dfe_rt?.value ?? '';

    const rotated = await refresh(first);
    expect(rotated.status).toBe(200);
    expect(rotated.body.user.email).toBe('ada@example.com');

    const second = getCookies(rotated).dfe_rt?.value ?? '';
    expect(second).not.toBe(first);
    expect(getCookies(rotated).dfe_at?.value).toBeTruthy();
    expect((await refresh(second)).status).toBe(200);
  });

  it('treats a quick second use of the old token as a race, keeping the session', async () => {
    const { res } = await register();
    const first = getCookies(res).dfe_rt?.value ?? '';
    const second = getCookies(await refresh(first)).dfe_rt?.value ?? '';

    expect((await refresh(first)).status).toBe(401);
    expect((await refresh(second)).status).toBe(200);
  });

  it('ends the session when an old token is reused later (likely stolen)', async () => {
    const { res } = await register();
    const first = getCookies(res).dfe_rt?.value ?? '';
    const second = getCookies(await refresh(first)).dfe_rt?.value ?? '';

    // Pretend the rotation happened a minute ago.
    await SessionModel.collection.updateMany(
      {},
      { $set: { updatedAt: new Date(Date.now() - 60_000) } },
    );

    const reuse = await refresh(first);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('INVALID_SESSION');
    expect((await refresh(second)).status).toBe(401);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it('rejects a missing or unknown refresh token and clears cookies', async () => {
    expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
    const res = await refresh('not-a-real-token');
    expect(res.status).toBe(401);
    expect(getCookies(res).dfe_at?.attributes).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('logout', () => {
  it('ends the session and clears cookies', async () => {
    const { agent, res } = await register();
    const refreshToken = getCookies(res).dfe_rt?.value ?? '';

    const out = await agent.post('/api/v1/auth/logout');
    expect(out.status).toBe(204);
    expect(getCookies(out).dfe_rt?.attributes).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(await SessionModel.countDocuments()).toBe(0);

    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `dfe_rt=${refreshToken}`);
    expect(reuse.status).toBe(401);
  });
});

describe('abuse protection', () => {
  it('rate-limits repeated login attempts', async () => {
    const limited = createApp({ authAttemptsPerWindow: 2 });
    const attempt = () =>
      request(limited).post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x' });

    expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(401);
    const third = await attempt();
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('does not count successful sign-ins towards the limit', async () => {
    const limited = createApp({ authAttemptsPerWindow: 2 });
    await request(limited).post('/api/v1/auth/register').send(credentials);
    for (let i = 0; i < 4; i += 1) {
      const res = await request(limited)
        .post('/api/v1/auth/login')
        .send({ email: credentials.email, password: credentials.password });
      expect(res.status).toBe(200);
    }
  });

  it('blocks state-changing requests from other origins', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');

    const allowed = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'a@b.co', password: 'x' });
    expect(allowed.status).toBe(401);
  });
});

describe('database state', () => {
  it('keeps one session per login', async () => {
    await register();
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: credentials.password });
    expect(await SessionModel.countDocuments()).toBe(2);
    expect(mongoose.connection.readyState).toBe(1);
  });
});
