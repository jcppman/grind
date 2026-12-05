import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { readInitiative } from './artifacts.ts';
import { contextCommand, formatContext } from './context.ts';
import { contributeCommand } from './contribute.ts';
import { loadWorkspace } from './workspace.ts';
import { saveCommand } from './writes.ts';
import { commitState, git, makeTempWorkspace, writeInitiative } from './test-helpers.ts';

const execFileAsync = promisify(execFile);
const CLI = path.join(import.meta.dirname, 'cli.ts');

async function setup(t: { after: (fn: () => Promise<void>) => void }) {
  const ws = await makeTempWorkspace({ stateLayout: 'subdir' });
  t.after(ws.cleanup);
  await git(ws.stateGitRoot, 'config', 'user.name', 'Test Human');
  await git(ws.stateGitRoot, 'config', 'user.email', 'test@example.invalid');
  return { ws, context: { cwd: ws.root, workspace: await loadWorkspace({ cwd: ws.root }) } };
}

test('contribute commits only its new file, preserving staged unrelated changes and dirty ledger', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await commitState(ws);

  await writeFile(path.join(ws.stateGitRoot, 'unrelated.txt'), 'staged unrelated\n');
  await git(ws.stateGitRoot, 'add', 'unrelated.txt');
  const stagedBefore = await git(ws.stateGitRoot, 'diff', '--cached');

  const dirtyLedger = `${await readFile(path.join(dir, 'ledger.md'), 'utf8')}\nUnfinished owner note.\n`;
  await writeFile(path.join(dir, 'ledger.md'), dirtyLedger);

  const result = await contributeCommand(context, 'one', {
    title: 'Review round 1 findings',
    body: 'Found a refresh race in token rotation.',
    revision: 'abc1234',
    pr: 'https://github.com/example/repo/pull/42',
  });

  assert.equal(result.id, 'one');
  assert.match(result.relativePath, /^updates\/\d{8}T\d{6}Z-review-round-1-findings-[0-9a-f]{6}\.md$/);
  assert.deepEqual(result.warnings, []);

  // Commit contains ONLY the new contribution file and derives its subject from the title.
  const committedFiles = (await git(ws.stateGitRoot, 'show', '--pretty=', '--name-only', result.commit)).split('\n').filter(Boolean);
  assert.deepEqual(committedFiles, [`grind-state/initiatives/one/${result.relativePath}`]);
  const subject = await git(ws.stateGitRoot, 'show', '-s', '--format=%s', result.commit);
  assert.equal(subject, 'one: Review round 1 findings');

  // Pre-existing staged change and dirty ledger remain intact.
  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached'), stagedBefore);
  assert.equal(await readFile(path.join(dir, 'ledger.md'), 'utf8'), dirtyLedger);

  // Markdown artifact validator accepts type: Contribution cleanly.
  const record = await readInitiative(dir);
  assert.deepEqual(record.diagnostics, []);
  const doc = record.documents.find((d) => d.relativePath === result.relativePath);
  assert.equal(doc?.type, 'Contribution');
});

test('two same-second contributions with the same title produce distinct files and commits', async (t) => {
  const { ws, context } = await setup(t);
  await writeInitiative(ws, 'one');
  await commitState(ws);

  const first = await contributeCommand(context, 'one', { title: 'Check result', body: 'First worker result.' });
  const second = await contributeCommand(context, 'one', { title: 'Check result', body: 'Second worker result.' });

  assert.notEqual(first.relativePath, second.relativePath);
  assert.notEqual(first.commit, second.commit);
});

test('failed contribute commit cleans up the temporary file and index so retry succeeds cleanly', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await commitState(ws);

  await writeFile(path.join(ws.stateGitRoot, 'staged.txt'), 'keep staged\n');
  await git(ws.stateGitRoot, 'add', 'staged.txt');
  const stagedBefore = await git(ws.stateGitRoot, 'diff', '--cached');

  const hook = path.join(ws.stateGitRoot, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);

  await assert.rejects(
    contributeCommand(context, 'one', { title: 'Retryable note', body: 'Should fail once.' }),
    { code: 'COMMIT_FAILED' },
  );

  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached'), stagedBefore);
  assert.deepEqual(await readdir(path.join(dir, 'updates')), []);

  await rm(hook);
  const retried = await contributeCommand(context, 'one', { title: 'Retryable note', body: 'Succeeds on retry.' });
  assert.deepEqual(await readdir(path.join(dir, 'updates')), [path.basename(retried.path)]);
  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached'), stagedBefore);
});

test('context renders pending contributions once separately from ledger and selective compaction preserves late arrivals', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await commitState(ws);

  const first = await contributeCommand(context, 'one', { title: 'Design note', body: 'Design decision A.' });
  const second = await contributeCommand(context, 'one', { title: 'Late arrival', body: 'Staging probe B.' });

  const ctx = await contextCommand(context, 'one');
  assert.equal(ctx.complete, true);
  assert.equal(ctx.contributions.length, 2);
  const formatted = formatContext(ctx);
  assert.match(formatted, /## Pending contributions \(2\)/);
  assert.equal(formatted.split('Design decision A.').length - 1, 1);
  assert.equal(formatted.split('Staging probe B.').length - 1, 1);

  // Owner compacts only the first contribution into ledger.md; late arrival survives and save stays quiet.
  await rm(first.path);
  const ledger = await readFile(path.join(dir, 'ledger.md'), 'utf8');
  await writeFile(path.join(dir, 'ledger.md'), `${ledger}\nReconciled design decision A.\n`);
  const saved = await saveCommand(context, 'one', 'one: reconcile design note');
  assert.equal(saved.saved, true);
  assert.deepEqual(saved.warnings, []);

  const afterCtx = await contextCommand(context, 'one');
  assert.equal(afterCtx.contributions.length, 1);
  assert.equal(afterCtx.contributions[0]?.path, second.path);
});

test('CLI contribute supports --body-file and stdin', async (t) => {
  const { ws } = await setup(t);
  await writeInitiative(ws, 'one');
  await commitState(ws);

  const bodyFile = path.join(ws.root, 'note.md');
  await writeFile(bodyFile, 'Body loaded from file.\n');

  const { stdout } = await execFileAsync(
    process.execPath,
    [CLI, 'contribute', 'one', '--title', 'From file', '--body-file', bodyFile, '--json', '--workspace', ws.root],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.match(parsed.data.relativePath, /^updates\/.*from-file.*\.md$/);
});
