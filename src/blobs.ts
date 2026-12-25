import { lstat, open } from 'node:fs/promises';
import path from 'node:path';
import { diagnostic, GrindError, type Diagnostic } from './errors.ts';
import { git } from './git.ts';
import { toPosix } from './paths.ts';

export const LARGE_TEXT_THRESHOLD_BYTES = 256 * 1024;
const BINARY_SNIFF_BYTES = 8192;

export const BLOCKED_BLOB_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.tiff', '.tif', '.avif', '.heic',
  '.mp4', '.mov', '.avi', '.mkv', '.webm',
  '.mp3', '.wav', '.flac', '.m4a', '.ogg',
  '.pdf',
  '.zip', '.gz', '.tar', '.tgz', '.bz2', '.xz', '.7z', '.rar',
  '.dmg', '.pkg', '.exe', '.bin', '.wasm',
]);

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

function formatKiB(bytes: number): string {
  return `${Math.round((bytes / 1024) * 10) / 10} KiB`;
}

function hasBlockedExtension(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext !== '' && BLOCKED_BLOB_EXTENSIONS.has(ext);
}

async function hasBinaryContent(filePath: string, size: number): Promise<boolean> {
  if (size === 0) return false;
  const handle = await open(filePath, 'r');
  try {
    const length = Math.min(size, BINARY_SNIFF_BYTES);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}

/** Parses `git status --porcelain=v1 -z` into workspace-relative paths, skipping pure deletions. */
function parseChangedPaths(porcelainZ: string): string[] {
  const tokens = porcelainZ.split('\0');
  const paths: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const entry = tokens[i];
    if (!entry || entry.length < 4) continue;
    const x = entry[0] as string;
    const y = entry[1] as string;
    const filePath = entry.slice(3);
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') i += 1;
    if (y === 'D' || (x === 'D' && y === ' ')) continue;
    paths.push(filePath);
  }
  return paths;
}

/**
 * Inspects newly introduced or modified files under `scopes` before staging.
 * Blocks binary media/archive files unless `allowBlobs` is set, and warns on
 * ordinary text files over 256 KiB. Unchanged tracked blobs and deletions are ignored.
 */
export async function checkChangedBlobs(
  stateGitRoot: string,
  scopes: readonly string[],
  options: BlobCheckOptions = {},
): Promise<BlobCheckResult> {
  const pathspecs = scopes.map((scope) => `:(literal)${toPosix(path.relative(stateGitRoot, scope))}`);
  const status = await git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...pathspecs], stateGitRoot);
  if (!status.ok) throw new GrindError('GIT_ERROR', status.stderr.trim() || 'git status failed');
  const changed = parseChangedPaths(status.stdout);
  const blocked: BlockedBlob[] = [];
  const warnings: Diagnostic[] = [];
  for (const repoRelative of changed) {
    const full = path.join(stateGitRoot, repoRelative);
    const info = await lstat(full).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!info?.isFile()) continue;
    const extBlocked = hasBlockedExtension(full);
    const binary = extBlocked || (await hasBinaryContent(full, info.size));
    if (binary) {
      if (!options.allowBlobs) {
        blocked.push({
          path: full,
          relativePath: repoRelative,
          bytes: info.size,
          reason: extBlocked ? 'extension' : 'binary-content',
        });
      }
      continue;
    }
    if (info.size > LARGE_TEXT_THRESHOLD_BYTES) {
      warnings.push(
        diagnostic(
          'warning',
          'LARGE_TEXT_ARTIFACT',
          `${repoRelative} is ${formatKiB(info.size)} (> 256 KiB); keep ledgers and notes concise`,
          full,
        ),
      );
    }
  }
  if (blocked.length > 0) {
    const summary = blocked.map((item) => `${item.relativePath} (${formatKiB(item.bytes)}, ${item.reason})`).join(', ');
    throw new GrindError(
      'BINARY_ARTIFACT_BLOCKED',
      `Refusing to commit binary/media artifact(s): ${summary}. Keep binaries outside the state repository, or pass --allow-blobs when retention is justified.`,
      { files: blocked },
    );
  }
  return { warnings };
}

/** Validates inline text content (such as a contribution body) before writing it to disk. */
export function checkTextContent(
  label: string,
  content: Buffer,
  options: BlobCheckOptions = {},
): BlobCheckResult {
  const sample = content.subarray(0, Math.min(content.length, BINARY_SNIFF_BYTES));
  if (sample.includes(0) && !options.allowBlobs) {
    throw new GrindError(
      'BINARY_ARTIFACT_BLOCKED',
      `Refusing to commit binary content in ${label} (${formatKiB(content.length)}). Pass --allow-blobs if intentional.`,
      { files: [{ path: label, relativePath: label, bytes: content.length, reason: 'binary-content' }] },
    );
  }
  const warnings: Diagnostic[] = [];
  if (content.length > LARGE_TEXT_THRESHOLD_BYTES) {
    warnings.push(
      diagnostic(
        'warning',
        'LARGE_TEXT_ARTIFACT',
        `${label} is ${formatKiB(content.length)} (> 256 KiB); keep contributions concise`,
        label,
      ),
    );
  }
  return { warnings };
}
