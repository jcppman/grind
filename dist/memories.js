import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { readInitiative } from './artifacts.js';
import { listInitiatives } from './discovery.js';
import { diagnostic, GrindError } from './errors.js';
import { getString, parseFrontmatter } from './frontmatter.js';
import { parseOptionalStringList } from './ledger.js';
import { isContainedRelativePath, pathExists, toPosix } from './paths.js';
export const MEMORY_TYPE = 'Memory';
const HEADING_RE = /^#\s+(.+?)\s*$/m;
const MD_LINK_RE = /\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g;
function extractTitle(id, data, body) {
    const fromFm = data ? getString(data, 'title') : null;
    if (fromFm)
        return fromFm;
    const heading = HEADING_RE.exec(body);
    if (heading?.[1])
        return heading[1].trim();
    return id.split('/').pop() ?? id;
}
function extractSummary(data, body) {
    const fromFm = data ? getString(data, 'description') ?? getString(data, 'summary') : null;
    if (fromFm)
        return fromFm;
    const lines = body.split(/\r?\n/);
    const paragraph = [];
    for (const raw of lines) {
        const line = raw.trim();
        if (!line) {
            if (paragraph.length > 0)
                break;
            continue;
        }
        if (line.startsWith('#') || line.startsWith('---')) {
            if (paragraph.length > 0)
                break;
            continue;
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
            if (paragraph.length === 0)
                paragraph.push(line.slice(2).trim());
            break;
        }
        paragraph.push(line);
    }
    return paragraph.join(' ').slice(0, 260);
}
function extractInlineMemoryLinks(body, filePath, memoriesDir) {
    const found = [];
    const root = path.resolve(memoriesDir);
    for (const match of body.matchAll(MD_LINK_RE)) {
        const href = match[1];
        if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href))
            continue;
        const resolved = path.resolve(path.dirname(filePath), href);
        const relative = path.relative(root, resolved);
        if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
            continue;
        found.push(toPosix(relative).slice(0, -3));
    }
    return found;
}
async function collectMemoryFiles(dir, diagnostics) {
    const files = [];
    for (const name of await readdir(dir)) {
        const full = path.join(dir, name);
        const info = await lstat(full);
        if (info.isSymbolicLink()) {
            diagnostics.push(diagnostic('error', 'SYMLINK_NOT_ALLOWED', 'Symbolic links are not allowed beneath memories/', full));
        }
        else if (info.isDirectory()) {
            files.push(...(await collectMemoryFiles(full, diagnostics)));
        }
        else if (info.isFile() && name.endsWith('.md')) {
            files.push(full);
        }
    }
    return files.sort();
}
/** Reads every memory note under `memories/` and computes bi-directional links. */
export async function readMemories(workspace, suppliedInits) {
    const diagnostics = [];
    const memories = [];
    if (!(await pathExists(workspace.memoriesDir))) {
        return { memories, diagnostics };
    }
    const files = await collectMemoryFiles(workspace.memoriesDir, diagnostics);
    for (const file of files) {
        const id = toPosix(path.relative(workspace.memoriesDir, file)).slice(0, -3);
        const raw = await readFile(file, 'utf8');
        const info = await lstat(file);
        const fm = parseFrontmatter(raw);
        if (fm.error !== undefined) {
            diagnostics.push(diagnostic('error', 'FRONTMATTER_INVALID', fm.error, file));
        }
        const data = fm.data;
        const fail = (code, message) => {
            diagnostics.push(diagnostic('warning', code, message, file));
        };
        const tags = data ? parseOptionalStringList(data['tags'], 'tags', fail) : [];
        const fmRelated = data ? parseOptionalStringList(data['related'], 'related', fail) : [];
        const inlineRelated = extractInlineMemoryLinks(fm.body, file, workspace.memoriesDir);
        const related = [...new Set([...fmRelated, ...inlineRelated])].filter((rid) => rid !== id);
        const scope = (data ? getString(data, 'scope') : null) ?? (id.includes('/') ? id.split('/')[0] : 'workspace');
        const updatedAt = (data ? getString(data, 'updated_at') : null) ?? info.mtime.toISOString().slice(0, 10);
        memories.push({
            id,
            path: file,
            title: extractTitle(id, data, fm.body),
            scope,
            summary: extractSummary(data, fm.body),
            body: fm.body,
            tags,
            related,
            connectedMemories: [],
            linkedInits: [],
            updatedAt,
            metadata: data,
        });
    }
    const byId = new Map(memories.map((m) => [m.id, m]));
    for (const mem of memories) {
        const connected = new Set();
        for (const target of mem.related) {
            if (byId.has(target))
                connected.add(target);
            else
                diagnostics.push(diagnostic('warning', 'MEMORY_LINK_MISSING', `Related memory "${target}" does not exist`, mem.path));
        }
        for (const other of memories) {
            if (other.id !== mem.id && other.related.includes(mem.id)) {
                connected.add(other.id);
            }
        }
        mem.connectedMemories = [...connected].sort();
    }
    const initRows = suppliedInits ?? (await collectInitMemoryLinks(workspace));
    const laneOrder = { desk: 0, parked: 1, done: 2 };
    for (const row of initRows) {
        for (const memId of row.memories) {
            const mem = byId.get(memId);
            if (!mem)
                continue;
            mem.linkedInits.push({
                id: row.id,
                title: row.id.split('/').pop() ?? row.id,
                lane: row.lane,
                status: row.status,
                updatedAt: row.updatedAt,
            });
        }
    }
    for (const mem of memories) {
        mem.linkedInits.sort((a, b) => laneOrder[a.lane] - laneOrder[b.lane] || a.id.localeCompare(b.id));
    }
    return { memories, diagnostics };
}
async function collectInitMemoryLinks(workspace) {
    const listing = await listInitiatives(workspace.initiativesDir);
    const active = listing.entries.filter((entry) => !entry.archived);
    const rows = [];
    let next = 0;
    const worker = async () => {
        while (next < active.length) {
            const entry = active[next++];
            try {
                const record = await readInitiative(entry.dir);
                const state = record.ledgerState?.state;
                if (!state || state.memories.length === 0)
                    continue;
                rows.push({
                    id: entry.id,
                    lane: state.lane,
                    status: state.status,
                    updatedAt: state.updated_at,
                    memories: state.memories,
                });
            }
            catch {
                // Malformed inits are surfaced by init inspection, not memory backlink collection.
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(16, active.length) }, () => worker()));
    return rows;
}
export async function listMemoriesCommand(workspace, scope) {
    const catalog = await readMemories(workspace);
    if (scope === undefined)
        return catalog;
    const normalized = toPosix(scope).replace(/\/+$/, '');
    if (!isContainedRelativePath(normalized)) {
        throw new GrindError('PATH_ESCAPE', `Scope "${scope}" must be a path relative to memories/`, { scope });
    }
    return {
        memories: catalog.memories.filter((m) => m.id === normalized || m.id.startsWith(`${normalized}/`) || m.scope === normalized),
        diagnostics: catalog.diagnostics,
    };
}
export async function searchMemoriesCommand(workspace, query) {
    const needle = query.trim().toLowerCase();
    if (!needle)
        throw new GrindError('USAGE', 'memory search requires a nonempty query');
    const catalog = await readMemories(workspace);
    const matches = catalog.memories.filter((m) => {
        const haystack = [
            m.id,
            m.title,
            m.scope,
            m.summary,
            m.body,
            ...m.tags,
            ...m.connectedMemories,
            ...m.linkedInits.map((i) => i.id),
        ].join(' ').toLowerCase();
        return haystack.includes(needle);
    });
    return { memories: matches, diagnostics: catalog.diagnostics };
}
export async function showMemoryCommand(workspace, identifier) {
    const normalized = toPosix(identifier).replace(/\/+$/, '').replace(/\.md$/, '');
    if (!isContainedRelativePath(normalized)) {
        throw new GrindError('PATH_ESCAPE', `Memory "${identifier}" must be a path relative to memories/`, { identifier });
    }
    const catalog = await readMemories(workspace);
    const exact = catalog.memories.find((m) => m.id === normalized);
    if (exact)
        return exact;
    const suffix = catalog.memories.filter((m) => m.id.endsWith(`/${normalized}`));
    const candidates = suffix.length > 0 ? suffix : catalog.memories.filter((m) => m.id.includes(normalized));
    if (candidates.length === 1)
        return candidates[0];
    if (candidates.length > 1) {
        throw new GrindError('INITIATIVE_AMBIGUOUS', `"${identifier}" matches several memories: ${candidates.map((m) => m.id).join(', ')}`, {
            identifier,
            candidates: candidates.map((m) => m.id),
        });
    }
    throw new GrindError('INITIATIVE_NOT_FOUND', `No memory found matching "${identifier}"`, { identifier });
}
export function formatMemoryList(catalog) {
    if (catalog.memories.length === 0)
        return 'No memories found.';
    return catalog.memories
        .map((m) => {
        const links = m.linkedInits.length > 0
            ? ` [${m.linkedInits.map((i) => `${i.lane}:${i.title}`).join(', ')}]`
            : '';
        return `${m.id} — ${m.title}${links}\n  ${m.summary || '(no summary)'}`;
    })
        .join('\n');
}
export function formatMemoryDetail(memory) {
    const backlinks = memory.linkedInits.length > 0
        ? memory.linkedInits.map((i) => `- [${i.lane}] ${i.id}`).join('\n')
        : '- (none)';
    const related = memory.connectedMemories.length > 0
        ? memory.connectedMemories.map((id) => `- ${id}`).join('\n')
        : '- (none)';
    return [
        `# Memory: ${memory.id}`,
        `Title: ${memory.title}\nFile: ${memory.path}\nScope: ${memory.scope}\nUpdated: ${memory.updatedAt}`,
        `## Linked inits (${memory.linkedInits.length})\n${backlinks}`,
        `## Connected memories (${memory.connectedMemories.length})\n${related}`,
        `## Content\n${memory.body.trim()}`,
    ].join('\n\n');
}
//# sourceMappingURL=memories.js.map