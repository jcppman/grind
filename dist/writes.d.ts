import type { CommandContext } from './commands.ts';
import { type Diagnostic } from './errors.ts';
import { type Lane } from './ledger.ts';
import { type Workspace } from './workspace.ts';
export declare function checkedGit(root: string, ...args: string[]): Promise<string>;
export declare function withStateLock<T>(workspace: Workspace, action: () => Promise<T>): Promise<T>;
export declare function rejectSymlinks(base: string, target: string): Promise<void>;
export declare function validateForWrite(workspace: Workspace, target: string): Promise<void>;
export declare function createCommand(context: CommandContext, name: string, scope?: string): Promise<{
    id: string;
    dir: string;
    created: string[];
}>;
export interface SaveOptions {
    allowBlobs?: boolean;
}
export declare function saveCommand(context: CommandContext, identifier: string | undefined, message: string, options?: SaveOptions): Promise<{
    id: string;
    saved: boolean;
    commit: string | null;
    warnings: Diagnostic[];
}>;
export interface CreateFileInitOptions {
    scope?: string;
    lane?: Lane;
    refs?: string[];
    memories?: string[];
    nextAction?: string;
    commit?: boolean;
}
/** Creates a lightweight single-file init (`initiatives/<scope>/<name>.md`). */
export declare function createSingleFileCommand(context: CommandContext, name: string, options?: CreateFileInitOptions): Promise<{
    id: string;
    file: string;
    lane: Lane;
    committed: boolean;
    commit: string | null;
}>;
/** Moves an initiative between `desk`, `parked`, and `done` without enforcing heavy delivery closure rules. */
export declare function moveLaneCommand(context: CommandContext, identifier: string | undefined, lane: Lane, options?: {
    commit?: boolean;
}): Promise<{
    id: string;
    lane: Lane;
    committed: boolean;
    commit: string | null;
    warning: string | null;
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
/** The current time in the ledger's timestamp format. */
export declare function currentTimestamp(now?: Date): string;
