import type { FormSchema } from '@dfe/shared';
import { api } from './http';

/** Admin API: form templates, versions and submissions (see README "API"). */

export interface AdminFormSummary {
  id: string;
  title: string;
  description: string;
  latestVersionNumber: number;
  latestPublishedVersionId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  draftRevision: number;
  lastEditedAt: string;
  hasUnpublishedChanges: boolean;
}

export interface AdminForm {
  id: string;
  title: string;
  description: string;
  latestVersionNumber: number;
  latestPublishedVersionId: string | null;
  archivedAt: string | null;
}

export interface AdminDraft {
  id: string;
  formId: string;
  status: 'draft';
  definition: FormSchema;
  revision: number;
  basedOnVersionNumber: number | null;
  updatedAt: string;
  hasUnpublishedChanges: boolean;
}

export interface VersionSummary {
  id: string;
  versionNumber: number;
  publishedAt: string;
  publishedBy: { id: string; name: string; email: string } | null;
}

export interface FullVersion extends VersionSummary {
  formId: string;
  definition: FormSchema;
}

export interface FormDetail {
  form: AdminForm;
  draft: AdminDraft;
  versions: VersionSummary[];
}

export interface AdminSubmissionSummary {
  id: string;
  versionNumber: number;
  submittedAt: string;
  submittedBy: { id: string; name: string; email: string } | null;
}

export const adminApi = {
  listForms: (includeArchived: boolean) =>
    api.get<{ forms: AdminFormSummary[] }>(
      `/admin/forms${includeArchived ? '?includeArchived=true' : ''}`,
    ),
  createForm: (input: { title: string; description?: string }) =>
    api.post<{ form: AdminForm; draft: AdminDraft }>('/admin/forms', input),
  getForm: (formId: string) => api.get<FormDetail>(`/admin/forms/${formId}`),
  updateForm: (formId: string, input: { title?: string; description?: string }) =>
    api.patch<{ form: AdminForm }>(`/admin/forms/${formId}`, input),
  archive: (formId: string, archived: boolean) =>
    api.post<{ form: AdminForm }>(`/admin/forms/${formId}/${archived ? 'archive' : 'unarchive'}`),
  saveDraft: (formId: string, input: { definition: FormSchema; revision: number }) =>
    api.put<{ draft: AdminDraft }>(`/admin/forms/${formId}/draft`, input),
  discardDraft: (formId: string, revision: number) =>
    api.post<{ draft: AdminDraft }>(`/admin/forms/${formId}/draft/discard`, { revision }),
  publish: (formId: string, revision: number) =>
    api.post<{ version: FullVersion; draftRevision: number }>(`/admin/forms/${formId}/publish`, {
      revision,
    }),
  getVersion: (formId: string, versionNumber: number) =>
    api.get<{ version: FullVersion }>(`/admin/forms/${formId}/versions/${versionNumber}`),
  listSubmissions: (formId: string) =>
    api.get<{ submissions: AdminSubmissionSummary[] }>(`/admin/forms/${formId}/submissions`),
};
