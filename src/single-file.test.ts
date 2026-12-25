import assert from 'node:assert/strict';
import { chmod, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { contextCommand } from './context.ts';
import { contributeCommand } from './contribute.ts';
import { archiveCommand } from './lifecycle-commands.ts';
import { addNote, listNotes, resolveNote } from './notes.ts';
import { readPendingOperations } from './operations.ts';
import { resolveIdentifier } from './resolve.ts';
import { addGithubRemote, cardText, commitState, daysAgo, fakeGh, git, makeCheckout, makeTempWorkspace, pullRequest, writeCard, type RepositoryTracking } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';
import { worktreeCommand } from './worktree.ts';
import { saveCommand } from './writes.ts';

async function cardWorkspace(t: TestContext, repositories: RepositoryTracking[] = []) {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const app = await makeCheckout(ws, 'app', 'work');
  if (repositories.length > 0) await addGithubRemote(app);
  const file = await writeCard(ws, 'app/card', cardText(repositories, { body: '\nProse stays.\n', updatedAt: daysAgo(61) }));
  await commitState(ws, 'card');
  const workspace = await loadWorkspace({ cwd: ws.root });
  return { ws, app, file, workspace, context: { workspace, cwd: ws.root } };
}

const TRACKED = [{ path: 'app', branch: 'work' }];
const MERGED = fakeGh({ branches: { work: [pullRequest(1, 'MERGED')] } });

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
  assert.match(raw, /# Card\n\nProse stays\.\n$/);
  assert.equal(await git(app, 'branch', '--show-current'), 'work');
});

test('a card archives with its notes file and contributions, and resumes after a failed commit', async (t) => {
  const { ws, app, file, workspace, context } = await cardWorkspace(t, TRACKED);
  await contributeCommand(context, 'app/card', { title: 'Finding', body: 'Evidence' });
  await addNote({ workspace, cwd: app }, { file: 'README.md', start: 1, end: 1, comment: 'Revisit' });
  await saveCommand(context, 'app/card', 'Save card');
  await writeFile(file, (await readFile(file, 'utf8')).replace(/updated_at: .*/, `updated_at: ${daysAgo(61)}`));
  await commitState(ws, 'aged');
  await git(app, 'checkout', '-q', '--detach');
  await assert.rejects(archiveCommand(context, 'app/card', MERGED), { code: 'ARCHIVE_BLOCKED', message: /unresolved review notes/ });
  await resolveNote(context, 'n1', 'app/card');

  const hook = path.join(ws.stateGitRoot, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  await assert.rejects(archiveCommand(context, 'app/card', MERGED), { code: 'COMMIT_FAILED' });
  await rm(hook);
  await archiveCommand(context, 'app/card', MERGED);
  assert.deepEqual(await readPendingOperations(workspace), []);
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  assert.deepEqual(await readdir(path.join(ws.initiativesDir, 'app')).catch(() => []), []);
  assert.deepEqual((await readdir(path.join(ws.initiativesDir, '_archive', 'app'))).sort(), ['card.md', 'card.notes.md', 'card.updates']);
  assert.equal((await resolveIdentifier(workspace, '_archive/app/card')).archived, true);
  assert.equal((await contextCommand(context, '_archive/app/card')).contributions.length, 1);
});
