import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSnippets } from '../tools/snippets.mjs';

const fence = String.fromCharCode(96).repeat(3);
const source = 'namespace christmas\n\npub struct Card {\n    pub recipient: str\n    pub music: u32 = 0\n}\n';
function block(code, file = 'model.blood') {
  return ['<!-- SNIPPET: ' + file + ' -->', fence + 'blood', code, fence, '<!-- END SNIPPET: ' + file + ' -->'].join('\n');
}
function read(file) {
  if (file !== 'model.blood') throw Error('Unlisted source: ' + file);
  return source;
}
test('nearby snippets use contiguous source lines and may remove indentation', () => {
  const a = block('pub struct Card {\n    pub recipient: str\n    pub music: u32 = 0\n}');
  const b = block('pub recipient: str\npub music: u32 = 0');
  assert.equal(checkSnippets(a + '\n\nAn explanation.\n\n' + b, read), 2);
});
test('a changed value or an invented gap cannot silently leave a stale teaching snippet', () => {
  assert.throws(() => checkSnippets(block('pub music: u32 = 7'), read), /no longer matches/);
  assert.throws(() => checkSnippets(block('pub struct Card {\n...\n}'), read), /no longer matches/);
});
test('snippet paths and malformed markers fail before publication', () => {
  assert.throws(() => checkSnippets(block('secret', '../private.txt'), read), /Unlisted source/);
  assert.throws(() => checkSnippets(block('pub music: u32 = 0').replace('END SNIPPET: model.blood', 'END SNIPPET: other.blood'), read), /unmatched/);
  assert.throws(() => checkSnippets('<!-- END SNIPPET: model.blood -->', read), /unmatched/);
  assert.throws(() => checkSnippets(block(''), read), /empty/);
});
test('full source listings may show the checker markers without treating them as teaching excerpts', () => {
  const listing = ['<!-- SOURCE: tools/docs.mjs -->', fence + 'javascript',
    '<!-- SNIPPET: not-a-real-source -->', fence, '<!-- END SOURCE: tools/docs.mjs -->'].join('\n');
  assert.equal(checkSnippets(listing, () => { throw Error('Should not read a full listing'); }), 0);
});

test('relative indentation is preserved, including in configuration snippets', () => {
  const yaml = 'website:\n  sidebar:\n    contents:\n      - index.md\n';
  const good = block('sidebar:\n  contents:\n    - index.md', 'docs/_smalldocs.yml');
  const bad = block('sidebar:\ncontents:\n- index.md', 'docs/_smalldocs.yml');
  assert.equal(checkSnippets(good, () => yaml), 1);
  assert.throws(() => checkSnippets(bad, () => yaml), /no longer matches/);
  assert.equal(checkSnippets(block('pub recipient: str'), () => '\tpub recipient: str'), 1);
});
