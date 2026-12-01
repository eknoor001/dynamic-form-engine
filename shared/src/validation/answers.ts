import { z } from 'zod';
import { isEmptyValue, type AnswerValue, type Answers } from '../answers/types.js';
import type { FormSchema } from '../schema/form-schema.js';
import { getStepFields, listFields } from '../schema/traverse.js';
import { fieldValueSchema, validateFieldValue } from './field-value.js';

export interface ValidateAnswersOptions {
  /** Only validate the fields of this step (per-step validation in the wizard). */
  stepId?: string;
}

function fieldsInScope(schema: FormSchema, options: ValidateAnswersOptions) {
  return options.stepId !== undefined
    ? getStepFields(schema, options.stepId)
    : listFields(schema).map((l) => l.field);
}

/**
 * Zod object schema for a form's answers, keyed by field id. Unknown keys are
 * stripped. Usable directly as a React Hook Form resolver schema.
 */
export function buildAnswersSchema(schema: FormSchema, options: ValidateAnswersOptions = {}) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of fieldsInScope(schema, options)) shape[field.id] = fieldValueSchema(field);
  return z.object(shape);
}

export interface AnswersValidationResult {
  valid: boolean;
  /** First error message per invalid field, keyed by field id. */
  errors: Record<string, string>;
}

export function validateAnswers(
  schema: FormSchema,
  answers: Answers,
  options: ValidateAnswersOptions = {},
): AnswersValidationResult {
  const errors: Record<string, string> = {};
  for (const field of fieldsInScope(schema, options)) {
    const [first] = validateFieldValue(field, answers[field.id]);
    if (first !== undefined) errors[field.id] = first;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Keep only answers for fields that exist in the schema, dropping empty ones.
 * Used to build what is stored in a submission.
 */
export function pickAnswers(schema: FormSchema, answers: Answers): Answers {
  const out: Answers = {};
  for (const { field } of listFields(schema)) {
    const value: AnswerValue | undefined = answers[field.id];
    if (value !== undefined && !isEmptyValue(value)) out[field.id] = value;
  }
  return out;
}
