import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { listCommand, statusCommand } from './commands.ts';
import { formatStatus } from './format.ts';
import { git, makeCheckout, makeSymlink, makeTempWorkspace, ledgerText, MALFORMED_LEDGER, writeCard, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';

test('list keeps malformed entries and reports listing problems', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(() => ws.cleanup());
  await writeInitiative(ws, 'app/good', { ledger: ledgerText([{ path: 'app', branch: 'main' }]) });
  await writeInitiative(ws, 'app/bad', { ledger: MALFORMED_LEDGER });
  await writeCard(ws, 'app/card');
  await writeInitiative(ws, '_archive/app/old');
  await makeSymlink(ws.root, path.join(ws.initiativesDir, 'link'));
  const workspace = await loadWorkspace({ cwd: ws.root });
  const result = await listCommand({ workspace, cwd: ws.root });
  assert.deepEqual(
    result.initiatives.map((i) => [i.id, i.malformed, i.diagnostics.map((d) => d.code)]),
    [
      ['app/bad', true, ['MISSING_GRIND_STATE']],
      ['app/card', false, []],
      ['app/good', false, []],
    ],
  );
  assert.equal(result.initiatives.find((i) => i.id === 'app/good')?.next_action, 'Keep doing it');
  assert.deepEqual(result.diagnostics.map((d) => d.code), ['SYMLINK_NOT_ALLOWED']);
});

test('list filters by scope, exact or parent, and by case-insensitive text', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(() => ws.cleanup());
  await writeInitiative(ws, 'app/latency', { ledger: ledgerText().replace('Keep doing it', 'Fix audio LATENCY spikes') });
  await writeInitiative(ws, 'app/shipped', { ledger: ledgerText([], { frontmatter: '  result: Shipped in v1\n' }) });
  await writeInitiative(ws, 'app/bad', { ledger: MALFORMED_LEDGER });
  await writeInitiative(ws, 'tools/latency-probe', { ledger: ledgerText() });
  const workspace = await loadWorkspace({ cwd: ws.root });
  const context = { workspace, cwd: ws.root };
  const ids = async (options: Parameters<typeof listCommand>[1]) => (await listCommand(context, options)).initiatives.map((i) => i.id);

  assert.deepEqual(await ids({ filter: 'Latency' }), ['app/latency', 'tools/latency-probe']);
  assert.deepEqual(await ids({ filter: 'shipped in' }), ['app/shipped']);
  assert.deepEqual(await ids({ filter: 'latency', scope: 'app' }), ['app/latency']);
  assert.deepEqual(await ids({ scope: 'app/latency' }), ['app/latency']);
  assert.deepEqual(await ids({ scope: 'too' }), []);
  assert.deepEqual(await ids({ filter: 'bad' }), ['app/bad']);
  assert.deepEqual(await ids({ filter: '  ' }), ['app/bad', 'app/latency', 'app/shipped', 'tools/latency-probe']);
});

test('status inside a repository names the branch owner and where its other inits live', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(() => ws.cleanup());
  await writeInitiative(ws, 'app/x', { ledger: ledgerText([{ path: 'app', branch: 'feature' }]) });
  await writeInitiative(ws, 'app/y', { ledger: ledgerText([{ path: 'app', branch: 'other' }]) });
  await writeInitiative(ws, 'app/z', { ledger: ledgerText([{ path: 'app', branch: 'later' }]) });
  await writeInitiative(ws, 'app/gone', { ledger: ledgerText([{ path: 'app', branch: 'deleted' }]) });
  const app = await makeCheckout(ws, 'app', 'feature');
  await git(app, 'branch', 'later');
  const other = path.join(ws.root, '.worktrees', 'app', 'y');
  await git(app, 'worktree', 'add', '-q', '-b', 'other', other);
  const workspace = await loadWorkspace({ cwd: ws.root });

  const fromCanonical = await statusCommand({ workspace, cwd: app });
  assert.equal(fromCanonical.kind, 'repository');
  if (fromCanonical.kind !== 'repository') return;
  assert.equal(fromCanonical.owner?.id, 'app/x');
  assert.equal(fromCanonical.checkout.kind, 'canonical');
  assert.deepEqual(fromCanonical.initiatives.map((item) => [item.id, item.path, item.kind]), [['app/y', other, 'grind'], ['app/z', null, null]]);
  assert.match(formatStatus(fromCanonical, { color: false }), /app\/y\s+other: worktree\s/);

  const fromWorktree = await statusCommand({ workspace, cwd: path.join(other) });
  assert.equal(fromWorktree.kind === 'repository' && fromWorktree.owner?.id, 'app/y');

  const explicit = await statusCommand({ workspace, cwd: app }, 'app/x');
  assert.equal(explicit.kind, 'initiative');
});
