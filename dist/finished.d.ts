import type { LedgerState } from './ledger.ts';
import type { Workspace } from './workspace.ts';
export type GhRunner = (args: string[]) => Promise<string>;
export declare const runGh: GhRunner;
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
export declare function githubSlug(remoteUrl: string): string | null;
export declare function parsePullRequestUrl(url: string): {
    slug: string;
    number: number;
} | null;
/** GitHub `owner/name` of a recorded repository, or the reason it has none. */
export declare function repositorySlug(workspace: Workspace, repositoryPath: string): Promise<{
    slug: string;
} | {
    reason: string;
}>;
/** Pull requests opened from `branch` of this repository; a fork's branch of the same name is not ours. */
export declare function branchPullRequests(gh: GhRunner, slug: string, branch: string): Promise<PullRequest[]>;
/**
 * Whether the init's recorded branches and GitHub refs are all done, read live from GitHub.
 * Merge state comes from pull requests because squash merges defeat ancestry checks.
 */
export declare function finished(workspace: Workspace, state: Pick<LedgerState, 'repositories' | 'refs'>, gh?: GhRunner): Promise<FinishedResult>;
