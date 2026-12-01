import { z } from 'zod';
import { FILE_FIELD_DEFAULTS } from '../constants.js';
import { fileRefSchema, isEmptyValue } from '../answers/types.js';
import { getFieldTypeInfo } from '../field-types/registry.js';
import type { FieldDefinition, FileFieldConfig } from '../schema/form-schema.js';

export const REQUIRED_MESSAGE = 'This field is required';

/** A file field's upload rules, falling back to the defaults. */
export function getFileConfig(field: FieldDefinition): FileFieldConfig {
  return field.file ?? FILE_FIELD_DEFAULTS;
}

function textSchema(field: FieldDefinition) {
  const info = getFieldTypeInfo(field.type);
  const rules = field.validation ?? {};
  const hardMax = info.hardMaxLength ?? Number.MAX_SAFE_INTEGER;
  const max = Math.min(rules.maxLength ?? hardMax, hardMax);

  let schema = z.string('Must be text').max(max, `Must be at most ${max} characters`);
  if (rules.minLength !== undefined && rules.minLength > 0) {
    schema = schema.refine(
      (v) => v.trim().length >= (rules.minLength ?? 0),
      `Must be at least ${rules.minLength} characters`,
    );
  }
  return schema;
}

function optionIdsOf(field: FieldDefinition): Set<string> {
  return new Set((field.options ?? []).map((o) => o.id));
}

/** Zod schema for the value of one field, before the required / empty handling. */
function valueSchema(field: FieldDefinition): z.ZodType {
  switch (field.type) {
    case 'text':
    case 'textarea':
      return textSchema(field);

    case 'email':
      return z
        .email('Enter a valid email address')
        .max(getFieldTypeInfo('email').hardMaxLength ?? 254);

    case 'number': {
      let schema = z.number('Must be a number');
      const { min, max } = field.validation ?? {};
      if (min !== undefined) schema = schema.min(min, `Must be at least ${min}`);
      if (max !== undefined) schema = schema.max(max, `Must be at most ${max}`);
      return schema;
    }

    case 'date':
      return z.iso.date('Enter a valid date');

    case 'select':
    case 'radio': {
      const ids = optionIdsOf(field);
      return z
        .string('Choose an option')
        .refine((id) => ids.has(id), 'Choose one of the available options');
    }

    case 'checkboxGroup': {
      const ids = optionIdsOf(field);
      return z
        .array(z.string(), 'Choose options')
        .refine((v) => v.every((id) => ids.has(id)), 'Choose only from the available options')
        .refine((v) => new Set(v).size === v.length, 'Each option can be chosen only once');
    }

    case 'checkbox':
      return z.boolean('Must be checked or unchecked');

    case 'file': {
      const config = getFileConfig(field);
      const accept = new Set<string>(config.accept);
      const maxBytes = config.maxSizeMB * 1024 * 1024;
      return z
        .array(fileRefSchema, 'Upload a file')
        .max(
          config.maxFiles,
          `Upload at most ${config.maxFiles} file${config.maxFiles === 1 ? '' : 's'}`,
        )
        .superRefine((files, ctx) => {
          for (const file of files) {
            if (!accept.has(file.mimeType)) {
              ctx.addIssue({
                code: 'custom',
                message: `"${file.name}" is not an allowed file type`,
              });
            } else if (file.size > maxBytes) {
              ctx.addIssue({
                code: 'custom',
                message: `"${file.name}" is larger than ${config.maxSizeMB} MB`,
              });
            }
          }
        });
    }
  }
}

/**
 * Zod schema for one field's answer. Empty answers ('' / [] / unticked) are
 * treated as "no answer", which is fine unless the field is required.
 */
export function fieldValueSchema(field: FieldDefinition): z.ZodType {
  const base = z.preprocess(
    (v) => (isEmptyValue(v) ? undefined : v),
    valueSchema(field).optional(),
  );
  return field.required ? base.refine((v) => v !== undefined, REQUIRED_MESSAGE) : base;
}

/**
 * Error messages for one answer (empty array when valid). With
 * `ignoreRequired`, an empty answer is always accepted. The migration engine
 * uses that to check whether a kept answer still fits its field's new rules.
 */
export function validateFieldValue(
  field: FieldDefinition,
  value: unknown,
  options: { ignoreRequired?: boolean } = {},
): string[] {
  const target = options.ignoreRequired ? { ...field, required: false } : field;
  const result = fieldValueSchema(target).safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}
