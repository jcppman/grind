import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { listCommand } from './commands.ts';
import { migrateSchemaCommand, stripDeadFields } from './migrate.ts';
import { commitState, git, makeTempWorkspace, writeCard, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';

const BODY = '\n# Ledger\n\n### Closed 2026-01-01\n\nstatus: closed stays in prose  \n\n---\nlane: desk\n';
const doc = (frontmatter: string) => `---\n${frontmatter}---\n${BODY}`;

test('dead fields go and every other byte stays, in any YAML style', () => {
  const cases: Array<[string, string, string, string[]]> = [
    ['block', 'type: Initiative Ledger\ngrind:\n  status: open\n  updated_at: "2026-01-01T00:00:00Z"   # when\n  phase: x\n  resume:\n    a: 1\n    b:\n      - c\n  next_action: >-\n    keep\n    folded\n  repositories:\n    - path: app\n      branch: main\n      pull_request: null\n      base: epic\n  delivery: custom\n  lane: desk\n',
      'type: Initiative Ledger\ngrind:\n  updated_at: "2026-01-01T00:00:00Z"   # when\n  next_action: >-\n    keep\n    folded\n  repositories:\n    - path: app\n      branch: main\n      base: epic\n  delivery: custom\n',
      ['grind.status', 'grind.phase', 'grind.resume', 'grind.lane', 'grind.repositories[0].pull_request']],
    ['flow', 'grind: {status: closed, refs: [A,  B], closed: {date: 2026-01-01, outcome: delivered}, repositories: [{path: app, branch: main, pull_request: "https://x/1"}]}\n',
      'grind: {refs: [A,  B], repositories: [{path: app, branch: main}]}\n', ['grind.status', 'grind.closed', 'grind.repositories[0].pull_request']],
    ['dead field first in a sequence item', 'grind:\n  repositories:\n    - pull_request: 1\n      path: app\n      branch: main\n',
      'grind:\n  repositories:\n    - path: app\n      branch: main\n', ['grind.repositories[0].pull_request']],
    ['empty values', 'grind:\n  current_task:\n  need_verify: true\n  verified: false\n  next_action: x\n', 'grind:\n  next_action: x\n', ['grind.current_task', 'grind.need_verify', 'grind.verified']],
  ];
  for (const [name, before, after, removed] of cases) {
    const result = stripDeadFields(doc(before));
    assert.equal(result.text, doc(after), name);
    assert.deepEqual([...result.removed].sort(), [...removed].sort(), name);
    assert.deepEqual(stripDeadFields(result.text), { text: result.text, removed: [] }, `${name} again`);
  }
});

test('only grind fields are dead, and CRLF files keep their endings', () => {
  const kept = doc('status: draft\nlane: x\ngrind:\n  root: true\n  meta:\n    status: nested\n');
  assert.deepEqual(stripDeadFields(kept), { text: kept, removed: [] });
  assert.equal(stripDeadFields('---\r\ngrind:\r\n  status: open\r\n  next_action: x\r\n---\r\nbody\r\n').text, '---\r\ngrind:\r\n  next_action: x\r\n---\r\nbody\r\n');
});

test('migrate-schema covers both shapes and the archive, commits nothing, and is idempotent', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const old = doc('type: Initiative Ledger\ngrind:\n  status: open\n  next_action: x\n');
  const dir = await writeInitiative(ws, 'app/folder', { ledger: old });
  const card = await writeCard(ws, 'app/card', doc('type: Init\ngrind:\n  root: true\n  lane: parked\n'));
  await writeInitiative(ws, '_archive/app/old', { ledger: old });
  await writeCard(ws, 'app/current', doc('type: Init\ngrind:\n  root: true\n'));
  const broken = await writeInitiative(ws, 'app/broken', { ledger: doc('type: Initiative Ledger\ngrind:\n  status: [\n') });
  await commitState(ws);
  const workspace = await loadWorkspace({ cwd: ws.root });
  const listed = async () => (await listCommand({ workspace, cwd: ws.root })).initiatives.map((item) => item.id);
  const before = await listed();

  const preview = await migrateSchemaCommand(workspace, { dryRun: true });
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  assert.deepEqual(preview.migrated.map((item) => [item.id, item.removed]).sort(), [['_archive/app/old', ['grind.status']], ['app/card', ['grind.lane']], ['app/folder', ['grind.status']]]);
  assert.equal(preview.unchanged, 1);
  assert.deepEqual(preview.failed.map((item) => item.id), ['app/broken']);

  const head = await git(ws.stateGitRoot, 'rev-parse', 'HEAD');
  assert.deepEqual((await migrateSchemaCommand(workspace, { dryRun: false })).migrated, preview.migrated);
  assert.equal(await git(ws.stateGitRoot, 'rev-parse', 'HEAD'), head);
  assert.equal(await readFile(path.join(dir, 'ledger.md'), 'utf8'), old.replace('  status: open\n', ''));
  assert.equal(await readFile(card, 'utf8'), doc('type: Init\ngrind:\n  root: true\n'));
  assert.match(await readFile(path.join(broken, 'ledger.md'), 'utf8'), /status: \[/);
  assert.deepEqual((await migrateSchemaCommand(workspace, { dryRun: false })).migrated, []);
  assert.deepEqual(await listed(), before);
});
