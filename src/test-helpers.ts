import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GhRunner, PullRequest } from './finished.ts';

const execFileAsync = promisify(execFile);

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Grind Test',
  GIT_AUTHOR_EMAIL: 'grind@example.invalid',
  GIT_COMMITTER_NAME: 'Grind Test',
  GIT_COMMITTER_EMAIL: 'grind@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
};

export async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' });
  return stdout.trim();
}

export interface TempWorkspace {
  root: string;
  stateDir: string;
  stateGitRoot: string;
  initiativesDir: string;
  cleanup: () => Promise<void>;
}

export interface TempWorkspaceOptions {
  /** `root`: state dir is its own repository; `subdir`: state dir sits inside a containing repository. */
  stateLayout?: 'root' | 'subdir';
}

export async function makeTempWorkspace(options: TempWorkspaceOptions = {}): Promise<TempWorkspace> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'grind-')));
  const layout = options.stateLayout ?? 'root';
  const stateGitRoot = layout === 'root' ? path.join(root, 'grind-state') : path.join(root, 'container');
  const stateDir = layout === 'root' ? stateGitRoot : path.join(stateGitRoot, 'grind-state');
  const stateRepository = layout === 'root' ? './grind-state' : './container/grind-state';
  await mkdir(stateDir, { recursive: true });
  await writeFile(path.join(root, 'grind-workspace.json'), JSON.stringify({ stateRepository }, null, 2));
  await git(stateGitRoot, 'init', '-q', '-b', 'main');
  await writeFile(path.join(stateDir, 'README.md'), '# state\n');
  await git(stateGitRoot, 'add', '-A');
  await git(stateGitRoot, 'commit', '-q', '-m', 'init');
  return {
    root,
    stateDir,
    stateGitRoot,
    initiativesDir: path.join(stateDir, 'initiatives'),
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

export interface RepositoryTracking {
  path: string;
  branch: string;
}

export function ledgerText(
  repositories: RepositoryTracking[] = [],
  extra: { body?: string; frontmatter?: string; updatedAt?: string } = {},
): string {
  const repos =
    repositories.length === 0
      ? '  repositories: []\n'
      : `  repositories:\n${repositories.map((r) => `    - path: ${r.path}\n      branch: ${r.branch}\n`).join('')}`;
  return `---
type: Initiative Ledger
grind:
  updated_at: "${extra.updatedAt ?? '2026-09-13T10:00:00+09:00'}"
  next_action: Keep doing it
${repos}${extra.frontmatter ?? ''}---

# Initiative Ledger
${extra.body ?? ''}`;
}

export const MALFORMED_LEDGER = '---\ntype: Initiative Ledger\ngrind: broken\n---\n';

/** A single-file init; `frontmatter` is indented below `grind`. */
export function cardText(repositories: RepositoryTracking[] = [], extra: { body?: string; frontmatter?: string; updatedAt?: string } = {}): string {
  return ledgerText(repositories, extra).replace('type: Initiative Ledger\ngrind:\n', 'type: Init\ngrind:\n  root: true\n').replace('# Initiative Ledger\n', '# Card\n');
}

export const INTENT = `---
type: Intent
grind:
  root: true
---

# Do the thing
`;

export const INDEX = `# Thing

- [Intent](intent.md)
- [Ledger](ledger.md)
`;

export interface InitiativeFiles {
  index?: string | null;
  intent?: string | null;
  ledger?: string | null;
  /** Extra files relative to the initiative folder. */
  files?: Record<string, string>;
}

export async function writeInitiative(
  ws: TempWorkspace,
  id: string,
  files: InitiativeFiles = {},
): Promise<string> {
  const dir = path.join(ws.initiativesDir, ...id.split('/'));
  await mkdir(dir, { recursive: true });
  const entries: Array<[string, string | null | undefined]> = [
    ['index.md', files.index === undefined ? INDEX : files.index],
    ['intent.md', files.intent === undefined ? INTENT : files.intent],
    ['ledger.md', files.ledger === undefined ? ledgerText() : files.ledger],
    ...Object.entries(files.files ?? {}),
  ];
  for (const [name, content] of entries) {
    if (content === null || content === undefined) continue;
    const target = path.join(dir, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return dir;
}

export async function writeCard(ws: TempWorkspace, id: string, content = cardText()): Promise<string> {
  const file = path.join(ws.initiativesDir, ...`${id}.md`.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  return file;
}

export async function commitState(ws: TempWorkspace, message = 'checkpoint'): Promise<string> {
  await git(ws.stateGitRoot, 'add', '-A');
  await git(ws.stateGitRoot, 'commit', '-q', '-m', message);
  return git(ws.stateGitRoot, 'rev-parse', 'HEAD');
}

/** Creates a repository under the workspace root checked out on `branch`. */
export async function makeCheckout(ws: TempWorkspace, relativePath: string, branch = 'main'): Promise<string> {
  const dir = path.join(ws.root, relativePath);
  await mkdir(dir, { recursive: true });
  await git(dir, 'init', '-q', '-b', 'main');
  await writeFile(path.join(dir, 'README.md'), '# app\n');
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '-q', '-m', 'init');
  if (branch !== 'main') await git(dir, 'checkout', '-q', '-b', branch);
  return dir;
}

export async function makeSymlink(target: string, linkPath: string): Promise<void> {
  await mkdir(path.dirname(linkPath), { recursive: true });
  await symlink(target, linkPath);
}

export const daysAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();

export function pullRequest(number: number, state: PullRequest['state'], baseRefName = 'main', isCrossRepository = false): PullRequest {
  return { number, state, baseRefName, isCrossRepository, url: `https://github.com/example/app/pull/${number}` };
}

/** A GitHub whose branches, pull requests and issues are given; anything else fails like `gh` does. */
export function fakeGh(github: { branches?: Record<string, PullRequest[]>; pulls?: PullRequest[]; issues?: Record<number, 'OPEN' | 'CLOSED'> } = {}): GhRunner & { calls: string[][] } {
  const calls: string[][] = [];
  const gh = async (args: string[]): Promise<string> => {
    calls.push(args);
    const command = args.slice(0, 2).join(' ');
    if (command === 'repo view') return JSON.stringify({ defaultBranchRef: { name: 'main' } });
    if (command === 'pr list') return JSON.stringify(github.branches?.[args[args.indexOf('--head') + 1] as string] ?? []);
    const found = command === 'pr view' ? github.pulls?.find((item) => String(item.number) === args[2]) : github.issues?.[Number(args[2])];
    if (found === undefined) throw new Error('GraphQL: Could not resolve');
    return JSON.stringify(typeof found === 'string' ? { state: found } : found);
  };
  return Object.assign(gh, { calls });
}

export async function addGithubRemote(checkout: string, url = 'https://github.com/example/app.git'): Promise<void> {
  await git(checkout, 'remote', 'add', 'origin', url);
}
