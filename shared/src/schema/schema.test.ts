import { describe, expect, it } from 'vitest';
import { field, options, schemaOf } from '../test-utils.js';
import { checkFormSchema, parseFormSchema } from './check-schema.js';
import { createEmptyFormSchema, createField } from './factories.js';
import { listFields } from './traverse.js';

const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('parseFormSchema', () => {
  it('rejects badly shaped input with paths', () => {
    const result = parseFormSchema(
      {
        steps: [{ id: 'stp_1', title: 'S', sections: [{ id: 'sec_1', title: '', fields: [{}] }] }],
      },
      'draft',
    );
    expect(result.success).toBe(false);
    expect(result.issues[0]?.path.slice(0, 5)).toEqual(['steps', 0, 'sections', 0, 'fields']);
  });

  it('rejects invalid field names and unknown types', () => {
    const bad = schemaOf([field('fld_a', { name: '1st name' })]);
    expect(parseFormSchema(bad, 'draft').success).toBe(false);

    const badType = schemaOf([{ ...field('fld_a'), type: 'richtext' as never }]);
    expect(parseFormSchema(badType, 'draft').success).toBe(false);
  });

  it('rejects file types outside the allowed list', () => {
    const schema = schemaOf([
      field('fld_f', {
        type: 'file',
        file: { accept: ['application/x-msdownload' as never], maxSizeMB: 1, maxFiles: 1 },
      }),
    ]);
    expect(parseFormSchema(schema, 'draft').success).toBe(false);
  });

  it('accepts a well-formed schema', () => {
    const result = parseFormSchema(schemaOf([field('fld_a')]), 'publish');
    expect(result).toMatchObject({ success: true, issues: [] });
  });
});

describe('checkFormSchema', () => {
  it('always rejects duplicate ids', () => {
    const schema = schemaOf([field('fld_a'), field('fld_a', { name: 'other' })]);
    expect(codes(checkFormSchema(schema, 'draft'))).toEqual(['DUPLICATE_ID']);
  });

  it('allows incomplete drafts but not incomplete publishes', () => {
    const incomplete = schemaOf([], [field('fld_c', { type: 'select', options: [] })]);
    expect(checkFormSchema(incomplete, 'draft')).toEqual([]);
    expect(codes(checkFormSchema(incomplete, 'publish'))).toEqual(['EMPTY_SECTION', 'NO_OPTIONS']);
    expect(codes(checkFormSchema({ steps: [] }, 'publish'))).toEqual(['EMPTY_FORM']);
  });

  it('requires unique field names (case-insensitive) and option values to publish', () => {
    const schema = schemaOf([
      field('fld_a', { name: 'email' }),
      field('fld_b', { name: 'Email' }),
      field('fld_c', {
        name: 'size',
        type: 'radio',
        options: [...options('Small'), { id: 'opt_x', label: 'Tiny', value: 'SMALL' }],
      }),
    ]);
    expect(codes(checkFormSchema(schema, 'publish'))).toEqual([
      'DUPLICATE_NAME',
      'DUPLICATE_OPTION',
    ]);
  });

  it('rejects min greater than max', () => {
    const schema = schemaOf([
      field('fld_a', { validation: { minLength: 10, maxLength: 5 } }),
      field('fld_b', { type: 'number', validation: { min: 10, max: 5 } }),
    ]);
    expect(codes(checkFormSchema(schema, 'draft'))).toEqual(['INVALID_RANGE', 'INVALID_RANGE']);
  });
});

describe('factories', () => {
  it('create valid, publishable building blocks with unique ids', () => {
    const schema = createEmptyFormSchema();
    schema.steps[0]?.sections[0]?.fields.push(
      createField('text'),
      createField('select'),
      createField('file'),
    );

    expect(parseFormSchema(schema, 'publish').success).toBe(true);
    const ids = listFields(schema).map((l) => l.field.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => /^fld_[0-9a-z]{12}$/.test(id))).toBe(true);
  });
});
