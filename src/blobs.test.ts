import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { LARGE_TEXT_THRESHOLD_BYTES } from './blobs.ts';
import { contributeCommand } from './contribute.ts';
import { archiveCommand, closeCommand } from './lifecycle-commands.ts';
import { readPendingOperations } from './operations.ts';
import { loadWorkspace } from './workspace.ts';
import { saveCommand } from './writes.ts';
import { closedLedger, commitState, git, makeTempWorkspace, writeInitiative } from './test-helpers.ts';

async function setup(t: { after: (fn: () => Promise<void>) => void }) {
  const ws = await makeTempWorkspace({ stateLayout: 'subdir' });
  t.after(ws.cleanup);
  await git(ws.stateGitRoot, 'config', 'user.name', 'Test Human');
  await git(ws.stateGitRoot, 'config', 'user.email', 'test@example.invalid');
  return { ws, context: { cwd: ws.root, workspace: await loadWorkspace({ cwd: ws.root }) } };
}

test('save blocks newly introduced binary extensions (case-insensitive) and binary content before staging or mutating ledger', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await commitState(ws);
  const ledgerBefore = await readFile(path.join(dir, 'ledger.md'), 'utf8');

  // Case-insensitive blocked suffix
  await writeFile(path.join(dir, 'shot.PNG'), 'not even real png bytes');
  await assert.rejects(saveCommand(context, 'one', 'blocked png'), { code: 'BINARY_ARTIFACT_BLOCKED' });
  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached', '--name-only'), '');
  assert.equal(await readFile(path.join(dir, 'ledger.md'), 'utf8'), ledgerBefore);

  // Binary content (NUL byte) under an ordinary filename
  await rm(path.join(dir, 'shot.PNG'));
  await writeFile(path.join(dir, 'disguised.txt'), Buffer.from([0x68, 0x69, 0x00, 0x7f]));
  await assert.rejects(saveCommand(context, 'one', 'blocked nul'), { code: 'BINARY_ARTIFACT_BLOCKED' });
  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached', '--name-only'), '');
  assert.equal(await readFile(path.join(dir, 'ledger.md'), 'utf8'), ledgerBefore);

  // Explicit --allow-blobs permits intentional binary retention
  const allowed = await saveCommand(context, 'one', 'allow binary', { allowBlobs: true });
  assert.equal(allowed.saved, true);
});

test('save warns on large text files over 256 KiB without blocking', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await commitState(ws);

  const largeText = 'a'.repeat(LARGE_TEXT_THRESHOLD_BYTES + 1024);
  await writeFile(path.join(dir, 'big-log.txt'), largeText);
  const saved = await saveCommand(context, 'one', 'save large text');
  assert.equal(saved.saved, true);
  assert.equal(saved.warnings.length, 1);
  assert.equal(saved.warnings[0]?.code, 'LARGE_TEXT_ARTIFACT');
});

test('save permits unchanged historical blobs and deleting historical blobs', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await mkdir(path.join(dir, 'evidence'), { recursive: true });
  await writeFile(path.join(dir, 'evidence', 'old.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]));
  await commitState(ws);

  // Editing an ordinary file while old.png is unchanged succeeds without --allow-blobs
  await writeFile(path.join(dir, 'notes.txt'), 'ordinary note\n');
  const first = await saveCommand(context, 'one', 'keep old blob');
  assert.equal(first.saved, true);

  // Deleting old.png succeeds without --allow-blobs
  await rm(path.join(dir, 'evidence', 'old.png'));
  const second = await saveCommand(context, 'one', 'delete old blob');
  assert.equal(second.saved, true);
});

test('close blocks unsaved binary blobs before writing lifecycle journal or mutating ledger', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'one');
  await commitState(ws);
  const ledgerBefore = await readFile(path.join(dir, 'ledger.md'), 'utf8');

  await writeFile(path.join(dir, 'capture.mp4'), 'binary');
  await assert.rejects(
    closeCommand(context, 'one', { outcome: 'abandoned', result: 'dropped', notes: 'handled' }),
    { code: 'BINARY_ARTIFACT_BLOCKED' },
  );
  assert.equal(await git(ws.stateGitRoot, 'diff', '--cached', '--name-only'), '');
  assert.equal(await readFile(path.join(dir, 'ledger.md'), 'utf8'), ledgerBefore);
  assert.deepEqual(await readPendingOperations(context.workspace), []);

  // With allowBlobs: true, close proceeds
  const closed = await closeCommand(context, 'one', { outcome: 'abandoned', result: 'dropped', notes: 'handled', allowBlobs: true });
  assert.equal(closed.status, 'closed');
});

test('archive permits pure archive moves of initiatives containing historical blobs', async (t) => {
  const { ws, context } = await setup(t);
  const dir = await writeInitiative(ws, 'old-init', { ledger: closedLedger() });
  await writeFile(path.join(dir, 'legacy.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]));
  await commitState(ws);

  const archived = await archiveCommand(context, 'old-init');
  assert.equal(archived.archivedId, '_archive/old-init');
});

test('contribute blocks binary body content unless allowBlobs is set and warns on large text', async (t) => {
  const { ws, context } = await setup(t);
  await writeInitiative(ws, 'one');
  await commitState(ws);

  await assert.rejects(
    contributeCommand(context, 'one', { title: 'Binary payload', body: Buffer.from([0x41, 0x00, 0x42]) }),
    { code: 'BINARY_ARTIFACT_BLOCKED' },
  );

  const big = await contributeCommand(context, 'one', {
    title: 'Big text contribution',
    body: 'x'.repeat(LARGE_TEXT_THRESHOLD_BYTES + 100),
  });
  assert.equal(big.warnings.length, 1);
  assert.equal(big.warnings[0]?.code, 'LARGE_TEXT_ARTIFACT');
});
