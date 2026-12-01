import { vi } from 'vitest';

type Handler = (request: { body: unknown; url: string }) => { status?: number; body?: unknown };
export type Routes = Record<string, Handler | { status?: number; body?: unknown }>;

export interface RecordedCall {
  method: string;
  path: string;
  body: unknown;
}

/**
 * Replace fetch with a tiny router keyed by "METHOD /path" (path after
 * /api/v1). Unknown routes answer 404. Returns the list of calls made.
 */
export function mockApi(routes: Routes): RecordedCall[] {
  const calls: RecordedCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      const path = url.replace(/^.*\/api\/v1/, '').split('?')[0] ?? '';
      const body =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as unknown)
          : (init?.body ?? undefined);
      calls.push({ method, path, body });

      const route = routes[`${method} ${path}`];
      const result =
        route === undefined
          ? { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Not found' } } }
          : typeof route === 'function'
            ? route({ body, url })
            : route;
      const status = result.status ?? 200;
      return new Response(status === 204 ? null : JSON.stringify(result.body ?? {}), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

export const apiError = (status: number, code: string, message = code, details?: unknown) => ({
  status,
  body: { error: { code, message, details } },
});
