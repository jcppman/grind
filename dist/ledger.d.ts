import { type Diagnostic } from './errors.ts';
import { type Frontmatter } from './frontmatter.ts';
export declare const LEDGER_TYPE = "Initiative Ledger";
export declare const SINGLE_FILE_INIT_TYPE = "Init";
export declare const LANES: readonly ['desk', 'parked', 'done'];
export type Lane = (typeof LANES)[number];
export declare function isLane(value: unknown): value is Lane;
export interface RepositoryEntry {
    /** Workspace-relative path of the repository. */
    path: string;
    branch: string;
    pull_request: string | null;
}
export interface ClosureRecord {
    date: string;
    outcome: 'delivered' | 'abandoned';
}
export interface LedgerState {
    status: 'open' | 'closed';
    lane: Lane;
    refs: string[];
    memories: string[];
    need_verify?: boolean;
    verified?: boolean;
    updated_at: string;
    phase: string | null;
    current_task: string | null;
    next_action: string | null;
    result: string | null;
    closed: ClosureRecord | null;
    repositories: RepositoryEntry[];
}
export interface LedgerValidation {
    /** Structured state, or null when required Grind fields are malformed. */
    state: LedgerState | null;
    /** True when the record predates frontmatter and needs explicit migration. */
    legacy: boolean;
    diagnostics: Diagnostic[];
}
export declare function isTimestampWithOffset(value: string): boolean;
/** Validates ledger frontmatter against the shared artifact contract. */
export declare function validateLedger(frontmatter: Frontmatter, path: string): LedgerValidation;
/** Validates a lightweight single-file init (`type: Init` with `grind.root: true`). */
export declare function validateSingleFileInit(frontmatter: Frontmatter, filePath: string): LedgerValidation;
export declare function parseOptionalStringList(value: unknown, label: string, fail: (code: string, message: string) => void): string[];
