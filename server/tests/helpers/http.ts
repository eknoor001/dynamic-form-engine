import type { Response } from 'supertest';

/** Parsed Set-Cookie headers of a response, keyed by cookie name. */
export function getCookies(res: Response): Record<string, { value: string; attributes: string }> {
  const header = res.headers['set-cookie'] as unknown;
  const lines = Array.isArray(header) ? (header as string[]) : [];
  const out: Record<string, { value: string; attributes: string }> = {};
  for (const line of lines) {
    const [pair = '', ...rest] = line.split(';');
    const index = pair.indexOf('=');
    out[pair.slice(0, index).trim()] = {
      value: decodeURIComponent(pair.slice(index + 1)),
      attributes: rest.join(';').trim(),
    };
  }
  return out;
}
