import type { AnswerValue, Answers } from '../answers/types.js';
import type { FieldDefinition } from '../schema/form-schema.js';

/**
 * Messages shown to the user after their draft moved to a newer form version.
 * Blocking is never decided by notices: submit is gated by validating the
 * answers against the current version. Notices only explain what changed.
 */
export type DraftNotice =
  /** A field that did not exist before. Must be filled before submit if required. */
  | { kind: 'NEW_FIELD'; fieldId: string; required: boolean }
  /** An existing, still-empty field that has become required. */
  | { kind: 'NOW_REQUIRED'; fieldId: string }
  /** The old answer no longer fits the field (type, options or rules changed). */
  | {
      kind: 'NEEDS_FIX';
      fieldId: string;
      reason: string;
      /** The old answer, when it had to be cleared to fit the new field. */
      previousValue?: AnswerValue;
      /** The old answer as text, using the labels of the version it was given in. */
      previousDisplay?: string;
    }
  /** A field removed earlier came back; its old answer was put back. */
  | { kind: 'RESTORED'; fieldId: string };

export type DraftNoticeKind = DraftNotice['kind'];

/**
 * An answer whose field was removed from the form. Kept (hidden) so nothing is
 * destroyed, together with the field definition it was given for, so the
 * value can be converted correctly if the field ever comes back.
 */
export interface RetiredAnswer {
  value: AnswerValue;
  field: FieldDefinition;
  /** Version number of the last version that still had the field, if known. */
  lastSeenInVersion?: number;
}

/** The parts of a user's draft that migration reads and rewrites. */
export interface DraftState {
  answers: Answers;
  retiredAnswers: Record<string, RetiredAnswer>;
  notices: DraftNotice[];
}

/** Field ids affected by a migration, by what happened to them. */
export interface MigrationSummary {
  kept: string[];
  converted: string[];
  retired: string[];
  restored: string[];
  needsFix: string[];
  newFields: string[];
  nowRequired: string[];
}

export interface MigrationResult extends DraftState {
  summary: MigrationSummary;
  /** True when anything about the draft changed. */
  changed: boolean;
}
