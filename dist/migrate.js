import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { isMap, isScalar, isSeq, parse, parseDocument } from 'yaml';
import { listInitiatives } from './discovery.js';
import { isRecord, splitFrontmatter } from './frontmatter.js';
import { ledgerFile } from './init-files.js';
import { appendEntry, closureEntry } from './log.js';
import { atomicWriteFile } from './operations.js';
import { withStateLock } from './writes.js';
const DEAD_FIELDS = new Set(['status', 'lane', 'phase', 'current_task', 'resume', 'closed', 'need_verify', 'verified']);
const DEAD_REPOSITORY_FIELDS = new Set(['pull_request']);
/** Strips the fields the current schema no longer has from every init and logs the closures among them, leaving all other bytes alone. Writes no commit. */
export async function migrateSchemaCommand(workspace, options) {
    const migrate = async () => {
        const result = { dryRun: options.dryRun, migrated: [], unchanged: 0, failed: [] };
        for (const entry of (await listInitiatives(workspace.initiativesDir)).entries) {
            const file = ledgerFile(entry);
            try {
                const { text, removed, closure } = migrateRecord(await readFile(file, 'utf8'));
                if (removed.length === 0) {
                    result.unchanged += 1;
                    continue;
                }
                if (!options.dryRun)
                    await atomicWriteFile(file, text);
                result.migrated.push({ id: entry.id, file, removed, closure });
            }
            catch (error) {
                result.failed.push({ id: entry.id, file, error: error.message });
            }
        }
        return result;
    };
    return options.dryRun ? migrate() : withStateLock(workspace, migrate);
}
function migrateRecord(raw) {
    const { text, removed } = stripDeadFields(raw);
    const closure = recordedClosure(parse(splitFrontmatter(raw).yaml));
    return { text: closure === null ? text : appendEntry(text, closure), removed, closure: closure?.trim() ?? null };
}
function recordedClosure(data) {
    const closed = isRecord(data) && isRecord(data['grind']) ? data['grind']['closed'] ?? null : null;
    if (closed === null)
        return null;
    const { date, outcome } = isRecord(closed) ? closed : {};
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof outcome !== 'string' || !/^\w+$/.test(outcome)) {
        throw new Error('`grind.closed` has no usable date and outcome; edit this file by hand');
    }
    return closureEntry(date, outcome);
}
export function stripDeadFields(raw) {
    const { open, yaml: original, rest } = splitFrontmatter(raw);
    const removed = [];
    let yaml = original;
    for (let next = findDeadField(yaml); next !== null; next = findDeadField(yaml)) {
        removed.push(next.name);
        yaml = removePair(yaml, next.map, next.pair);
    }
    if (!isDeepStrictEqual(parse(yaml), withoutDeadFields(parse(original)))) {
        throw new Error('Removing the fields would change other frontmatter; edit this file by hand');
    }
    return { text: `${open}${yaml}${rest}`, removed };
}
function withoutDeadFields(data) {
    if (!isRecord(data) || !isRecord(data['grind']))
        return data;
    const grind = Object.fromEntries(Object.entries(data['grind']).filter(([key]) => !DEAD_FIELDS.has(key)));
    if (Array.isArray(grind['repositories'])) {
        grind['repositories'] = grind['repositories'].map((item) => isRecord(item) ? Object.fromEntries(Object.entries(item).filter(([key]) => !DEAD_REPOSITORY_FIELDS.has(key))) : item);
    }
    return { ...data, grind };
}
function findDeadField(yaml) {
    const document = parseDocument(yaml);
    if (document.errors.length > 0)
        throw new Error(`Invalid YAML frontmatter: ${document.errors[0]?.message}`);
    const grind = document.get('grind');
    if (!isMap(grind))
        return null;
    const inMap = (map, dead, prefix) => {
        const pair = map.items.find((item) => isScalar(item.key) && dead.has(String(item.key.value)));
        return pair === undefined ? null : { name: `${prefix}.${String(pair.key.value)}`, map, pair };
    };
    const own = inMap(grind, DEAD_FIELDS, 'grind');
    if (own !== null)
        return own;
    const repositories = grind.get('repositories');
    for (const [index, item] of (isSeq(repositories) ? repositories.items : []).entries()) {
        const found = isMap(item) ? inMap(item, DEAD_REPOSITORY_FIELDS, `grind.repositories[${index}]`) : null;
        if (found !== null)
            return found;
    }
    return null;
}
function removePair(yaml, map, pair) {
    const [from, to] = pairRange(yaml, pair);
    const index = map.items.indexOf(pair);
    const following = map.items[index + 1];
    const previous = map.items[index - 1];
    const lineStart = yaml.lastIndexOf('\n', from - 1) + 1;
    if (map.flow || yaml.slice(lineStart, from).trim() !== '') {
        if (following)
            return yaml.slice(0, from) + yaml.slice(pairRange(yaml, following)[0]);
        return yaml.slice(0, previous ? pairRange(yaml, previous)[1] : from) + yaml.slice(to);
    }
    if (yaml[to - 1] === '\n')
        return yaml.slice(0, lineStart) + yaml.slice(to);
    const lineEnd = yaml.indexOf('\n', to);
    return yaml.slice(0, lineStart) + (lineEnd === -1 ? '' : yaml.slice(lineEnd + 1));
}
function pairRange(yaml, pair) {
    const key = pair.key.range;
    const value = pair.value?.range;
    return [key[0], value ? value[1] : yaml.indexOf(':', key[1]) + 1];
}
//# sourceMappingURL=migrate.js.map