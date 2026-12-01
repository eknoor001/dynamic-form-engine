import { describe, expect, it } from 'vitest';
import { field, options, schemaOf } from '../test-utils.js';
import { buildAnswersSchema, pickAnswers, validateAnswers } from './answers.js';
import { validateFieldValue } from './field-value.js';

const errors = (f: Parameters<typeof validateFieldValue>[0], value: unknown) =>
  validateFieldValue(f, value);

describe('validateFieldValue', () => {
  it('treats blank text, empty lists and unticked boxes as no answer', () => {
    for (const value of [undefined, null, '', '   ', []]) {
      expect(errors(field('f', { required: true }), value)).toEqual(['This field is required']);
      expect(errors(field('f'), value)).toEqual([]);
    }
    expect(errors(field('f', { type: 'checkbox', required: true }), false)).toEqual([
      'This field is required',
    ]);
    expect(errors(field('f', { type: 'checkbox', required: true }), true)).toEqual([]);
  });

  it('applies text length rules, capped by the hard limit', () => {
    const f = field('f', { validation: { minLength: 3, maxLength: 5 } });
    expect(errors(f, 'ab')).toEqual(['Must be at least 3 characters']);
    expect(errors(f, 'abcdef')).toEqual(['Must be at most 5 characters']);
    expect(errors(f, 'abcd')).toEqual([]);
    expect(errors(field('f', { validation: { maxLength: 100_000 } }), 'x'.repeat(501))).toEqual([
      'Must be at most 500 characters',
    ]);
  });

  it('checks emails, numbers and dates', () => {
    expect(errors(field('f', { type: 'email' }), 'not-an-email')).toEqual([
      'Enter a valid email address',
    ]);
    expect(errors(field('f', { type: 'email' }), 'a@b.co')).toEqual([]);

    const n = field('f', { type: 'number', validation: { min: 1, max: 10 } });
    expect(errors(n, '5')).toEqual(['Must be a number']);
    expect(errors(n, 0)).toEqual(['Must be at least 1']);
    expect(errors(n, 11)).toEqual(['Must be at most 10']);
    expect(errors(n, Number.NaN)).toEqual(['Must be a number']);
    expect(errors(n, 10)).toEqual([]);

    expect(errors(field('f', { type: 'date' }), '2026-02-30')).toEqual(['Enter a valid date']);
    expect(errors(field('f', { type: 'date' }), '2026-12-01')).toEqual([]);
  });

  it('only accepts option ids that exist on the field', () => {
    const single = field('f', { type: 'select', options: options('A', 'B') });
    expect(errors(single, 'opt_a')).toEqual([]);
    expect(errors(single, 'a')).toEqual(['Choose one of the available options']);

    const multi = field('f', { type: 'checkboxGroup', options: options('A', 'B') });
    expect(errors(multi, ['opt_a', 'opt_b'])).toEqual([]);
    expect(errors(multi, ['opt_a', 'opt_z'])).toEqual(['Choose only from the available options']);
    expect(errors(multi, ['opt_a', 'opt_a'])).toEqual(['Each option can be chosen only once']);
  });

  it('enforces allowed file types, size and count', () => {
    const f = field('f', {
      type: 'file',
      file: { accept: ['application/pdf'], maxSizeMB: 1, maxFiles: 1 },
    });
    const pdf = { uploadId: 'u1', name: 'a.pdf', size: 1000, mimeType: 'application/pdf' };

    expect(errors(f, [pdf])).toEqual([]);
    expect(errors(f, [{ ...pdf, name: 'a.png', mimeType: 'image/png' }])).toEqual([
      '"a.png" is not an allowed file type',
    ]);
    expect(errors(f, [{ ...pdf, size: 2 * 1024 * 1024 }])).toEqual(['"a.pdf" is larger than 1 MB']);
    expect(errors(f, [pdf, { ...pdf, uploadId: 'u2' }])).toEqual(['Upload at most 1 file']);
  });

  it('can ignore "required" to check only whether a value fits', () => {
    expect(
      validateFieldValue(field('f', { required: true }), '', { ignoreRequired: true }),
    ).toEqual([]);
  });
});

describe('validateAnswers', () => {
  const schema = schemaOf(
    [field('fld_name', { required: true })],
    [field('fld_age', { type: 'number', required: true })],
  );

  it('reports the first error per field, keyed by field id', () => {
    expect(validateAnswers(schema, {})).toEqual({
      valid: false,
      errors: { fld_name: 'This field is required', fld_age: 'This field is required' },
    });
  });

  it('can validate a single step', () => {
    expect(validateAnswers(schema, { fld_name: 'Ada' }, { stepId: 'stp_1' })).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('builds a zod object usable as a form resolver', () => {
    const parsed = buildAnswersSchema(schema).safeParse({ fld_name: 'Ada', fld_age: 36, junk: 1 });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ fld_name: 'Ada', fld_age: 36 });
  });
});

describe('pickAnswers', () => {
  it('keeps only non-empty answers for fields in the schema', () => {
    const schema = schemaOf([field('fld_a'), field('fld_b')]);
    expect(pickAnswers(schema, { fld_a: 'x', fld_b: '', fld_old: 'y' })).toEqual({ fld_a: 'x' });
  });
});
