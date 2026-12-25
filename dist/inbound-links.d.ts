import type { Workspace } from './workspace.ts';
export interface PathMove {
    from: string;
    to: string;
}
export interface LinkRewrite {
    file: string;
    before: string;
    after: string;
    /** The rewritten Git index version, which omits uncommitted edits; null when the file is untracked. */
    staged: {
        mode: string;
        content: string;
    } | null;
}
/**
 * Plans the edits that keep links into `moves` valid in every live document beneath `initiatives/`,
 * without writing anything. Files in `always` are planned even when they need no edit on disk.
 */
export declare function planLinkRewrites(workspace: Workspace, moves: PathMove[], always: string[]): Promise<LinkRewrite[]>;
/** Points the links of the Markdown document `raw`, located at `source`, to where `moves` puts their targets. */
export declare function rewriteLinks(raw: string, source: string, moves: PathMove[]): string;
/** Stages only the link edits, leaving other uncommitted changes to the same file unstaged. */
export declare function stageLinkRewrite(root: string, { file, staged }: LinkRewrite): Promise<void>;
