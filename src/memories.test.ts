import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { readInitiative } from './artifacts.ts';
import { listCommand } from './commands.ts';
import { contextCommand, formatContext } from './context.ts';
import { listInitiatives } from './discovery.ts';
import { listMemoriesCommand, readMemories, searchMemoriesCommand, showMemoryCommand } from './memories.ts';
import { resolveIdentifier, resolveIdentifierOrFragment } from './resolve.ts';
import { git, makeTempWorkspace, writeInitiative } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';
import { createSingleFileCommand, moveLaneCommand, saveCommand, updateInitCommand } from './writes.ts';

test('single-file inits are created, discovered, resolved, moved across lanes, updated, and saved', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const workspace = await loadWorkspace({ cwd: ws.root });
  const ctx = { workspace, cwd: ws.root };

  const created = await createSingleFileCommand(ctx, 'cst-2262', {
    scope: 'givery',
    lane: 'desk',
    refs: ['CST-2262', 'https://github.com/org/repo/pull/12'],
    memories: ['givery/tcm-courses'],
    nextAction: 'Decide auto-release policy',
  });
  assert.equal(created.id, 'givery/cst-2262');
  assert.equal(created.lane, 'desk');

  const listing = await listInitiatives(workspace.initiativesDir);
  assert.equal(listing.entries.length, 1);
  assert.equal(listing.entries[0]?.shape, 'file');
  assert.equal(listing.entries[0]?.id, 'givery/cst-2262');

  const resolved = await resolveIdentifier(workspace, 'givery/cst-2262');
  assert.equal(resolved.shape, 'file');
  const byFragment = await resolveIdentifierOrFragment(workspace, 'cst-2262');
  assert.equal(byFragment.id, 'givery/cst-2262');

  const record = await readInitiative(resolved.dir, { workspace });
  assert.equal(record.shape, 'file');
  assert.equal(record.ledgerState?.state?.lane, 'desk');
  assert.equal(record.ledgerState?.state?.status, 'open');
  assert.deepEqual(record.ledgerState?.state?.refs, ['CST-2262', 'https://github.com/org/repo/pull/12']);
  assert.deepEqual(record.ledgerState?.state?.memories, ['givery/tcm-courses']);

  const saved = await saveCommand(ctx, 'givery/cst-2262', 'Save single-file init');
  assert.equal(saved.saved, true);

  const moved = await moveLaneCommand(ctx, 'givery/cst-2262', 'parked');
  assert.equal(moved.lane, 'parked');
  assert.equal(moved.committed, true);

  const parkedList = await listCommand(ctx, { lane: 'parked' });
  assert.equal(parkedList.initiatives.length, 1);
  assert.equal(parkedList.initiatives[0]?.id, 'givery/cst-2262');
  assert.equal((await listCommand(ctx, { lane: 'desk' })).initiatives.length, 0);

  const updated = await updateInitCommand(ctx, 'givery/cst-2262', { nextAction: 'Revisit after LXP review' });
  assert.equal(updated.committed, true);
  assert.equal((await readInitiative(resolved.dir, { workspace })).ledgerState?.state?.next_action, 'Revisit after LXP review');

  const done = await moveLaneCommand(ctx, 'givery/cst-2262', 'done');
  assert.equal(done.lane, 'done');
  assert.equal((await readInitiative(resolved.dir, { workspace })).ledgerState?.state?.status, 'closed');
});

test('folder inits support lightweight lane moves without breaking ledger validation', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const dir = await writeInitiative(ws, 'rytho/cloud-sync');
  await git(ws.stateGitRoot, 'add', '-A');
  await git(ws.stateGitRoot, 'commit', '-m', 'Seed folder init');

  const workspace = await loadWorkspace({ cwd: ws.root });
  const ctx = { workspace, cwd: ws.root };

  assert.equal((await readInitiative(dir, { workspace })).ledgerState?.state?.lane, 'desk');
  const movedToParked = await moveLaneCommand(ctx, 'rytho/cloud-sync', 'parked');
  assert.equal(movedToParked.committed, true);
  assert.equal((await readInitiative(dir, { workspace })).ledgerState?.state?.lane, 'parked');

  const movedToDone = await moveLaneCommand(ctx, 'rytho/cloud-sync', 'done');
  assert.equal(movedToDone.committed, true);
  const rec = await readInitiative(dir, { workspace });
  assert.equal(rec.ledgerState?.state?.lane, 'done');
  assert.equal(rec.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.match(await readFile(path.join(dir, 'ledger.md'), 'utf8'), /lane: done/);
});

test('memories compute symmetric memory links, init backlinks, search, show, and load in grind context', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const workspace = await loadWorkspace({ cwd: ws.root });
  const ctx = { workspace, cwd: ws.root };

  await mkdir(path.join(workspace.memoriesDir, 'rytho'), { recursive: true });
  await writeFile(
    path.join(workspace.memoriesDir, 'rytho', 'cloud-sync.md'),
    `---\ntype: Memory\ntitle: Rytho Cloud Sync\ntags: [sync, pion]\nrelated: [rytho/feature-flags]\nupdated_at: 2026-12-13\n---\n\n# Rytho Cloud Sync\n\nLocal-lead architecture with Go pion transport.\n\n## Decisions\n- No offline multi-writer merges.\n`,
  );
  await writeFile(
    path.join(workspace.memoriesDir, 'rytho', 'feature-flags.md'),
    `---\ntype: Memory\nupdated_at: 2026-12-11\n---\n\n# Feature Flags\n\nOwner-gated flags in Conductor and Desktop.\n`,
  );

  await createSingleFileCommand(ctx, 'sign-in-ux', {
    scope: 'rytho',
    lane: 'desk',
    refs: ['PR #374'],
    memories: ['rytho/cloud-sync', 'rytho/missing-mem'],
    nextAction: 'Merge Desktop #374',
  });
  await createSingleFileCommand(ctx, 'media-checkpoints', {
    scope: 'rytho',
    lane: 'parked',
    memories: ['rytho/cloud-sync'],
    nextAction: 'Explore crash recovery',
  });

  const catalog = await readMemories(workspace);
  assert.equal(catalog.memories.length, 2);

  const cloud = catalog.memories.find((m) => m.id === 'rytho/cloud-sync')!;
  const flags = catalog.memories.find((m) => m.id === 'rytho/feature-flags')!;

  assert.deepEqual(cloud.connectedMemories, ['rytho/feature-flags']);
  assert.deepEqual(flags.connectedMemories, ['rytho/cloud-sync']);

  assert.deepEqual(
    cloud.linkedInits.map((i) => `${i.lane}:${i.id}`),
    ['desk:rytho/sign-in-ux', 'parked:rytho/media-checkpoints'],
  );

  assert.equal((await listMemoriesCommand(workspace, 'rytho')).memories.length, 2);
  assert.equal((await searchMemoriesCommand(workspace, 'pion')).memories[0]?.id, 'rytho/cloud-sync');
  assert.equal((await searchMemoriesCommand(workspace, 'sign-in-ux')).memories[0]?.id, 'rytho/cloud-sync');
  assert.equal((await showMemoryCommand(workspace, 'feature-flags')).id, 'rytho/feature-flags');

  const context = await contextCommand(ctx, 'rytho/sign-in-ux');
  assert.equal(context.complete, true);
  assert.equal(context.memories.length, 1);
  assert.equal(context.memories[0]?.id, 'rytho/cloud-sync');
  assert.ok(context.diagnostics.some((d) => d.code === 'MEMORY_NOT_FOUND'));
  assert.match(formatContext(context), /## Linked memories \(1\)/);
  assert.match(formatContext(context), /Local-lead architecture/);
});
