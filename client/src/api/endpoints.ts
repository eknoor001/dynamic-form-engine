import type { Answers, FileRef } from '@dfe/shared';
import { api } from './http';
import type {
  AuthUser,
  FormForUser,
  FormListItem,
  OpenDraftResponse,
  SubmissionDetail,
  SubmissionSummary,
  UserDraft,
} from './types';

export const authApi = {
  me: () => api.get<{ user: AuthUser }>('/auth/me'),
  login: (input: { email: string; password: string }) =>
    api.post<{ user: AuthUser }>('/auth/login', input),
  register: (input: { name: string; email: string; password: string }) =>
    api.post<{ user: AuthUser }>('/auth/register', input),
  logout: () => api.post<void>('/auth/logout'),
};

export const formsApi = {
  list: () => api.get<{ forms: FormListItem[] }>('/forms'),
  get: (formId: string) => api.get<FormForUser>(`/forms/${formId}`),
  openDraft: (formId: string) => api.get<OpenDraftResponse>(`/forms/${formId}/draft`),
  saveDraft: (
    formId: string,
    input: { answers: Answers; currentStepId: string | null; versionId: string; revision: number },
  ) => api.put<{ draft: UserDraft }>(`/forms/${formId}/draft`, input),
  deleteDraft: (formId: string) => api.delete(`/forms/${formId}/draft`),
  submit: (formId: string, input: { versionId: string; revision: number }) =>
    api.post<{ submission: { id: string; versionNumber: number } }>(
      `/forms/${formId}/submit`,
      input,
    ),
};

export const submissionsApi = {
  list: () => api.get<{ submissions: SubmissionSummary[] }>('/submissions'),
  get: (id: string) => api.get<SubmissionDetail>(`/submissions/${id}`),
};

export const uploadsApi = {
  upload: (input: { formId: string; fieldId: string; file: File }) => {
    const body = new FormData();
    body.append('formId', input.formId);
    body.append('fieldId', input.fieldId);
    body.append('file', input.file);
    return api.post<{ file: FileRef }>('/uploads', body);
  },
  remove: (uploadId: string) => api.delete(`/uploads/${uploadId}`),
  downloadUrl: (uploadId: string) => `/api/v1/uploads/${uploadId}`,
};
