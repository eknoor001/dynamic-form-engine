import { describe, expect, it } from 'vitest';
import { FIELD_TYPES, OPTION_FIELD_TYPES, isFieldType } from './constants.js';

describe('field type constants', () => {
  it('recognises supported field types', () => {
    for (const type of FIELD_TYPES) expect(isFieldType(type)).toBe(true);
  });

  it('rejects unknown values', () => {
    expect(isFieldType('richtext')).toBe(false);
    expect(isFieldType(42)).toBe(false);
  });

  it('only lists option types that are real field types', () => {
    for (const type of OPTION_FIELD_TYPES) expect(FIELD_TYPES).toContain(type);
  });
});
