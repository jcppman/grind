import assert from 'node:assert/strict';
import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { contextCommand } from './context.ts';
import { contributeCommand } from './contribute.ts';
import { archiveCommand, closeCommand, type CloseOptions } from './lifecycle-commands.ts';
import { addNote, listNotes, resolveNote } from './notes.ts';
import { readPendingOperations } from './operations.ts';
import { resolveIdentifier } from './resolve.ts';
import { commitState, git, makeCheckout, makeTempWorkspace, openLedger, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';
import { worktreeCommand } from './worktree.ts';
import { saveCommand } from './writes.ts';

const DELIVERED: CloseOptions = { outcome: 'delivered', result: 'release/v1', notes: 'handled' };

async function cardWorkspace(t: TestContext, extra = '') {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const app = await makeCheckout(ws, 'app', 'work');
  const file = path.join(ws.initiativesDir, 'app', 'card.md');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `---\ntype: Init\ngrind:\n  root: true\n  lane: desk\n  updated_at: 2026-09-13T10:00:00Z\n${extra}---\n\n# card\n\nProse stays.\n`);
  await commitState(ws, 'card');
  const workspace = await loadWorkspace({ cwd: ws.root });
  return { ws, app, file, workspace, context: { workspace, cwd: ws.root } };
}

const TRACKED = '  repositories:\n    - path: app\n      branch: work\n';

test('a card records review notes, saves them, and resolves them', async (t) => {
  const { ws, app, workspace, context } = await cardWorkspace(t, TRACKED);
  await addNote({ workspace, cwd: app }, { file: 'README.md', start: 1, end: 1, comment: 'Revisit' });
  assert.deepEqual((await listNotes(context, 'app/card')).notes.map((note) => note.body), ['Revisit']);
  assert.equal((await contextCommand(context, 'app/card')).notes.length, 1);
  assert.equal((await saveCommand(context, 'app/card', 'Save card')).saved, true);
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  await resolveNote(context, 'n1', 'app/card');
  assert.deepEqual((await listNotes(context, 'app/card')).notes, []);
});

test('a card receives contributions that its context loads', async (t) => {
  const { ws, context } = await cardWorkspace(t);
  const result = await contributeCommand(context, 'app/card', { title: 'Finding', body: 'Evidence' });
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  assert.match(result.relativePath, /^card\.updates\/.*finding/);
  assert.match((await contextCommand(context, 'app/card')).contributions[0]?.body ?? '', /Evidence/);
});

test('worktree records the first branch of a card', async (t) => {
  const { app, file, context } = await cardWorkspace(t);
  const result = await worktreeCommand(context, 'app/card', { repository: 'app' });
  assert.equal(result.recorded, true);
  assert.equal(await git(result.path, 'branch', '--show-current'), 'card');
  const raw = await readFile(file, 'utf8');
  assert.match(raw, /path: app/);
  assert.match(raw, /branch: card/);
  assert.match(raw, /# card\n\nProse stays\.\n$/);
  assert.equal(await git(app, 'branch', '--show-current'), 'work');
});

test('a card closes, then archives with its notes and contributions', async (t) => {
  const { ws, app, workspace, context } = await cardWorkspace(t, TRACKED);
  await contributeCommand(context, 'app/card', { title: 'Finding', body: 'Evidence' });
  await addNote({ workspace, cwd: app }, { file: 'README.md', start: 1, end: 1, comment: 'Revisit' });
  await saveCommand(context, 'app/card', 'Save card');
  await assert.rejects(closeCommand(context, 'app/card', DELIVERED), { code: 'PENDING_NOTES' });
  await resolveNote(context, 'n1', 'app/card');
  await closeCommand(context, 'app/card', { ...DELIVERED, date: '2026-01-01' });
  assert.deepEqual(await readPendingOperations(workspace), []);
  await git(app, 'checkout', '-q', '--detach');

  await archiveCommand(context, 'app/card');
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  assert.deepEqual(await readdir(path.join(ws.initiativesDir, 'app')).catch(() => []), []);
  assert.deepEqual((await readdir(path.join(ws.initiativesDir, '_archive', 'app'))).sort(), ['card.md', 'card.notes.md', 'card.updates']);
  assert.equal((await resolveIdentifier(workspace, '_archive/app/card')).archived, true);
  assert.equal((await contextCommand(context, '_archive/app/card')).contributions.length, 1);
});

test('archiving a card resumes after a failed commit', async (t) => {
  const { ws, workspace, context } = await cardWorkspace(t);
  await contributeCommand(context, 'app/card', { title: 'Finding', body: 'Evidence' });
  await closeCommand(context, 'app/card', { ...DELIVERED, date: '2026-01-01' });
  const hook = path.join(ws.stateGitRoot, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  await assert.rejects(archiveCommand(context, 'app/card'), { code: 'COMMIT_FAILED' });
  await rm(hook);
  await archiveCommand(context, 'app/card');
  assert.deepEqual(await readPendingOperations(workspace), []);
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
});

test('a close that cannot write its ledger leaves no journal to block other inits', async (t) => {
  const { ws, workspace, context } = await cardWorkspace(t);
  const dir = await writeInitiative(ws, 'app/folder', { ledger: openLedger() });
  await writeInitiative(ws, 'app/other', { ledger: openLedger() });
  await commitState(ws, 'folders');
  await chmod(dir, 0o555);
  try {
    await assert.rejects(closeCommand(context, 'app/folder', DELIVERED), { code: 'EACCES' });
  } finally {
    await chmod(dir, 0o755);
  }
  assert.deepEqual(await readPendingOperations(workspace), []);
  assert.equal((await closeCommand(context, 'app/other', DELIVERED)).status, 'closed');
});
