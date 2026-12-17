import { type Diagnostic } from './errors.ts';
import { type Lane } from './ledger.ts';
import type { Workspace } from './workspace.ts';
export declare const MEMORY_TYPE = "Memory";
export interface MemoryBacklink {
    id: string;
    title: string;
    lane: Lane;
    status: 'open' | 'closed' | null;
    updatedAt: string | null;
}
export interface MemoryEntry {
    /** Path relative to `memories/`, without `.md`, using forward slashes. */
    id: string;
    path: string;
    title: string;
    scope: string;
    summary: string;
    body: string;
    tags: string[];
    /** Forward memory links authored via frontmatter `related` or inline Markdown links. */
    related: string[];
    /** Symmetric union of `related` and incoming memory links from other memories. */
    connectedMemories: string[];
    /** Computed bi-directional backlinks from initiatives referencing this memory. */
    linkedInits: MemoryBacklink[];
    updatedAt: string;
    metadata: Record<string, unknown> | null;
}
export interface MemoryCatalog {
    memories: MemoryEntry[];
    diagnostics: Diagnostic[];
}
/** Reads every memory note under `memories/` and computes bi-directional links. */
export declare function readMemories(workspace: Workspace, suppliedInits?: Array<{
    id: string;
    lane: Lane;
    status: 'open' | 'closed' | null;
    updatedAt: string | null;
    memories: string[];
}>): Promise<MemoryCatalog>;
export declare function listMemoriesCommand(workspace: Workspace, scope?: string): Promise<MemoryCatalog>;
export declare function searchMemoriesCommand(workspace: Workspace, query: string): Promise<MemoryCatalog>;
export declare function showMemoryCommand(workspace: Workspace, identifier: string): Promise<MemoryEntry>;
export declare function formatMemoryList(catalog: MemoryCatalog): string;
export declare function formatMemoryDetail(memory: MemoryEntry): string;
