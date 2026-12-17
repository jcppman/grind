import type { InitiativeShape } from './discovery.ts';
import { type RoadmapCatalog, type RoadmapDocument } from './roadmaps.ts';
import { type Diagnostic } from './errors.ts';
import { type Frontmatter } from './frontmatter.ts';
import { type LedgerValidation } from './ledger.ts';
import type { Workspace } from './workspace.ts';
export declare const INTENT_TYPE = "Intent";
export declare const REQUIRED_ARTIFACTS: readonly ['index.md', 'intent.md', 'ledger.md'];
export type ArtifactRole = 'index' | 'intent' | 'ledger' | 'document';
export interface ArtifactDocument {
    path: string;
    /** Path relative to the initiative folder, using forward slashes. */
    relativePath: string;
    role: ArtifactRole;
    /** Frontmatter `type`, or null when absent or empty. */
    type: string | null;
    frontmatter: Frontmatter;
}
export interface InitiativeRecord {
    dir: string;
    shape: InitiativeShape;
    documents: ArtifactDocument[];
    index: ArtifactDocument | null;
    intent: ArtifactDocument | null;
    ledger: ArtifactDocument | null;
    ledgerState: LedgerValidation | null;
    roadmap: RoadmapDocument | null;
    roadmaps: RoadmapDocument[];
    diagnostics: Diagnostic[];
}
export interface ReadInitiativeOptions {
    /** Enables roadmap resolution from the workspace's state directory. */
    workspace?: Workspace;
    roadmapCatalog?: RoadmapCatalog;
}
/** Reads every Markdown artifact of an initiative (folder or single-file) without modifying anything. */
export declare function readInitiative(dir: string, options?: ReadInitiativeOptions): Promise<InitiativeRecord>;
