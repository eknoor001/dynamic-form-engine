import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockApi } from '../test/mock-api';
import { ApiError, api, setSessionExpiredHandler, validationDetails } from './http';

afterEach(() => {
  vi.unstubAllGlobals();
  setSessionExpiredHandler(null);
});

describe('http client', () => {
  it('renews an expired session once and retries the request', async () => {
    let refreshed = false;
    const calls = mockApi({
      'GET /forms': () => (refreshed ? { body: { forms: [] } } : apiError(401, 'UNAUTHENTICATED')),
      'POST /auth/refresh': () => {
        refreshed = true;
        return { body: {} };
      },
    });

    await expect(api.get('/forms')).resolves.toEqual({ forms: [] });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /forms',
      'POST /auth/refresh',
      'GET /forms',
    ]);
  });

  it('shares one refresh between requests that expire together', async () => {
    let refreshed = false;
    const calls = mockApi({
      'GET /a': () => (refreshed ? { body: 1 } : apiError(401, 'UNAUTHENTICATED')),
      'GET /b': () => (refreshed ? { body: 2 } : apiError(401, 'UNAUTHENTICATED')),
      'POST /auth/refresh': () => {
        refreshed = true;
        return { body: {} };
      },
    });

    await Promise.all([api.get('/a'), api.get('/b')]);
    expect(calls.filter((c) => c.path === '/auth/refresh')).toHaveLength(1);
  });

  it('reports an expired session when renewal fails', async () => {
    const expired = vi.fn();
    setSessionExpiredHandler(expired);
    mockApi({
      'GET /forms': apiError(401, 'UNAUTHENTICATED', 'Please sign in'),
      'POST /auth/refresh': apiError(401, 'INVALID_SESSION'),
    });

    await expect(api.get('/forms')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(expired).toHaveBeenCalledOnce();
  });

  it('never refreshes for the login request itself', async () => {
    const calls = mockApi({
      'POST /auth/login': apiError(401, 'INVALID_CREDENTIALS', 'Wrong password'),
    });
    await expect(api.post('/auth/login', {})).rejects.toThrow('Wrong password');
    expect(calls).toHaveLength(1);
  });

  it('turns validation errors into a field map', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'Invalid', [
      { path: 'email', message: 'Enter a valid email address' },
      { path: 'email', message: 'second message is ignored' },
    ]);
    expect(validationDetails(err)).toEqual({ email: 'Enter a valid email address' });
    expect(validationDetails(new Error('x'))).toEqual({});
  });
});
