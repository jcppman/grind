import assert from 'node:assert/strict';
import { chmod, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { initiativeStatus } from './commands.ts';
import { archiveCommand } from './lifecycle-commands.ts';
import { addNote, resolveNote } from './notes.ts';
import { newArchiveOperation, readPendingOperations, writeOperation } from './operations.ts';
import { addGithubRemote, commitState, daysAgo, fakeGh, git, INDEX, ledgerText, makeCheckout, makeTempWorkspace, pullRequest, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';
import { saveCommand } from './writes.ts';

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

const LINK = '[Work](../work/ledger.md)';
const MOVED_LINK = '[Work](../../_archive/app/work/ledger.md)';

/** `app/work` can be archived; `app/linking` links to it from its index and its ledger. */
async function setupLinked(t: TestContext) {
  const base = await setup(t);
  const linking = await writeInitiative(base.ws, 'app/linking', {
    index: `${INDEX}- ${LINK}\n`,
    ledger: ledgerText([], { body: `\nFollows ${LINK}.\n` }),
  });
  await commitState(base.ws, 'linking');
  const read = (name: string) => readFile(path.join(linking, name), 'utf8');
  const head = () => git(base.ws.stateGitRoot, 'rev-parse', 'HEAD');
  const status = () => git(base.ws.stateGitRoot, 'status', '--porcelain');
  return { ...base, linking, read, head, status, archive: () => archiveCommand(base.context, 'app/work', fakeGh(MERGED)) };
}

test('archiving rewrites links from other inits in its own commit and leaves those inits writable', async (t) => {
  const { ws, context, linking, read, status, archive } = await setupLinked(t);
  const [index, ledger] = [await read('index.md'), await read('ledger.md')];
  const { commit } = await archive();
  assert.equal(await read('index.md'), index.replace(LINK, MOVED_LINK));
  assert.equal(await read('ledger.md'), ledger.replace(LINK, MOVED_LINK));
  assert.equal(await status(), '');
  const committed = await git(ws.stateGitRoot, 'show', '--name-only', '--no-renames', '--pretty=', commit as string);
  assert.ok(committed.includes('initiatives/app/linking/index.md') && committed.includes('initiatives/app/linking/ledger.md'));

  await writeFile(path.join(linking, 'intent.md'), `${await read('intent.md')}\nMore.\n`);
  assert.equal((await saveCommand(context, 'app/linking', 'Continue')).saved, true);
});

test('uncommitted edits of a linking init stay uncommitted', async (t) => {
  const { ws, linking, read, status, archive } = await setupLinked(t);
  await writeFile(path.join(linking, 'ledger.md'), `${await read('ledger.md')}Draft.\n`);
  await writeFile(path.join(linking, 'draft.md'), LINK);
  await archive();
  const committed = await git(ws.stateGitRoot, 'show', 'HEAD:initiatives/app/linking/ledger.md');
  assert.ok(committed.includes(MOVED_LINK) && !committed.includes('Draft.'));
  assert.match(await read('ledger.md'), /_archive\/app\/work\/ledger\.md\)\.\nDraft\.\n$/);
  assert.equal(await read('draft.md'), MOVED_LINK);
  assert.equal(await status(), 'M initiatives/app/linking/ledger.md\n?? initiatives/app/linking/draft.md');
});

test('a rewrite that fails moves, changes and commits nothing', async (t) => {
  const { ws, dir, workspace, read, head, status, archive } = await setupLinked(t);
  const other = await writeInitiative(ws, 'app/other', { files: { 'broken.md': `---\ntype: [\n---\n${LINK}\n` } });
  await commitState(ws, 'other');
  const assertUnchangedBy = async (error: object) => {
    const before = await head();
    await assert.rejects(archive(), error);
    await stat(dir);
    assert.ok((await read('index.md')).includes(LINK));
    assert.equal(await head(), before);
    assert.equal(await status(), '');
    assert.deepEqual(await readPendingOperations(workspace), []);
  };
  await assertUnchangedBy({ code: 'ARCHIVE_BLOCKED', message: /other\/broken\.md: Invalid YAML frontmatter/ });

  await writeFile(path.join(other, 'broken.md'), `---\ntype: Note\n---\n${LINK}\n`);
  await commitState(ws, 'repair');
  await chmod(other, 0o555);
  try {
    await assertUnchangedBy({ code: 'EACCES' });
  } finally {
    await chmod(other, 0o755);
  }
});

test('an archive interrupted between two rewrites resumes and commits both', async (t) => {
  const { ws, dir, workspace, linking, read, status, archive } = await setupLinked(t);
  const files = ['index.md', 'ledger.md'].map((name) => path.join(linking, name));
  await writeOperation(workspace, newArchiveOperation('app/work', {
    source: dir,
    destination: path.join(ws.initiativesDir, '_archive', 'app', 'work'),
    shape: 'folder',
    rewrites: JSON.stringify(files),
  }));
  await writeFile(files[0] as string, (await read('index.md')).replace(LINK, MOVED_LINK));
  await archive();
  assert.ok((await read('ledger.md')).includes(MOVED_LINK));
  assert.equal(await status(), '');
  assert.deepEqual(await readPendingOperations(workspace), []);
});

test('staged changes outside the archive and its rewrites are refused, also on resume', async (t) => {
  const { ws, linking, read, status, archive } = await setupLinked(t);
  const intent = path.join(linking, 'intent.md');
  const original = await read('intent.md');
  const stageUnrelated = async () => {
    await writeFile(intent, `${original}\nUnrelated.\n`);
    await git(ws.stateGitRoot, 'add', intent);
  };
  await stageUnrelated();
  await assert.rejects(archive(), { code: 'INDEX_NOT_CLEAN' });
  assert.ok((await read('index.md')).includes(LINK));
  await git(ws.stateGitRoot, 'reset', '-q', '--hard');

  const hook = path.join(ws.stateGitRoot, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  await assert.rejects(archive(), { code: 'COMMIT_FAILED' });
  await rm(hook);
  await stageUnrelated();
  await assert.rejects(archive(), { code: 'INDEX_NOT_CLEAN', details: { unexpected: ['initiatives/app/linking/intent.md'] } });
  await writeFile(intent, original);
  await git(ws.stateGitRoot, 'add', intent);
  await archive();
  assert.equal(await status(), '');
  assert.ok((await git(ws.stateGitRoot, 'show', 'HEAD:initiatives/app/linking/index.md')).includes(MOVED_LINK));
});
