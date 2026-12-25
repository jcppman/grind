import { type RoadmapDocument } from './roadmaps.ts';
import { type InitiativeShape } from './discovery.ts';
import { type Diagnostic } from './errors.ts';
import { type InitiativeInspection } from './inspect.ts';
import { type Resolution } from './resolve.ts';
import type { Workspace } from './workspace.ts';
import { type PendingOperationSummary } from './operations.ts';
import { type ArchiveReadiness } from './lifecycle-commands.ts';
import { type RepositoryStatus } from './worktree.ts';
export interface CommandContext {
    workspace: Workspace;
    cwd: string;
}
export interface ListEntry {
    roadmap: Pick<RoadmapDocument, 'id' | 'path'> | null;
    id: string;
    dir: string;
    shape: InitiativeShape;
    /** True when the required Grind fields cannot be read; see `diagnostics`. */
    malformed: boolean;
    refs: string[];
    memories: string[];
    updated_at: string | null;
    next_action: string | null;
    result: string | null;
    diagnostics: Diagnostic[];
}
export interface ListResult {
    initiatives: ListEntry[];
    diagnostics: Diagnostic[];
}
export interface ListOptions {
    scope?: string;
    /** Case-insensitive text matched against the id, roadmap, refs, memories, next action, and result. */
    filter?: string;
}
/** Unarchived initiatives with their recorded state; malformed ones stay listed. */
export declare function listCommand(context: CommandContext, options?: ListOptions): Promise<ListResult>;
export interface InitiativeStatus {
    kind: 'initiative';
    resolution: Pick<Resolution, 'source'>;
    inspection: InitiativeInspection;
    pendingOperations: PendingOperationSummary[];
    archive: ArchiveReadiness;
}
export type StatusResult = InitiativeStatus | ({
    kind: 'repository';
} & RepositoryStatus);
/**
 * An initiative's recorded and observed state, or, without an identifier inside a repository,
 * the repository's owning initiative and where its other initiatives are checked out.
 */
export declare function statusCommand(context: CommandContext, identifier?: string): Promise<StatusResult>;
export declare function initiativeStatus(context: CommandContext, identifier?: string): Promise<InitiativeStatus>;
