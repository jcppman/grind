import { lstat, open } from 'node:fs/promises';
import path from 'node:path';
import { diagnostic, GrindError } from './errors.js';
import { git } from './git.js';
import { toPosix } from './paths.js';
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
function formatKiB(bytes) {
    return `${Math.round((bytes / 1024) * 10) / 10} KiB`;
}
function hasBlockedExtension(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    return ext !== '' && BLOCKED_BLOB_EXTENSIONS.has(ext);
}
async function hasBinaryContent(filePath, size) {
    if (size === 0)
        return false;
    const handle = await open(filePath, 'r');
    try {
        const length = Math.min(size, BINARY_SNIFF_BYTES);
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, 0);
        return buffer.subarray(0, bytesRead).includes(0);
    }
    finally {
        await handle.close();
    }
}
/** Parses `git status --porcelain=v1 -z` into workspace-relative paths, skipping pure deletions. */
function parseChangedPaths(porcelainZ) {
    const tokens = porcelainZ.split('\0');
    const paths = [];
    for (let i = 0; i < tokens.length; i += 1) {
        const entry = tokens[i];
        if (!entry || entry.length < 4)
            continue;
        const x = entry[0];
        const y = entry[1];
        const filePath = entry.slice(3);
        if (x === 'R' || x === 'C' || y === 'R' || y === 'C')
            i += 1;
        if (y === 'D' || (x === 'D' && y === ' '))
            continue;
        paths.push(filePath);
    }
    return paths;
}
/**
 * Inspects newly introduced or modified files under `scopeDir` before staging.
 * Blocks binary media/archive files unless `allowBlobs` is set, and warns on
 * ordinary text files over 256 KiB. Unchanged tracked blobs and deletions are ignored.
 */
export async function checkChangedBlobs(stateGitRoot, scopeDir, options = {}) {
    const relative = toPosix(path.relative(stateGitRoot, scopeDir));
    const pathspec = `:(literal)${relative}`;
    const status = await git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', pathspec], stateGitRoot);
    if (!status.ok)
        throw new GrindError('GIT_ERROR', status.stderr.trim() || 'git status failed');
    const changed = parseChangedPaths(status.stdout);
    const blocked = [];
    const warnings = [];
    for (const repoRelative of changed) {
        const full = path.join(stateGitRoot, repoRelative);
        const info = await lstat(full).catch((error) => {
            if (error.code === 'ENOENT')
                return null;
            throw error;
        });
        if (!info?.isFile())
            continue;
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
            warnings.push(diagnostic('warning', 'LARGE_TEXT_ARTIFACT', `${repoRelative} is ${formatKiB(info.size)} (> 256 KiB); keep ledgers and notes concise`, full));
        }
    }
    if (blocked.length > 0) {
        const summary = blocked.map((item) => `${item.relativePath} (${formatKiB(item.bytes)}, ${item.reason})`).join(', ');
        throw new GrindError('BINARY_ARTIFACT_BLOCKED', `Refusing to commit binary/media artifact(s): ${summary}. Keep binaries outside the state repository, or pass --allow-blobs when retention is justified.`, { files: blocked });
    }
    return { warnings };
}
/** Validates inline text content (such as a contribution body) before writing it to disk. */
export function checkTextContent(label, content, options = {}) {
    const sample = content.subarray(0, Math.min(content.length, BINARY_SNIFF_BYTES));
    if (sample.includes(0) && !options.allowBlobs) {
        throw new GrindError('BINARY_ARTIFACT_BLOCKED', `Refusing to commit binary content in ${label} (${formatKiB(content.length)}). Pass --allow-blobs if intentional.`, { files: [{ path: label, relativePath: label, bytes: content.length, reason: 'binary-content' }] });
    }
    const warnings = [];
    if (content.length > LARGE_TEXT_THRESHOLD_BYTES) {
        warnings.push(diagnostic('warning', 'LARGE_TEXT_ARTIFACT', `${label} is ${formatKiB(content.length)} (> 256 KiB); keep contributions concise`, label));
    }
    return { warnings };
}
//# sourceMappingURL=blobs.js.map