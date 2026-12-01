import { describe, expect, it } from 'vitest';
import { formatAnswer } from '../answers/format.js';
import { FIELD_TYPES } from '../constants.js';
import { field, options } from '../test-utils.js';
import { convertValue } from './convert.js';
import { FIELD_TYPE_INFO } from './registry.js';

describe('convertValue', () => {
  it('passes empty answers through as no answer', () => {
    expect(convertValue('', field('a'), field('a', { type: 'number' }))).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('moves freely between text-like types', () => {
    for (const [from, to] of [
      ['text', 'textarea'],
      ['textarea', 'text'],
      ['text', 'email'],
      ['date', 'text'],
    ] as const) {
      expect(convertValue('abc', field('a', { type: from }), field('a', { type: to }))).toEqual({
        ok: true,
        value: 'abc',
      });
    }
  });

  it('converts numbers to text and valid text dates to dates', () => {
    expect(convertValue(3.5, field('a', { type: 'number' }), field('a'))).toEqual({
      ok: true,
      value: '3.5',
    });
    expect(convertValue('2026-01-31', field('a'), field('a', { type: 'date' }))).toEqual({
      ok: true,
      value: '2026-01-31',
    });
    expect(convertValue('31/01/2026', field('a'), field('a', { type: 'date' })).ok).toBe(false);
    expect(convertValue('', field('a'), field('a', { type: 'date' })).ok).toBe(true);
  });

  it('refuses values whose stored shape does not match the field type', () => {
    expect(convertValue(5, field('a', { type: 'text' }), field('a')).ok).toBe(false);
    expect(convertValue('x', field('a', { type: 'file' }), field('a', { type: 'file' })).ok).toBe(
      false,
    );
  });

  it('never converts files into anything else or anything into files', () => {
    const file = [{ uploadId: 'u', name: 'a.pdf', size: 1, mimeType: 'application/pdf' }];
    expect(convertValue(file, field('a', { type: 'file' }), field('a')).ok).toBe(false);
    expect(convertValue('a.pdf', field('a'), field('a', { type: 'file' })).ok).toBe(false);
  });

  it('matches text to options by label or value, case-insensitively', () => {
    const to = field('a', { type: 'checkboxGroup', options: options('Red', 'Blue') });
    expect(convertValue('BLUE', field('a'), to)).toEqual({ ok: true, value: ['opt_blue'] });
    expect(convertValue('green', field('a'), to).ok).toBe(false);
  });
});

describe('field type registry', () => {
  it('describes every field type', () => {
    expect(Object.keys(FIELD_TYPE_INFO).sort()).toEqual([...FIELD_TYPES].sort());
  });
});

describe('formatAnswer', () => {
  it('uses the labels of the given field version', () => {
    const f = field('a', { type: 'checkboxGroup', options: options('Red', 'Blue') });
    expect(formatAnswer(f, ['opt_red', 'opt_blue'])).toBe('Red, Blue');
    expect(formatAnswer(f, ['opt_gone'])).toBe('opt_gone');
    expect(formatAnswer(field('b', { type: 'checkbox' }), false)).toBe('No');
    expect(formatAnswer(field('c'), undefined)).toBe('');
  });
});
