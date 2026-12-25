import { randomBytes } from 'node:crypto';
import { lstat, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readInitiative } from './artifacts.ts';
import { checkChangedBlobs } from './blobs.ts';
import type { CommandContext } from './commands.ts';
import { GrindError, type Diagnostic } from './errors.ts';
import { editFrontmatter, stampUpdatedAt } from './frontmatter.ts';
import { git } from './git.ts';
import { ledgerFile, ownedPaths, type InitLocation } from './init-files.ts';
import { pathsBelow, toPosix } from './paths.ts';
import { assertNoPendingOperation, atomicWriteFile, withLifecycleLocks } from './operations.ts';
import { resolveInitiative } from './resolve.ts';
import type { Workspace } from './workspace.ts';

export async function checkedGit(root: string, ...args: string[]): Promise<string> {
  const result = await git(args, root);
  if (!result.ok) throw new GrindError('GIT_ERROR', result.stderr.trim() || `git ${args[0]} failed`);
  return result.stdout;
}

export async function withStateLock<T>(workspace: Workspace, action: () => Promise<T>): Promise<T> {
  return withLifecycleLocks(workspace, [], `state-${process.pid}`, action);
}

export async function rejectSymlinks(base: string, target: string): Promise<void> {
  for (const item of [base, ...pathsBelow(base, target).reverse()]) {
    const info = await lstat(item).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (info?.isSymbolicLink()) throw new GrindError('PATH_ESCAPE', `Symbolic links are not allowed beneath initiatives/: ${item}`);
  }
}

export async function validateForWrite(workspace: Workspace, init: InitLocation): Promise<void> {
  for (const target of ownedPaths(init)) {
    await rejectSymlinks(workspace.initiativesDir, target);
    if ((await lstat(target).catch(() => null))?.isDirectory()) await rejectNestedRepositories(target);
  }
  const record = await readInitiative(init.dir, { workspace });
  const invalid = record.diagnostics.filter((d) => d.severity === 'error' || d.code === 'LEGACY_RECORD' || d.code === 'TYPE_MISMATCH');
  if (invalid.length > 0 || !record.ledgerState?.state) {
    throw new GrindError('ARTIFACT_INVALID', 'Repair initiative artifacts before writing', { diagnostics: invalid });
  }
}

async function rejectNestedRepositories(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git') throw new GrindError('ARTIFACT_INVALID', `Nested Git repositories cannot be checkpointed: ${dir}`);
    if (entry.isDirectory()) await rejectNestedRepositories(path.join(dir, entry.name));
  }
}

export interface SaveOptions {
  allowBlobs?: boolean;
}

export async function saveCommand(
  context: CommandContext,
  identifier: string | undefined,
  message: string,
  options: SaveOptions = {},
): Promise<{ id: string; saved: boolean; commit: string | null; warnings: Diagnostic[] }> {
  if (!message.trim()) throw new GrindError('USAGE', 'save requires a nonempty --message');
  const { workspace } = context;
  return withStateLock(workspace, async () => {
    const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
    await assertNoPendingOperation(workspace, initiative.id);
    if (initiative.archived) throw new GrindError('UNSUPPORTED_OPERATION', 'Archived initiatives are read-only');
    const root = workspace.stateGitRoot;
    if ((await checkedGit(root, 'diff', '--cached', '--name-only', '-z')).length) {
      throw new GrindError('INDEX_NOT_CLEAN', 'State repository has staged changes; resolve the index before saving');
    }
    await validateForWrite(workspace, initiative);
    const pathspecs = await changedPathspecs(root, initiative);
    if (pathspecs.length === 0) {
      return { id: initiative.id, saved: false, commit: null, warnings: [] };
    }
    const { warnings } = await checkChangedBlobs(root, ownedPaths(initiative), { allowBlobs: options.allowBlobs === true });
    const ledger = ledgerFile(initiative);
    await atomicWriteFile(ledger, stampUpdatedAt(await readFile(ledger, 'utf8'), currentTimestamp()));
    await checkedGit(root, 'add', '-A', '--', ...new Set([...pathspecs, literalPathspec(root, ledger)]));
    const staged = await checkedGit(root, 'diff', '--cached', '--name-only', '-z');
    if (!staged) return { id: initiative.id, saved: false, commit: null, warnings };
    const result = await git(['commit', '-m', message], root);
    if (!result.ok) {
      throw new GrindError('COMMIT_FAILED', 'Checkpoint commit failed. Files and staged changes are preserved; inspect git status and resolve the index before retrying.', { stderr: result.stderr, status: await checkedGit(root, 'status', '--porcelain') });
    }
    return { id: initiative.id, saved: true, commit: (await checkedGit(root, 'rev-parse', 'HEAD')).trim(), warnings };
  });
}

/** Updates lightweight working fields (such as `next_action`) on an initiative. */
export async function updateInitCommand(
  context: CommandContext,
  identifier: string,
  patch: { nextAction?: string },
  options: { commit?: boolean } = {},
): Promise<{ id: string; committed: boolean; commit: string | null; warning: string | null }> {
  const { workspace } = context;
  return withStateLock(workspace, async () => {
    const { initiative } = await resolveInitiative({ ...context, identifier });
    if (initiative.archived) throw new GrindError('UNSUPPORTED_OPERATION', 'Archived initiatives are read-only');
    const targetFile = ledgerFile(initiative);
    await rejectSymlinks(workspace.initiativesDir, targetFile);
    const raw = await readFile(targetFile, 'utf8');
    let updated: string;
    try {
      updated = editFrontmatter(raw, (document) => {
        if (patch.nextAction !== undefined) {
          const trimmed = patch.nextAction.trim();
          if (trimmed) document.setIn(['grind', 'next_action'], trimmed);
          else document.deleteIn(['grind', 'next_action']);
        }
        document.setIn(['grind', 'updated_at'], currentTimestamp());
      });
    } catch (error) {
      throw new GrindError('ARTIFACT_INVALID', (error as Error).message);
    }
    await atomicWriteFile(targetFile, updated);
    try {
      await validateForWrite(workspace, initiative);
    } catch (error) {
      await atomicWriteFile(targetFile, raw);
      throw error;
    }
    if (options.commit === false) {
      return { id: initiative.id, committed: false, commit: null, warning: null };
    }
    const res = await commitScopedPath(workspace, targetFile, `Update ${initiative.id}`);
    return { id: initiative.id, ...res };
  });
}

function literalPathspec(root: string, target: string): string {
  return `:(literal)${toPosix(path.relative(root, target))}`;
}

/** The init's own paths that differ from HEAD. */
async function changedPathspecs(root: string, init: InitLocation): Promise<string[]> {
  const changed: string[] = [];
  for (const pathspec of ownedPaths(init).map((target) => literalPathspec(root, target))) {
    if (await checkedGit(root, 'status', '--porcelain', '--untracked-files=all', '--', pathspec)) changed.push(pathspec);
  }
  return changed;
}

async function commitScopedPath(
  workspace: Workspace,
  filePath: string,
  message: string,
): Promise<{ committed: boolean; commit: string | null; warning: string | null }> {
  const root = workspace.stateGitRoot;
  if ((await checkedGit(root, 'diff', '--cached', '--name-only', '-z')).length > 0) {
    return { committed: false, commit: null, warning: 'Saved on disk; skipped Git commit because state repository has unrelated staged changes.' };
  }
  const relative = toPosix(path.relative(root, filePath));
  const pathspec = `:(literal)${relative}`;
  await checkedGit(root, 'add', '-A', '--', pathspec);
  const staged = await checkedGit(root, 'diff', '--cached', '--name-only', '-z');
  if (!staged) return { committed: false, commit: null, warning: null };
  const result = await git(['commit', '-m', message], root);
  if (!result.ok) {
    return { committed: false, commit: null, warning: result.stderr.trim() || 'Git commit failed; change saved on disk.' };
  }
  return { committed: true, commit: (await checkedGit(root, 'rev-parse', 'HEAD')).trim(), warning: null };
}

/**
 * Commits one file on top of HEAD and returns the commit, leaving whatever else is staged alone.
 * `undo` restores the file, and runs only when no commit was made.
 */
export async function isolatedCommit(root: string, file: string, message: string, undo: () => Promise<void>): Promise<string> {
  const pathspec = literalPathspec(root, file);
  const index = path.join(os.tmpdir(), `grind-commit-${process.pid}-${randomBytes(6).toString('hex')}.index`);
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_INDEX_FILE: index };
  const run = async (...args: string[]) => {
    const result = await git(args, root, env);
    if (!result.ok) throw new GrindError('GIT_ERROR', result.stderr.trim() || `git ${args[0]} failed`);
  };
  try {
    if ((await git(['rev-parse', '--verify', 'HEAD'], root)).ok) await run('read-tree', 'HEAD');
    await run('add', '--', pathspec);
    const committed = await git(['commit', '-m', message], root, env);
    if (!committed.ok) {
      throw new GrindError('COMMIT_FAILED', 'State commit failed and its change was undone; resolve the failure and retry.', { stderr: committed.stderr });
    }
  } catch (error) {
    await undo();
    throw error;
  } finally {
    await rm(index, { force: true });
  }
  const refreshed = await git(['add', '--', pathspec], root);
  if (!refreshed.ok) {
    throw new GrindError('GIT_ERROR', `The change was committed, but the index of the state repository could not be refreshed; run git add ${file}`, { stderr: refreshed.stderr });
  }
  return (await checkedGit(root, 'rev-parse', 'HEAD')).trim();
}

/** The current time in the ledger's timestamp format. */
export function currentTimestamp(now = new Date()): string {
  return now.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
