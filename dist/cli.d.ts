#!/usr/bin/env node
export interface ParsedArgs {
    command: string | null;
    positional: string[];
    json: boolean;
    remote: boolean;
    help: boolean;
    force: boolean;
    allowBlobs?: boolean;
    dryRun?: boolean;
    idleDays?: number;
    workspace?: string;
    repo?: string;
    init?: string;
    filter?: string;
    message?: string;
    title?: string;
    body?: string;
    bodyFile?: string;
    revision?: string;
    pr?: string;
}
export declare function parseArgs(argv: readonly string[]): ParsedArgs;
export declare function run(argv: readonly string[]): Promise<number>;
