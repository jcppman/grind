import type { CommandContext } from './commands.ts';
import { type Diagnostic } from './errors.ts';
import { type InitLocation } from './init-files.ts';
import type { Workspace } from './workspace.ts';
export declare function checkedGit(root: string, ...args: string[]): Promise<string>;
export declare function withStateLock<T>(workspace: Workspace, action: () => Promise<T>): Promise<T>;
export declare function rejectSymlinks(base: string, target: string): Promise<void>;
export declare function validateForWrite(workspace: Workspace, init: InitLocation): Promise<void>;
export interface SaveOptions {
    allowBlobs?: boolean;
}
export declare function saveCommand(context: CommandContext, identifier: string | undefined, message: string, options?: SaveOptions): Promise<{
    id: string;
    saved: boolean;
    commit: string | null;
    warnings: Diagnostic[];
}>;
/** Updates lightweight working fields (such as `next_action`) on an initiative. */
export declare function updateInitCommand(context: CommandContext, identifier: string, patch: {
    nextAction?: string;
}, options?: {
    commit?: boolean;
}): Promise<{
    id: string;
    committed: boolean;
    commit: string | null;
    warning: string | null;
}>;
/**
 * Commits one file on top of HEAD and returns the commit, leaving whatever else is staged alone.
 * `undo` restores the file, and runs only when no commit was made.
 */
export declare function isolatedCommit(root: string, file: string, message: string, undo: () => Promise<void>): Promise<string>;
/** The current time in the ledger's timestamp format. */
export declare function currentTimestamp(now?: Date): string;
