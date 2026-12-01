import type { FieldDefinition, FormSchema } from './form-schema.js';

export interface FieldLocation {
  field: FieldDefinition;
  stepId: string;
  stepIndex: number;
  sectionId: string;
  sectionIndex: number;
  fieldIndex: number;
}

/** All fields of a form in display order, with where each one sits. */
export function listFields(schema: FormSchema): FieldLocation[] {
  const out: FieldLocation[] = [];
  schema.steps.forEach((step, stepIndex) => {
    step.sections.forEach((section, sectionIndex) => {
      section.fields.forEach((field, fieldIndex) => {
        out.push({
          field,
          stepId: step.id,
          stepIndex,
          sectionId: section.id,
          sectionIndex,
          fieldIndex,
        });
      });
    });
  });
  return out;
}

/** Field definitions keyed by field id. */
export function getFieldMap(schema: FormSchema): Map<string, FieldDefinition> {
  return new Map(listFields(schema).map(({ field }) => [field.id, field]));
}

/** Fields belonging to one step, in display order. */
export function getStepFields(schema: FormSchema, stepId: string): FieldDefinition[] {
  return listFields(schema)
    .filter((location) => location.stepId === stepId)
    .map((location) => location.field);
}
