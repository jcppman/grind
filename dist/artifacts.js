import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { readRoadmaps, resolveRoadmap } from './roadmaps.js';
import { navigation } from './context-markdown.js';
import { diagnostic } from './errors.js';
import { getString, isRecord, parseFrontmatter } from './frontmatter.js';
import { notesFile, updatesFolder } from './init-files.js';
import { LEDGER_TYPE, parseOptionalStringList, SINGLE_FILE_INIT_TYPE, validateLedger } from './ledger.js';
import { isDirectory, pathExists, toPosix } from './paths.js';
export const INTENT_TYPE = 'Intent';
/** Reads every Markdown artifact of an initiative (folder or single-file) without modifying anything. */
export async function readInitiative(dir, options = {}) {
    const diagnostics = [];
    const targetInfo = await lstat(dir);
    if (targetInfo.isFile()) {
        return readSingleFileInitiative(dir, options, diagnostics);
    }
    const files = await collectMarkdown(dir, diagnostics);
    const documents = [];
    for (const file of files) {
        documents.push(await readDocument(dir, file, diagnostics));
    }
    if (!files.includes(path.join(dir, 'ledger.md'))) {
        diagnostics.push(diagnostic('error', 'MISSING_ARTIFACT', 'Required artifact ledger.md is missing', path.join(dir, 'ledger.md')));
    }
    const byRelative = (relative) => documents.find((d) => d.relativePath === relative) ?? null;
    const intent = byRelative('intent.md');
    const ledger = byRelative('ledger.md');
    const ledgerState = ledger
        ? validateLedger(ledger.frontmatter, ledger.path)
        : null;
    if (ledgerState)
        diagnostics.push(...ledgerState.diagnostics);
    if (ledgerState?.state && intent?.frontmatter.data) {
        const intentGrind = intent.frontmatter.data['grind'];
        if (isRecord(intentGrind)) {
            const fail = (code, message) => {
                diagnostics.push(diagnostic('error', code, message, intent.path));
            };
            const intentRefs = parseOptionalStringList(intentGrind['refs'], 'grind.refs', fail);
            const intentMemories = parseOptionalStringList(intentGrind['memories'], 'grind.memories', fail);
            ledgerState.state.refs = [...new Set([...ledgerState.state.refs, ...intentRefs])];
            ledgerState.state.memories = [...new Set([...ledgerState.state.memories, ...intentMemories])];
        }
    }
    for (const doc of documents) {
        if (doc.role === 'index')
            diagnostics.push(...(await checkIndexLinks(doc)));
    }
    const catalog = options.roadmapCatalog ?? (options.workspace ? await readRoadmaps(options.workspace.stateDir) : null);
    const roadmaps = [];
    let roadmap = null;
    if (catalog) {
        diagnostics.push(...catalog.diagnostics.filter(item => documents.some(doc => doc.path === item.path)));
        for (const doc of documents) {
            const resolved = resolveRoadmap(doc.frontmatter, doc.path, catalog, diagnostics);
            if (doc.role === 'intent' || (doc.role === 'ledger' && roadmap === null))
                roadmap = resolved ?? roadmap;
            if (resolved && !roadmaps.some(existing => existing.id === resolved.id))
                roadmaps.push(resolved);
        }
    }
    return {
        dir,
        shape: 'folder',
        roadmap,
        roadmaps,
        documents,
        index: byRelative('index.md'),
        intent,
        ledger,
        ledgerState,
        diagnostics,
    };
}
async function readSingleFileInitiative(file, options, diagnostics) {
    const frontmatter = parseFrontmatter(await readFile(file, 'utf8'));
    const type = frontmatter.data ? getString(frontmatter.data, 'type') : null;
    if (frontmatter.error !== undefined) {
        diagnostics.push(diagnostic('error', 'FRONTMATTER_INVALID', frontmatter.error, file));
    }
    else if (type !== SINGLE_FILE_INIT_TYPE) {
        diagnostics.push(diagnostic('warning', 'TYPE_MISMATCH', `Expected type "${SINGLE_FILE_INIT_TYPE}" but found "${type ?? 'missing'}"`, file));
    }
    const grind = frontmatter.data?.['grind'];
    const root = isRecord(grind) ? grind['root'] : undefined;
    if (root !== true) {
        diagnostics.push(diagnostic('error', 'ROOT_REQUIRED', 'Single-file init must declare grind.root: true', file));
    }
    const doc = {
        path: file,
        relativePath: path.basename(file),
        role: 'intent',
        type,
        frontmatter,
    };
    const ledgerState = validateLedger(frontmatter, file);
    diagnostics.push(...ledgerState.diagnostics);
    const documents = [doc];
    const location = { dir: file, shape: 'file' };
    const sidecars = [
        ...((await isRegularFile(notesFile(location))) ? [notesFile(location)] : []),
        ...((await isDirectory(updatesFolder(location))) ? await collectMarkdown(updatesFolder(location), diagnostics) : []),
    ];
    for (const item of sidecars)
        documents.push(await readDocument(path.dirname(file), item, diagnostics));
    const catalog = options.roadmapCatalog ?? (options.workspace ? await readRoadmaps(options.workspace.stateDir) : null);
    const roadmaps = [];
    let roadmap = null;
    if (catalog) {
        const resolved = resolveRoadmap(frontmatter, file, catalog, diagnostics);
        roadmap = resolved;
        if (resolved)
            roadmaps.push(resolved);
    }
    return {
        dir: file,
        shape: 'file',
        roadmap,
        roadmaps,
        documents,
        index: null,
        intent: doc,
        ledger: doc,
        ledgerState,
        diagnostics,
    };
}
async function isRegularFile(file) {
    return (await lstat(file).catch(() => null))?.isFile() ?? false;
}
async function collectMarkdown(dir, diagnostics) {
    const result = [];
    for (const name of await readdir(dir)) {
        const full = path.join(dir, name);
        const info = await lstat(full);
        if (info.isSymbolicLink()) {
            diagnostics.push(diagnostic('error', 'SYMLINK_NOT_ALLOWED', 'Symbolic links are not allowed beneath initiatives/', full));
        }
        else if (info.isDirectory()) {
            result.push(...(await collectMarkdown(full, diagnostics)));
        }
        else if (info.isFile() && name.endsWith('.md')) {
            result.push(full);
        }
    }
    return result.sort();
}
async function readDocument(dir, file, diagnostics) {
    const relativePath = toPosix(path.relative(dir, file));
    const frontmatter = parseFrontmatter(await readFile(file, 'utf8'));
    const role = roleOf(relativePath);
    const type = frontmatter.data ? getString(frontmatter.data, 'type') : null;
    if (frontmatter.error !== undefined) {
        diagnostics.push(diagnostic('error', 'FRONTMATTER_INVALID', frontmatter.error, file));
    }
    if (role === 'index') {
        if (frontmatter.hasFrontmatter && frontmatter.data && !validIndexMetadata(frontmatter.data)) {
            diagnostics.push(diagnostic('warning', 'INDEX_FRONTMATTER', 'Indexes allow only `okf_version` and `grind.roadmap` frontmatter', file));
        }
    }
    else if (role !== 'ledger' || frontmatter.hasFrontmatter) {
        if (!frontmatter.hasFrontmatter) {
            diagnostics.push(diagnostic('warning', 'LEGACY_RECORD', 'Artifact has no frontmatter; migrate it explicitly', file));
        }
        else if (type === null && frontmatter.error === undefined) {
            diagnostics.push(diagnostic('error', 'MISSING_TYPE', 'Artifact frontmatter requires a nonempty string `type`', file));
        }
    }
    const grind = frontmatter.data?.['grind'];
    const root = isRecord(grind) ? grind['root'] : undefined;
    if (role !== 'intent' && role !== 'ledger' && root === true) {
        diagnostics.push(diagnostic('error', 'NESTED_ROOT', 'Only the initiative root intent or ledger may declare grind.root: true', file));
    }
    if (root !== undefined && typeof root !== 'boolean') {
        diagnostics.push(diagnostic('error', 'ROOT_INVALID', 'grind.root must be a boolean', file));
    }
    const expected = role === 'intent' ? INTENT_TYPE : role === 'ledger' ? LEDGER_TYPE : null;
    if (expected !== null && type !== null && type !== expected) {
        diagnostics.push(diagnostic('warning', 'TYPE_MISMATCH', `Expected type "${expected}" but found "${type}"`, file));
    }
    return { path: file, relativePath, role, type, frontmatter };
}
function roleOf(relativePath) {
    if (relativePath === 'intent.md')
        return 'intent';
    if (relativePath === 'ledger.md')
        return 'ledger';
    if (path.posix.basename(relativePath) === 'index.md')
        return 'index';
    return 'document';
}
function validIndexMetadata(data) {
    return Object.keys(data).every(key => key === 'okf_version' ||
        (key === 'grind' && isRecord(data[key]) && Object.keys(data[key]).every(field => field === 'roadmap')));
}
/** Local links in an index must resolve so navigation never points at a missing document. */
async function checkIndexLinks(doc) {
    const diagnostics = [];
    try {
        for (const link of navigation(doc.frontmatter.body, doc.path)) {
            if (!link.external && !(await pathExists(link.path))) {
                diagnostics.push(diagnostic('error', 'BROKEN_LINK', `Index link "${link.path}" does not resolve`, doc.path));
            }
        }
    }
    catch (error) {
        diagnostics.push(diagnostic('error', 'BROKEN_LINK', error.message, doc.path));
    }
    return diagnostics;
}
//# sourceMappingURL=artifacts.js.map