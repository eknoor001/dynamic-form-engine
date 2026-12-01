import { isEmptyValue, type AnswerValue, type FileRef } from '../answers/types.js';
import type { FieldDefinition, FieldOption } from '../schema/form-schema.js';
import { getFieldTypeInfo } from './registry.js';

export type ConversionResult =
  | { ok: true; value: AnswerValue | undefined }
  | {
      ok: false;
      /** Why the old answer no longer fits, written for the person filling the form. */
      reason: string;
    };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isFileRefArray(value: unknown): value is FileRef[] {
  return (
    Array.isArray(value) &&
    value.every((v) => typeof v === 'object' && v !== null && 'uploadId' in v)
  );
}

function findOptionByText(options: FieldOption[], text: string): FieldOption | undefined {
  const needle = text.trim().toLowerCase();
  return options.find(
    (o) => o.label.trim().toLowerCase() === needle || o.value.trim().toLowerCase() === needle,
  );
}

const unreadable: ConversionResult = {
  ok: false,
  reason: 'Your previous answer could not be carried over. Please answer again.',
};

/**
 * Convert an answer given for field `from` so it fits field `to` (the same
 * field id in a newer version, possibly with a different type or options).
 *
 * This only decides whether the value can take the new shape. Rules such as
 * min/max or allowed file types are checked afterwards by the validator.
 */
export function convertValue(
  value: AnswerValue | undefined,
  from: FieldDefinition,
  to: FieldDefinition,
): ConversionResult {
  if (isEmptyValue(value) || value === undefined) return { ok: true, value: undefined };

  const fromKind = getFieldTypeInfo(from.type).valueKind;
  const toKind = getFieldTypeInfo(to.type).valueKind;
  const fromOptions = from.options ?? [];
  const toOptions = to.options ?? [];
  const toOptionIds = new Set(toOptions.map((o) => o.id));
  const labelOf = (id: string) => fromOptions.find((o) => o.id === id)?.label ?? id;

  switch (toKind) {
    case 'text': {
      if (typeof value === 'string' && (fromKind === 'text' || fromKind === 'date')) {
        return { ok: true, value };
      }
      if (typeof value === 'number' && fromKind === 'number') {
        return { ok: true, value: String(value) };
      }
      if (typeof value === 'string' && fromKind === 'option') {
        return { ok: true, value: labelOf(value) };
      }
      if (isStringArray(value) && fromKind === 'options') {
        return { ok: true, value: value.map(labelOf).join(', ') };
      }
      return { ok: false, reason: 'This question now expects text. Please answer again.' };
    }

    case 'number': {
      if (typeof value === 'number' && fromKind === 'number') return { ok: true, value };
      if (typeof value === 'string' && fromKind === 'text') {
        const trimmed = value.trim();
        const parsed = Number(trimmed);
        if (trimmed !== '' && Number.isFinite(parsed)) return { ok: true, value: parsed };
        return { ok: false, reason: `This question now expects a number; "${value}" is not one.` };
      }
      return { ok: false, reason: 'This question now expects a number. Please answer again.' };
    }

    case 'date': {
      if (typeof value === 'string' && (fromKind === 'date' || fromKind === 'text')) {
        const trimmed = value.trim();
        if (isValidIsoDate(trimmed)) return { ok: true, value: trimmed };
        return { ok: false, reason: `This question now expects a date; "${value}" is not one.` };
      }
      return { ok: false, reason: 'This question now expects a date. Please answer again.' };
    }

    case 'option': {
      let candidates: string[];
      if (typeof value === 'string' && fromKind === 'option') {
        candidates = [value];
      } else if (isStringArray(value) && fromKind === 'options') {
        if (value.length > 1) {
          return {
            ok: false,
            reason: 'Only one choice is allowed now. Please pick one.',
          };
        }
        candidates = value;
      } else if (
        (typeof value === 'string' || typeof value === 'number') &&
        fromKind !== 'option'
      ) {
        if (fromKind !== 'text' && fromKind !== 'number') return unreadable;
        const match = findOptionByText(toOptions, String(value));
        if (match) return { ok: true, value: match.id };
        return {
          ok: false,
          reason: `"${value}" is not one of the available choices. Please pick one.`,
        };
      } else {
        return { ok: false, reason: 'This question now asks you to pick a choice.' };
      }
      const [id] = candidates;
      if (id !== undefined && toOptionIds.has(id)) return { ok: true, value: id };
      return {
        ok: false,
        reason: `The choice "${id === undefined ? '' : labelOf(id)}" is no longer available. Please pick another.`,
      };
    }

    case 'options': {
      let ids: string[];
      if (isStringArray(value) && fromKind === 'options') {
        ids = value;
      } else if (typeof value === 'string' && fromKind === 'option') {
        ids = [value];
      } else if (
        (typeof value === 'string' || typeof value === 'number') &&
        fromKind !== 'option'
      ) {
        if (fromKind !== 'text' && fromKind !== 'number') return unreadable;
        const match = findOptionByText(toOptions, String(value));
        if (match) return { ok: true, value: [match.id] };
        return {
          ok: false,
          reason: `"${value}" is not one of the available choices. Please pick again.`,
        };
      } else {
        return { ok: false, reason: 'This question now asks you to pick choices.' };
      }
      const kept = ids.filter((id) => toOptionIds.has(id));
      if (kept.length === ids.length) return { ok: true, value: kept };
      const lost = ids.filter((id) => !toOptionIds.has(id)).map(labelOf);
      return {
        ok: false,
        reason: `No longer available: ${lost.map((l) => `"${l}"`).join(', ')}. Please review your choices.`,
      };
    }

    case 'boolean': {
      if (typeof value === 'boolean' && fromKind === 'boolean') return { ok: true, value };
      return { ok: false, reason: 'This question has changed to a checkbox. Please answer again.' };
    }

    case 'files': {
      if (isFileRefArray(value) && fromKind === 'files') return { ok: true, value };
      return { ok: false, reason: 'This question now asks for a file upload.' };
    }
  }
}
