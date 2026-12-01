import { z } from 'zod';

/** Reference to an uploaded file, stored as a file field's answer. */
export const fileRefSchema = z.object({
  uploadId: z.string().min(1),
  name: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
  mimeType: z.string().min(1),
});
export type FileRef = z.infer<typeof fileRefSchema>;

/**
 * What a single answer can hold, depending on the field's value kind:
 * - text, email, textarea, date (YYYY-MM-DD): string
 * - number: number
 * - select, radio: option id (string)
 * - checkboxGroup: option ids (string[])
 * - checkbox: boolean
 * - file: FileRef[]
 */
export type AnswerValue = string | number | boolean | string[] | FileRef[];

/** Answers keyed by field id (never by name or position). */
export type Answers = Record<string, AnswerValue>;

/**
 * True for "no answer": missing, blank text, empty list, or an unticked checkbox.
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}
