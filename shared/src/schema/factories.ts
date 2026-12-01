import { FILE_FIELD_DEFAULTS, type FieldType } from '../constants.js';
import { getFieldTypeInfo } from '../field-types/registry.js';
import { createId } from '../ids.js';
import type {
  FieldDefinition,
  FieldOption,
  FormSchema,
  SectionDefinition,
  StepDefinition,
} from './form-schema.js';

export function createOption(label: string, value?: string): FieldOption {
  return { id: createId('opt'), label, value: value ?? label };
}

/** A new field with sensible defaults for its type. */
export function createField(
  type: FieldType,
  overrides: Partial<FieldDefinition> = {},
): FieldDefinition {
  const id = createId('fld');
  const field: FieldDefinition = {
    id,
    name: `field_${id.slice(4, 10)}`,
    label: 'Untitled field',
    type,
    required: false,
  };
  if (getFieldTypeInfo(type).hasOptions) {
    field.options = [createOption('Option 1'), createOption('Option 2')];
  }
  if (type === 'file') {
    field.file = { ...FILE_FIELD_DEFAULTS, accept: [...FILE_FIELD_DEFAULTS.accept] };
  }
  return { ...field, ...overrides };
}

export function createSection(overrides: Partial<SectionDefinition> = {}): SectionDefinition {
  return { id: createId('sec'), title: '', fields: [], ...overrides };
}

export function createStep(overrides: Partial<StepDefinition> = {}): StepDefinition {
  return { id: createId('stp'), title: 'Untitled step', sections: [createSection()], ...overrides };
}

export function createEmptyFormSchema(): FormSchema {
  return { steps: [createStep({ title: 'Step 1' })] };
}
