import type { Workspace } from './workspace.ts';
import { switchCommand } from './worktree.ts';
export declare function directoryCommand(directory: string, platform?: NodeJS.Platform): string;
export declare function dashboardData(workspace: Workspace): Promise<{
    workspace: string;
    refreshedAt: string;
    initiatives: ({
        id: string;
        title: string;
        scope: string;
        shape: import("./discovery.ts").InitiativeShape;
        directory: string;
        command: string;
        archived: boolean;
        roadmap: {
            id: string;
            path: string;
        } | null;
        status: "closed" | "open" | null;
        lane: "desk" | "done" | "parked" | null;
        refs: string[];
        memories: string[];
        updatedAt: string | null;
        task: string | null;
        next: string | null;
        result: string | null;
        diagnostics: import("./errors.ts").Diagnostic[];
        repositories: {
            name: string;
            directory: string;
            command: string | null;
            branch: string;
            pullRequest: string | null;
            location: import("./checkouts.ts").CheckoutKind | null;
            changes: number;
            available: boolean;
        }[];
    } | {
        id: string;
        title: string;
        scope: string;
        shape: import("./discovery.ts").InitiativeShape;
        directory: string;
        command: string;
        archived: boolean;
        status: null;
        lane: string | null;
        refs: never[];
        memories: never[];
        updatedAt: null;
        task: null;
        next: null;
        result: null;
        roadmap: null;
        repositories: never[];
        diagnostics: {
            severity: string;
            code: string;
            message: string;
        }[];
    })[];
    memories: import("./memories.ts").MemoryEntry[];
    diagnostics: import("./errors.ts").Diagnostic[];
}>;
type Editor = 'vscode' | 'webstorm';
type OpenEditor = (editor: Editor, target: string) => Promise<void>;
type Switcher = typeof switchCommand;
export declare function serveDashboard(workspace: Workspace, launch?: OpenEditor, switcher?: Switcher): Promise<{
    url: string;
    close: () => Promise<void>;
}>;
export {};
