import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { listCommand } from './commands.js';
import { readInitiative } from './artifacts.js';
import { createInspectCache, inspectInitiative } from './inspect.js';
import { readRoadmaps } from './roadmaps.js';
import { readNotes } from './notes.js';
import { hasErrors } from './errors.js';
import { parsePullRequestUrl, repositorySlug, runGh } from './finished.js';
import { git } from './git.js';
import { markdownSection, navigation, requiredLinks } from './context-markdown.js';
import { pendingOperationSummaries } from './operations.js';
const PULL_REQUEST_FIELDS = 'number,url,state,isDraft,headRefOid,baseRefName,reviewDecision,statusCheckRollup,mergedAt,mergeCommit';
export async function githubReader() {
    if ((await runGh(['api', 'user', '--jq', '.login'])).trim() !== 'jcppman')
        throw new Error('Workspace inspection requires the jcppman GitHub identity.');
    return {
        branch: async (slug, branch) => JSON.parse(await runGh(['pr', 'list', '--repo', slug, '--head', branch, '--state', 'all', '--json', PULL_REQUEST_FIELDS])),
        pullRequest: async (slug, number) => [JSON.parse(await runGh(['pr', 'view', String(number), '--repo', slug, '--json', PULL_REQUEST_FIELDS]))],
    };
}
export async function inspectWorkspace(context, options = {}, remoteFactory = githubReader) {
    const listing = await listCommand(context, options);
    const pendingOperations = await pendingOperationSummaries(context.workspace);
    const roadmapCatalog = await readRoadmaps(context.workspace.stateDir);
    const inspectCache = createInspectCache(context.workspace, roadmapCatalog);
    let remote = null, remoteError = null;
    if (options.remote) {
        try {
            remote = await remoteFactory();
        }
        catch (error) {
            remoteError = error.message;
        }
    }
    const cache = new Map();
    const initiatives = [];
    for (const entry of listing.initiatives) {
        try {
            const record = await readInitiative(entry.dir, { workspace: context.workspace, roadmapCatalog });
            const loaded = await inspectInitiative(context.workspace, { id: entry.id, dir: entry.dir, shape: entry.shape, archived: false }, record, inspectCache);
            const linkDiagnostics = [];
            const links = record.index ? navigation(record.index.frontmatter.body, record.index.path) : [];
            if (record.index) {
                try {
                    for (const href of requiredLinks(record.index.frontmatter.body)) {
                        if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href))
                            throw new Error('Required context links must be local.');
                    }
                }
                catch (error) {
                    linkDiagnostics.push({ path: record.index.path, error: error.message });
                }
            }
            const repositories = [];
            for (const repository of loaded.repositories) {
                const head = repository.observed.path ? await git(['rev-parse', '--verify', 'HEAD'], repository.observed.path) : null;
                repositories.push({ ...repository, head: head?.ok ? head.stdout.trim() : null });
            }
            for (const link of links.filter(link => !link.external)) {
                try {
                    const file = await realpath(link.path);
                    const contained = [context.workspace.root, context.workspace.stateDir].some(root => {
                        const relative = path.relative(root, file);
                        return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
                    });
                    if (!contained)
                        throw new Error('Link is outside workspace/state roots; not inspected.');
                    if (link.fragment && file.endsWith('.md'))
                        markdownSection(await readFile(file, 'utf8'), link.fragment);
                }
                catch (error) {
                    linkDiagnostics.push({ path: link.path, error: error.message });
                }
            }
            const pullRequests = [];
            const observe = async (subject, read) => {
                if (!options.remote)
                    return { subject, status: 'not_requested' };
                try {
                    if (!remote)
                        throw new Error(remoteError ?? 'Remote reader unavailable');
                    const { key, load } = await read(remote);
                    if (!cache.has(key))
                        cache.set(key, load());
                    return { subject, status: 'observed', observedAt: new Date().toISOString(), data: await cache.get(key) };
                }
                catch (error) {
                    return { subject, status: 'unavailable', error: error.message };
                }
            };
            for (const { recorded } of loaded.repositories) {
                pullRequests.push(await observe(`${recorded.path}@${recorded.branch}`, async (reader) => {
                    const repository = await repositorySlug(context.workspace, recorded.path);
                    if ('reason' in repository)
                        throw new Error(repository.reason);
                    return { key: `${repository.slug}@${recorded.branch}`, load: () => reader.branch(repository.slug, recorded.branch) };
                }));
            }
            for (const ref of loaded.state?.refs ?? []) {
                const target = parsePullRequestUrl(ref);
                if (target)
                    pullRequests.push(await observe(ref, async (reader) => ({ key: `${target.slug}#${target.number}`, load: () => reader.pullRequest(target.slug, target.number) })));
            }
            const complete = loaded.state !== null && !hasErrors(loaded.diagnostics) && !linkDiagnostics.length;
            initiatives.push({ id: entry.id, shape: entry.shape, state: loaded.state, complete, roadmap: loaded.roadmap, repositories, notes: (await readNotes(entry)).length, pendingOperations: pendingOperations.filter(op => op.target === entry.id), diagnostics: loaded.diagnostics, linkDiagnostics, pullRequests });
        }
        catch (error) {
            initiatives.push({ id: entry.id, complete: false, error: error.message });
        }
    }
    return { schemaVersion: 1, generatedAt: new Date().toISOString(), workspace: context.workspace.root, initiatives, diagnostics: listing.diagnostics, pendingOperations, remoteError, limitations: ['Recorded intent requires judgment.', 'Remote PR state does not prove final integration or acceptance.', 'Navigation checks cover the init index, not recursive document links.', 'No fetch, checkout mutation or record writes are performed.'] };
}
//# sourceMappingURL=workspace-inspect.js.map