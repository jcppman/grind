import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatList, formatStatus } from './format.ts';

test('list separates initiatives and wraps long actions with a hanging indent', () => {
  const output = formatList({
    initiatives: [
      {
        roadmap: null,
        id: 'app/one',
        dir: '/workspace/state/initiatives/app/one',
        shape: 'folder',
        malformed: false,
        refs: [],
        memories: [],
        updated_at: '2026-09-17T16:10:00+09:00',
        next_action: 'Open a draft pull request and verify the reproduction scenario in the shared environment',
        result: null,
        diagnostics: [],
      },
      {
        roadmap: null,
        id: 'app/two',
        dir: '/workspace/state/initiatives/app/two',
        shape: 'folder',
        malformed: false,
        refs: [],
        memories: [],
        updated_at: '2026-09-18T15:04:22+09:00',
        next_action: 'Begin implementation',
        result: null,
        diagnostics: [],
      },
    ],
    diagnostics: [],
  }, { width: 60 });

  assert.equal(output, `2 initiatives

app/one
  Next     Open a draft pull request and verify the
           reproduction scenario in the shared environment
  Updated  2026-09-17 16:10 +09:00

app/two
  Next     Begin implementation
  Updated  2026-09-18 15:04 +09:00`);
  assert.ok(output.split('\n').every((line) => line.length <= 60));
});

test('human formatting can add color without affecting plain output', () => {
  const result = {
    initiatives: [{
      roadmap: null,
      id: 'app/one',
      dir: '/workspace/state/initiatives/app/one',
      shape: 'folder' as const,
        malformed: false,
      refs: [],
      memories: [],
      updated_at: '2026-09-17T16:10:00+09:00',
      next_action: 'Continue',
      result: null,
      diagnostics: [],
    }],
    diagnostics: [],
  };

  assert.doesNotMatch(formatList(result, { color: false }), /\u001B\[/);
  assert.match(formatList(result, { color: true }), /\u001B\[36mapp\/one/);
  assert.match(formatList({ ...result, initiatives: result.initiatives.map((item) => ({ ...item, malformed: true })) }, { color: false }), /^app\/one  \[malformed\]$/m);
});

test('status reports artifact roles and what blocks archiving an idle init', () => {
  const output = formatStatus({
    kind: 'initiative',
    resolution: { source: 'argument' },
    pendingOperations: [],
    archive: { idleDays: 61, blockers: ['unresolved review notes remain'] },
    inspection: {
      roadmap: null,
      id: 'app/outcome',
      dir: '/workspace/state/initiatives/app/outcome',
      shape: 'folder',
      archived: false,
      state: null,
      legacy: false,
      artifacts: [{ path: 'spec.md', role: 'document', type: 'Specification' }],
      repositories: [],
      diagnostics: [],
    },
  });

  assert.match(output, /\n    spec\.md  Specification\n/);
  assert.match(output, /  Archive  unresolved review notes remain$/);
});
