import type { CommandContext } from './commands.ts';
import { type Diagnostic } from './errors.ts';
export declare const SCRATCH_SCOPE = "scratch";
export interface LogOptions {
    allowBlobs?: boolean;
}
export interface LogResult {
    id: string;
    file: string;
    entry: string;
    created: boolean;
    commit: string;
    warnings: Diagnostic[];
}
/**
 * Appends a dated entry to an init's log and commits it. Without an identifier, or with `.`,
 * the init is the one owning the current folder or branch; a branch without one gets a card.
 */
export declare function logCommand(context: CommandContext, identifier: string | undefined, text: string, options?: LogOptions): Promise<LogResult>;
/** The record of an explicit closure from the schema that had one; `grind log` cannot produce it. */
export declare function closureEntry(date: string, outcome: string): string;
/** Whether the init ends with a closure entry; anything written after it means work resumed. */
export declare function endsClosed(raw: string): boolean;
export declare function appendEntry(raw: string, entry: string): string;
