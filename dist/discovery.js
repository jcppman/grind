import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { diagnostic, GrindError } from './errors.js';
import { getString, isRecord, parseFrontmatter } from './frontmatter.js';
import { LEDGER_TYPE, SINGLE_FILE_INIT_TYPE } from './ledger.js';
import { pathExists, toPosix } from './paths.js';
export const ARCHIVE_FOLDER = '_archive';
export const INTENT_FILENAME = 'intent.md';
export const LEDGER_FILENAME = 'ledger.md';
/** Whether an initiative id sits beneath the read-only archive prefix. */
export function isArchivedId(id) {
    return id === ARCHIVE_FOLDER || id.startsWith(`${ARCHIVE_FOLDER}/`);
}
/**
 * Lists initiative folders and single-file inits (`*.md` with `type: Init` and
 * `grind.root: true`), excluding nested documents.
 * Symbolic links are reported, not followed.
 */
export async function listInitiatives(initiativesDir) {
    const listing = { entries: [], diagnostics: [] };
    if (!(await pathExists(initiativesDir)))
        return listing;
    await walk(initiativesDir, initiativesDir, listing);
    listing.entries.sort((a, b) => a.id.localeCompare(b.id));
    const seen = new Map();
    for (const entry of listing.entries) {
        const existing = seen.get(entry.id);
        if (existing) {
            listing.diagnostics.push(diagnostic('error', 'DUPLICATE_INITIATIVE', `Initiative "${entry.id}" exists as both a folder and a single file`, entry.dir));
        }
        else {
            seen.set(entry.id, entry);
        }
    }
    return listing;
}
async function walk(root, dir, listing) {
    let rootMarker = false;
    try {
        rootMarker = await isInitiativeRoot(dir);
    }
    catch (error) {
        listing.diagnostics.push(diagnostic('error', 'ROOT_INVALID', error.message, path.join(dir, INTENT_FILENAME)));
    }
    if (rootMarker) {
        const id = toPosix(path.relative(root, dir));
        listing.entries.push({ id, dir, shape: 'folder', archived: isArchivedId(id) });
        return;
    }
    for (const name of await readdir(dir)) {
        const child = path.join(dir, name);
        const info = await lstat(child);
        if (info.isSymbolicLink()) {
            listing.diagnostics.push(diagnostic('error', 'SYMLINK_NOT_ALLOWED', 'Symbolic links are not allowed beneath initiatives/', child));
        }
        else if (info.isDirectory()) {
            await walk(root, child, listing);
        }
        else if (info.isFile() && name.endsWith('.md') && name !== INTENT_FILENAME) {
            let isFileInit = false;
            try {
                isFileInit = await isSingleFileInitiative(child);
            }
            catch (error) {
                listing.diagnostics.push(diagnostic('error', 'ROOT_INVALID', error.message, child));
            }
            if (isFileInit) {
                const id = toPosix(path.relative(root, child)).slice(0, -3);
                listing.entries.push({ id, dir: child, shape: 'file', archived: isArchivedId(id) });
            }
        }
    }
}
/**
 * Whether this folder declares an initiative boundary: `intent.md` with `grind.root: true`, or,
 * in a folder without an intent, `ledger.md` with `type: Initiative Ledger`.
 */
export async function isInitiativeRoot(dir) {
    const file = path.join(dir, INTENT_FILENAME);
    const info = await lstat(file).catch((error) => {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR')
            return null;
        throw error;
    });
    if (info === null)
        return hasMarkedLedger(path.join(dir, LEDGER_FILENAME));
    if (!info.isFile())
        throw new GrindError('ARTIFACT_INVALID', `Initiative intent must be a regular file: ${file}`);
    const frontmatter = parseFrontmatter(await readFile(file, 'utf8'));
    if (frontmatter.error)
        throw new GrindError('ARTIFACT_INVALID', `${file}: ${frontmatter.error}`);
    const grind = frontmatter.data?.['grind'];
    if (grind !== undefined && !isRecord(grind))
        throw new GrindError('ARTIFACT_INVALID', `${file}: grind must be a mapping`);
    const root = isRecord(grind) ? grind['root'] : undefined;
    if (root !== undefined && typeof root !== 'boolean')
        throw new GrindError('ARTIFACT_INVALID', `${file}: grind.root must be a boolean`);
    return root === true;
}
async function hasMarkedLedger(file) {
    const info = await lstat(file).catch(() => null);
    if (!info?.isFile())
        return false;
    const { data } = parseFrontmatter(await readFile(file, 'utf8'));
    return data !== null && getString(data, 'type') === LEDGER_TYPE;
}
/** Whether a standalone Markdown file declares a single-file initiative (`type: Init` and `grind.root: true`). */
export async function isSingleFileInitiative(file) {
    const info = await lstat(file).catch((error) => {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR')
            return null;
        throw error;
    });
    if (info === null || !info.isFile())
        return false;
    const frontmatter = parseFrontmatter(await readFile(file, 'utf8'));
    if (frontmatter.error || !frontmatter.data)
        return false;
    if (getString(frontmatter.data, 'type') !== SINGLE_FILE_INIT_TYPE)
        return false;
    const grind = frontmatter.data['grind'];
    if (!isRecord(grind))
        return false;
    return grind['root'] === true;
}
//# sourceMappingURL=discovery.js.map