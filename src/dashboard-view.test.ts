import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { dashboardTreeScript, dashboardScript } from './dashboard-view.ts';

type Row = Record<string, unknown>;
const { collectScopes, filterInitiatives, filterMemories } = runInNewContext(
  dashboardTreeScript + ';({ collectScopes, filterInitiatives, filterMemories })',
) as {
  collectScopes: (initiatives: Row[], memories: Row[]) => string[];
  filterInitiatives: (initiatives: Row[], archived: boolean, scope: string, query: string) => Row[];
  filterMemories: (memories: Row[], scope: string, query: string) => Row[];
};
const ids = (rows: Row[]) => [...rows].map((row) => row['id']);

test('inits are filtered by archive, scope and text, most recent first', () => {
  const items = [
    { id: 'givery/cst-2262', title: 'cst-2262', scope: 'givery', archived: false, updatedAt: '2026-12-11T00:00:00Z', refs: ['CST-2262'], memories: ['givery/tcm'] },
    { id: 'rytho/cloud-sync', title: 'cloud-sync', scope: 'rytho', archived: false, updatedAt: '2026-12-13T00:00:00Z', refs: ['PR #372'], memories: ['rytho/cloud'] },
    { id: 'loose', title: 'loose', scope: '', archived: false, updatedAt: null, refs: [], memories: [] },
    { id: '_archive/rytho/old', title: 'old', scope: 'rytho', archived: true, updatedAt: '2026-09-01T00:00:00Z', refs: [], memories: [] },
  ];
  assert.deepEqual(ids(filterInitiatives(items, false, 'all', '')), ['rytho/cloud-sync', 'givery/cst-2262', 'loose']);
  assert.deepEqual(ids(filterInitiatives(items, false, 'givery', '2262')), ['givery/cst-2262']);
  assert.deepEqual(ids(filterInitiatives(items, false, 'all', ' CLOUD ')), ['rytho/cloud-sync']);
  assert.deepEqual(ids(filterInitiatives(items, true, 'rytho', '')), ['_archive/rytho/old']);
  assert.deepEqual([...collectScopes(items, [{ id: 'x/y', scope: 'notes' }])].slice(0, 1), ['all']);
  for (const scope of ['givery', 'notes', 'rytho']) assert.ok(collectScopes(items, [{ id: 'x/y', scope: 'notes' }]).includes(scope));
});

test('memories are filtered by scope and by their text and linked inits', () => {
  const memories = [
    { id: 'rytho/cloud', title: 'Cloud Sync', scope: 'rytho', summary: 'Pion transport', tags: ['sync'], connectedMemories: [], linkedInits: [{ id: 'rytho/cloud-sync', title: 'cloud-sync', updatedAt: null }] },
    { id: 'givery/tcm', title: 'TCM', scope: 'givery', summary: 'Courses', tags: [], connectedMemories: [], linkedInits: [] },
  ];
  assert.deepEqual(ids(filterMemories(memories, 'rytho', 'pion')), ['rytho/cloud']);
  assert.deepEqual(ids(filterMemories(memories, 'all', 'cloud-sync')), ['rytho/cloud']);
});

test('the served dashboard script parses', () => {
  assert.doesNotThrow(() => new Function(dashboardScript));
});
