import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFrontmatter } from './frontmatter.ts';
import { validateLedger } from './ledger.ts';
import { cardText, ledgerText } from './test-helpers.ts';

const validate = (raw: string) => validateLedger(parseFrontmatter(raw), 'ledger.md');
const codes = (raw: string) => validate(raw).diagnostics.map((d) => d.code);

test('a ledger and a card carry the same machine-read fields', () => {
  const fields = '  refs: [CST-1, CST-1]\n  memories: [app/rules]\n  result: Shipped in v1\n';
  for (const raw of [ledgerText([{ path: 'grind', branch: 'main' }], { frontmatter: fields }), cardText([{ path: 'grind', branch: 'main' }], { frontmatter: fields })]) {
    const result = validate(raw);
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.state, {
      repositories: [{ path: 'grind', branch: 'main' }],
      updated_at: '2026-09-13T10:00:00+09:00',
      next_action: 'Keep doing it',
      refs: ['CST-1'],
      memories: ['app/rules'],
      result: 'Shipped in v1',
    });
  }
});

test('every field is optional', () => {
  const result = validate('---\ntype: Init\ngrind:\n  root: true\n---\n\nA log.\n');
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.state, { repositories: [], updated_at: null, next_action: null, refs: [], memories: [], result: null });
});

test('fields of the previous schema are ignored, whatever they hold', () => {
  const dead = '  status: closed\n  lane: 7\n  phase: {}\n  current_task: x\n  need_verify: "yes"\n  closed:\n    date: never\n';
  const raw = ledgerText([{ path: 'grind', branch: 'main' }], { frontmatter: dead, body: '\nStatus: closed\n' })
    .replace('      branch: main\n', '      branch: main\n      pull_request: 12\n');
  const result = validate(raw);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.state, validate(ledgerText([{ path: 'grind', branch: 'main' }])).state);
});

test('timestamp without offset is rejected', () => {
  assert.ok(codes(ledgerText([], { updatedAt: '2026-09-13T10:00:00' })).includes('INVALID_TIMESTAMP'));
});

test('duplicate repository paths are rejected', () => {
  const raw = ledgerText([
    { path: 'grind', branch: 'a' },
    { path: './grind/', branch: 'b' },
  ]);
  assert.ok(codes(raw).includes('DUPLICATE_REPOSITORY'));
});

test('repository path escaping the workspace is rejected', () => {
  assert.ok(codes(ledgerText([{ path: '../other', branch: 'main' }])).includes('INVALID_REPOSITORY_PATH'));
  assert.ok(codes(ledgerText([{ path: '/abs', branch: 'main' }])).includes('INVALID_REPOSITORY_PATH'));
});

test('branch with whitespace or control characters is rejected', () => {
  assert.ok(codes(ledgerText([{ path: 'grind', branch: '"main "' }])).includes('INVALID_REPOSITORY_BRANCH'));
  assert.ok(codes(ledgerText([{ path: 'grind', branch: '"feat\\tx"' }])).includes('INVALID_REPOSITORY_BRANCH'));
  assert.deepEqual(codes(ledgerText([{ path: 'grind', branch: 'feat/x-1' }])), []);
});

test('repositories must be a list', () => {
  const raw = ledgerText().replace('  repositories: []\n', '  repositories: none\n');
  assert.ok(codes(raw).includes('INVALID_REPOSITORIES'));
});

test('legacy frontmatter-free record is a warning, not an error', () => {
  const result = validate('# Initiative Ledger\n\nStatus: open\nPhase: design\n\n## Tracking\n');
  assert.equal(result.legacy, true);
  assert.equal(result.state, null);
  assert.deepEqual(result.diagnostics.map((d) => [d.severity, d.code]), [['warning', 'LEGACY_RECORD']]);
});

test('frontmatter without a grind block is an error', () => {
  assert.ok(codes('---\ntype: Initiative Ledger\n---\n').includes('MISSING_GRIND_STATE'));
});
