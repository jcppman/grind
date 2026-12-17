import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { readInitiative } from './artifacts.js';
import { checkoutKind, listWorktrees, standardWorktreePath } from './checkouts.js';
import { diagnostic } from './errors.js';
import { gitChangedFiles, gitToplevel } from './git.js';
import { isDirectory, normalizeRepositoryPath } from './paths.js';
import { readRoadmaps } from './roadmaps.js';
/** Per-batch cache sharing roadmap discovery and Git probes across many initiatives. */
export function createInspectCache(workspace, roadmapCatalog) {
    return {
        roadmapCatalog: roadmapCatalog ? Promise.resolve(roadmapCatalog) : readRoadmaps(workspace.stateDir),
        repositories: new Map(),
        changedFiles: new Map(),
    };
}
/** Recorded and observed state of one initiative, gathered without changing anything. */
export async function inspectInitiative(workspace, entry, suppliedRecord, cache) {
    const roadmapCatalog = cache ? await cache.roadmapCatalog : undefined;
    const record = suppliedRecord ?? await readInitiative(entry.dir, roadmapCatalog ? { workspace, roadmapCatalog } : { workspace });
    const diagnostics = [...record.diagnostics];
    const artifacts = summarizeArtifacts(record);
    const state = record.ledgerState?.state ?? null;
    const repositories = [];
    for (const recorded of state?.repositories ?? []) {
        repositories.push(await inspectRepository(workspace, entry, recorded, diagnostics, cache));
    }
    return {
        id: entry.id,
        dir: entry.dir,
        shape: entry.shape,
        archived: entry.archived,
        state,
        legacy: record.ledgerState?.legacy ?? false,
        artifacts,
        roadmap: record.roadmap ? { id: record.roadmap.id, path: record.roadmap.path } : null,
        repositories,
        diagnostics,
    };
}
function summarizeArtifacts(record) {
    return record.documents.map((doc) => ({ path: doc.relativePath, role: doc.role, type: doc.type }));
}
async function probeRepository(canonical) {
    if (!(await isDirectory(canonical))) {
        return { exists: false, repository: false, canonical, worktrees: [] };
    }
    if (await gitToplevel(canonical) === null) {
        return { exists: true, repository: false, canonical, worktrees: [] };
    }
    const real = await realpath(canonical);
    const worktrees = await listWorktrees(real);
    return { exists: true, repository: true, canonical: real, worktrees };
}
function cachedProbe(canonical, cache) {
    if (!cache)
        return probeRepository(canonical);
    let pending = cache.repositories.get(canonical);
    if (!pending) {
        pending = probeRepository(canonical);
        cache.repositories.set(canonical, pending);
    }
    return pending;
}
function cachedChangedFiles(checkoutPath, cache) {
    if (!cache)
        return gitChangedFiles(checkoutPath).then((files) => files ?? []);
    let pending = cache.changedFiles.get(checkoutPath);
    if (!pending) {
        pending = gitChangedFiles(checkoutPath).then((files) => files ?? []);
        cache.changedFiles.set(checkoutPath, pending);
    }
    return pending;
}
async function inspectRepository(workspace, entry, recorded, diagnostics, cache) {
    const canonical = path.resolve(workspace.root, recorded.path);
    const observed = {
        canonical,
        repository: false,
        path: null,
        kind: null,
        standardPath: standardWorktreePath(workspace, normalizeRepositoryPath(recorded.path), entry.id),
        changedFiles: [],
    };
    const probe = await cachedProbe(canonical, cache);
    if (!probe.exists) {
        diagnostics.push(diagnostic('error', 'CHECKOUT_MISSING', `Recorded repository ${recorded.path} does not exist`, canonical));
        return { recorded, observed };
    }
    if (!probe.repository) {
        diagnostics.push(diagnostic('error', 'CHECKOUT_NOT_REPOSITORY', `Recorded repository ${recorded.path} is not a Git checkout`, canonical));
        return { recorded, observed };
    }
    observed.repository = true;
    observed.canonical = probe.canonical;
    const holder = probe.worktrees.find((item) => item.branch === recorded.branch);
    if (holder !== undefined) {
        observed.path = holder.path;
        observed.kind = checkoutKind(workspace, probe.canonical, holder.path);
        observed.changedFiles = [...(await cachedChangedFiles(holder.path, cache))];
    }
    return { recorded, observed };
}
//# sourceMappingURL=inspect.js.map