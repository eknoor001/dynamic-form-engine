import type { FieldDefinition, FormSchema } from '@dfe/shared';
import { describe, expect, it } from 'vitest';
import { carryUnsavedEdits } from './carry-unsaved';

const schema = (...fields: FieldDefinition[]): FormSchema => ({
  steps: [{ id: 'stp_1', title: 'S', sections: [{ id: 'sec_1', title: '', fields }] }],
});
const text = (id: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  id,
  name: id,
  label: id,
  type: 'text',
  required: false,
  ...extra,
});

describe('carryUnsavedEdits', () => {
  it('re-applies edits that were not saved yet on top of the migrated answers', () => {
    const v1 = schema(text('a'), text('b'));
    const v2 = schema(text('a', { label: 'Renamed' }), text('b'));
    const result = carryUnsavedEdits(
      v1,
      v2,
      { a: 'saved', b: 'x' },
      { a: 'typed later', b: 'x' },
      { a: 'saved', b: 'x' },
    );
    expect(result).toEqual({ answers: { a: 'typed later', b: 'x' }, carried: ['a'] });
  });

  it('converts an edit when the field type changed, and skips it when it cannot fit', () => {
    const v1 = schema(text('n'), text('m'));
    const v2 = schema(text('n', { type: 'number' }), text('m', { type: 'number' }));
    const result = carryUnsavedEdits(v1, v2, {}, { n: '42', m: 'lots' }, {});
    expect(result).toEqual({ answers: { n: 42 }, carried: ['n'] });
  });

  it('ignores edits to fields that were removed', () => {
    const result = carryUnsavedEdits(schema(text('gone')), schema(), {}, { gone: 'typed' }, {});
    expect(result).toEqual({ answers: {}, carried: [] });
  });

  it('carries a cleared answer as a removal', () => {
    const v = schema(text('a'));
    const result = carryUnsavedEdits(v, v, { a: 'old' }, {}, { a: 'old' });
    expect(result).toEqual({ answers: {}, carried: ['a'] });
  });
});
