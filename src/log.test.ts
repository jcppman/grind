import assert from 'node:assert/strict';
import { chmod, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { listCommand } from './commands.ts';
import { logCommand } from './log.ts';
import { cardText, commitState, git, ledgerText, makeCheckout, makeTempWorkspace, writeCard, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';

async function setup(t: TestContext, branch = 'feat/media-sync') {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const app = await makeCheckout(ws, 'app', branch);
  const workspace = await loadWorkspace({ cwd: ws.root });
  return { ws, app, workspace, context: { workspace, cwd: app }, outside: { workspace, cwd: ws.root } };
}

test('the first log on an unowned branch creates a card, and later ones only append', async (t) => {
  const { ws, app, context, workspace } = await setup(t);
  await writeFile(path.join(ws.stateGitRoot, 'unrelated.txt'), 'preserve');
  const head = await git(app, 'rev-parse', '--short', 'HEAD');
  const first = await logCommand(context, undefined, 'Started the sync spike');
  assert.equal(first.created, true);
  assert.equal(first.id, 'scratch/feat-media-sync');
  assert.match(first.entry, new RegExp(`^- \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}Z \\(app@feat/media-sync ${head}\\) Started the sync spike\\n$`));
  const created = await readFile(first.file, 'utf8');
  assert.equal(created.split('---\n')[2], `\n${first.entry}`);

  const second = await logCommand(context, '.', 'Second finding\n\nwith detail');
  assert.equal(second.created, false);
  assert.equal(second.file, first.file);
  assert.match(second.entry, /Second finding\n\n {2}with detail\n$/);
  const body = (raw: string) => raw.slice(raw.indexOf('\n---\n'));
  assert.equal(body(await readFile(first.file, 'utf8')), body(created) + second.entry);

  assert.equal(await git(ws.stateGitRoot, 'show', '--pretty=%s', '--name-only', 'HEAD'), 'Log scratch/feat-media-sync\n\ninitiatives/scratch/feat-media-sync.md');
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '?? unrelated.txt');
  const listed = await listCommand({ workspace, cwd: ws.root });
  assert.deepEqual(listed.initiatives.map((item) => [item.id, item.diagnostics]), [['scratch/feat-media-sync', []]]);
});

test('log appends to the owning folder init or a named card without changing their prose', async (t) => {
  const { ws, app, context, outside } = await setup(t);
  const prose = '\n## Findings\n\n| a | b |\n|---|---|\n\nNo trailing newline';
  const dir = await writeInitiative(ws, 'app/owner', { index: null, intent: null, ledger: ledgerText([{ path: 'app', branch: 'feat/media-sync' }], { frontmatter: '  custom: [1,   2] # kept\n', body: prose }) });
  const ledger = path.join(dir, 'ledger.md');
  const card = await writeCard(ws, 'notes/idea', cardText());
  await commitState(ws);
  const before = await readFile(ledger, 'utf8');

  const logged = await logCommand(context, undefined, 'Owned');
  assert.equal(logged.id, 'app/owner');
  const after = await readFile(ledger, 'utf8');
  const unstamped = (raw: string) => raw.replace(/updated_at: .*/, 'updated_at:');
  assert.equal(unstamped(after), `${unstamped(before)}\n\n${logged.entry}`);
  assert.notEqual(after.match(/updated_at: .*/)?.[0], before.match(/updated_at: .*/)?.[0]);

  const named = await logCommand(outside, 'idea', 'From outside any repository');
  assert.equal(named.file, card);
  assert.match(named.entry, /^- \S+ \S+Z From outside any repository\n$/);
  assert.deepEqual(await readdir(ws.initiativesDir), ['app', 'notes']);
  assert.equal((await logCommand({ ...outside, cwd: dir }, '.', 'From its folder')).id, 'app/owner');
  assert.equal(await git(app, 'status', '--porcelain'), '');
});

test('log asks for a name when the branch does not identify one init', async (t) => {
  const { ws, app, context, outside } = await setup(t, 'main');
  await writeCard(ws, 'a/one', cardText([{ path: 'app', branch: 'main' }]));
  await writeCard(ws, 'a/two', cardText([{ path: 'app', branch: 'main' }]));
  await assert.rejects(logCommand(context, undefined, 'x'), { code: 'INITIATIVE_AMBIGUOUS', message: /a\/one, a\/two/ });
  await assert.rejects(logCommand(outside, undefined, 'x'), { code: 'INITIATIVE_UNRESOLVED' });
  await git(app, 'checkout', '-q', '--detach');
  await assert.rejects(logCommand(context, undefined, 'x'), { code: 'INITIATIVE_UNRESOLVED' });
  await assert.rejects(logCommand(context, 'missing', 'x'), { code: 'INITIATIVE_NOT_FOUND' });
  await assert.rejects(logCommand(context, 'a/one', '  \n'), { code: 'USAGE' });
  assert.match((await logCommand(context, 'a/one', 'named')).entry, /\(app@detached \w+\) named/);
});

test('a card never takes over an existing or archived init of the same name', async (t) => {
  const { ws, app, context } = await setup(t, 'v1.2');
  const archived = await writeCard(ws, '_archive/scratch/v1-2', cardText([{ path: 'app', branch: 'v1.2' }]));
  const first = await logCommand(context, undefined, 'x');
  assert.equal(first.id, 'scratch/v1-2-app');
  await git(app, 'checkout', '-q', '-b', 'v1/2');
  assert.equal((await logCommand(context, undefined, 'x')).id, 'scratch/v1-2-app-2');
  assert.equal(await readFile(archived, 'utf8'), cardText([{ path: 'app', branch: 'v1.2' }]));
  await assert.rejects(logCommand(context, '_archive/scratch/v1-2', 'x'), { code: 'UNSUPPORTED_OPERATION' });
});

test('a log that cannot be committed leaves the state repository as it was', async (t) => {
  const { ws, context } = await setup(t);
  const card = await writeCard(ws, 'notes/idea');
  await commitState(ws);
  const hook = path.join(ws.stateGitRoot, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  await assert.rejects(logCommand(context, undefined, 'new card'), { code: 'COMMIT_FAILED' });
  await assert.rejects(logCommand(context, 'notes/idea', 'existing card'), { code: 'COMMIT_FAILED' });
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  assert.equal(await readFile(card, 'utf8'), cardText());
  await rm(hook);
  assert.equal((await logCommand(context, undefined, 'retry')).created, true);
  await assert.rejects(logCommand(context, undefined, 'nul \0 byte'), { code: 'BINARY_ARTIFACT_BLOCKED' });
});

test('an entry whose commit landed is not undone when the index cannot be refreshed', async (t) => {
  const { ws, context } = await setup(t);
  const card = await writeCard(ws, 'notes/idea');
  await commitState(ws);
  const lock = path.join(ws.stateGitRoot, '.git', 'index.lock');
  await writeFile(lock, '');
  await assert.rejects(logCommand(context, 'notes/idea', 'landed'), { code: 'GIT_ERROR', message: /was committed/ });
  await rm(lock);
  assert.match(await readFile(card, 'utf8'), /landed\n$/);
  assert.equal(await git(ws.stateGitRoot, 'diff', 'HEAD', '--name-only'), '');
});
