import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { listCommand } from './commands.ts';
import { archiveCommand } from './lifecycle-commands.ts';
import { logCommand } from './log.ts';
import { migrateSchemaCommand, stripDeadFields } from './migrate.ts';
import { commitState, daysAgo, fakeGh, git, makeTempWorkspace, writeCard, writeInitiative } from './test-helpers.ts';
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

test('an explicit closure survives migration as a last entry that archive accepts', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const record = (days: number, closed: string) => doc(`type: Initiative Ledger\ngrind:\n  status: x\n  updated_at: ${daysAgo(days)}\n${closed}`);
  const closed = (days: number, outcome: string) => `  closed:\n    date: ${daysAgo(days).slice(0, 10)}\n    outcome: ${outcome}\n`;
  const old = await writeInitiative(ws, 'old', { ledger: record(70, closed(70, 'delivered')) });
  await writeCard(ws, 'card', record(70, closed(70, 'abandoned')).replace('type: Initiative Ledger\ngrind:', 'type: Init\ngrind:\n  root: true'));
  await writeInitiative(ws, 'resumed', { ledger: record(70, closed(70, 'delivered')) });
  const young = await writeInitiative(ws, 'young', { ledger: record(10, closed(10, 'delivered')) });
  const open = await writeInitiative(ws, 'open', { ledger: record(70, '') });
  await writeInitiative(ws, 'undated', { ledger: record(70, '  closed: true\n') });
  await commitState(ws);
  const context = { workspace: await loadWorkspace({ cwd: ws.root }), cwd: ws.root };
  const ledger = (dir: string) => readFile(path.join(dir, 'ledger.md'), 'utf8');
  const bodyOf = (raw: string) => raw.slice(raw.indexOf('\n---\n') + 5);

  const result = await migrateSchemaCommand(context.workspace, { dryRun: false });
  assert.deepEqual(result.failed.map((item) => item.id), ['undated']);
  const entry = `- ${daysAgo(70).slice(0, 10)} Closed as delivered.`;
  assert.equal(result.migrated.find((item) => item.id === 'old')?.closure, entry);
  assert.equal(bodyOf(await ledger(old)), `${BODY}\n${entry}\n`);
  assert.equal(bodyOf(await ledger(open)), BODY);
  assert.deepEqual((await migrateSchemaCommand(context.workspace, { dryRun: false })).migrated, []);
  assert.equal(bodyOf(await ledger(old)), `${BODY}\n${entry}\n`);
  await commitState(ws, 'migrated');

  const gh = fakeGh();
  await archiveCommand(context, 'old', gh);
  await archiveCommand(context, 'card', gh);
  assert.deepEqual(gh.calls, []);
  await assert.rejects(archiveCommand(context, 'open', gh), { code: 'ARCHIVE_BLOCKED', message: /not known to be finished/ });
  await assert.rejects(archiveCommand(context, 'young', gh), { code: 'ARCHIVE_BLOCKED', message: /within the last 60 days/ });

  const age = async (dir: string) => {
    const file = path.join(dir, 'ledger.md');
    await writeFile(file, (await readFile(file, 'utf8')).replace(/updated_at: .*/, `updated_at: ${daysAgo(61)}`));
    await commitState(ws, 'aged');
  };
  await age(young);
  await archiveCommand(context, 'young', gh);
  await logCommand(context, 'resumed', 'Reopened after a regression');
  await age(path.join(ws.initiativesDir, 'resumed'));
  await assert.rejects(archiveCommand(context, 'resumed', gh), { code: 'ARCHIVE_BLOCKED', message: /not known to be finished/ });
});
