import { type InitiativeRecord } from './artifacts.ts';
import { type CheckoutKind, type WorktreeEntry } from './checkouts.ts';
import type { InitiativeEntry, InitiativeShape } from './discovery.ts';
import { type Diagnostic } from './errors.ts';
import type { LedgerState, RepositoryEntry } from './ledger.ts';
import { type RoadmapCatalog } from './roadmaps.ts';
import type { Workspace } from './workspace.ts';
export interface ArtifactSummary {
    path: string;
    role: string;
    type: string | null;
}
export interface ObservedCheckout {
    /** Absolute path of the recorded repository's canonical checkout. */
    canonical: string;
    /** True when the canonical path is a Git checkout. */
    repository: boolean;
    /** Where the recorded branch is checked out, or null when it is not checked out. */
    path: string | null;
    kind: CheckoutKind | null;
    /** Where `grind worktree` places this initiative's worktree. */
    standardPath: string;
    changedFiles: string[];
}
export interface RepositoryInspection {
    recorded: RepositoryEntry;
    observed: ObservedCheckout;
}
export interface InitiativeInspection {
    id: string;
    dir: string;
    shape: InitiativeShape;
    archived: boolean;
    state: LedgerState | null;
    legacy: boolean;
    artifacts: ArtifactSummary[];
    roadmap: {
        id: string;
        path: string;
    } | null;
    repositories: RepositoryInspection[];
    diagnostics: Diagnostic[];
}
interface CachedRepositoryProbe {
    exists: boolean;
    repository: boolean;
    canonical: string;
    worktrees: WorktreeEntry[];
}
export interface InspectCache {
    roadmapCatalog: Promise<RoadmapCatalog>;
    repositories: Map<string, Promise<CachedRepositoryProbe>>;
    changedFiles: Map<string, Promise<string[]>>;
}
/** Per-batch cache sharing roadmap discovery and Git probes across many initiatives. */
export declare function createInspectCache(workspace: Workspace, roadmapCatalog?: RoadmapCatalog): InspectCache;
/** Recorded and observed state of one initiative, gathered without changing anything. */
export declare function inspectInitiative(workspace: Workspace, entry: InitiativeEntry, suppliedRecord?: InitiativeRecord, cache?: InspectCache): Promise<InitiativeInspection>;
export {};
