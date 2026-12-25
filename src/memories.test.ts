import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { readInitiative } from './artifacts.ts';
import { contextCommand, formatContext } from './context.ts';
import { listInitiatives } from './discovery.ts';
import { listMemoriesCommand, readMemories, searchMemoriesCommand, showMemoryCommand } from './memories.ts';
import { resolveIdentifier, resolveIdentifierOrFragment } from './resolve.ts';
import { cardText, makeTempWorkspace, writeCard } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';
import { saveCommand, updateInitCommand } from './writes.ts';

test('single-file inits are discovered, resolved, updated, and saved', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const workspace = await loadWorkspace({ cwd: ws.root });
  const ctx = { workspace, cwd: ws.root };
  const file = await writeCard(ws, 'givery/cst-2262', cardText([], { frontmatter: '  refs: [CST-2262]\n  memories: [givery/tcm-courses]\n' }));

  assert.deepEqual((await listInitiatives(workspace.initiativesDir)).entries.map((entry) => [entry.id, entry.shape]), [['givery/cst-2262', 'file']]);
  assert.equal((await resolveIdentifier(workspace, 'givery/cst-2262')).shape, 'file');
  assert.equal((await resolveIdentifierOrFragment(workspace, 'cst-2262')).id, 'givery/cst-2262');
  const record = await readInitiative(file, { workspace });
  assert.equal(record.shape, 'file');
  assert.deepEqual(record.ledgerState?.state?.refs, ['CST-2262']);
  assert.deepEqual(record.ledgerState?.state?.memories, ['givery/tcm-courses']);

  assert.equal((await saveCommand(ctx, 'givery/cst-2262', 'Save single-file init')).saved, true);
  assert.equal((await updateInitCommand(ctx, 'givery/cst-2262', { nextAction: 'Revisit after LXP review' })).committed, true);
  assert.equal((await readInitiative(file, { workspace })).ledgerState?.state?.next_action, 'Revisit after LXP review');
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

  await writeCard(ws, 'rytho/sign-in-ux', cardText([], { updatedAt: '2026-12-02T00:00:00Z', frontmatter: '  memories: [rytho/cloud-sync, rytho/missing-mem]\n' }));
  await writeCard(ws, 'rytho/media-checkpoints', cardText([], { updatedAt: '2026-12-01T00:00:00Z', frontmatter: '  memories: [rytho/cloud-sync]\n' }));

  const catalog = await readMemories(workspace);
  assert.equal(catalog.memories.length, 2);

  const cloud = catalog.memories.find((m) => m.id === 'rytho/cloud-sync')!;
  const flags = catalog.memories.find((m) => m.id === 'rytho/feature-flags')!;

  assert.deepEqual(cloud.connectedMemories, ['rytho/feature-flags']);
  assert.deepEqual(flags.connectedMemories, ['rytho/cloud-sync']);

  assert.deepEqual(
    cloud.linkedInits.map((i) => i.id),
    ['rytho/sign-in-ux', 'rytho/media-checkpoints'],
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
