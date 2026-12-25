import type { InitiativeEntry } from './discovery.ts';
export declare const NOTES_FILENAME = "notes.md";
export declare const UPDATES_FOLDER = "updates";
export type InitLocation = Pick<InitiativeEntry, 'dir' | 'shape'>;
/** The file whose frontmatter holds the init's state. */
export declare function ledgerFile(init: InitLocation): string;
export declare function notesFile(init: InitLocation): string;
export declare function updatesFolder(init: InitLocation): string;
/** Every path the init owns; the first always exists. */
export declare function ownedPaths(init: InitLocation): string[];
