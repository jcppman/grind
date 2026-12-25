import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { parseArgs } from './cli.ts';

const execFileAsync = promisify(execFile);
const CLI = path.join(import.meta.dirname, 'cli.ts');

async function runCli(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code: number; stdout: string; stderr: string };
    return { code: failure.code, stdout: failure.stdout, stderr: failure.stderr };
  }
}

test('parseArgs separates command, positionals, and options', () => {
  assert.deepEqual(parseArgs(['status', 'app/x', '--json', '--workspace', '/w']), {
    command: 'status',
    positional: ['app/x'],
    json: true,
    help: false,
    force: false,
    remote: false,
    workspace: '/w',
  });
  assert.throws(() => parseArgs(['--workspace']), { code: 'USAGE' });
  assert.throws(() => parseArgs(['--bogus']), { code: 'USAGE' });
});

test('deferred commands report UNSUPPORTED_OPERATION through the JSON envelope', async () => {
  const result = await runCli('init', '--json');
  assert.equal(result.code, 1);
  const envelope = JSON.parse(result.stdout);
  assert.equal(envelope.ok, false);
  assert.equal(envelope.error.code, 'UNSUPPORTED_OPERATION');
  assert.match(envelope.error.message, /future release/);
  assert.match(result.stderr, /not implemented/);
});

test('unknown commands are usage errors and help exits zero', async () => {
  const unknown = await runCli('frobnicate', '--json');
  assert.equal(unknown.code, 2);
  assert.equal(JSON.parse(unknown.stdout).error.code, 'USAGE');
  const help = await runCli('--help');
  assert.equal(help.code, 0);
  assert.match(help.stdout, /Usage: grind/);
});

test('list accepts --filter and other commands reject it', async () => {
  const ws = await makeTempWorkspace();
  try {
    await writeInitiative(ws, 'audio/rytho', { ledger: ledgerText() });
    await writeInitiative(ws, 'video/clip', { ledger: ledgerText([], { frontmatter: '  result: Shipped in v1\n' }) });

    const filtered = await runCli('list', '--filter', 'shipped', '--json', '--workspace', ws.root);
    assert.equal(filtered.code, 0);
    assert.deepEqual(JSON.parse(filtered.stdout).data.initiatives.map((i: { id: string }) => i.id), ['video/clip']);

    const rejected = await runCli('status', '--filter', 'x', '--json', '--workspace', ws.root);
    assert.equal(rejected.code, 2);
    assert.match(JSON.parse(rejected.stdout).error.message, /--filter is only supported by list/);
  } finally {
    await ws.cleanup();
  }
});

test('a bare dash is only an argument of note and log', () => {
  assert.throws(() => parseArgs(['status', '-']), { code: 'USAGE' });
  assert.deepEqual(parseArgs(['note', 'add', 'f', '1', '-']).positional, ['add', 'f', '1', '-']);
  assert.deepEqual(parseArgs(['log', '.', '-']).positional, ['.', '-']);
});

import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { addGithubRemote, daysAgo, makeCheckout, makeTempWorkspace, ledgerText, writeInitiative, git } from './test-helpers.ts';

async function snapshot(ws: { root: string; stateGitRoot: string }, checkout: string): Promise<string> {
  return [
    await git(ws.stateGitRoot, 'status', '--porcelain'),
    await git(checkout, 'status', '--porcelain'),
    await git(checkout, 'symbolic-ref', '--short', 'HEAD'),
    await readFile(path.join(ws.root, 'grind-state', 'initiatives', 'app', 'x', 'ledger.md'), 'utf8'),
  ].join('\n---\n');
}

test('list and status work from different entry directories without writing', async () => {
  const ws = await makeTempWorkspace();
  try {
    const dir = await writeInitiative(ws, 'app/x', { ledger: ledgerText([{ path: 'app', branch: 'feature' }]) });
    const app = await makeCheckout(ws, 'app', 'feature');
    const before = await snapshot(ws, app);

    const list = await execFileAsync(process.execPath, [CLI, 'list', '--json', '--workspace', ws.root], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(list.stdout).data.initiatives.map((i: { id: string }) => i.id), ['app/x']);

    const fromCheckout = await execFileAsync(process.execPath, [CLI, 'status', '--json'], { cwd: app, encoding: 'utf8' });
    const status = JSON.parse(fromCheckout.stdout);
    assert.equal(status.ok, true);
    assert.equal(status.data.kind, 'repository');
    assert.equal(status.data.owner.id, 'app/x');
    assert.equal(status.data.checkout.kind, 'canonical');

    const fromFolder = await execFileAsync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.match(fromFolder.stdout, /^app\/x$/m);
    assert.match(fromFolder.stdout, /Resolved via folder/);

    assert.equal(await snapshot(ws, app), before);

    for (const removed of ['start', 'create', 'close', 'move']) {
      const result = await runCli(removed, 'app/x', '--json', '--workspace', ws.root);
      assert.equal(result.code, 2);
      assert.match(JSON.parse(result.stdout).error.message, /was removed; /);
    }

    const unresolved = await runCli('status', '--workspace', ws.root, '--json');
    assert.equal(unresolved.code, 1);
    assert.equal(JSON.parse(unresolved.stdout).error.code, 'INITIATIVE_UNRESOLVED');

    assert.equal(await snapshot(ws, app), before);
  } finally {
    await ws.cleanup();
  }
});

test('note add reads a comment from stdin and worktree prints the working path', async () => {
  const ws = await makeTempWorkspace();
  try {
    const app = await makeCheckout(ws, 'app', 'main');
    await git(app, 'branch', 'feature');
    await writeInitiative(ws, 'app/x', { ledger: ledgerText([{ path: 'app', branch: 'feature' }]) });
    const worktree = execFileSync(process.execPath, [CLI, 'worktree', 'x'], { cwd: ws.root, encoding: 'utf8' }).trim();
    assert.equal(worktree, path.join(ws.root, '.worktrees', 'app', 'x'));
    const added = JSON.parse(execFileSync(process.execPath, [CLI, 'note', 'add', 'README.md', '1', '-', '--json'], { cwd: worktree, encoding: 'utf8', input: 'From stdin\n' }));
    assert.equal(added.data.reference, '@app:README.md#1');
    const listed = execFileSync(process.execPath, [CLI, 'note', 'list'], { cwd: worktree, encoding: 'utf8' });
    assert.match(listed, /n1 @app:README\.md#1\n> # app\nFrom stdin/);
    const repository = JSON.parse(execFileSync(process.execPath, [CLI, 'switch', '--json'], { cwd: app, encoding: 'utf8' }));
    assert.deepEqual(repository.data.initiatives.map((item: { id: string; path: string }) => [item.id, item.path]), [['app/x', worktree]]);
  } finally {
    await ws.cleanup();
  }
});

test('inspect remote access is explicit and unavailable on other commands', async () => {
  const wrong = await runCli('list', '--remote', '--json');
  assert.equal(wrong.code, 2);
  assert.match(wrong.stderr, /only supported by inspect/);
});

test('log, archive and migrate-schema work end to end on both shapes', { skip: process.platform === 'win32' }, async () => {
  const ws = await makeTempWorkspace();
  try {
    const app = await makeCheckout(ws, 'app', 'feature');
    await addGithubRemote(app);
    const bin = path.join(ws.root, 'bin');
    await mkdir(bin);
    await writeFile(path.join(bin, 'gh'), `#!/bin/sh
case "$1 $2" in
  "repo view") echo '{"defaultBranchRef":{"name":"main"}}' ;;
  "pr list") echo '[{"number":1,"state":"MERGED","baseRefName":"main","isCrossRepository":false,"url":"u"}]' ;;
  *) exit 1 ;;
esac
`);
    await chmod(path.join(bin, 'gh'), 0o755);
    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env['PATH']}`, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
    const run = (cwd: string, input: string, ...args: string[]) => JSON.parse(execFileSync(process.execPath, [CLI, ...args, '--json'], { cwd, env, input, encoding: 'utf8' })).data;

    assert.equal(run(app, 'from stdin', 'log', '-').id, 'scratch/feature');
    assert.equal(run(app, '', 'log', '.', 'second').created, false);
    const aged = ledgerText([{ path: 'app', branch: 'feature' }], { updatedAt: daysAgo(61), frontmatter: '  status: open\n' });
    await writeInitiative(ws, 'app/folder', { ledger: aged });
    assert.deepEqual(run(ws.root, '', 'migrate-schema').migrated.map((item: { id: string }) => item.id), ['app/folder']);
    await git(ws.stateGitRoot, 'add', '-A');
    await git(ws.stateGitRoot, 'commit', '-q', '-m', 'state');
    await git(app, 'checkout', '-q', '--detach');
    assert.equal(run(ws.root, '', 'archive', 'app/folder').archivedId, '_archive/app/folder');
  } finally {
    await ws.cleanup();
  }
});
