import {
  LIMITS,
  getFieldTypeInfo,
  listFields,
  type AnswerValue,
  type Answers,
  type FormSchema,
} from '@dfe/shared';
import type { Types } from 'mongoose';
import { HttpError } from '../../middleware/errors.js';
import { resolveFileRefs } from '../uploads/uploads.service.js';

const MAX_TEXT = 20_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Check answers sent by the client for autosave or submit.
 *
 * Only the *shape* of each value is checked here (text is a string, a number
 * is a number, choices are option ids...), because a draft may hold work in
 * progress such as a half-typed email. Rules like "required" or "valid email"
 * are enforced on submit by the shared validator. Keys that are not fields of
 * the version are dropped. File answers are rebuilt from the database so a
 * client cannot point at someone else's upload or fake a file's type.
 */
export async function sanitizeAnswers(
  definition: FormSchema,
  input: unknown,
  scope: { userId: string; formId: Types.ObjectId },
): Promise<Answers> {
  if (!isPlainObject(input)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Answers must be an object', [
      { path: 'answers', message: 'Expected an object' },
    ]);
  }

  const out: Answers = {};
  const problems: { path: string; message: string }[] = [];
  const fileAnswers: { fieldId: string; refs: { uploadId: string }[] }[] = [];

  for (const { field } of listFields(definition)) {
    const raw = input[field.id];
    if (raw === undefined || raw === null) continue;
    const bad = () => problems.push({ path: `answers.${field.id}`, message: 'Invalid value' });

    switch (getFieldTypeInfo(field.type).valueKind) {
      case 'text':
      case 'date':
        if (typeof raw === 'string' && raw.length <= MAX_TEXT) out[field.id] = raw;
        else bad();
        break;
      case 'number':
        if (typeof raw === 'number' && Number.isFinite(raw)) out[field.id] = raw;
        else bad();
        break;
      case 'option':
        if (typeof raw === 'string' && raw.length <= 64) out[field.id] = raw;
        else bad();
        break;
      case 'options':
        if (
          Array.isArray(raw) &&
          raw.length <= LIMITS.optionsPerField &&
          raw.every((v) => typeof v === 'string' && v.length <= 64)
        ) {
          out[field.id] = raw as string[];
        } else bad();
        break;
      case 'boolean':
        if (typeof raw === 'boolean') out[field.id] = raw;
        else bad();
        break;
      case 'files':
        if (
          Array.isArray(raw) &&
          raw.length <= LIMITS.fileMaxFiles &&
          raw.every((v) => isPlainObject(v) && typeof v.uploadId === 'string')
        ) {
          fileAnswers.push({ fieldId: field.id, refs: raw as { uploadId: string }[] });
        } else bad();
        break;
    }
  }

  if (problems.length > 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Some answers are invalid', problems);
  }

  for (const { fieldId, refs } of fileAnswers) {
    const files: AnswerValue = await resolveFileRefs(refs, { ...scope, fieldId });
    out[fieldId] = files;
  }
  return out;
}
