import assert from 'node:assert/strict';
import { chmod, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { initiativeStatus } from './commands.ts';
import { archiveCommand } from './lifecycle-commands.ts';
import { addNote, resolveNote } from './notes.ts';
import { readPendingOperations } from './operations.ts';
import { addGithubRemote, commitState, daysAgo, fakeGh, git, ledgerText, makeCheckout, makeTempWorkspace, pullRequest, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';

const TRACKED = [{ path: 'app', branch: 'work' }];
const MERGED = { branches: { work: [pullRequest(1, 'MERGED')] } };

async function setup(t: TestContext, ledger = ledgerText(TRACKED, { updatedAt: daysAgo(61) })) {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const app = await makeCheckout(ws, 'app');
  await addGithubRemote(app);
  await git(app, 'branch', 'work');
  const dir = await writeInitiative(ws, 'app/work', { ledger });
  await commitState(ws, 'initiative');
  const workspace = await loadWorkspace({ cwd: ws.root });
  return { ws, app, dir, workspace, context: { workspace, cwd: ws.root } };
}

test('a finished init idle for more than 60 days moves to the archive', async (t) => {
  const { ws, dir, context, workspace } = await setup(t);
  assert.deepEqual((await initiativeStatus(context, 'app/work')).archive, { idleDays: 61, blockers: [] });
  const archived = await archiveCommand(context, 'app/work', fakeGh(MERGED));
  assert.equal(archived.archivedId, '_archive/app/work');
  await assert.rejects(stat(dir), { code: 'ENOENT' });
  await stat(path.join(archived.dir, 'ledger.md'));
  assert.equal(await git(ws.stateGitRoot, 'log', '-1', '--pretty=%s'), 'Archive app/work');
  assert.equal(await git(ws.stateGitRoot, 'status', '--porcelain'), '');
  assert.deepEqual(await readPendingOperations(workspace), []);
});

test('local blockers refuse the archive before GitHub is asked', async (t) => {
  const { ws, app, dir, context, workspace } = await setup(t);
  const gh = fakeGh(MERGED);
  const blocked = (message: RegExp) => assert.rejects(archiveCommand(context, 'app/work', gh), { code: 'ARCHIVE_BLOCKED', message });

  await git(app, 'checkout', '-q', 'work');
  await blocked(/work is checked out/);
  await addNote({ workspace, cwd: app }, { file: 'README.md', start: 1, end: 1, comment: 'Revisit' });
  await git(app, 'checkout', '-q', 'main');
  await blocked(/unresolved review notes/);
  await resolveNote(context, 'n1', 'app/work');
  for (const [ledger, message] of [
    [ledgerText(TRACKED, { updatedAt: daysAgo(59) }), /within the last 60 days/],
    [ledgerText(TRACKED).replace(/  updated_at: .*\n/, ''), /no updated_at/],
  ] as const) {
    await writeFile(path.join(dir, 'ledger.md'), ledger);
    await blocked(message);
  }
  assert.deepEqual(gh.calls, []);
  await stat(dir);
  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached', '--name-only'), '');
});

test('an init that is unfinished or whose state is unknown is not archived', async (t) => {
  const { dir, context, workspace } = await setup(t);
  await assert.rejects(archiveCommand(context, 'app/work', fakeGh({ branches: { work: [pullRequest(1, 'OPEN')] } })), { code: 'ARCHIVE_BLOCKED', message: /is not finished \(app@work: #1 is open\)/ });
  await assert.rejects(archiveCommand(context, 'app/work', fakeGh()), { code: 'ARCHIVE_BLOCKED', message: /is not known to be finished \(app@work: no pull request was ever opened\)/ });
  await stat(dir);
  assert.deepEqual(await readPendingOperations(workspace), []);
});

test('an archive resumes after its commit fails, and blocks nothing when its first move fails', async (t) => {
  const { ws, context, workspace } = await setup(t);
  const scope = path.join(ws.initiativesDir, 'app');
  await chmod(scope, 0o555);
  try {
    await assert.rejects(archiveCommand(context, 'app/work', fakeGh(MERGED)), { code: 'EACCES' });
  } finally {
    await chmod(scope, 0o755);
  }
  assert.deepEqual(await readPendingOperations(workspace), []);

  const hook = path.join(ws.stateGitRoot, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  await assert.rejects(archiveCommand(context, 'app/work', fakeGh(MERGED)), { code: 'COMMIT_FAILED' });
  assert.equal((await readPendingOperations(workspace))[0]?.kind, 'archive');
  await rm(hook);
  assert.equal((await archiveCommand(context, 'app/work', fakeGh())).archivedId, '_archive/app/work');
  assert.deepEqual(await readPendingOperations(workspace), []);
});
