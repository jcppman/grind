import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';
import { checkTextContent } from './blobs.ts';
import type { CommandContext } from './commands.ts';
import { GrindError, type Diagnostic } from './errors.ts';
import { updatesFolder } from './init-files.ts';
import { assertNoPendingOperation } from './operations.ts';
import { toPosix } from './paths.ts';
import { resolveInitiative } from './resolve.ts';
import { currentTimestamp, isolatedCommit, rejectSymlinks, withStateLock } from './writes.ts';

export const CONTRIBUTION_TYPE = 'Contribution';

export interface ContributeInput {
  title: string;
  body: string | Buffer;
  revision?: string;
  pr?: string;
  message?: string;
  allowBlobs?: boolean;
}

export interface ContributeResult {
  id: string;
  path: string;
  relativePath: string;
  commit: string;
  warnings: Diagnostic[];
}

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug || 'update';
}

function compactTimestamp(iso: string): string {
  return iso.replace(/[-:]/g, '');
}

export async function contributeCommand(
  context: CommandContext,
  identifier: string | undefined,
  input: ContributeInput,
): Promise<ContributeResult> {
  const title = input.title.trim();
  if (!title) throw new GrindError('USAGE', 'contribute requires a nonempty --title');
  const bodyBuffer = Buffer.isBuffer(input.body) ? input.body : Buffer.from(input.body, 'utf8');
  const { warnings } = checkTextContent('contribution body', bodyBuffer, { allowBlobs: input.allowBlobs === true });
  const bodyText = bodyBuffer.toString('utf8').trim();
  if (!bodyText) throw new GrindError('USAGE', 'contribute requires a nonempty body via --body, --body-file, or stdin');
  const { workspace } = context;
  return withStateLock(workspace, async () => {
    const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
    await assertNoPendingOperation(workspace, initiative.id);
    if (initiative.archived) throw new GrindError('UNSUPPORTED_OPERATION', 'Archived initiatives are read-only');
    await rejectSymlinks(workspace.initiativesDir, initiative.dir);
    const updatesDir = updatesFolder(initiative);
    await rejectSymlinks(workspace.initiativesDir, updatesDir);
    await mkdir(updatesDir, { recursive: true });
    const createdAt = currentTimestamp();
    const filename = `${compactTimestamp(createdAt)}-${slugify(title)}-${randomBytes(3).toString('hex')}.md`;
    const file = path.join(updatesDir, filename);
    const grindMeta: Record<string, string> = { created_at: createdAt, title };
    if (input.revision?.trim()) grindMeta['revision'] = input.revision.trim();
    if (input.pr?.trim()) grindMeta['pr'] = input.pr.trim();
    const frontmatter = stringify({ type: CONTRIBUTION_TYPE, grind: grindMeta });
    const heading = bodyText.startsWith('# ') ? '' : `# ${title}\n\n`;
    const content = `---\n${frontmatter}---\n\n${heading}${bodyText}\n`;
    await writeFile(file, content, { flag: 'wx' });
    const commit = await isolatedCommit(workspace.stateGitRoot, file, input.message?.trim() || `${initiative.id}: ${title}`, () => rm(file, { force: true }));
    return {
      id: initiative.id,
      path: file,
      relativePath: toPosix(path.relative(path.dirname(updatesDir), file)),
      commit,
      warnings,
    };
  });
}
