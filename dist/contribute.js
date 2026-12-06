import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stringify } from 'yaml';
import { checkTextContent } from './blobs.js';
import { GrindError } from './errors.js';
import { git } from './git.js';
import { assertNoPendingOperation } from './operations.js';
import { toPosix } from './paths.js';
import { resolveInitiative } from './resolve.js';
import { checkedGit, currentTimestamp, rejectSymlinks, withStateLock } from './writes.js';
export const CONTRIBUTION_TYPE = 'Contribution';
export const UPDATES_FOLDER = 'updates';
function slugify(title) {
    const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48)
        .replace(/-+$/g, '');
    return slug || 'update';
}
function compactTimestamp(iso) {
    return iso.replace(/[-:]/g, '');
}
async function runIsolatedCommit(root, pathspec, message) {
    const tempIndex = path.join(os.tmpdir(), `grind-contribute-${process.pid}-${randomBytes(6).toString('hex')}.index`);
    const env = { ...process.env, GIT_INDEX_FILE: tempIndex };
    try {
        const head = await git(['rev-parse', '--verify', 'HEAD'], root);
        if (head.ok) {
            const readTree = await git(['read-tree', 'HEAD'], root, env);
            if (!readTree.ok)
                throw new GrindError('GIT_ERROR', readTree.stderr.trim() || 'git read-tree failed');
        }
        const added = await git(['add', '--', pathspec], root, env);
        if (!added.ok)
            throw new GrindError('GIT_ERROR', added.stderr.trim() || 'git add failed');
        const committed = await git(['commit', '-m', message], root, env);
        if (!committed.ok)
            return { ok: false, stderr: committed.stderr, commit: null };
        const syncIndex = await git(['add', '--', pathspec], root);
        if (!syncIndex.ok)
            throw new GrindError('GIT_ERROR', syncIndex.stderr.trim() || 'git add (index sync) failed');
        return { ok: true, stderr: '', commit: (await checkedGit(root, 'rev-parse', 'HEAD')).trim() };
    }
    finally {
        await rm(tempIndex, { force: true });
    }
}
export async function contributeCommand(context, identifier, input) {
    const title = input.title.trim();
    if (!title)
        throw new GrindError('USAGE', 'contribute requires a nonempty --title');
    const bodyBuffer = Buffer.isBuffer(input.body) ? input.body : Buffer.from(input.body, 'utf8');
    const { warnings } = checkTextContent('contribution body', bodyBuffer, { allowBlobs: input.allowBlobs === true });
    const bodyText = bodyBuffer.toString('utf8').trim();
    if (!bodyText)
        throw new GrindError('USAGE', 'contribute requires a nonempty body via --body, --body-file, or stdin');
    const { workspace } = context;
    return withStateLock(workspace, async () => {
        const { initiative } = await resolveInitiative({ ...context, ...(identifier === undefined ? {} : { identifier }) });
        await assertNoPendingOperation(workspace, initiative.id);
        if (initiative.archived)
            throw new GrindError('UNSUPPORTED_OPERATION', 'Archived initiatives are read-only');
        await rejectSymlinks(workspace.initiativesDir, initiative.dir);
        const updatesDir = path.join(initiative.dir, UPDATES_FOLDER);
        await rejectSymlinks(initiative.dir, updatesDir);
        await mkdir(updatesDir, { recursive: true });
        const createdAt = currentTimestamp();
        const filename = `${compactTimestamp(createdAt)}-${slugify(title)}-${randomBytes(3).toString('hex')}.md`;
        const file = path.join(updatesDir, filename);
        const grindMeta = { created_at: createdAt, title };
        if (input.revision?.trim())
            grindMeta['revision'] = input.revision.trim();
        if (input.pr?.trim())
            grindMeta['pr'] = input.pr.trim();
        const frontmatter = stringify({ type: CONTRIBUTION_TYPE, grind: grindMeta });
        const heading = bodyText.startsWith('# ') ? '' : `# ${title}\n\n`;
        const content = `---\n${frontmatter}---\n\n${heading}${bodyText}\n`;
        await writeFile(file, content, { flag: 'wx' });
        const root = workspace.stateGitRoot;
        const relativeToRoot = toPosix(path.relative(root, file));
        const pathspec = `:(literal)${relativeToRoot}`;
        const commitMessage = input.message?.trim() || `${initiative.id}: ${title}`;
        const result = await runIsolatedCommit(root, pathspec, commitMessage);
        if (!result.ok || result.commit === null) {
            await rm(file, { force: true });
            throw new GrindError('COMMIT_FAILED', 'Contribution commit failed. No index changes were made and the temporary contribution file was removed; resolve the failure and retry.', { stderr: result.stderr });
        }
        return {
            id: initiative.id,
            path: file,
            relativePath: toPosix(path.relative(initiative.dir, file)),
            commit: result.commit,
            warnings,
        };
    });
}
//# sourceMappingURL=contribute.js.map