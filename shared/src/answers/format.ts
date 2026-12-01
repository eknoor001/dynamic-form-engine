import { getFieldTypeInfo } from '../field-types/registry.js';
import type { FieldDefinition } from '../schema/form-schema.js';
import { isEmptyValue, type AnswerValue, type FileRef } from './types.js';

function optionLabel(field: FieldDefinition, optionId: unknown): string {
  const option = field.options?.find((o) => o.id === optionId);
  return option ? option.label : String(optionId);
}

/**
 * Human-readable text for an answer, using the given field definition's
 * labels. Pass the field from the version the answer belongs to.
 */
export function formatAnswer(field: FieldDefinition, value: AnswerValue | undefined): string {
  if (value === undefined || (isEmptyValue(value) && field.type !== 'checkbox')) return '';

  switch (getFieldTypeInfo(field.type).valueKind) {
    case 'option':
      return optionLabel(field, value);
    case 'options':
      return Array.isArray(value) ? value.map((id) => optionLabel(field, id)).join(', ') : '';
    case 'boolean':
      return value === true ? 'Yes' : 'No';
    case 'files':
      return Array.isArray(value)
        ? (value as FileRef[]).map((file) => file?.name ?? '').join(', ')
        : '';
    default:
      return Array.isArray(value) ? value.join(', ') : String(value);
  }
}
