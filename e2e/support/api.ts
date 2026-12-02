import { expect, request, type APIRequestContext } from '@playwright/test';

/** Demo admin from docker-compose.yml; override with E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD. */
export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'Admin#Demo2026',
};

/** Unique suffix for names created by this run. */
export const RUN = Date.now().toString(36);

let counter = 0;
export function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}-${RUN}-${counter}@e2e.test`;
}

export const USER_PASSWORD = 'e2e test password';

type Field = Record<string, unknown> & {
  id: string;
  label: string;
  type: string;
  required: boolean;
};
export type Definition = {
  steps: {
    id: string;
    title: string;
    sections: { id: string; title: string; fields: Field[] }[];
  }[];
};

/** An API session (cookies kept between calls) for the given account. */
export async function apiSession(
  baseURL: string,
  email: string,
  password: string,
): Promise<APIRequestContext> {
  const api = await request.newContext({ baseURL });
  const res = await api.post('/api/v1/auth/login', { data: { email, password } });
  expect(res.status(), `login as ${email}`).toBe(200);
  return api;
}

/** Register a normal user through the API; returns the credentials. */
export async function registerUser(baseURL: string, prefix: string) {
  const api = await request.newContext({ baseURL });
  const user = { name: `E2E ${prefix}`, email: uniqueEmail(prefix), password: USER_PASSWORD };
  const res = await api.post('/api/v1/auth/register', { data: user });
  expect(res.status()).toBe(201);
  await api.dispose();
  return user;
}

/** Create a form and publish `definition` as its next version. Returns the form id. */
export async function createPublishedForm(
  admin: APIRequestContext,
  title: string,
  definition: Definition,
) {
  const created = await admin.post('/api/v1/admin/forms', {
    data: { title, description: 'Created by the end-to-end tests' },
  });
  expect(created.status()).toBe(201);
  const { form } = (await created.json()) as { form: { id: string } };
  trackForm(form.id);
  await publishVersion(admin, form.id, definition);
  return form.id;
}

export async function publishVersion(
  admin: APIRequestContext,
  formId: string,
  definition: Definition,
) {
  const draft = (await (await admin.get(`/api/v1/admin/forms/${formId}/draft`)).json()) as {
    draft: { revision: number };
  };
  const saved = await admin.put(`/api/v1/admin/forms/${formId}/draft`, {
    data: { definition, revision: draft.draft.revision },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  const { draft: next } = (await saved.json()) as { draft: { revision: number } };
  const published = await admin.post(`/api/v1/admin/forms/${formId}/publish`, {
    data: { revision: next.revision },
  });
  expect(published.status(), await published.text()).toBe(201);
}

/** Forms created by this test file, archived afterwards so users don't see them. */
const createdForms = new Set<string>();

export function trackForm(formId: string) {
  createdForms.add(formId);
}

export async function archiveCreatedForms(baseURL: string) {
  if (createdForms.size === 0) return;
  const admin = await apiSession(baseURL, ADMIN.email, ADMIN.password);
  for (const id of createdForms) await admin.post(`/api/v1/admin/forms/${id}/archive`);
  createdForms.clear();
  await admin.dispose();
}

export async function getDefinition(admin: APIRequestContext, formId: string): Promise<Definition> {
  const res = await admin.get(`/api/v1/admin/forms/${formId}/draft`);
  return ((await res.json()) as { draft: { definition: Definition } }).draft.definition;
}

/** A tiny but real PDF (detected as application/pdf from its content). */
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
