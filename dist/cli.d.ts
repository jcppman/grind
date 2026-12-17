#!/usr/bin/env node
export interface ParsedArgs {
    command: string | null;
    positional: string[];
    json: boolean;
    remote: boolean;
    help: boolean;
    open: boolean;
    closed: boolean;
    force: boolean;
    file?: boolean;
    lane?: string;
    refs?: string;
    memories?: string;
    next?: string;
    removeWorktrees?: boolean;
    allowBlobs?: boolean;
    dryRun?: boolean;
    idleDays?: number;
    workspace?: string;
    repo?: string;
    init?: string;
    scope?: string;
    filter?: string;
    message?: string;
    title?: string;
    body?: string;
    bodyFile?: string;
    revision?: string;
    pr?: string;
    outcome?: string;
    result?: string;
    notes?: string;
    date?: string;
}
export declare function parseArgs(argv: readonly string[]): ParsedArgs;
export declare function run(argv: readonly string[]): Promise<number>;
