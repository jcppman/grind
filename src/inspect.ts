import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { readInitiative, type InitiativeRecord } from './artifacts.ts';
import { checkoutKind, listWorktrees, standardWorktreePath, type CheckoutKind, type WorktreeEntry } from './checkouts.ts';
import type { InitiativeEntry, InitiativeShape } from './discovery.ts';
import { diagnostic, type Diagnostic } from './errors.ts';
import { gitChangedFiles, gitToplevel } from './git.ts';
import type { LedgerState, RepositoryEntry } from './ledger.ts';
import { isDirectory, normalizeRepositoryPath } from './paths.ts';
import { readRoadmaps, type RoadmapCatalog } from './roadmaps.ts';
import type { Workspace } from './workspace.ts';

export interface ArtifactSummary {
  path: string;
  role: string;
  type: string | null;
}

export interface ObservedCheckout {
  /** Absolute path of the recorded repository's canonical checkout. */
  canonical: string;
  /** True when the canonical path is a Git checkout. */
  repository: boolean;
  /** Where the recorded branch is checked out, or null when it is not checked out. */
  path: string | null;
  kind: CheckoutKind | null;
  /** Where `grind worktree` places this initiative's worktree. */
  standardPath: string;
  changedFiles: string[];
}

export interface RepositoryInspection {
  recorded: RepositoryEntry;
  observed: ObservedCheckout;
}

export interface InitiativeInspection {
  id: string;
  dir: string;
  shape: InitiativeShape;
  archived: boolean;
  state: LedgerState | null;
  legacy: boolean;
  artifacts: ArtifactSummary[];
  roadmap: { id: string; path: string } | null;
  repositories: RepositoryInspection[];
  diagnostics: Diagnostic[];
}

interface CachedRepositoryProbe {
  exists: boolean;
  repository: boolean;
  canonical: string;
  worktrees: WorktreeEntry[];
}

export interface InspectCache {
  roadmapCatalog: Promise<RoadmapCatalog>;
  repositories: Map<string, Promise<CachedRepositoryProbe>>;
  changedFiles: Map<string, Promise<string[]>>;
}

/** Per-batch cache sharing roadmap discovery and Git probes across many initiatives. */
export function createInspectCache(workspace: Workspace, roadmapCatalog?: RoadmapCatalog): InspectCache {
  return {
    roadmapCatalog: roadmapCatalog ? Promise.resolve(roadmapCatalog) : readRoadmaps(workspace.stateDir),
    repositories: new Map(),
    changedFiles: new Map(),
  };
}

/** Recorded and observed state of one initiative, gathered without changing anything. */
export async function inspectInitiative(
  workspace: Workspace,
  entry: InitiativeEntry,
  suppliedRecord?: InitiativeRecord,
  cache?: InspectCache,
): Promise<InitiativeInspection> {
  const roadmapCatalog = cache ? await cache.roadmapCatalog : undefined;
  const record = suppliedRecord ?? await readInitiative(entry.dir, roadmapCatalog ? { workspace, roadmapCatalog } : { workspace });
  const diagnostics = [...record.diagnostics];
  const artifacts = summarizeArtifacts(record);
  const state = record.ledgerState?.state ?? null;
  const repositories: RepositoryInspection[] = [];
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

function summarizeArtifacts(record: InitiativeRecord): ArtifactSummary[] {
  return record.documents.map((doc) => ({ path: doc.relativePath, role: doc.role, type: doc.type }));
}

async function probeRepository(canonical: string): Promise<CachedRepositoryProbe> {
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

function cachedProbe(canonical: string, cache?: InspectCache): Promise<CachedRepositoryProbe> {
  if (!cache) return probeRepository(canonical);
  let pending = cache.repositories.get(canonical);
  if (!pending) {
    pending = probeRepository(canonical);
    cache.repositories.set(canonical, pending);
  }
  return pending;
}

function cachedChangedFiles(checkoutPath: string, cache?: InspectCache): Promise<string[]> {
  if (!cache) return gitChangedFiles(checkoutPath).then((files) => files ?? []);
  let pending = cache.changedFiles.get(checkoutPath);
  if (!pending) {
    pending = gitChangedFiles(checkoutPath).then((files) => files ?? []);
    cache.changedFiles.set(checkoutPath, pending);
  }
  return pending;
}

async function inspectRepository(
  workspace: Workspace,
  entry: InitiativeEntry,
  recorded: RepositoryEntry,
  diagnostics: Diagnostic[],
  cache?: InspectCache,
): Promise<RepositoryInspection> {
  const canonical = path.resolve(workspace.root, recorded.path);
  const observed: ObservedCheckout = {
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
