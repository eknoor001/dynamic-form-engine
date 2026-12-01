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

/**
 * File types an admin may allow on a file field. The server checks the real
 * content (magic bytes) of every upload against this list, not the extension.
 */
export const UPLOAD_MIME_TYPES = {
  'application/pdf': { label: 'PDF', extensions: ['.pdf'] },
  'image/png': { label: 'PNG image', extensions: ['.png'] },
  'image/jpeg': { label: 'JPEG image', extensions: ['.jpg', '.jpeg'] },
  'image/webp': { label: 'WebP image', extensions: ['.webp'] },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    label: 'Word document',
    extensions: ['.docx'],
  },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    label: 'Excel spreadsheet',
    extensions: ['.xlsx'],
  },
} as const;
export type UploadMimeType = keyof typeof UPLOAD_MIME_TYPES;
export const UPLOAD_MIME_TYPE_LIST = Object.keys(UPLOAD_MIME_TYPES) as UploadMimeType[];

export function isUploadMimeType(value: unknown): value is UploadMimeType {
  return typeof value === 'string' && Object.hasOwn(UPLOAD_MIME_TYPES, value);
}

/** Hard limits that no form configuration can exceed. */
export const LIMITS = {
  textMaxLength: 500,
  textareaMaxLength: 5000,
  emailMaxLength: 254,
  fileMaxSizeMB: 25,
  fileMaxFiles: 10,
  stepsPerForm: 50,
  sectionsPerStep: 50,
  fieldsPerSection: 200,
  optionsPerField: 200,
} as const;

/** Defaults for a newly created file field. */
export const FILE_FIELD_DEFAULTS = {
  accept: ['application/pdf', 'image/png', 'image/jpeg'] as UploadMimeType[],
  maxSizeMB: 5,
  maxFiles: 1,
};
