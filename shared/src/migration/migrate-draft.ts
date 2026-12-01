import { formatAnswer } from '../answers/format.js';
import { isEmptyValue, type AnswerValue, type Answers } from '../answers/types.js';
import { convertValue } from '../field-types/convert.js';
import type { FieldDefinition, FormSchema } from '../schema/form-schema.js';
import { getFieldMap } from '../schema/traverse.js';
import { validateFieldValue } from '../validation/field-value.js';
import type {
  DraftNotice,
  DraftState,
  MigrationResult,
  MigrationSummary,
  RetiredAnswer,
} from './types.js';

export interface MigrateDraftOptions {
  /** Version number of `from`, recorded on answers that get retired. */
  fromVersion?: number;
}

/**
 * Move a draft from the form version it was saved against (`from`) to a newer
 * one (`to`). Pure function: inputs are not modified.
 *
 * Rules (field identity is the field `id`, never its name or position):
 * - Field in both versions: the answer is kept, even if the field was renamed
 *   or moved. If its type, options or rules changed and the answer no longer
 *   fits, a NEEDS_FIX notice asks the user to fix it. An answer that cannot
 *   take the new shape is cleared from `answers` but kept in the notice.
 * - Field removed: its answer moves to `retiredAnswers` (hidden, not destroyed).
 * - Field added: a NEW_FIELD notice (required or not). If the id matches a
 *   retired answer, that answer is restored instead (RESTORED notice).
 * - Optional field now required and still empty: NOW_REQUIRED notice.
 *
 * The draft always migrates straight from its own version to the latest one;
 * intermediate versions do not matter. Calling it with `from === to` only
 * tidies notices, so it is safe to call on every open.
 */
export function migrateDraft(
  state: DraftState,
  from: FormSchema,
  to: FormSchema,
  options: MigrateDraftOptions = {},
): MigrationResult {
  const fromFields = getFieldMap(from);
  const toFields = getFieldMap(to);

  const answers: Answers = {};
  const retiredAnswers: Record<string, RetiredAnswer> = { ...state.retiredAnswers };
  const fresh: DraftNotice[] = [];
  const summary: MigrationSummary = {
    kept: [],
    converted: [],
    retired: [],
    restored: [],
    needsFix: [],
    newFields: [],
    nowRequired: [],
  };

  /** Fit `value` (given for `oldField`) into `newField`. Returns false if the user must fix it. */
  const carryOver = (
    id: string,
    value: AnswerValue,
    oldField: FieldDefinition,
    newField: FieldDefinition,
  ): boolean => {
    const conversion = convertValue(value, oldField, newField);
    if (!conversion.ok) {
      fresh.push({
        kind: 'NEEDS_FIX',
        fieldId: id,
        reason: conversion.reason,
        previousValue: value,
        previousDisplay: formatAnswer(oldField, value),
      });
      summary.needsFix.push(id);
      return false;
    }
    if (conversion.value === undefined) return true;

    answers[id] = conversion.value;
    const [problem] = validateFieldValue(newField, conversion.value, { ignoreRequired: true });
    if (problem !== undefined) {
      fresh.push({ kind: 'NEEDS_FIX', fieldId: id, reason: problem });
      summary.needsFix.push(id);
      return false;
    }
    (sameValue(conversion.value, value) ? summary.kept : summary.converted).push(id);
    return true;
  };

  // 1. Every field of the new version.
  for (const [id, newField] of toFields) {
    const oldField = fromFields.get(id);
    const current = state.answers[id];

    if (oldField !== undefined) {
      if (current === undefined || isEmptyValue(current)) {
        if (newField.required && !oldField.required) {
          fresh.push({ kind: 'NOW_REQUIRED', fieldId: id });
          summary.nowRequired.push(id);
        }
        continue;
      }
      carryOver(id, current, oldField, newField);
      continue;
    }

    const retired = retiredAnswers[id];
    if (retired !== undefined) {
      delete retiredAnswers[id];
      if (carryOver(id, retired.value, retired.field, newField)) {
        fresh.push({ kind: 'RESTORED', fieldId: id });
      }
      summary.restored.push(id);
      continue;
    }

    if (current !== undefined && !isEmptyValue(current)) {
      // An answer for a field the old version did not know about: keep it if it fits.
      carryOver(id, current, newField, newField);
      continue;
    }

    fresh.push({ kind: 'NEW_FIELD', fieldId: id, required: newField.required });
    summary.newFields.push(id);
  }

  // 2. Answers whose field no longer exists: hide, never destroy.
  for (const [id, value] of Object.entries(state.answers)) {
    if (toFields.has(id) || isEmptyValue(value)) continue;
    retiredAnswers[id] = {
      value,
      field: fromFields.get(id) ?? unknownField(id),
      ...(options.fromVersion !== undefined && { lastSeenInVersion: options.fromVersion }),
    };
    summary.retired.push(id);
  }

  // 3. Notices: fresh ones win; older ones survive only while still relevant.
  const freshIds = new Set(fresh.map((n) => n.fieldId));
  const carried = pruneNotices(
    to,
    answers,
    state.notices.filter((n) => !freshIds.has(n.fieldId) && n.kind !== 'RESTORED'),
  );
  const notices = [...carried, ...fresh];

  const changed =
    stableStringify(answers) !== stableStringify(state.answers) ||
    stableStringify(retiredAnswers) !== stableStringify(state.retiredAnswers) ||
    stableStringify(notices) !== stableStringify(state.notices);

  return { answers, retiredAnswers, notices, summary, changed };
}

/**
 * Drop notices that no longer apply: their field is gone, or the field now
 * holds a non-empty answer that passes its rules. Call after each autosave.
 */
export function pruneNotices(
  schema: FormSchema,
  answers: Answers,
  notices: DraftNotice[],
): DraftNotice[] {
  const fields = getFieldMap(schema);
  return notices.filter((notice) => {
    const field = fields.get(notice.fieldId);
    if (field === undefined) return false;
    if (notice.kind === 'RESTORED') return true;
    const value = answers[notice.fieldId];
    if (value === undefined || isEmptyValue(value)) return true;
    return validateFieldValue(field, value, { ignoreRequired: true }).length > 0;
  });
}

function unknownField(id: string): FieldDefinition {
  return { id, name: 'unknown', label: 'Removed field', type: 'text', required: false };
}

function sameValue(a: AnswerValue, b: AnswerValue): boolean {
  return stableStringify(a) === stableStringify(b);
}

/** JSON with object keys sorted, so equal data always gives equal strings. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}
