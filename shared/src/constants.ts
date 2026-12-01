/** Roles a user account can have. */
export const USER_ROLES = ['admin', 'user'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * Field types the engine supports. The renderer, validation builder and
 * migration engine are all driven from this list.
 */
export const FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'email',
  'date',
  'select',
  'radio',
  'checkboxGroup',
  'checkbox',
  'file',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** Field types whose value must be one (or more) of the field's options. */
export const OPTION_FIELD_TYPES = [
  'select',
  'radio',
  'checkboxGroup',
] as const satisfies readonly FieldType[];

export function isFieldType(value: unknown): value is FieldType {
  return typeof value === 'string' && (FIELD_TYPES as readonly string[]).includes(value);
}
