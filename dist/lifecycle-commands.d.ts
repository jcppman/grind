import type { CommandContext } from './commands.ts';
import { type Diagnostic } from './errors.ts';
import { type InitiativeInspection } from './inspect.ts';
import { type InitiativeWorktreeRemoval } from './worktree-cleanup.ts';
import { type CloseInput } from './transitions.ts';
import type { Workspace } from './workspace.ts';
export interface CloseOptions {
    outcome: CloseInput['outcome'];
    result: string;
    notes: 'handled' | 'parked';
    date?: string;
    removeWorktrees?: boolean;
    allowBlobs?: boolean;
}
export interface ArchiveEligibility {
    eligible: boolean;
    closedDays: number | null;
    blockers: string[];
}
export declare function closeCommand(context: CommandContext, identifier: string | undefined, options: CloseOptions): Promise<Awaited<ReturnType<typeof closeInitiative>> & {
    worktrees?: InitiativeWorktreeRemoval;
}>;
declare function closeInitiative(context: CommandContext, identifier: string | undefined, options: CloseOptions): Promise<{
    warnings: Diagnostic[];
    id: string;
    status: 'closed';
    commit: string | null;
    notes: string | undefined;
}>;
export declare function inspectArchiveEligibility(workspace: Workspace, inspection: InitiativeInspection): Promise<ArchiveEligibility>;
export declare function archiveCommand(context: CommandContext, identifier?: string): Promise<{
    id: string;
    archivedId: string;
    dir: string;
    commit: string | null;
}>;
export {};
