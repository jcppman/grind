import type { CommandContext } from './commands.ts';
import { type GhRunner } from './finished.ts';
import { type InitiativeInspection } from './inspect.ts';
import type { Workspace } from './workspace.ts';
export declare const ARCHIVE_AFTER_DAYS = 60;
export interface ArchiveReadiness {
    /** Whole days since `updated_at`, or null when the init was never stamped. */
    idleDays: number | null;
    /** Reasons the init cannot be archived that need no network; `archive` also requires a closure entry or `finished`. */
    blockers: string[];
}
export declare function inspectArchiveReadiness(workspace: Workspace, inspection: InitiativeInspection): Promise<ArchiveReadiness>;
export interface ArchiveResult {
    id: string;
    archivedId: string;
    dir: string;
    commit: string | null;
}
/** Moves a finished init that has been idle for 60 days to `_archive/` and updates the links to it, or resumes an interrupted move. */
export declare function archiveCommand(context: CommandContext, identifier?: string, gh?: GhRunner): Promise<ArchiveResult>;
