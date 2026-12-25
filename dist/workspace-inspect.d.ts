import { type CommandContext, type ListOptions } from './commands.ts';
export interface RemoteReader {
    branch: (slug: string, branch: string) => Promise<unknown>;
    pullRequest: (slug: string, number: number) => Promise<unknown>;
}
export declare function githubReader(): Promise<RemoteReader>;
export declare function inspectWorkspace(context: CommandContext, options?: ListOptions & {
    remote?: boolean;
}, remoteFactory?: typeof githubReader): Promise<{
    schemaVersion: number;
    generatedAt: string;
    workspace: string;
    initiatives: ({
        error?: never;
        id: string;
        shape: import("./discovery.ts").InitiativeShape;
        state: import("./ledger.ts").LedgerState | null;
        complete: boolean;
        roadmap: {
            id: string;
            path: string;
        } | null;
        repositories: {
            recorded: import("./ledger.ts").RepositoryEntry;
            observed: import("./inspect.ts").ObservedCheckout;
            head: string | null;
        }[];
        notes: number;
        pendingOperations: import("./operations.ts").PendingOperationSummary[];
        diagnostics: import("./errors.ts").Diagnostic[];
        linkDiagnostics: {
            path: string;
            error: string;
        }[];
        pullRequests: ({
            subject: string;
            status: string;
            observedAt?: never;
            data?: never;
            error?: never;
        } | {
            subject: string;
            status: string;
            observedAt: string;
            data: unknown;
            error?: never;
        } | {
            observedAt?: never;
            data?: never;
            subject: string;
            status: string;
            error: string;
        })[];
    } | {
        shape?: never;
        state?: never;
        roadmap?: never;
        repositories?: never;
        notes?: never;
        pendingOperations?: never;
        diagnostics?: never;
        linkDiagnostics?: never;
        pullRequests?: never;
        id: string;
        complete: boolean;
        error: string;
    })[];
    diagnostics: import("./errors.ts").Diagnostic[];
    pendingOperations: import("./operations.ts").PendingOperationSummary[];
    remoteError: string | null;
    limitations: string[];
}>;
