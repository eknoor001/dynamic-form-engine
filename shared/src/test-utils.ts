import type { FieldDefinition, FieldOption, FormSchema } from './schema/form-schema.js';

/** Test helper: a field with a fixed id and minimal defaults. */
export function field(id: string, overrides: Partial<FieldDefinition> = {}): FieldDefinition {
  return {
    id,
    name: id.replace(/^fld_/, ''),
    label: id,
    type: 'text',
    required: false,
    ...overrides,
  };
}

export function options(...labels: string[]): FieldOption[] {
  return labels.map((label) => ({
    id: `opt_${label.toLowerCase()}`,
    label,
    value: label.toLowerCase(),
  }));
}

/** Test helper: one field list per step, each step with a single section. */
export function schemaOf(...steps: FieldDefinition[][]): FormSchema {
  return {
    steps: steps.map((fields, i) => ({
      id: `stp_${i + 1}`,
      title: `Step ${i + 1}`,
      sections: [{ id: `sec_${i + 1}`, title: '', fields }],
    })),
  };
}
