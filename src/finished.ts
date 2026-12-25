import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { defaultRemote } from './checkouts.ts';
import { git, gitToplevel } from './git.ts';
import type { LedgerState, RepositoryEntry } from './ledger.ts';
import { isDirectory } from './paths.ts';
import type { Workspace } from './workspace.ts';

const execFileAsync = promisify(execFile);

export type GhRunner = (args: string[]) => Promise<string>;

export const runGh: GhRunner = async (args) =>
  (await execFileAsync('gh', args, { timeout: 30_000, maxBuffer: 8 * 1024 * 1024 })).stdout;

/** `unknown` means GitHub gives no proof either way; it never counts as finished. */
export type FinishedVerdict = 'finished' | 'unfinished' | 'unknown';

export interface FinishedEvidence {
  subject: string;
  verdict: FinishedVerdict;
  reason: string;
}

export interface FinishedResult {
  verdict: FinishedVerdict;
  evidence: FinishedEvidence[];
}

export interface PullRequest {
  number: number;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  baseRefName: string;
  isCrossRepository: boolean;
  url: string;
}

const GITHUB_REMOTE = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;
const GITHUB_ITEM = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(pull|issues)\/(\d+)(?:[/?#].*)?$/;

export function githubSlug(remoteUrl: string): string | null {
  return GITHUB_REMOTE.exec(remoteUrl.trim())?.[1] ?? null;
}

export function parsePullRequestUrl(url: string): { slug: string; number: number } | null {
  const match = GITHUB_ITEM.exec(url);
  return match?.[2] === 'pull' ? { slug: match[1] as string, number: Number(match[3]) } : null;
}

/** GitHub `owner/name` of a recorded repository, or the reason it has none. */
export async function repositorySlug(workspace: Workspace, repositoryPath: string): Promise<{ slug: string } | { reason: string }> {
  const dir = path.resolve(workspace.root, repositoryPath);
  if (!(await isDirectory(dir)) || await gitToplevel(dir) === null) return { reason: 'repository is not checked out here' };
  const remote = await defaultRemote(dir);
  if (remote === null) return { reason: 'repository has no remote' };
  const url = await git(['remote', 'get-url', remote], dir);
  const slug = url.ok ? githubSlug(url.stdout) : null;
  return slug === null ? { reason: 'remote is not on GitHub' } : { slug };
}

/** Pull requests opened from `branch` of this repository; a fork's branch of the same name is not ours. */
export async function branchPullRequests(gh: GhRunner, slug: string, branch: string): Promise<PullRequest[]> {
  const output = await gh(['pr', 'list', '--repo', slug, '--head', branch, '--state', 'all', '--limit', '100', '--json', 'number,state,baseRefName,isCrossRepository,url']);
  return (JSON.parse(output) as PullRequest[]).filter((item) => !item.isCrossRepository).sort((a, b) => a.number - b.number);
}

function judge(pullRequests: readonly PullRequest[], defaultBranch: string): Omit<FinishedEvidence, 'subject'> {
  const open = pullRequests.find((item) => item.state === 'OPEN');
  if (open) return { verdict: 'unfinished', reason: `#${open.number} is open` };
  const latest = pullRequests.at(-1);
  if (latest === undefined) return { verdict: 'unknown', reason: 'no pull request was ever opened' };
  if (latest.state === 'CLOSED') return { verdict: 'unknown', reason: `#${latest.number} was closed without merging` };
  const elsewhere = pullRequests.find((item) => item.state === 'MERGED' && item.baseRefName !== defaultBranch);
  if (elsewhere) return { verdict: 'unknown', reason: `#${elsewhere.number} merged into ${elsewhere.baseRefName}, not ${defaultBranch}` };
  return { verdict: 'finished', reason: `#${latest.number} merged into ${defaultBranch}` };
}

/**
 * Whether the init's recorded branches and GitHub refs are all done, read live from GitHub.
 * Merge state comes from pull requests because squash merges defeat ancestry checks.
 */
export async function finished(
  workspace: Workspace,
  state: Pick<LedgerState, 'repositories' | 'refs'>,
  gh: GhRunner = runGh,
): Promise<FinishedResult> {
  const defaultBranches = new Map<string, Promise<string>>();
  const defaultBranch = (slug: string): Promise<string> => {
    let pending = defaultBranches.get(slug);
    if (!pending) {
      pending = gh(['repo', 'view', slug, '--json', 'defaultBranchRef']).then((output) => (JSON.parse(output) as { defaultBranchRef: { name: string } }).defaultBranchRef.name);
      defaultBranches.set(slug, pending);
    }
    return pending;
  };
  const checked = async (subject: string, read: () => Promise<Omit<FinishedEvidence, 'subject'>>): Promise<FinishedEvidence> => {
    try {
      return { subject, ...(await read()) };
    } catch (error) {
      return { subject, verdict: 'unknown', reason: `GitHub could not be read: ${(error as Error).message.trim().split('\n')[0]}` };
    }
  };

  const branch = (entry: RepositoryEntry) => checked(`${entry.path}@${entry.branch}`, async () => {
    const repository = await repositorySlug(workspace, entry.path);
    if ('reason' in repository) return { verdict: 'unknown', reason: repository.reason };
    return judge(await branchPullRequests(gh, repository.slug, entry.branch), await defaultBranch(repository.slug));
  });
  const ref = (url: string, slug: string, kind: string, number: string) => checked(url, async () => {
    if (kind === 'pull') {
      const item = JSON.parse(await gh(['pr', 'view', number, '--repo', slug, '--json', 'number,state,baseRefName,isCrossRepository,url'])) as PullRequest;
      return judge([item], await defaultBranch(slug));
    }
    const { state: issueState } = JSON.parse(await gh(['issue', 'view', number, '--repo', slug, '--json', 'state'])) as { state: string };
    return issueState === 'CLOSED'
      ? { verdict: 'finished', reason: `issue #${number} is closed` }
      : { verdict: 'unfinished', reason: `issue #${number} is open` };
  });

  const evidence: FinishedEvidence[] = [];
  for (const entry of state.repositories) evidence.push(await branch(entry));
  for (const item of state.refs) {
    const match = GITHUB_ITEM.exec(item);
    if (match) evidence.push(await ref(item, match[1] as string, match[2] as string, match[3] as string));
  }
  if (evidence.length === 0) evidence.push({ subject: 'init', verdict: 'unknown', reason: 'it records no branch, pull request or GitHub issue' });
  const verdict = (['unfinished', 'unknown'] as const).find((item) => evidence.some((entry) => entry.verdict === item)) ?? 'finished';
  return { verdict, evidence };
}
