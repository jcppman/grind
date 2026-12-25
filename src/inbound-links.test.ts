import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rewriteLinks } from './inbound-links.ts';

const FOLDER = [{ from: '/s/app/b', to: '/s/_archive/app/b' }];
const rewrite = (body: string, moves = FOLDER) => rewriteLinks(body, '/s/app/a/ledger.md', moves);

test('every form of link into the moved init is rewritten', () => {
  for (const [before, after] of [
    ['[b](../b/ledger.md)', '[b](../../_archive/app/b/ledger.md)'],
    ['[b](../b/) [b](../b)', '[b](../../_archive/app/b/) [b](../../_archive/app/b)'],
    ['[b](../b/ledger.md#a\\(b\\) "Title")', '[b](../../_archive/app/b/ledger.md#a\\(b\\) "Title")'],
    ['[b](../b/ledger.md?plain=1#L3)', '[b](../../_archive/app/b/ledger.md?plain=1#L3)'],
    ['![b](../b/shot.png)', '![b](../../_archive/app/b/shot.png)'],
    ['[b][ref]\n\n[ref]: ../b/ledger.md\n', '[b][ref]\n\n[ref]: ../../_archive/app/b/ledger.md\n'],
    ['[b](<../b/a (1).md>) [b](../b/a%20\\(1\\).md)', '[b](<../../_archive/app/b/a%20%281%29.md>) [b](../../_archive/app/b/a%20%281%29.md)'],
    ['- item\r\n  > [b](../../app/b/ledger.md)\r\n', '- item\r\n  > [b](../../_archive/app/b/ledger.md)\r\n'],
    ['[b](../b/メモ.md)', '[b](../../_archive/app/b/メモ.md)'],
  ] as const) {
    assert.equal(rewrite(before), after);
    assert.equal(rewrite(after), after);
  }
});

test('text that is not a link into the moved init is kept', () => {
  for (const body of [
    '[c](../bc/ledger.md) [c](ledger.md#b) [c](https://example.com/../b/ledger.md) [c](#b) [c](../b%zz)',
    '`[b](../b/ledger.md)` and ../b/ledger.md\n\n```md\n[b](../b/ledger.md)\n```\n',
  ]) assert.equal(rewrite(body), body);
  assert.equal(
    rewrite('`[b](../b/x.md)` [`../b/x.md`](../b/x.md)\n\n    [b](../b/x.md)\n'),
    '`[b](../b/x.md)` [`../b/x.md`](../../_archive/app/b/x.md)\n\n    [b](../b/x.md)\n',
  );
});

test('links to a card and its sidecars are rewritten without touching its siblings', () => {
  const moves = ['b.md', 'b.notes.md', 'b.updates'].map((name) => ({ from: `/s/app/${name}`, to: `/s/_archive/app/${name}` }));
  assert.equal(
    rewrite('[1](../b.md) [2](../b.notes.md#n1) [3](../b.updates/x.md) [4](../b/ledger.md)', moves),
    '[1](../../_archive/app/b.md) [2](../../_archive/app/b.notes.md#n1) [3](../../_archive/app/b.updates/x.md) [4](../b/ledger.md)',
  );
  assert.equal(rewriteLinks('[1](b.md) [2](b.md#x)', '/s/app/a.md', moves), '[1](../_archive/app/b.md) [2](../_archive/app/b.md#x)');
});

test('frontmatter is kept, and is reported as invalid only when a link must be rewritten', () => {
  const valid = '---\ntype:   Note # ../b/x.md\n---\n';
  assert.equal(rewrite(`${valid}[b](../b/x.md)`), `${valid}[b](../../_archive/app/b/x.md)`);
  const invalid = '---\ntype: [\n---\n';
  assert.throws(() => rewrite(`${invalid}[b](../b/x.md)`), /Invalid YAML frontmatter/);
  assert.equal(rewrite(`${invalid}[c](../c/x.md)`), `${invalid}[c](../c/x.md)`);
});
