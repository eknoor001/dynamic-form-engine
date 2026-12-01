import { describe, expect, it } from 'vitest';
import { deepEqualJson, stableStringify } from './stable-stringify.js';

describe('stableStringify', () => {
  it('ignores object key order at every depth', () => {
    expect(stableStringify({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: 3 } })).toBe(
      '{"a":{"c":3,"d":[1,{"x":1,"y":2}]},"b":1}',
    );
  });

  it('keeps array order significant', () => {
    expect(deepEqualJson([1, 2], [2, 1])).toBe(false);
    expect(deepEqualJson({ a: [1, 2], b: 'x' }, { b: 'x', a: [1, 2] })).toBe(true);
  });
});
