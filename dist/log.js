import { lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';
import { readInitiative } from './artifacts.js';
import { checkChangedBlobs, checkTextContent } from './blobs.js';
import { repositoryCheckout } from './checkouts.js';
import { ARCHIVE_FOLDER, isInitiativeRoot } from './discovery.js';
import { GrindError } from './errors.js';
import { stampUpdatedAt } from './frontmatter.js';
import { git } from './git.js';
import { ledgerFile, ownedPaths } from './init-files.js';
import { SINGLE_FILE_INIT_TYPE } from './ledger.js';
import { assertNoPendingOperation, atomicWriteFile } from './operations.js';
import { toPosix } from './paths.js';
import { branchOwners, resolveFromFolder, resolveIdentifierOrFragment } from './resolve.js';
import { currentTimestamp, isolatedCommit, rejectSymlinks, withStateLock } from './writes.js';
export const SCRATCH_SCOPE = 'scratch';
const TRAILING_ENTRY = /(?:^|\n)- \d{4}-\d{2}-\d{2} \d{2}:\d{2}Z [^\n]*(?:\n {2}[^\n]*|\n)*$/;
/**
 * Appends a dated entry to an init's log and commits it. Without an identifier, or with `.`,
 * the init is the one owning the current folder or branch; a branch without one gets a card.
 */
export async function logCommand(context, identifier, text, options = {}) {
    const body = text.trim();
    if (body === '')
        throw new GrindError('USAGE', 'log requires nonempty text');
    const { warnings } = checkTextContent('log entry', Buffer.from(body, 'utf8'), { allowBlobs: options.allowBlobs === true });
    const { workspace } = context;
    const checkout = await repositoryCheckout(workspace, context.cwd).catch(() => null);
    return withStateLock(workspace, async () => {
        const now = currentTimestamp();
        const entry = formatEntry(body, now, await stamp(checkout));
        const owner = await loggedInit(context, identifier === '.' ? undefined : identifier, checkout);
        if (owner === null) {
            const card = await newCard(workspace, checkout, entry, now);
            return { ...card, entry, created: true, warnings };
        }
        if (owner.archived)
            throw new GrindError('UNSUPPORTED_OPERATION', 'Archived initiatives are read-only');
        await assertNoPendingOperation(workspace, owner.id);
        const file = ledgerFile(owner);
        await rejectSymlinks(workspace.initiativesDir, file);
        const record = await readInitiative(owner.dir);
        if (!record.ledgerState?.state)
            throw new GrindError('ARTIFACT_INVALID', `Repair the ledger of ${owner.id} first`, { diagnostics: record.ledgerState?.diagnostics ?? record.diagnostics });
        const raw = await readFile(file, 'utf8');
        await atomicWriteFile(file, appendEntry(stampUpdatedAt(raw, now), entry));
        const undo = () => atomicWriteFile(file, raw);
        const blobs = await checkChangedBlobs(workspace.stateGitRoot, [file], { allowBlobs: options.allowBlobs === true }).catch(async (error) => {
            await undo();
            throw error;
        });
        const commit = await isolatedCommit(workspace.stateGitRoot, file, `Log ${owner.id}`, undo);
        return { id: owner.id, file, entry, created: false, commit, warnings: [...warnings, ...blobs.warnings] };
    });
}
async function loggedInit(context, identifier, checkout) {
    if (identifier !== undefined)
        return resolveIdentifierOrFragment(context.workspace, identifier);
    const enclosing = await resolveFromFolder(context.workspace, context.cwd);
    if (enclosing !== null)
        return enclosing;
    if (checkout === null || checkout.branch === null) {
        throw new GrindError('INITIATIVE_UNRESOLVED', checkout === null
            ? `${context.cwd} is not in a repository inside workspace ${context.workspace.root}; name the init to log to`
            : `Checkout ${checkout.root} has a detached HEAD; name the init to log to`, { cwd: context.cwd });
    }
    const owners = await branchOwners(context.workspace, checkout.repositoryPath, checkout.branch);
    if (owners.length > 1) {
        throw new GrindError('INITIATIVE_AMBIGUOUS', `Branch ${checkout.branch} of ${checkout.repositoryPath} is tracked by several initiatives: ${owners.map((owner) => owner.id).join(', ')}; name the one to log to`, {
            candidates: owners.map((owner) => owner.id),
        });
    }
    return owners[0] ?? null;
}
async function stamp(checkout) {
    if (checkout === null)
        return '';
    const head = await git(['rev-parse', '--short', '--verify', 'HEAD'], checkout.root);
    return `(${checkout.repositoryPath}@${checkout.branch ?? 'detached'}${head.ok ? ` ${head.stdout.trim()}` : ''}) `;
}
/** Continuation lines are indented so that a multi-line entry stays one list item. */
function formatEntry(body, now, source) {
    const lines = body.split(/\r?\n/).map((line, index) => (index === 0 || line === '' ? line : `  ${line}`));
    return `- ${now.slice(0, 10)} ${now.slice(11, 16)}Z ${source}${lines.join('\n')}\n`;
}
const CLOSURE = /(?:^|\n)- \d{4}-\d{2}-\d{2} Closed as \w+\.\s*$/;
/** The record of an explicit closure from the schema that had one; `grind log` cannot produce it. */
export function closureEntry(date, outcome) {
    return `- ${date} Closed as ${outcome}.\n`;
}
/** Whether the init ends with a closure entry; anything written after it means work resumed. */
export function endsClosed(raw) {
    return CLOSURE.test(raw);
}
export function appendEntry(raw, entry) {
    const ending = raw.endsWith('\n') ? raw : `${raw}\n`;
    return `${ending}${TRAILING_ENTRY.test(ending) || ending.endsWith('\n\n') ? '' : '\n'}${entry}`;
}
async function newCard(workspace, checkout, entry, now) {
    const id = await freeCardId(workspace, checkout);
    const file = path.join(workspace.initiativesDir, ...`${id}.md`.split('/'));
    await rejectSymlinks(workspace.initiativesDir, file);
    await mkdir(path.dirname(file), { recursive: true });
    const frontmatter = stringify({
        type: SINGLE_FILE_INIT_TYPE,
        grind: { root: true, repositories: [{ path: checkout.repositoryPath, branch: checkout.branch }], updated_at: now },
    });
    await writeFile(file, `---\n${frontmatter}---\n\n${entry}`, { flag: 'wx' });
    return { id, file, commit: await isolatedCommit(workspace.stateGitRoot, file, `Log ${id}`, () => rm(file, { force: true })) };
}
/** Dots are replaced because `<name>.notes.md` belongs to the card `<name>`. */
async function freeCardId(workspace, checkout) {
    const slug = (value) => value.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'log';
    const name = slug(checkout.branch);
    const qualified = `${name}-${slug(toPosix(checkout.repositoryPath))}`;
    for (let attempt = 0;; attempt += 1) {
        const candidate = attempt === 0 ? name : attempt === 1 ? qualified : `${qualified}-${attempt}`;
        const id = `${SCRATCH_SCOPE}/${candidate}`;
        if (!(await taken(workspace, id)) && !(await taken(workspace, `${ARCHIVE_FOLDER}/${id}`)))
            return id;
    }
}
async function taken(workspace, id) {
    const base = path.join(workspace.initiativesDir, ...id.split('/'));
    for (const file of ownedPaths({ dir: `${base}.md`, shape: 'file' })) {
        if (await lstat(file).catch(() => null))
            return true;
    }
    return isInitiativeRoot(base);
}
//# sourceMappingURL=log.js.map