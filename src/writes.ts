import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';
import { isInitiativeRoot, isSingleFileInitiative } from './discovery.ts';
import { readInitiative } from './artifacts.ts';
import { checkChangedBlobs } from './blobs.ts';
import type { CommandContext } from './commands.ts';
import { GrindError, type Diagnostic } from './errors.ts';
import { editFrontmatter } from './frontmatter.ts';
import { git } from './git.ts';
import { ledgerFile, ownedPaths, type InitLocation } from './init-files.ts';
import { isLane, SINGLE_FILE_INIT_TYPE, type Lane } from './ledger.ts';
import { isContainedRelativePath, pathsBelow, resolveWithin, toPosix } from './paths.ts';
import { assertNoPendingOperation, atomicWriteFile, withLifecycleLocks } from './operations.ts';
import { resolveInitiative } from './resolve.ts';
import { findNestedWorkspaceConfig, type Workspace } from './workspace.ts';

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

export async function createCommand(context: CommandContext, name: string, scope?: string) {
  if (!name.trim() || name === '.' || name === '..' || /[/\\\x00-\x1f]/.test(name) || name === '_archive') {
    throw new GrindError('USAGE', 'Initiative name must be a single nonempty path component other than _archive');
  }
  const { workspace } = context;
  let prefix = '';
  if (scope !== undefined) {
    const target = await resolveWithin(workspace.root, scope);
    if (await findNestedWorkspaceConfig(workspace.root, target)) throw new GrindError('PATH_ESCAPE', 'Scope belongs to a nested workspace');
    const info = await lstat(target).catch(() => null);
    if (!info?.isDirectory()) throw new GrindError('USAGE', 'Scope must identify an existing workspace folder');
    prefix = toPosix(path.relative(workspace.root, target));
  }
  const id = prefix ? `${prefix}/${name}` : name;
  if (id.split('/').includes('_archive')) throw new GrindError('USAGE', '_archive is reserved');
  return withStateLock(workspace, async () => {
    const lexical = path.join(workspace.initiativesDir, id);
    await rejectSymlinks(workspace.initiativesDir, lexical);
    const dir = await resolveWithin(workspace.initiativesDir, id);
    for (const ancestor of pathsBelow(workspace.initiativesDir, path.dirname(dir))) {
      if (await isInitiativeRoot(ancestor)) {
        throw new GrindError('INITIATIVE_EXISTS', `Cannot nest an initiative beneath ${ancestor}`);
      }
    }
    await mkdir(path.dirname(dir), { recursive: true });
    try {
      await mkdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new GrindError('INITIATIVE_EXISTS', `Destination already exists: ${dir}`);
      throw error;
    }
    const ledger = {
      type: 'Initiative Ledger',
      grind: {
        status: 'open',
        updated_at: new Date().toISOString(),
        phase: 'discovery',
        current_task: 'Clarify the intended outcome',
        next_action: 'Define the purpose and success criteria in intent.md',
        repositories: [],
      },
    };
    const files = {
      'index.md': '# Initiative\n\n- [Intent](intent.md): purpose and outcome.\n- [Ledger](ledger.md): current state and next action.\n',
      'intent.md': `---\ntype: Intent\ngrind:\n  root: true\n---\n\n# ${name}\n\n## Purpose\n\nDescribe the problem and intended outcome.\n\n## Success criteria\n\nDescribe how completion will be verified.\n`,
      'ledger.md': `---\n${stringify(ledger)}---\n\n# Initiative Ledger\n\n## Working state\n\nInitiative created; intent needs elaboration.\n`,
    };
    try {
      for (const [file, content] of Object.entries(files)) await writeFile(path.join(dir, file), content, { flag: 'wx' });
      await validateForWrite(workspace, { dir, shape: 'folder' });
    } catch (error) {
      throw new GrindError('WRITE_FAILED', `Creation is incomplete at ${dir}; inspect it before retrying. ${(error as Error).message}`, { dir });
    }
    return { id, dir, created: Object.keys(files) };
  });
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
    await stampUpdatedAt(ledgerFile(initiative));
    await checkedGit(root, 'add', '-A', '--', ...new Set([...pathspecs, literalPathspec(root, ledgerFile(initiative))]));
    const staged = await checkedGit(root, 'diff', '--cached', '--name-only', '-z');
    if (!staged) return { id: initiative.id, saved: false, commit: null, warnings };
    const result = await git(['commit', '-m', message], root);
    if (!result.ok) {
      throw new GrindError('COMMIT_FAILED', 'Checkpoint commit failed. Files and staged changes are preserved; inspect git status and resolve the index before retrying.', { stderr: result.stderr, status: await checkedGit(root, 'status', '--porcelain') });
    }
    return { id: initiative.id, saved: true, commit: (await checkedGit(root, 'rev-parse', 'HEAD')).trim(), warnings };
  });
}

export interface CreateFileInitOptions {
  scope?: string;
  lane?: Lane;
  refs?: string[];
  memories?: string[];
  nextAction?: string;
  commit?: boolean;
}

/** Creates a lightweight single-file init (`initiatives/<scope>/<name>.md`). */
export async function createSingleFileCommand(
  context: CommandContext,
  name: string,
  options: CreateFileInitOptions = {},
): Promise<{ id: string; file: string; lane: Lane; committed: boolean; commit: string | null }> {
  const slug = name.trim().replace(/\.md$/, '');
  if (!slug || slug === '.' || slug === '..' || /[/\\\x00-\x1f]/.test(slug) || slug === '_archive') {
    throw new GrindError('USAGE', 'Initiative name must be a single nonempty path component other than _archive');
  }
  const lane: Lane = options.lane ?? 'desk';
  if (!isLane(lane)) throw new GrindError('USAGE', 'Lane must be desk, parked, or done');
  const { workspace } = context;

  let prefix = '';
  if (options.scope !== undefined && options.scope.trim() !== '') {
    const normalizedScope = toPosix(options.scope.trim()).replace(/^\/+|\/+$/g, '');
    if (!isContainedRelativePath(normalizedScope) || normalizedScope.split('/').includes('_archive')) {
      throw new GrindError('PATH_ESCAPE', 'Scope must be a safe relative path without _archive or ".."');
    }
    prefix = normalizedScope;
  }
  const id = prefix ? `${prefix}/${slug}` : slug;
  if (id.split('/').includes('_archive')) throw new GrindError('USAGE', '_archive is reserved');

  return withStateLock(workspace, async () => {
    const fileRelative = `${id}.md`;
    const lexical = path.join(workspace.initiativesDir, fileRelative);
    await rejectSymlinks(workspace.initiativesDir, lexical);
    const file = await resolveWithin(workspace.initiativesDir, fileRelative);
    const folderCollision = await resolveWithin(workspace.initiativesDir, id);
    if (await isInitiativeRoot(folderCollision)) {
      throw new GrindError('INITIATIVE_EXISTS', `A folder initiative already exists at ${folderCollision}`);
    }
    if (await isSingleFileInitiative(file)) {
      throw new GrindError('INITIATIVE_EXISTS', `A single-file initiative already exists at ${file}`);
    }
    for (const ancestor of pathsBelow(workspace.initiativesDir, path.dirname(file))) {
      if (await isInitiativeRoot(ancestor)) {
        throw new GrindError('INITIATIVE_EXISTS', `Cannot nest an initiative beneath ${ancestor}`);
      }
    }
    await mkdir(path.dirname(file), { recursive: true });
    const refs = (options.refs ?? []).map((r) => r.trim()).filter(Boolean);
    const memories = (options.memories ?? []).map((m) => m.trim()).filter(Boolean);
    const nextAction = options.nextAction?.trim() || null;
    const frontmatter: Record<string, unknown> = {
      type: SINGLE_FILE_INIT_TYPE,
      grind: {
        root: true,
        lane,
        updated_at: currentTimestamp(),
        ...(refs.length > 0 ? { refs } : {}),
        ...(memories.length > 0 ? { memories } : {}),
        ...(nextAction !== null ? { next_action: nextAction } : {}),
      },
    };
    const content = `---\n${stringify(frontmatter)}---\n\n# ${slug}\n\n`;
    await writeFile(file, content, { flag: 'wx' });
    await validateForWrite(workspace, { dir: file, shape: 'file' });

    let committed = false;
    let commit: string | null = null;
    if (options.commit === true) {
      const res = await commitScopedPath(workspace, file, `Create ${id} (${lane})`);
      committed = res.committed;
      commit = res.commit;
    }
    return { id, file, lane, committed, commit };
  });
}

/** Moves an initiative between `desk`, `parked`, and `done` without enforcing heavy delivery closure rules. */
export async function moveLaneCommand(
  context: CommandContext,
  identifier: string | undefined,
  lane: Lane,
  options: { commit?: boolean } = {},
): Promise<{ id: string; lane: Lane; committed: boolean; commit: string | null; warning: string | null }> {
  if (!isLane(lane)) throw new GrindError('USAGE', 'Lane must be desk, parked, or done');
  const { workspace } = context;
  return withStateLock(workspace, async () => {
    const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
    if (initiative.archived) throw new GrindError('UNSUPPORTED_OPERATION', 'Archived initiatives are read-only');
    const targetFile = ledgerFile(initiative);
    await rejectSymlinks(workspace.initiativesDir, targetFile);
    const raw = await readFile(targetFile, 'utf8');
    let updated: string;
    try {
      updated = editFrontmatter(raw, (document) => {
        document.setIn(['grind', 'lane'], lane);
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
      return { id: initiative.id, lane, committed: false, commit: null, warning: null };
    }
    const res = await commitScopedPath(workspace, targetFile, `Move ${initiative.id} to ${lane}`);
    return { id: initiative.id, lane, ...res };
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
          else if (initiative.shape === 'file') document.deleteIn(['grind', 'next_action']);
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

/** The current time in the ledger's timestamp format. */
export function currentTimestamp(now = new Date()): string {
  return now.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

async function stampUpdatedAt(ledger: string): Promise<void> {
  const raw = await readFile(ledger, 'utf8');
  await atomicWriteFile(ledger, editFrontmatter(raw, (document) => document.setIn(['grind', 'updated_at'], currentTimestamp())));
}
