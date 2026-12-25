import { lstat, mkdir, readFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { checkChangedBlobs } from './blobs.ts';
import type { CommandContext } from './commands.ts';
import { GrindError, type Diagnostic } from './errors.ts';
import { git } from './git.ts';
import { ledgerFile, ownedPaths } from './init-files.ts';
import { inspectInitiative, type InitiativeInspection } from './inspect.ts';
import { readNotes } from './notes.ts';
import { initiativeReviewReferences } from './review-store.ts';
import {
  deleteOperation,
  newLifecycleOperation,
  readPendingOperations,
  updateOperation,
  withLifecycleLocks,
  writeOperation,
  atomicWriteFile,
  type OperationRecord,
} from './operations.ts';
import { toPosix } from './paths.ts';
import { removeInitiativeWorktrees, type InitiativeWorktreeRemoval } from './worktree-cleanup.ts';
import { resolveIdentifier, resolveInitiative } from './resolve.ts';
import { assertVerification, closeLedger, type CloseInput } from './transitions.ts';
import { checkedGit, validateForWrite } from './writes.ts';
import type { Workspace } from './workspace.ts';

export interface CloseOptions {
  outcome: CloseInput['outcome'];
  result: string;
  notes: 'handled' | 'parked';
  date?: string;
  removeWorktrees?: boolean;
  allowBlobs?: boolean;
}

export interface ArchiveEligibility {
  eligible: boolean;
  closedDays: number | null;
  blockers: string[];
}

/** A card moved to the done lane has no closure record yet, so it can still be closed. */
function isClosed(inspection: InitiativeInspection): boolean {
  return inspection.shape === 'file' ? inspection.state?.closed != null : inspection.state?.status === 'closed';
}

async function commitScoped(workspace: Workspace, paths: string[], message: string): Promise<string | null> {
  const relative = paths.map((item) => `:(literal)${toPosix(path.relative(workspace.stateGitRoot, item))}`);
  for (let index = 0; index < paths.length; index += 1) {
    if (await lstat(paths[index] as string).catch(() => null)) await checkedGit(workspace.stateGitRoot, 'add', '-A', '--', relative[index] as string);
    else await checkedGit(workspace.stateGitRoot, 'rm', '-r', '--cached', '--ignore-unmatch', '--', relative[index] as string);
  }
  const staged = await checkedGit(workspace.stateGitRoot, 'diff', '--cached', '--name-only', '-z');
  if (!staged) return null;
  const allowed = paths.map((item) => toPosix(path.relative(workspace.stateGitRoot, item)));
  const unexpected = staged.split('\0').filter(Boolean).filter((item) => !allowed.some((scope) => item === scope || item.startsWith(`${scope}/`)));
  if (unexpected.length > 0) throw new GrindError('INDEX_NOT_CLEAN', 'State index contains changes outside this lifecycle operation', { unexpected });
  const result = await git(['commit', '-m', message], workspace.stateGitRoot);
  if (!result.ok) {
    throw new GrindError('COMMIT_FAILED', 'Lifecycle commit failed. Files and scoped staged changes are preserved; retry the same command after resolving the failure.', {
      stderr: result.stderr,
      status: await checkedGit(workspace.stateGitRoot, 'status', '--porcelain'),
    });
  }
  return (await checkedGit(workspace.stateGitRoot, 'rev-parse', 'HEAD')).trim();
}

/** Runs an operation's first atomic change; when it fails nothing has changed, so its journal must not block later operations. */
async function undoingJournal(workspace: Workspace, operation: OperationRecord, change: () => Promise<void>): Promise<void> {
  try {
    await change();
  } catch (error) {
    await deleteOperation(workspace, operation.id);
    throw error;
  }
}

async function assertInitialIndexClean(workspace: Workspace): Promise<void> {
  if ((await checkedGit(workspace.stateGitRoot, 'diff', '--cached', '--name-only', '-z')).length > 0) {
    throw new GrindError('INDEX_NOT_CLEAN', 'State repository has staged changes; resolve the index before changing lifecycle state');
  }
}

export async function closeCommand(context: CommandContext, identifier: string | undefined, options: CloseOptions): Promise<Awaited<ReturnType<typeof closeInitiative>> & { worktrees?: InitiativeWorktreeRemoval }> {
  const closed = await closeInitiative(context, identifier, options);
  if (options.removeWorktrees !== true) return closed;
  let worktrees: InitiativeWorktreeRemoval;
  try {
    const initiative = await resolveIdentifier(context.workspace, closed.id);
    worktrees = await removeInitiativeWorktrees(context.workspace, closed.id, initiative);
  } catch (error) {
    worktrees = { removed: [], skipped: [{ path: '', branch: null, reasons: [`worktree removal failed: ${(error as Error).message}`] }] };
  }
  return { ...closed, worktrees };
}

async function closeInitiative(context: CommandContext, identifier: string | undefined, options: CloseOptions) {
  if (!options.result.trim()) throw new GrindError('USAGE', 'close requires a nonempty --result');
  const pending = await readPendingOperations(context.workspace);
  if (pending.length > 0) {
    if (pending.length !== 1 || pending[0]?.kind !== 'close' || (identifier !== undefined && pending[0].target !== identifier)) {
      throw new GrindError('OPERATION_PENDING', 'Another lifecycle operation must be reconciled first', { operations: pending });
    }
    return { ...(await resumeClose(context.workspace, pending[0])), warnings: [] as Diagnostic[] };
  }
  const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
  const inspection = await inspectInitiative(context.workspace, initiative);
  if (inspection.archived || inspection.state === null || isClosed(inspection)) throw new GrindError('UNSUPPORTED_OPERATION', 'Only an open, unarchived initiative can be closed');
  await validateForWrite(context.workspace, initiative);
  const invalid = inspection.diagnostics.filter((item) => item.severity === 'error');
  if (invalid.length > 0) throw new GrindError('ARTIFACT_INVALID', 'Repair initiative and repository records before closing', { diagnostics: invalid });
  assertVerification({ ...inspection.state }, options.outcome);
  await assertInitialIndexClean(context.workspace);
  const { warnings } = await checkChangedBlobs(context.workspace.stateGitRoot, ownedPaths(initiative), { allowBlobs: options.allowBlobs === true });
  const pendingNotes = (await readNotes(inspection)).length;
  if (options.notes === 'handled' && pendingNotes > 0) {
    throw new GrindError('PENDING_NOTES', `${pendingNotes} unresolved note(s) remain in notes.md; handle them or use --notes parked`);
  }
  const pendingReviews = await initiativeReviewReferences(context.workspace.root, inspection.id);
  if (options.notes === 'handled' && pendingReviews.length > 0) {
    throw new GrindError('PENDING_NOTES', `${pendingReviews.length} submitted review batch(es) are unresolved; resolve them with grind review resolve or use --notes parked`, { reviews: pendingReviews });
  }
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new GrindError('USAGE', '--date must be YYYY-MM-DD');
  const operation = newLifecycleOperation('close', inspection.id, { outcome: options.outcome, result: options.result, notes: options.notes, date });
  const closed = await resumeClose(context.workspace, operation);
  return { ...closed, warnings };
}

async function resumeClose(workspace: Workspace, operation: OperationRecord) {
  const initiative = await resolveIdentifier(workspace, operation.target);
  const inspection = await inspectInitiative(workspace, initiative);
  const details = operation.details ?? {};
  if (!['delivered', 'abandoned'].includes(details['outcome'] ?? '') || !['handled', 'parked'].includes(details['notes'] ?? '') || !details['result'] || !details['date']) {
    throw new GrindError('OPERATION_INVALID', 'Close journal lacks required transition details');
  }
  return withLifecycleLocks(workspace, [], operation.id, async () => {
    if (inspection.state === null) throw new GrindError('OPERATION_INVALID', `Cannot reconcile closure for ${operation.target}`);
    if (!isClosed(inspection)) {
      const file = ledgerFile(inspection);
      const updated = closeLedger(await readFile(file, 'utf8'), {
        outcome: details['outcome'] as CloseInput['outcome'], result: details['result'] as string, date: details['date'] as string, updatedAt: new Date().toISOString(),
      });
      await writeOperation(workspace, operation);
      await undoingJournal(workspace, operation, () => atomicWriteFile(file, updated));
    }
    await writeOperation(workspace, updateOperation(operation, 'ledger-closed'));
    const commit = await commitScoped(workspace, ownedPaths(inspection), `Close ${operation.target}`);
    await deleteOperation(workspace, operation.id);
    return { id: operation.target, status: 'closed' as const, commit, notes: details['notes'] };
  });
}

export async function inspectArchiveEligibility(workspace: Workspace, inspection: InitiativeInspection): Promise<ArchiveEligibility> {
  const blockers: string[] = [];
  let closedDays: number | null = null;
  if (inspection.archived) blockers.push('initiative is already archived');
  if (inspection.state?.status !== 'closed' || inspection.state.closed === null) {
    blockers.push('initiative is not closed');
  } else {
    const closedAt = Date.parse(`${inspection.state.closed.date}T00:00:00Z`);
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    if (Number.isFinite(closedAt)) closedDays = Math.floor((todayUtc - closedAt) / 86_400_000);
    if (closedDays === null || closedDays <= 60) blockers.push('initiative has not been closed for more than 60 days');
  }
  blockers.push(...inspection.diagnostics.filter((item) => item.severity === 'error').map((item) => item.message));
  const pending = (await readPendingOperations(workspace)).filter((operation) => operation.target === inspection.id);
  if (pending.length > 0) blockers.push('a lifecycle operation is pending');
  if ((await readNotes(inspection)).length > 0) blockers.push('unresolved notes remain in notes.md');
  const reviews = await initiativeReviewReferences(workspace.root, inspection.id).catch(() => null);
  if (reviews === null) blockers.push('submitted reviews could not be read');
  else if (reviews.length > 0) blockers.push('submitted review batches are unresolved');
  for (const repository of inspection.repositories) {
    if (repository.observed.path !== null) blockers.push(`${repository.recorded.branch} is checked out at ${repository.observed.path}`);
  }
  return { eligible: blockers.length === 0, closedDays, blockers: [...new Set(blockers)] };
}

export async function archiveCommand(context: CommandContext, identifier?: string) {
  const pending = await readPendingOperations(context.workspace);
  if (pending.length > 0) {
    if (pending.length !== 1 || pending[0]?.kind !== 'archive' || (identifier !== undefined && pending[0].target !== identifier)) {
      throw new GrindError('OPERATION_PENDING', 'Another lifecycle operation must be reconciled first', { operations: pending });
    }
    return resumeArchive(context.workspace, pending[0]);
  }
  const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
  const inspection = await inspectInitiative(context.workspace, initiative);
  const eligibility = await inspectArchiveEligibility(context.workspace, inspection);
  if (!eligibility.eligible) throw new GrindError('ARCHIVE_BLOCKED', `${inspection.id} is not eligible for archival: ${eligibility.blockers.join('; ')}`, eligibility);
  await assertInitialIndexClean(context.workspace);
  const destination = path.join(context.workspace.initiativesDir, '_archive', ...`${inspection.id}${inspection.shape === 'file' ? '.md' : ''}`.split('/'));
  const operation = newLifecycleOperation('archive', inspection.id, { source: inspection.dir, destination, shape: inspection.shape });
  return resumeArchive(context.workspace, operation);
}

async function resumeArchive(workspace: Workspace, operation: OperationRecord) {
  const source = operation.details?.['source'];
  const destination = operation.details?.['destination'];
  if (source === undefined || destination === undefined) throw new GrindError('OPERATION_INVALID', 'Archive journal lacks source or destination');
  const shape = operation.details?.['shape'] === 'file' ? 'file' : 'folder';
  const sources = ownedPaths({ dir: source, shape });
  const destinations = ownedPaths({ dir: destination, shape });
  return withLifecycleLocks(workspace, [], operation.id, async () => {
    const moves: Array<{ from: string; to: string }> = [];
    for (const [index, from] of sources.entries()) {
      const to = destinations[index] as string;
      const fromExists = await lstat(from).catch(() => null);
      const toExists = await lstat(to).catch(() => null);
      if (fromExists && toExists) throw new GrindError('ARCHIVE_BLOCKED', `Archive destination already exists: ${to}`);
      if (fromExists) moves.push({ from, to });
      else if (index === 0 && !toExists) throw new GrindError('OPERATION_INVALID', 'Neither archive source nor destination exists');
    }
    const [first, ...rest] = moves;
    if (first !== undefined) {
      await writeOperation(workspace, operation);
      const move = async ({ from, to }: { from: string; to: string }) => {
        await mkdir(path.dirname(to), { recursive: true });
        await rename(from, to);
      };
      if (first.from === source) await undoingJournal(workspace, operation, () => move(first));
      else await move(first);
      for (const item of rest) await move(item);
    }
    await writeOperation(workspace, updateOperation(operation, 'moved'));
    const commit = await commitScoped(workspace, [...sources, ...destinations], `Archive ${operation.target}`);
    await deleteOperation(workspace, operation.id);
    return { id: operation.target, archivedId: `_archive/${operation.target}`, dir: destination, commit };
  });
}
