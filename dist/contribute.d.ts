import type { CommandContext } from './commands.ts';
import { type Diagnostic } from './errors.ts';
export declare const CONTRIBUTION_TYPE = "Contribution";
export declare const UPDATES_FOLDER = "updates";
export interface ContributeInput {
    title: string;
    body: string | Buffer;
    revision?: string;
    pr?: string;
    message?: string;
    allowBlobs?: boolean;
}
export interface ContributeResult {
    id: string;
    path: string;
    relativePath: string;
    commit: string;
    warnings: Diagnostic[];
}
export declare function contributeCommand(context: CommandContext, identifier: string | undefined, input: ContributeInput): Promise<ContributeResult>;
