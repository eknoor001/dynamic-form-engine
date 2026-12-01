import { z } from 'zod';
import { FIELD_TYPES, LIMITS, isUploadMimeType } from '../constants.js';

/**
 * The structure of a form: steps → sections → fields.
 *
 * Every step, section, field and option carries a stable, system-generated
 * `id`. Everything else (name, label, type, options, order) is editable.
 * Answers are keyed by field id, so renaming or moving a field never
 * disconnects it from saved data.
 */

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Invalid id');

/** Machine name of a field: starts with a letter; letters, digits, underscores. */
export const FIELD_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export const fieldOptionSchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1, 'Option label is required').max(200),
  value: z.string().trim().min(1, 'Option value is required').max(200),
});

export const fieldValidationRulesSchema = z.object({
  minLength: z.number().int().min(0).optional(),
  maxLength: z.number().int().min(1).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});

export const fileFieldConfigSchema = z.object({
  accept: z
    .array(z.string().refine(isUploadMimeType, 'Unsupported file type'))
    .min(1, 'Allow at least one file type'),
  maxSizeMB: z.number().positive().max(LIMITS.fileMaxSizeMB),
  maxFiles: z.number().int().min(1).max(LIMITS.fileMaxFiles),
});

export const fieldSchema = z.object({
  id: idSchema,
  name: z
    .string()
    .regex(
      FIELD_NAME_PATTERN,
      'Name must start with a letter and use only letters, digits and underscores (max 64)',
    ),
  label: z.string().trim().min(1, 'Label is required').max(200),
  type: z.enum(FIELD_TYPES),
  required: z.boolean(),
  helpText: z.string().max(500).optional(),
  placeholder: z.string().max(200).optional(),
  options: z.array(fieldOptionSchema).max(LIMITS.optionsPerField).optional(),
  validation: fieldValidationRulesSchema.optional(),
  file: fileFieldConfigSchema.optional(),
});

export const sectionSchema = z.object({
  id: idSchema,
  title: z.string().trim().max(200),
  description: z.string().max(1000).optional(),
  fields: z.array(fieldSchema).max(LIMITS.fieldsPerSection),
});

export const stepSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1, 'Step title is required').max(200),
  description: z.string().max(1000).optional(),
  sections: z.array(sectionSchema).max(LIMITS.sectionsPerStep),
});

export const formSchemaSchema = z.object({
  steps: z.array(stepSchema).max(LIMITS.stepsPerForm),
});

export type FieldOption = z.infer<typeof fieldOptionSchema>;
export type FieldValidationRules = z.infer<typeof fieldValidationRulesSchema>;
export type FileFieldConfig = z.infer<typeof fileFieldConfigSchema>;
export type FieldDefinition = z.infer<typeof fieldSchema>;
export type SectionDefinition = z.infer<typeof sectionSchema>;
export type StepDefinition = z.infer<typeof stepSchema>;
export type FormSchema = z.infer<typeof formSchemaSchema>;
