import { type Diagnostic } from './errors.ts';
export declare const ARCHIVE_FOLDER = "_archive";
export declare const INTENT_FILENAME = "intent.md";
export declare const LEDGER_FILENAME = "ledger.md";
/** Whether an initiative id sits beneath the read-only archive prefix. */
export declare function isArchivedId(id: string): boolean;
export type InitiativeShape = 'folder' | 'file';
export interface InitiativeEntry {
    /** Path relative to `initiatives/`, using forward slashes (without `.md` for single-file inits). */
    id: string;
    /** Folder path for folder inits, or the `.md` file path for single-file inits. */
    dir: string;
    shape: InitiativeShape;
    archived: boolean;
}
export interface InitiativeListing {
    entries: InitiativeEntry[];
    diagnostics: Diagnostic[];
}
/**
 * Lists initiative folders and single-file inits (`*.md` with `type: Init` and
 * `grind.root: true`), excluding nested documents.
 * Symbolic links are reported, not followed.
 */
export declare function listInitiatives(initiativesDir: string): Promise<InitiativeListing>;
/**
 * Whether this folder declares an initiative boundary: `intent.md` with `grind.root: true`, or,
 * in a folder without an intent, `ledger.md` with `type: Initiative Ledger`.
 */
export declare function isInitiativeRoot(dir: string): Promise<boolean>;
/** Whether a standalone Markdown file declares a single-file initiative (`type: Init` and `grind.root: true`). */
export declare function isSingleFileInitiative(file: string): Promise<boolean>;
