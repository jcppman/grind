import { type Document } from 'yaml';
export interface Frontmatter {
    /** Parsed YAML mapping, or null when the file has no frontmatter block. */
    data: Record<string, unknown> | null;
    /** Everything after the closing delimiter, unchanged. */
    body: string;
    raw: string;
    hasFrontmatter: boolean;
    /** Set when a frontmatter block exists but could not be parsed. */
    error?: string;
}
/** Splits a leading `---` YAML block from the Markdown body without rewriting either. */
export declare function parseFrontmatter(raw: string): Frontmatter;
export declare function isRecord(value: unknown): value is Record<string, unknown>;
export declare function getString(record: Record<string, unknown>, key: string): string | null;
/** The text around the frontmatter YAML of a record, which `raw` equals when joined. */
export declare function splitFrontmatter(raw: string): {
    open: string;
    yaml: string;
    rest: string;
};
/** Applies `edit` to the frontmatter YAML, keeping its comments and the body unchanged. */
export declare function editFrontmatter(raw: string, edit: (document: Document) => void): string;
/** Sets `grind.updated_at`, leaving every other byte as it was when the field already exists. */
export declare function stampUpdatedAt(raw: string, timestamp: string): string;
