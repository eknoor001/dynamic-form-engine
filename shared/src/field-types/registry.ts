import { LIMITS, type FieldType } from '../constants.js';

/**
 * The shape of the value a field stores. Conversions between field types are
 * decided by value kind, so adding a new field type usually means only adding
 * an entry here (plus a UI component on the client).
 */
export type ValueKind = 'text' | 'number' | 'date' | 'option' | 'options' | 'boolean' | 'files';

export interface FieldTypeInfo {
  type: FieldType;
  /** Human-readable name shown in the builder. */
  label: string;
  valueKind: ValueKind;
  /** The field has a list of options to choose from. */
  hasOptions: boolean;
  /** minLength / maxLength rules apply. */
  supportsLength: boolean;
  /** min / max rules apply. */
  supportsRange: boolean;
  /** Upper bound on text length, regardless of the admin's settings. */
  hardMaxLength?: number;
}

export const FIELD_TYPE_INFO: Record<FieldType, FieldTypeInfo> = {
  text: {
    type: 'text',
    label: 'Short text',
    valueKind: 'text',
    hasOptions: false,
    supportsLength: true,
    supportsRange: false,
    hardMaxLength: LIMITS.textMaxLength,
  },
  textarea: {
    type: 'textarea',
    label: 'Long text',
    valueKind: 'text',
    hasOptions: false,
    supportsLength: true,
    supportsRange: false,
    hardMaxLength: LIMITS.textareaMaxLength,
  },
  email: {
    type: 'email',
    label: 'Email',
    valueKind: 'text',
    hasOptions: false,
    supportsLength: false,
    supportsRange: false,
    hardMaxLength: LIMITS.emailMaxLength,
  },
  number: {
    type: 'number',
    label: 'Number',
    valueKind: 'number',
    hasOptions: false,
    supportsLength: false,
    supportsRange: true,
  },
  date: {
    type: 'date',
    label: 'Date',
    valueKind: 'date',
    hasOptions: false,
    supportsLength: false,
    supportsRange: false,
  },
  select: {
    type: 'select',
    label: 'Dropdown',
    valueKind: 'option',
    hasOptions: true,
    supportsLength: false,
    supportsRange: false,
  },
  radio: {
    type: 'radio',
    label: 'Single choice',
    valueKind: 'option',
    hasOptions: true,
    supportsLength: false,
    supportsRange: false,
  },
  checkboxGroup: {
    type: 'checkboxGroup',
    label: 'Multiple choice',
    valueKind: 'options',
    hasOptions: true,
    supportsLength: false,
    supportsRange: false,
  },
  checkbox: {
    type: 'checkbox',
    label: 'Checkbox',
    valueKind: 'boolean',
    hasOptions: false,
    supportsLength: false,
    supportsRange: false,
  },
  file: {
    type: 'file',
    label: 'File upload',
    valueKind: 'files',
    hasOptions: false,
    supportsLength: false,
    supportsRange: false,
  },
};

export function getFieldTypeInfo(type: FieldType): FieldTypeInfo {
  return FIELD_TYPE_INFO[type];
}
