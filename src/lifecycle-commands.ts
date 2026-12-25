import { lstat, mkdir, readFile, rename } from 'node:fs/promises';
import path from 'node:path';
import type { CommandContext } from './commands.ts';
import { ARCHIVE_FOLDER } from './discovery.ts';
import { GrindError } from './errors.ts';
import { finished, runGh, type FinishedResult, type GhRunner } from './finished.ts';
import { git } from './git.ts';
import { planLinkRewrites, stageLinkRewrite, type LinkRewrite, type PathMove } from './inbound-links.ts';
import { ledgerFile, ownedPaths } from './init-files.ts';
import { inspectInitiative, type InitiativeInspection } from './inspect.ts';
import { endsClosed } from './log.ts';
import { readNotes } from './notes.ts';
import { initiativeReviewReferences } from './review-store.ts';
import {
  atomicWriteFile,
  deleteOperation,
  newArchiveOperation,
  readPendingOperations,
  updateOperation,
  withLifecycleLocks,
  writeOperation,
  type OperationRecord,
} from './operations.ts';
import { toPosix } from './paths.ts';
import { resolveInitiative } from './resolve.ts';
import { checkedGit } from './writes.ts';
import type { Workspace } from './workspace.ts';

export const ARCHIVE_AFTER_DAYS = 60;

export interface ArchiveReadiness {
  /** Whole days since `updated_at`, or null when the init was never stamped. */
  idleDays: number | null;
  /** Reasons the init cannot be archived that need no network; `archive` also requires a closure entry or `finished`. */
  blockers: string[];
}

async function commitScoped(workspace: Workspace, paths: string[], rewrites: LinkRewrite[], message: string): Promise<string | null> {
  const relative = paths.map((item) => `:(literal)${toPosix(path.relative(workspace.stateGitRoot, item))}`);
  for (let index = 0; index < paths.length; index += 1) {
    if (await lstat(paths[index] as string).catch(() => null)) await checkedGit(workspace.stateGitRoot, 'add', '-A', '--', relative[index] as string);
    else await checkedGit(workspace.stateGitRoot, 'rm', '-r', '--cached', '--ignore-unmatch', '--', relative[index] as string);
  }
  for (const rewrite of rewrites) await stageLinkRewrite(workspace.stateGitRoot, rewrite);
  const staged = await checkedGit(workspace.stateGitRoot, 'diff', '--cached', '--name-only', '-z');
  if (!staged) return null;
  const allowed = [...paths, ...rewrites.map((rewrite) => rewrite.file)].map((item) => toPosix(path.relative(workspace.stateGitRoot, item)));
  const unexpected = staged.split('\0').filter(Boolean).filter((item) => !allowed.some((scope) => item === scope || item.startsWith(`${scope}/`)));
  if (unexpected.length > 0) throw new GrindError('INDEX_NOT_CLEAN', 'State index contains changes outside this lifecycle operation', { unexpected });
  const result = await git(['commit', '-m', message], workspace.stateGitRoot);
  if (!result.ok) {
    throw new GrindError('COMMIT_FAILED', 'Archive commit failed. Files and scoped staged changes are preserved; retry the same command after resolving the failure.', {
      stderr: result.stderr,
      status: await checkedGit(workspace.stateGitRoot, 'status', '--porcelain'),
    });
  }
  return (await checkedGit(workspace.stateGitRoot, 'rev-parse', 'HEAD')).trim();
}

async function assertInitialIndexClean(workspace: Workspace): Promise<void> {
  if ((await checkedGit(workspace.stateGitRoot, 'diff', '--cached', '--name-only', '-z')).length > 0) {
    throw new GrindError('INDEX_NOT_CLEAN', 'State repository has staged changes; resolve the index before changing lifecycle state');
  }
}

export async function inspectArchiveReadiness(workspace: Workspace, inspection: InitiativeInspection): Promise<ArchiveReadiness> {
  const blockers: string[] = [];
  if (inspection.archived) blockers.push('initiative is already archived');
  const updatedAt = inspection.state?.updated_at ?? null;
  const idleMs = updatedAt === null ? null : Date.now() - Date.parse(updatedAt);
  if (idleMs === null) blockers.push('initiative has no updated_at');
  else if (idleMs <= ARCHIVE_AFTER_DAYS * 86_400_000) blockers.push(`initiative was updated within the last ${ARCHIVE_AFTER_DAYS} days`);
  blockers.push(...inspection.diagnostics.filter((item) => item.severity === 'error').map((item) => item.message));
  if ((await readPendingOperations(workspace)).some((operation) => operation.target === inspection.id)) blockers.push('an archive operation is pending');
  if ((await readNotes(inspection)).length > 0) blockers.push('unresolved review notes remain');
  const reviews = await initiativeReviewReferences(workspace.root, inspection.id).catch(() => null);
  if (reviews === null) blockers.push('submitted reviews could not be read');
  else if (reviews.length > 0) blockers.push('submitted review batches are unresolved');
  for (const repository of inspection.repositories) {
    if (repository.observed.path !== null) blockers.push(`${repository.recorded.branch} is checked out at ${repository.observed.path}`);
  }
  return { idleDays: idleMs === null ? null : Math.floor(idleMs / 86_400_000), blockers: [...new Set(blockers)] };
}

export interface ArchiveResult {
  id: string;
  archivedId: string;
  dir: string;
  commit: string | null;
}

/** Moves a finished init that has been idle for 60 days to `_archive/` and updates the links to it, or resumes an interrupted move. */
export async function archiveCommand(context: CommandContext, identifier?: string, gh: GhRunner = runGh): Promise<ArchiveResult> {
  const pending = await readPendingOperations(context.workspace);
  if (pending.length > 0) {
    if (pending.length !== 1 || (identifier !== undefined && pending[0]?.target !== identifier)) {
      throw new GrindError('OPERATION_PENDING', 'Another archive operation must be reconciled first', { operations: pending });
    }
    return resumeArchive(context.workspace, pending[0] as OperationRecord);
  }
  const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
  const inspection = await inspectInitiative(context.workspace, initiative);
  const readiness = await inspectArchiveReadiness(context.workspace, inspection);
  if (readiness.blockers.length > 0 || inspection.state === null) {
    throw new GrindError('ARCHIVE_BLOCKED', `${inspection.id} cannot be archived: ${readiness.blockers.join('; ')}`, readiness);
  }
  if (!endsClosed(await readFile(ledgerFile(inspection), 'utf8'))) {
    const result = await finished(context.workspace, inspection.state, gh);
    if (result.verdict !== 'finished') throw new GrindError('ARCHIVE_BLOCKED', notFinished(inspection.id, result), { ...readiness, finished: result });
  }
  await assertInitialIndexClean(context.workspace);
  const destination = path.join(context.workspace.initiativesDir, ARCHIVE_FOLDER, ...`${inspection.id}${inspection.shape === 'file' ? '.md' : ''}`.split('/'));
  return resumeArchive(context.workspace, newArchiveOperation(inspection.id, { source: inspection.dir, destination, shape: inspection.shape }));
}

function notFinished(id: string, result: FinishedResult): string {
  const reasons = result.evidence.filter((item) => item.verdict === result.verdict).map((item) => `${item.subject}: ${item.reason}`);
  return `${id} ${result.verdict === 'unknown' ? 'is not known to be finished' : 'is not finished'} (${reasons.join('; ')})`;
}

async function resumeArchive(workspace: Workspace, operation: OperationRecord): Promise<ArchiveResult> {
  const source = operation.details?.['source'];
  const destination = operation.details?.['destination'];
  if (source === undefined || destination === undefined) throw new GrindError('OPERATION_INVALID', 'Archive journal lacks source or destination');
  const shape = operation.details?.['shape'] === 'file' ? 'file' : 'folder';
  const sources = ownedPaths({ dir: source, shape });
  const destinations = ownedPaths({ dir: destination, shape });
  return withLifecycleLocks(workspace, [], operation.id, async () => {
    const moves: PathMove[] = [];
    for (const [index, from] of sources.entries()) {
      const to = destinations[index] as string;
      const fromExists = await lstat(from).catch(() => null);
      const toExists = await lstat(to).catch(() => null);
      if (fromExists && toExists) throw new GrindError('ARCHIVE_BLOCKED', `Archive destination already exists: ${to}`);
      if (fromExists) moves.push({ from, to });
      else if (index === 0 && !toExists) throw new GrindError('OPERATION_INVALID', 'Neither archive source nor destination exists');
    }
    const [first, ...rest] = moves;
    const journaled = JSON.parse(operation.details?.['rewrites'] ?? '[]') as string[];
    const rewrites = await planLinkRewrites(workspace, sources.map((from, index) => ({ from, to: destinations[index] as string })), journaled);
    const files = [...new Set([...journaled, ...rewrites.map((rewrite) => rewrite.file)])];
    const current: OperationRecord = { ...operation, details: { ...operation.details, rewrites: JSON.stringify(files) } };
    const move = async ({ from, to }: PathMove) => {
      await mkdir(path.dirname(to), { recursive: true });
      await rename(from, to);
    };
    await writeOperation(workspace, current);
    const applied: LinkRewrite[] = [];
    try {
      for (const rewrite of rewrites) {
        if (rewrite.after === rewrite.before) continue;
        await atomicWriteFile(rewrite.file, rewrite.after);
        applied.push(rewrite);
      }
      if (first !== undefined) await move(first);
    } catch (error) {
      for (const rewrite of applied) await atomicWriteFile(rewrite.file, rewrite.before);
      // Files journaled by an interrupted run may still hold its rewrites, so only a run without any leaves nothing to resume.
      if (first?.from === source && journaled.length === 0) await deleteOperation(workspace, operation.id);
      throw error;
    }
    for (const item of rest) await move(item);
    await writeOperation(workspace, updateOperation(current, 'moved'));
    const commit = await commitScoped(workspace, [...sources, ...destinations], rewrites, `Archive ${operation.target}`);
    await deleteOperation(workspace, operation.id);
    return { id: operation.target, archivedId: `${ARCHIVE_FOLDER}/${operation.target}`, dir: destination, commit };
  });
}
