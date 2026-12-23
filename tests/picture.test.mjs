import test from 'node:test';
import assert from 'node:assert/strict';
import { wrap } from '../web/picture.js';

const context = { measureText: text => ({ width: Array.from(text).length * 10 }) };
test('picture wrapping preserves paragraphs and splits long words', () => {
  assert.deepEqual(wrap(context, 'A quiet day\n\nSnow', 80), ['A quiet', 'day', '', 'Snow']);
  assert.deepEqual(wrap(context, 'abcdefghij', 40), ['abcd', 'efgh', 'ij']);
});
test('picture wrapping keeps combined emoji and accents together', () => {
  const family = '👨‍👩‍👧‍👦';
  assert.deepEqual(wrap(context, family + family, 80), [family, family]);
  assert.deepEqual(wrap(context, 'e\u0301e\u0301', 20), ['e\u0301', 'e\u0301']);
});
