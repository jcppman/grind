import type { Workspace } from './workspace.ts';
export interface MigratedInit {
    id: string;
    file: string;
    removed: string[];
    /** The log entry that now records the init's explicit closure. */
    closure: string | null;
}
export interface MigrationResult {
    dryRun: boolean;
    migrated: MigratedInit[];
    unchanged: number;
    /** Inits left untouched because their frontmatter could not be edited without other changes. */
    failed: Array<{
        id: string;
        file: string;
        error: string;
    }>;
}
/** Strips the fields the current schema no longer has from every init and logs the closures among them, leaving all other bytes alone. Writes no commit. */
export declare function migrateSchemaCommand(workspace: Workspace, options: {
    dryRun: boolean;
}): Promise<MigrationResult>;
export declare function stripDeadFields(raw: string): {
    text: string;
    removed: string[];
};
