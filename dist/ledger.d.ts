import { type Diagnostic } from './errors.ts';
import { type Frontmatter } from './frontmatter.ts';
/** The `type` values that mark an init: `ledger.md` of a folder init, and a single-file init. */
export declare const LEDGER_TYPE = "Initiative Ledger";
export declare const SINGLE_FILE_INIT_TYPE = "Init";
export interface RepositoryEntry {
    /** Workspace-relative path of the repository. */
    path: string;
    branch: string;
}
export interface LedgerState {
    repositories: RepositoryEntry[];
    /** Null when no write has stamped the init yet. */
    updated_at: string | null;
    next_action: string | null;
    refs: string[];
    memories: string[];
    result: string | null;
}
export interface LedgerValidation {
    /** Structured state, or null when required Grind fields are malformed. */
    state: LedgerState | null;
    /** True when the record predates frontmatter and needs explicit migration. */
    legacy: boolean;
    diagnostics: Diagnostic[];
}
export declare function isTimestampWithOffset(value: string): boolean;
/** Validates the machine-read fields of an init's `grind` frontmatter; other keys are ignored. */
export declare function validateLedger(frontmatter: Frontmatter, path: string): LedgerValidation;
export declare function parseOptionalStringList(value: unknown, label: string, fail: (code: string, message: string) => void): string[];
