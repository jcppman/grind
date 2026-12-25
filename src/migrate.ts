import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { isMap, isScalar, isSeq, parse, parseDocument, type Pair, type YAMLMap } from 'yaml';
import { listInitiatives } from './discovery.ts';
import { isRecord, splitFrontmatter } from './frontmatter.ts';
import { ledgerFile } from './init-files.ts';
import { appendEntry, closureEntry } from './log.ts';
import { atomicWriteFile } from './operations.ts';
import type { Workspace } from './workspace.ts';
import { withStateLock } from './writes.ts';

const DEAD_FIELDS = new Set(['status', 'lane', 'phase', 'current_task', 'resume', 'closed', 'need_verify', 'verified']);
const DEAD_REPOSITORY_FIELDS = new Set(['pull_request']);

export interface MigratedInit {
  id: string;
  file: string;
  removed: string[];
  /** The log entry that now records the init's explicit closure. */
  closure: string | null;
}

export interface MigrationResult {
  dryRun: boolean;
  migrated: MigratedInit[];
  unchanged: number;
  /** Inits left untouched because their frontmatter could not be edited without other changes. */
  failed: Array<{ id: string; file: string; error: string }>;
}

/** Strips the fields the current schema no longer has from every init and logs the closures among them, leaving all other bytes alone. Writes no commit. */
export async function migrateSchemaCommand(workspace: Workspace, options: { dryRun: boolean }): Promise<MigrationResult> {
  const migrate = async (): Promise<MigrationResult> => {
    const result: MigrationResult = { dryRun: options.dryRun, migrated: [], unchanged: 0, failed: [] };
    for (const entry of (await listInitiatives(workspace.initiativesDir)).entries) {
      const file = ledgerFile(entry);
      try {
        const { text, removed, closure } = migrateRecord(await readFile(file, 'utf8'));
        if (removed.length === 0) {
          result.unchanged += 1;
          continue;
        }
        if (!options.dryRun) await atomicWriteFile(file, text);
        result.migrated.push({ id: entry.id, file, removed, closure });
      } catch (error) {
        result.failed.push({ id: entry.id, file, error: (error as Error).message });
      }
    }
    return result;
  };
  return options.dryRun ? migrate() : withStateLock(workspace, migrate);
}

function migrateRecord(raw: string): { text: string; removed: string[]; closure: string | null } {
  const { text, removed } = stripDeadFields(raw);
  const closure = recordedClosure(parse(splitFrontmatter(raw).yaml));
  return { text: closure === null ? text : appendEntry(text, closure), removed, closure: closure?.trim() ?? null };
}

function recordedClosure(data: unknown): string | null {
  const closed = isRecord(data) && isRecord(data['grind']) ? data['grind']['closed'] ?? null : null;
  if (closed === null) return null;
  const { date, outcome } = isRecord(closed) ? closed : {};
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof outcome !== 'string' || !/^\w+$/.test(outcome)) {
    throw new Error('`grind.closed` has no usable date and outcome; edit this file by hand');
  }
  return closureEntry(date, outcome);
}

export function stripDeadFields(raw: string): { text: string; removed: string[] } {
  const { open, yaml: original, rest } = splitFrontmatter(raw);
  const removed: string[] = [];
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

function withoutDeadFields(data: unknown): unknown {
  if (!isRecord(data) || !isRecord(data['grind'])) return data;
  const grind = Object.fromEntries(Object.entries(data['grind']).filter(([key]) => !DEAD_FIELDS.has(key)));
  if (Array.isArray(grind['repositories'])) {
    grind['repositories'] = grind['repositories'].map((item: unknown) =>
      isRecord(item) ? Object.fromEntries(Object.entries(item).filter(([key]) => !DEAD_REPOSITORY_FIELDS.has(key))) : item);
  }
  return { ...data, grind };
}

function findDeadField(yaml: string): { name: string; map: YAMLMap; pair: Pair } | null {
  const document = parseDocument(yaml);
  if (document.errors.length > 0) throw new Error(`Invalid YAML frontmatter: ${document.errors[0]?.message}`);
  const grind = document.get('grind');
  if (!isMap(grind)) return null;
  const inMap = (map: YAMLMap, dead: ReadonlySet<string>, prefix: string) => {
    const pair = map.items.find((item) => isScalar(item.key) && dead.has(String(item.key.value)));
    return pair === undefined ? null : { name: `${prefix}.${String((pair.key as { value: unknown }).value)}`, map, pair };
  };
  const own = inMap(grind, DEAD_FIELDS, 'grind');
  if (own !== null) return own;
  const repositories = grind.get('repositories');
  for (const [index, item] of (isSeq(repositories) ? repositories.items : []).entries()) {
    const found = isMap(item) ? inMap(item, DEAD_REPOSITORY_FIELDS, `grind.repositories[${index}]`) : null;
    if (found !== null) return found;
  }
  return null;
}

function removePair(yaml: string, map: YAMLMap, pair: Pair): string {
  const [from, to] = pairRange(yaml, pair);
  const index = map.items.indexOf(pair);
  const following = map.items[index + 1];
  const previous = map.items[index - 1];
  const lineStart = yaml.lastIndexOf('\n', from - 1) + 1;
  if (map.flow || yaml.slice(lineStart, from).trim() !== '') {
    if (following) return yaml.slice(0, from) + yaml.slice(pairRange(yaml, following)[0]);
    return yaml.slice(0, previous ? pairRange(yaml, previous)[1] : from) + yaml.slice(to);
  }
  if (yaml[to - 1] === '\n') return yaml.slice(0, lineStart) + yaml.slice(to);
  const lineEnd = yaml.indexOf('\n', to);
  return yaml.slice(0, lineStart) + (lineEnd === -1 ? '' : yaml.slice(lineEnd + 1));
}

function pairRange(yaml: string, pair: Pair): [number, number] {
  const key = (pair.key as { range: [number, number, number] }).range;
  const value = (pair.value as { range?: [number, number, number] } | null)?.range;
  return [key[0], value ? value[1] : yaml.indexOf(':', key[1]) + 1];
}
