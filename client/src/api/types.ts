import type { Answers, DraftNotice, FormSchema, MigrationSummary, UserRole } from '@dfe/shared';

/** Response shapes of the REST API (see README "API"). */

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface FormListItem {
  id: string;
  title: string;
  description: string;
  latestVersionNumber: number;
  draft: { versionNumber: number; updatedAt: string; formChangedSince: boolean } | null;
  submissions: { count: number; lastSubmittedAt: string | null };
}

export interface PublishedVersion {
  id: string;
  formId: string;
  versionNumber: number;
  definition: FormSchema;
  publishedAt: string;
}

export interface UserDraft {
  id: string;
  formId: string;
  versionId: string;
  versionNumber: number;
  answers: Answers;
  notices: DraftNotice[];
  currentStepId: string | null;
  revision: number;
  updatedAt: string;
}

export interface DraftMigration {
  fromVersion: number;
  toVersion: number;
  summary: MigrationSummary;
}

export interface OpenDraftResponse {
  form: { id: string; title: string; description: string };
  draft: UserDraft;
  version: PublishedVersion;
  migration: DraftMigration | null;
}

export interface FormForUser {
  form: { id: string; title: string; description: string };
  version: PublishedVersion;
}

export interface SubmissionSummary {
  id: string;
  formId: string;
  formTitle: string;
  versionNumber: number;
  submittedAt: string;
}

export interface SubmissionDetail {
  submission: {
    id: string;
    formId: string;
    versionNumber: number;
    answers: Answers;
    submittedAt: string;
    submittedBy: { id: string; name: string; email: string } | null;
  };
  form: { id: string; title: string; description: string };
  version: PublishedVersion;
}
