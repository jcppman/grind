import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { readInitiative } from './artifacts.ts';
import { repositoryCheckout, type RepositoryCheckout } from './checkouts.ts';
import { isInitiativeRoot, isArchivedId, isSingleFileInitiative, listInitiatives, type InitiativeEntry } from './discovery.ts';
import { GrindError, type Diagnostic } from './errors.ts';
import { gitToplevel } from './git.ts';
import { isContainedRelativePath, normalizeRepositoryPath, resolveWithin, toPosix } from './paths.ts';
import type { Workspace } from './workspace.ts';

export type ResolutionSource = 'argument' | 'folder' | 'branch';

export interface Resolution {
  initiative: InitiativeEntry;
  source: ResolutionSource;
  checkout: RepositoryCheckout | null;
  diagnostics: Diagnostic[];
}

export interface ResolveOptions {
  workspace: Workspace;
  cwd: string;
  identifier?: string;
}

/**
 * Selects the initiative for a command: an explicit identifier, then the
 * enclosing initiative folder, then the open initiative owning the checkout's branch.
 */
export async function resolveInitiative(options: ResolveOptions): Promise<Resolution> {
  const { workspace } = options;
  if (options.identifier !== undefined) {
    return {
      initiative: await resolveIdentifierOrFragment(workspace, options.identifier),
      source: 'argument',
      checkout: null,
      diagnostics: [],
    };
  }
  const cwd = await realpath(options.cwd);
  const fromFolder = await resolveFromFolder(workspace, cwd);
  if (fromFolder) {
    return { initiative: fromFolder, source: 'folder', checkout: null, diagnostics: [] };
  }
  return resolveFromCheckout(workspace, cwd);
}

/** Resolves a full ID, or else a fragment matching exactly one unarchived initiative. */
export async function resolveIdentifierOrFragment(workspace: Workspace, identifier: string): Promise<InitiativeEntry> {
  try {
    return await resolveIdentifier(workspace, identifier);
  } catch (error) {
    if (!(error instanceof GrindError) || error.code !== 'INITIATIVE_NOT_FOUND') throw error;
    const fragment = toPosix(identifier).replace(/\/+$/, '');
    const entries = (await listInitiatives(workspace.initiativesDir)).entries.filter((entry) => !entry.archived);
    const suffix = entries.filter((entry) => entry.id.endsWith(`/${fragment}`));
    const candidates = suffix.length > 0 ? suffix : entries.filter((entry) => entry.id.includes(fragment));
    if (candidates.length === 1) return candidates[0] as InitiativeEntry;
    if (candidates.length > 1) {
      throw new GrindError('INITIATIVE_AMBIGUOUS', `"${identifier}" matches several initiatives: ${candidates.map((entry) => entry.id).join(', ')}`, {
        identifier,
        candidates: candidates.map((entry) => entry.id),
      });
    }
    throw error;
  }
}

export async function resolveIdentifier(
  workspace: Workspace,
  identifier: string,
): Promise<InitiativeEntry> {
  const normalized = toPosix(identifier).replace(/\/+$/, '').replace(/\.md$/, '');
  if (!isContainedRelativePath(normalized)) {
    throw new GrindError('PATH_ESCAPE', `Initiative "${identifier}" must be a path relative to initiatives/`, {
      identifier,
    });
  }
  const initiativesDir = await realpath(workspace.initiativesDir);
  const dir = await resolveWithin(workspace.initiativesDir, normalized);
  const lexicalDir = path.join(initiativesDir, ...normalized.split('/'));
  if (dir !== lexicalDir) {
    throw new GrindError('PATH_ESCAPE', `Initiative "${identifier}" passes through a symbolic link; links are not allowed beneath initiatives/`, {
      identifier,
      resolved: dir,
    });
  }
  const fileTarget = `${normalized}.md`;
  const file = await resolveWithin(workspace.initiativesDir, fileTarget);
  const lexicalFile = path.join(initiativesDir, ...fileTarget.split('/'));
  if (file !== lexicalFile) {
    throw new GrindError('PATH_ESCAPE', `Initiative "${identifier}" passes through a symbolic link; links are not allowed beneath initiatives/`, {
      identifier,
      resolved: file,
    });
  }
  const hasFolder = await isInitiativeRoot(dir);
  const hasFile = await isSingleFileInitiative(file);
  if (hasFolder && hasFile) {
    throw new GrindError('ARTIFACT_INVALID', `Initiative "${normalized}" exists as both a folder and a single file`);
  }
  if (!hasFolder && !hasFile) {
    throw new GrindError('INITIATIVE_NOT_FOUND', `No initiative at initiatives/${normalized} (intent.md or ${normalized}.md must declare grind.root: true)`, {
      identifier: normalized,
    });
  }
  const target = hasFolder ? dir : file;
  let ancestor = path.dirname(target);
  while (ancestor !== initiativesDir) {
    if (await isInitiativeRoot(ancestor)) throw new GrindError('ARTIFACT_INVALID', `Initiative ${normalized} is nested beneath ${ancestor}`);
    ancestor = path.dirname(ancestor);
  }
  return { id: normalized, dir: target, shape: hasFolder ? 'folder' : 'file', archived: isArchivedId(normalized) };
}

/** The initiative whose folder contains `cwd`, or null. */
export async function resolveFromFolder(workspace: Workspace, cwd: string): Promise<InitiativeEntry | null> {
  const initiativesDir = await realpath(workspace.initiativesDir).catch(() => null);
  if (initiativesDir === null) return null;
  const relative = path.relative(initiativesDir, cwd);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  let current = cwd;
  while (current !== initiativesDir) {
    if (await isInitiativeRoot(current)) {
      const id = toPosix(path.relative(initiativesDir, current));
      return resolveIdentifier(workspace, id);
    }
    current = path.dirname(current);
  }
  return null;
}

async function resolveFromCheckout(workspace: Workspace, cwd: string): Promise<Resolution> {
  if (await gitToplevel(cwd) === null) {
    throw new GrindError('INITIATIVE_UNRESOLVED', `${cwd} is neither an initiative folder nor a Git checkout`, { cwd });
  }
  const checkout = await repositoryCheckout(workspace, cwd);
  if (checkout === null) {
    throw new GrindError('INITIATIVE_UNRESOLVED', `${cwd} is not in a repository inside workspace ${workspace.root}`, { cwd });
  }
  if (checkout.branch === null) {
    throw new GrindError('INITIATIVE_UNRESOLVED', `Checkout ${checkout.root} has a detached HEAD; no branch identifies an initiative`, {
      checkout: checkout.root,
    });
  }
  const owners = await branchOwners(workspace, checkout.repositoryPath, checkout.branch);
  if (owners.length === 1) {
    return { initiative: owners[0] as InitiativeEntry, source: 'branch', checkout, diagnostics: [] };
  }
  if (owners.length > 1) {
    throw new GrindError('INITIATIVE_AMBIGUOUS', `Branch ${checkout.branch} of ${checkout.repositoryPath} is tracked by several initiatives: ${owners.map((o) => o.id).join(', ')}`, {
      candidates: owners.map((o) => o.id),
    });
  }
  throw new GrindError('INITIATIVE_UNRESOLVED', `No open initiative tracks ${checkout.repositoryPath} on branch ${checkout.branch}`, {
    checkout: checkout.root,
    branch: checkout.branch,
  });
}

/** Open, unarchived initiatives tracking this repository and branch. */
export async function branchOwners(
  workspace: Workspace,
  repositoryPath: string,
  branch: string,
): Promise<InitiativeEntry[]> {
  const owners: InitiativeEntry[] = [];
  const listing = await listInitiatives(workspace.initiativesDir);
  for (const entry of listing.entries) {
    if (entry.archived) continue;
    const record = await readInitiative(entry.dir, { workspace });
    if (record.ledgerState?.state?.status !== 'open') continue;
    const repositories = record.ledgerState.state.repositories;
    if (repositories.some((r) => tracksPath(r, repositoryPath) && r.branch === branch)) {
      owners.push(entry);
    }
  }
  return owners;
}

export function tracksPath(repository: { path: string }, repositoryPath: string): boolean {
  return normalizeRepositoryPath(repository.path) === normalizeRepositoryPath(repositoryPath);
}
