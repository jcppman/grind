import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { defaultRemote } from './checkouts.js';
import { git, gitToplevel } from './git.js';
import { isDirectory } from './paths.js';
const execFileAsync = promisify(execFile);
export const runGh = async (args) => (await execFileAsync('gh', args, { timeout: 30_000, maxBuffer: 8 * 1024 * 1024 })).stdout;
const GITHUB_REMOTE = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;
const GITHUB_ITEM = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(pull|issues)\/(\d+)(?:[/?#].*)?$/;
export function githubSlug(remoteUrl) {
    return GITHUB_REMOTE.exec(remoteUrl.trim())?.[1] ?? null;
}
export function parsePullRequestUrl(url) {
    const match = GITHUB_ITEM.exec(url);
    return match?.[2] === 'pull' ? { slug: match[1], number: Number(match[3]) } : null;
}
/** GitHub `owner/name` of a recorded repository, or the reason it has none. */
export async function repositorySlug(workspace, repositoryPath) {
    const dir = path.resolve(workspace.root, repositoryPath);
    if (!(await isDirectory(dir)) || await gitToplevel(dir) === null)
        return { reason: 'repository is not checked out here' };
    const remote = await defaultRemote(dir);
    if (remote === null)
        return { reason: 'repository has no remote' };
    const url = await git(['remote', 'get-url', remote], dir);
    const slug = url.ok ? githubSlug(url.stdout) : null;
    return slug === null ? { reason: 'remote is not on GitHub' } : { slug };
}
/** Pull requests opened from `branch` of this repository; a fork's branch of the same name is not ours. */
export async function branchPullRequests(gh, slug, branch) {
    const output = await gh(['pr', 'list', '--repo', slug, '--head', branch, '--state', 'all', '--limit', '100', '--json', 'number,state,baseRefName,isCrossRepository,url']);
    return JSON.parse(output).filter((item) => !item.isCrossRepository).sort((a, b) => a.number - b.number);
}
function judge(pullRequests, defaultBranch) {
    const open = pullRequests.find((item) => item.state === 'OPEN');
    if (open)
        return { verdict: 'unfinished', reason: `#${open.number} is open` };
    const latest = pullRequests.at(-1);
    if (latest === undefined)
        return { verdict: 'unknown', reason: 'no pull request was ever opened' };
    if (latest.state === 'CLOSED')
        return { verdict: 'unknown', reason: `#${latest.number} was closed without merging` };
    const elsewhere = pullRequests.find((item) => item.state === 'MERGED' && item.baseRefName !== defaultBranch);
    if (elsewhere)
        return { verdict: 'unknown', reason: `#${elsewhere.number} merged into ${elsewhere.baseRefName}, not ${defaultBranch}` };
    return { verdict: 'finished', reason: `#${latest.number} merged into ${defaultBranch}` };
}
/**
 * Whether the init's recorded branches and GitHub refs are all done, read live from GitHub.
 * Merge state comes from pull requests because squash merges defeat ancestry checks.
 */
export async function finished(workspace, state, gh = runGh) {
    const defaultBranches = new Map();
    const defaultBranch = (slug) => {
        let pending = defaultBranches.get(slug);
        if (!pending) {
            pending = gh(['repo', 'view', slug, '--json', 'defaultBranchRef']).then((output) => JSON.parse(output).defaultBranchRef.name);
            defaultBranches.set(slug, pending);
        }
        return pending;
    };
    const checked = async (subject, read) => {
        try {
            return { subject, ...(await read()) };
        }
        catch (error) {
            return { subject, verdict: 'unknown', reason: `GitHub could not be read: ${error.message.trim().split('\n')[0]}` };
        }
    };
    const branch = (entry) => checked(`${entry.path}@${entry.branch}`, async () => {
        const repository = await repositorySlug(workspace, entry.path);
        if ('reason' in repository)
            return { verdict: 'unknown', reason: repository.reason };
        return judge(await branchPullRequests(gh, repository.slug, entry.branch), await defaultBranch(repository.slug));
    });
    const ref = (url, slug, kind, number) => checked(url, async () => {
        if (kind === 'pull') {
            const item = JSON.parse(await gh(['pr', 'view', number, '--repo', slug, '--json', 'number,state,baseRefName,isCrossRepository,url']));
            return judge([item], await defaultBranch(slug));
        }
        const { state: issueState } = JSON.parse(await gh(['issue', 'view', number, '--repo', slug, '--json', 'state']));
        return issueState === 'CLOSED'
            ? { verdict: 'finished', reason: `issue #${number} is closed` }
            : { verdict: 'unfinished', reason: `issue #${number} is open` };
    });
    const evidence = [];
    for (const entry of state.repositories)
        evidence.push(await branch(entry));
    for (const item of state.refs) {
        const match = GITHUB_ITEM.exec(item);
        if (match)
            evidence.push(await ref(item, match[1], match[2], match[3]));
    }
    if (evidence.length === 0)
        evidence.push({ subject: 'init', verdict: 'unknown', reason: 'it records no branch, pull request or GitHub issue' });
    const verdict = ['unfinished', 'unknown'].find((item) => evidence.some((entry) => entry.verdict === item)) ?? 'finished';
    return { verdict, evidence };
}
//# sourceMappingURL=finished.js.map