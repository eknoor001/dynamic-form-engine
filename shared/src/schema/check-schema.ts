import { getFieldTypeInfo } from '../field-types/registry.js';
import { formSchemaSchema, type FormSchema } from './form-schema.js';

/**
 * `draft`: rules that must hold for any saved admin draft (shape, unique ids,
 * sane min/max). `publish`: adds the rules a form needs before users see it
 * (no empty steps/sections, unique field names, choice fields have options).
 */
export type SchemaCheckMode = 'draft' | 'publish';

export interface SchemaIssue {
  path: (string | number)[];
  code: string;
  message: string;
}

export type ParseFormSchemaResult =
  | { success: true; data: FormSchema; issues: [] }
  | { success: false; data?: undefined; issues: SchemaIssue[] };

/** Validate unknown input (e.g. a request body) as a form schema. */
export function parseFormSchema(input: unknown, mode: SchemaCheckMode): ParseFormSchemaResult {
  const parsed = formSchemaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.filter((p): p is string | number => typeof p !== 'symbol'),
        code: 'INVALID_SHAPE',
        message: issue.message,
      })),
    };
  }
  const issues = checkFormSchema(parsed.data, mode);
  return issues.length === 0
    ? { success: true, data: parsed.data, issues: [] }
    : { success: false, issues };
}

/** Semantic checks on an already well-shaped schema. */
export function checkFormSchema(schema: FormSchema, mode: SchemaCheckMode): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const add = (path: (string | number)[], code: string, message: string) =>
    issues.push({ path, code, message });

  const seenIds = new Set<string>();
  const checkId = (id: string, path: (string | number)[]) => {
    if (seenIds.has(id)) add([...path, 'id'], 'DUPLICATE_ID', `Duplicate id "${id}"`);
    seenIds.add(id);
  };
  const seenNames = new Map<string, string>();

  if (mode === 'publish' && schema.steps.length === 0) {
    add(['steps'], 'EMPTY_FORM', 'A form needs at least one step');
  }

  schema.steps.forEach((step, si) => {
    const stepPath = ['steps', si];
    checkId(step.id, stepPath);
    if (mode === 'publish' && step.sections.length === 0) {
      add(stepPath, 'EMPTY_STEP', `Step "${step.title}" has no sections`);
    }

    step.sections.forEach((section, ci) => {
      const sectionPath = [...stepPath, 'sections', ci];
      checkId(section.id, sectionPath);
      if (mode === 'publish' && section.fields.length === 0) {
        add(sectionPath, 'EMPTY_SECTION', `A section in step "${step.title}" has no fields`);
      }

      section.fields.forEach((field, fi) => {
        const fieldPath = [...sectionPath, 'fields', fi];
        checkId(field.id, fieldPath);
        const info = getFieldTypeInfo(field.type);

        if (mode === 'publish') {
          const key = field.name.toLowerCase();
          const other = seenNames.get(key);
          if (other !== undefined) {
            add(
              [...fieldPath, 'name'],
              'DUPLICATE_NAME',
              `Field name "${field.name}" is already used by "${other}"`,
            );
          } else {
            seenNames.set(key, field.label);
          }
        }

        if (info.hasOptions) {
          const options = field.options ?? [];
          if (mode === 'publish' && options.length === 0) {
            add(
              [...fieldPath, 'options'],
              'NO_OPTIONS',
              `"${field.label}" needs at least one option`,
            );
          }
          const optionIds = new Set<string>();
          const optionValues = new Set<string>();
          options.forEach((option, oi) => {
            const optionPath = [...fieldPath, 'options', oi];
            if (optionIds.has(option.id)) {
              add([...optionPath, 'id'], 'DUPLICATE_ID', `Duplicate option id "${option.id}"`);
            }
            optionIds.add(option.id);
            const value = option.value.toLowerCase();
            if (mode === 'publish' && optionValues.has(value)) {
              add(
                [...optionPath, 'value'],
                'DUPLICATE_OPTION',
                `"${field.label}" has the option value "${option.value}" more than once`,
              );
            }
            optionValues.add(value);
          });
        }

        const rules = field.validation;
        if (rules?.minLength !== undefined && rules.maxLength !== undefined) {
          if (rules.minLength > rules.maxLength) {
            add(
              [...fieldPath, 'validation'],
              'INVALID_RANGE',
              `"${field.label}": minimum length is greater than maximum length`,
            );
          }
        }
        if (rules?.min !== undefined && rules.max !== undefined && rules.min > rules.max) {
          add(
            [...fieldPath, 'validation'],
            'INVALID_RANGE',
            `"${field.label}": minimum is greater than maximum`,
          );
        }
      });
    });
  });

  return issues;
}
