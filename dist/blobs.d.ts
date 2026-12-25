import { type Diagnostic } from './errors.ts';
export declare const LARGE_TEXT_THRESHOLD_BYTES: number;
export declare const BLOCKED_BLOB_EXTENSIONS: Set<string>;
export interface BlockedBlob {
    path: string;
    relativePath: string;
    bytes: number;
    reason: 'extension' | 'binary-content';
}
export interface BlobCheckOptions {
    allowBlobs?: boolean;
}
export interface BlobCheckResult {
    warnings: Diagnostic[];
}
/**
 * Inspects newly introduced or modified files under `scopes` before staging.
 * Blocks binary media/archive files unless `allowBlobs` is set, and warns on
 * ordinary text files over 256 KiB. Unchanged tracked blobs and deletions are ignored.
 */
export declare function checkChangedBlobs(stateGitRoot: string, scopes: readonly string[], options?: BlobCheckOptions): Promise<BlobCheckResult>;
/** Validates inline text content (such as a contribution body) before writing it to disk. */
export declare function checkTextContent(label: string, content: Buffer, options?: BlobCheckOptions): BlobCheckResult;
