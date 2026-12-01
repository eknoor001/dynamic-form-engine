import { describe, expect, it } from 'vitest';
import { field, options, schemaOf } from '../test-utils.js';
import { validateAnswers } from '../validation/answers.js';
import { migrateDraft, pruneNotices } from './migrate-draft.js';
import type { DraftState } from './types.js';

function draft(answers: DraftState['answers'], extra: Partial<DraftState> = {}): DraftState {
  return { answers, retiredAnswers: {}, notices: [], ...extra };
}

describe('migrateDraft: rules from the assignment', () => {
  it('a renamed field keeps its value (identity is the field id)', () => {
    const v1 = schemaOf([field('fld_company', { name: 'company', label: 'Company' })]);
    const v2 = schemaOf([field('fld_company', { name: 'legal_name', label: 'Legal name' })]);

    const result = migrateDraft(draft({ fld_company: 'Acme Ltd' }), v1, v2);

    expect(result.answers).toEqual({ fld_company: 'Acme Ltd' });
    expect(result.notices).toEqual([]);
    expect(result.summary.kept).toEqual(['fld_company']);
  });

  it('a field moved to another step keeps its value', () => {
    const f = field('fld_vat');
    const v1 = schemaOf([f], []);
    const v2 = schemaOf([], [f]);

    expect(migrateDraft(draft({ fld_vat: 'GB123' }), v1, v2).answers).toEqual({ fld_vat: 'GB123' });
  });

  it("a removed field's value is hidden, not destroyed", () => {
    const keep = field('fld_keep');
    const gone = field('fld_gone', { label: 'Fax number' });
    const v1 = schemaOf([keep, gone]);
    const v2 = schemaOf([keep]);

    const result = migrateDraft(draft({ fld_keep: 'a', fld_gone: '0123' }), v1, v2, {
      fromVersion: 1,
    });

    expect(result.answers).toEqual({ fld_keep: 'a' });
    expect(result.retiredAnswers.fld_gone).toEqual({
      value: '0123',
      field: gone,
      lastSeenInVersion: 1,
    });
    expect(result.summary.retired).toEqual(['fld_gone']);
  });

  it('a removed field that comes back gets its old value restored', () => {
    const gone = field('fld_fax');
    const v1 = schemaOf([gone]);
    const v2 = schemaOf([]);
    const v3 = schemaOf([field('fld_fax', { label: 'Fax (optional)' })]);

    const afterV2 = migrateDraft(draft({ fld_fax: '0123' }), v1, v2);
    const afterV3 = migrateDraft(afterV2, v2, v3);

    expect(afterV3.answers).toEqual({ fld_fax: '0123' });
    expect(afterV3.retiredAnswers).toEqual({});
    expect(afterV3.notices).toEqual([{ kind: 'RESTORED', fieldId: 'fld_fax' }]);
  });

  it('a new required field must be filled before submitting, and is announced', () => {
    const v1 = schemaOf([field('fld_name')]);
    const v2 = schemaOf([field('fld_name'), field('fld_duns', { required: true })]);

    const result = migrateDraft(draft({ fld_name: 'Acme' }), v1, v2);

    expect(result.notices).toEqual([{ kind: 'NEW_FIELD', fieldId: 'fld_duns', required: true }]);
    expect(validateAnswers(v2, result.answers)).toEqual({
      valid: false,
      errors: { fld_duns: 'This field is required' },
    });
    expect(validateAnswers(v2, { ...result.answers, fld_duns: '123456789' }).valid).toBe(true);
  });

  it('a new optional field is announced but does not block', () => {
    const v1 = schemaOf([field('fld_a')]);
    const v2 = schemaOf([field('fld_a'), field('fld_b')]);

    const result = migrateDraft(draft({ fld_a: 'x' }), v1, v2);

    expect(result.notices).toEqual([{ kind: 'NEW_FIELD', fieldId: 'fld_b', required: false }]);
    expect(validateAnswers(v2, result.answers).valid).toBe(true);
  });

  it('an empty field that became required is flagged', () => {
    const v1 = schemaOf([field('fld_phone')]);
    const v2 = schemaOf([field('fld_phone', { required: true })]);

    const result = migrateDraft(draft({}), v1, v2);

    expect(result.notices).toEqual([{ kind: 'NOW_REQUIRED', fieldId: 'fld_phone' }]);
  });
});

describe('migrateDraft: type and option changes', () => {
  it('converts text to number when the text is a number', () => {
    const v1 = schemaOf([field('fld_staff', { type: 'text' })]);
    const v2 = schemaOf([field('fld_staff', { type: 'number' })]);

    const result = migrateDraft(draft({ fld_staff: ' 42 ' }), v1, v2);

    expect(result.answers).toEqual({ fld_staff: 42 });
    expect(result.notices).toEqual([]);
    expect(result.summary.converted).toEqual(['fld_staff']);
  });

  it('asks the user to fix text that is not a number, keeping the old answer in the notice', () => {
    const v1 = schemaOf([field('fld_staff', { type: 'text' })]);
    const v2 = schemaOf([field('fld_staff', { type: 'number' })]);

    const result = migrateDraft(draft({ fld_staff: 'about fifty' }), v1, v2);

    expect(result.answers).toEqual({});
    expect(result.notices).toEqual([
      expect.objectContaining({
        kind: 'NEEDS_FIX',
        fieldId: 'fld_staff',
        previousValue: 'about fifty',
        previousDisplay: 'about fifty',
      }),
    ]);
  });

  it('keeps a choice whose option label was edited (option identity is its id)', () => {
    const v1 = schemaOf([
      field('fld_size', { type: 'select', options: options('Small', 'Large') }),
    ]);
    const renamed = options('Small', 'Large').map((o) => ({ ...o, label: `${o.label} company` }));
    const v2 = schemaOf([field('fld_size', { type: 'select', options: renamed })]);

    const result = migrateDraft(draft({ fld_size: 'opt_large' }), v1, v2);

    expect(result.answers).toEqual({ fld_size: 'opt_large' });
    expect(result.notices).toEqual([]);
  });

  it('asks the user to fix a choice whose option was removed, showing the old label', () => {
    const v1 = schemaOf([field('fld_size', { type: 'radio', options: options('Small', 'Large') })]);
    const v2 = schemaOf([field('fld_size', { type: 'radio', options: options('Small') })]);

    const result = migrateDraft(draft({ fld_size: 'opt_large' }), v1, v2);

    expect(result.answers).toEqual({});
    expect(result.notices).toEqual([
      expect.objectContaining({ kind: 'NEEDS_FIX', fieldId: 'fld_size', previousDisplay: 'Large' }),
    ]);
  });

  it('turns a single choice into a one-item multiple choice', () => {
    const v1 = schemaOf([field('fld_c', { type: 'select', options: options('A', 'B') })]);
    const v2 = schemaOf([field('fld_c', { type: 'checkboxGroup', options: options('A', 'B') })]);

    expect(migrateDraft(draft({ fld_c: 'opt_a' }), v1, v2).answers).toEqual({ fld_c: ['opt_a'] });
  });

  it('flags a multiple choice with several picks that became single choice', () => {
    const v1 = schemaOf([field('fld_c', { type: 'checkboxGroup', options: options('A', 'B') })]);
    const v2 = schemaOf([field('fld_c', { type: 'radio', options: options('A', 'B') })]);

    const result = migrateDraft(draft({ fld_c: ['opt_a', 'opt_b'] }), v1, v2);

    expect(result.answers).toEqual({});
    expect(result.notices[0]).toMatchObject({ kind: 'NEEDS_FIX', previousDisplay: 'A, B' });
  });

  it('flags a multiple choice when one of its picks was removed', () => {
    const v1 = schemaOf([field('fld_c', { type: 'checkboxGroup', options: options('A', 'B') })]);
    const v2 = schemaOf([field('fld_c', { type: 'checkboxGroup', options: options('A') })]);

    const result = migrateDraft(draft({ fld_c: ['opt_a', 'opt_b'] }), v1, v2);

    expect(result.notices[0]).toMatchObject({ kind: 'NEEDS_FIX', fieldId: 'fld_c' });
    expect(result.notices[0]).toHaveProperty('reason', expect.stringContaining('"B"'));
  });

  it('maps free text onto a matching option when text becomes a choice', () => {
    const v1 = schemaOf([field('fld_country', { type: 'text' })]);
    const v2 = schemaOf([
      field('fld_country', { type: 'select', options: options('India', 'Germany') }),
    ]);

    expect(migrateDraft(draft({ fld_country: 'india' }), v1, v2).answers).toEqual({
      fld_country: 'opt_india',
    });
  });

  it('turns a choice into its label when a choice becomes text', () => {
    const v1 = schemaOf([field('fld_c', { type: 'select', options: options('India') })]);
    const v2 = schemaOf([field('fld_c', { type: 'text' })]);

    expect(migrateDraft(draft({ fld_c: 'opt_india' }), v1, v2).answers).toEqual({ fld_c: 'India' });
  });

  it('keeps a value that broke a tightened rule, but asks for a fix', () => {
    const v1 = schemaOf([field('fld_bio', { type: 'textarea' })]);
    const v2 = schemaOf([field('fld_bio', { type: 'textarea', validation: { maxLength: 5 } })]);

    const result = migrateDraft(draft({ fld_bio: 'far too long' }), v1, v2);

    expect(result.answers).toEqual({ fld_bio: 'far too long' });
    expect(result.notices).toEqual([
      { kind: 'NEEDS_FIX', fieldId: 'fld_bio', reason: 'Must be at most 5 characters' },
    ]);
  });

  it('flags an uploaded file whose type is no longer allowed', () => {
    const file = { uploadId: 'up_1', name: 'logo.png', size: 1000, mimeType: 'image/png' };
    const v1 = schemaOf([field('fld_doc', { type: 'file' })]);
    const v2 = schemaOf([
      field('fld_doc', {
        type: 'file',
        file: { accept: ['application/pdf'], maxSizeMB: 5, maxFiles: 1 },
      }),
    ]);

    const result = migrateDraft(draft({ fld_doc: [file] }), v1, v2);

    expect(result.answers).toEqual({ fld_doc: [file] });
    expect(result.notices[0]).toMatchObject({
      kind: 'NEEDS_FIX',
      reason: '"logo.png" is not an allowed file type',
    });
  });

  it('cannot turn a checkbox into a text answer', () => {
    const v1 = schemaOf([field('fld_ok', { type: 'checkbox' })]);
    const v2 = schemaOf([field('fld_ok', { type: 'text' })]);

    const result = migrateDraft(draft({ fld_ok: true }), v1, v2);

    expect(result.answers).toEqual({});
    expect(result.notices[0]).toMatchObject({ kind: 'NEEDS_FIX', previousDisplay: 'Yes' });
  });
});

describe('migrateDraft: behaviour', () => {
  it('does not modify its inputs', () => {
    const v1 = schemaOf([field('fld_a'), field('fld_b')]);
    const v2 = schemaOf([field('fld_a', { type: 'number' })]);
    const state = draft({ fld_a: '1', fld_b: 'x' });
    const snapshot = structuredClone(state);
    const schemas = structuredClone([v1, v2]);

    migrateDraft(state, v1, v2);

    expect(state).toEqual(snapshot);
    expect([v1, v2]).toEqual(schemas);
  });

  it('is a no-op when the version did not change', () => {
    const v1 = schemaOf([field('fld_a'), field('fld_b', { required: true })]);
    const state = draft({ fld_a: 'x' });

    const result = migrateDraft(state, v1, v1);

    expect(result.changed).toBe(false);
    expect(result.answers).toEqual({ fld_a: 'x' });
    expect(result.notices).toEqual([]);
  });

  it('migrates straight across several versions', () => {
    const v1 = schemaOf([field('fld_a', { type: 'text' }), field('fld_b')]);
    const v3 = schemaOf([field('fld_a', { type: 'number', name: 'amount' }), field('fld_c')]);

    const result = migrateDraft(draft({ fld_a: '7', fld_b: 'y' }), v1, v3);

    expect(result.answers).toEqual({ fld_a: 7 });
    expect(Object.keys(result.retiredAnswers)).toEqual(['fld_b']);
    expect(result.summary.newFields).toEqual(['fld_c']);
  });

  it('keeps older notices that are still unresolved and drops resolved ones', () => {
    const v1 = schemaOf([field('fld_a', { required: true }), field('fld_b', { required: true })]);
    const v2 = schemaOf([
      field('fld_a', { required: true }),
      field('fld_b', { required: true }),
      field('fld_c'),
    ]);
    const state = draft(
      { fld_b: 'filled in since' },
      {
        notices: [
          { kind: 'NEW_FIELD', fieldId: 'fld_a', required: true },
          { kind: 'NEW_FIELD', fieldId: 'fld_b', required: true },
        ],
      },
    );

    const result = migrateDraft(state, v1, v2);

    expect(result.notices).toEqual([
      { kind: 'NEW_FIELD', fieldId: 'fld_a', required: true },
      { kind: 'NEW_FIELD', fieldId: 'fld_c', required: false },
    ]);
  });
});

describe('pruneNotices', () => {
  const schema = schemaOf([field('fld_n', { type: 'number', validation: { max: 10 } })]);

  it('keeps a fix notice while the value is still invalid', () => {
    const notices = [{ kind: 'NEEDS_FIX' as const, fieldId: 'fld_n', reason: 'too big' }];
    expect(pruneNotices(schema, { fld_n: 50 }, notices)).toEqual(notices);
  });

  it('drops a fix notice once the value is valid', () => {
    const notices = [{ kind: 'NEEDS_FIX' as const, fieldId: 'fld_n', reason: 'too big' }];
    expect(pruneNotices(schema, { fld_n: 5 }, notices)).toEqual([]);
  });

  it('drops notices for fields that no longer exist', () => {
    expect(pruneNotices(schema, {}, [{ kind: 'NOW_REQUIRED', fieldId: 'fld_gone' }])).toEqual([]);
  });
});
