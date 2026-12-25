import { isUtf8 } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { marked } from 'marked';
import { resolveLink } from './context-markdown.ts';
import { ARCHIVE_FOLDER } from './discovery.ts';
import { GrindError } from './errors.ts';
import { parseFrontmatter } from './frontmatter.ts';
import { toPosix } from './paths.ts';
import type { Workspace } from './workspace.ts';
import { checkedGit } from './writes.ts';

export interface PathMove {
  from: string;
  to: string;
}

export interface LinkRewrite {
  file: string;
  before: string;
  after: string;
  /** The rewritten Git index version, which omits uncommitted edits; null when the file is untracked. */
  staged: { mode: string; content: string } | null;
}

/**
 * Plans the edits that keep links into `moves` valid in every live document beneath `initiatives/`,
 * without writing anything. Files in `always` are planned even when they need no edit on disk.
 */
export async function planLinkRewrites(workspace: Workspace, moves: PathMove[], always: string[]): Promise<LinkRewrite[]> {
  const rewrites: LinkRewrite[] = [];
  for (const file of await liveDocuments(workspace.initiativesDir, moves)) {
    try {
      const buffer = await readFile(file);
      const before = buffer.toString('utf8');
      const after = rewriteLinks(before, file, moves);
      if (after === before && !always.includes(file)) continue;
      if (!isUtf8(buffer)) throw new Error('File is not valid UTF-8');
      const indexed = await indexedVersion(workspace.stateGitRoot, file);
      const staged = indexed && { mode: indexed.mode, content: indexed.content === before ? after : rewriteLinks(indexed.content, file, moves) };
      rewrites.push({ file, before, after, staged });
    } catch (error) {
      throw new GrindError('ARCHIVE_BLOCKED', `Cannot update links to the archived initiative in ${file}: ${(error as Error).message}`, { path: file });
    }
  }
  return rewrites;
}

async function liveDocuments(initiativesDir: string, moves: PathMove[]): Promise<string[]> {
  const excluded = new Set([path.join(initiativesDir, ARCHIVE_FOLDER), ...moves.map((move) => move.from)]);
  const walk = async (dir: string): Promise<string[]> => {
    const files: string[] = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const item = path.join(dir, entry.name);
      if (excluded.has(item) || entry.name === '.git') continue;
      if (entry.isDirectory()) files.push(...(await walk(item)));
      else if (entry.isFile() && entry.name.endsWith('.md')) files.push(item);
    }
    return files;
  };
  return (await walk(initiativesDir)).sort();
}

/** Points the links of the Markdown document `raw`, located at `source`, to where `moves` puts their targets. */
export function rewriteLinks(raw: string, source: string, moves: PathMove[]): string {
  const { body, error } = parseFrontmatter(raw);
  let hrefs = destinations(body);
  const inbound = [...new Set(hrefs)].flatMap((href) => {
    const next = movedHref(href, source, moves);
    return next === null ? [] : [{ href, ...next }];
  });
  if (inbound.length === 0) return raw;
  if (error !== undefined) throw new Error(error);
  let text = body;
  for (const { href, oldPath, newPath } of inbound) {
    const replacement = newPath + href.slice(oldPath.length);
    const pattern = new RegExp(`${escapable(oldPath)}(?=${escapable(href.slice(oldPath.length))})`, 'g');
    for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
      const candidate = text.slice(0, match.index) + newPath + text.slice(match.index + match[0].length);
      const updated = destinations(candidate);
      // Tokens carry no source offsets, so an occurrence is a link destination only if editing it changes exactly that link.
      if (retargets(hrefs, updated, href, replacement)) {
        text = candidate;
        hrefs = updated;
        pattern.lastIndex = match.index + newPath.length;
      } else {
        pattern.lastIndex = match.index + 1;
      }
    }
    if (hrefs.includes(href)) throw new Error(`Link "${href}" could not be rewritten`);
  }
  return raw.slice(0, raw.length - body.length) + text;
}

function destinations(body: string): string[] {
  const hrefs: string[] = [];
  marked.walkTokens(marked.lexer(body), (token) => {
    if (token.type === 'link' || token.type === 'image' || token.type === 'def') hrefs.push(token.href);
  });
  return hrefs;
}

function retargets(before: string[], after: string[], from: string, to: string): boolean {
  return before.length === after.length
    && before.some((href, index) => href !== after[index])
    && before.every((href, index) => href === after[index] || (href === from && after[index] === to));
}

/** A pattern for `text` in Markdown source, where punctuation may carry a backslash escape. */
function escapable(text: string): string {
  return text.replace(/[!-/:-@[-`{-~]/g, (character) => `\\\\?\\x${character.charCodeAt(0).toString(16)}`);
}

function movedHref(href: string, source: string, moves: PathMove[]): { oldPath: string; newPath: string } | null {
  const oldPath = /^[^?#]*/.exec(href)?.[0] ?? '';
  if (oldPath === '' || oldPath.startsWith('/')) return null;
  let target: string;
  try {
    const link = resolveLink(oldPath, source);
    if (link.external) return null;
    target = link.path;
  } catch {
    // A destination with malformed percent-encoding resolves to no file.
    return null;
  }
  const move = moves.find(({ from }) => target === from || target.startsWith(`${from}${path.sep}`));
  if (move === undefined) return null;
  const relative = toPosix(path.relative(path.dirname(source), move.to + target.slice(move.from.length)));
  return { oldPath, newPath: encodeDestination(relative) + (oldPath.endsWith('/') ? '/' : '') };
}

function encodeDestination(relative: string): string {
  return relative.replace(/[\s%#?&()<>[\]\\|`*]/g, (character) =>
    character.charCodeAt(0) < 0x80 ? `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}` : encodeURIComponent(character));
}

async function indexedVersion(root: string, file: string): Promise<{ mode: string; content: string } | null> {
  const entry = await checkedGit(root, 'ls-files', '-s', '-z', '--', `:(literal)${toPosix(path.relative(root, file))}`);
  const [, mode, object] = /^(\d+) ([0-9a-f]+) 0\t/.exec(entry) ?? [];
  if (mode === undefined || object === undefined) return null;
  return { mode, content: await checkedGit(root, 'cat-file', 'blob', object) };
}

/** Stages only the link edits, leaving other uncommitted changes to the same file unstaged. */
export async function stageLinkRewrite(root: string, { file, staged }: LinkRewrite): Promise<void> {
  if (staged === null) return;
  const temp = path.join(os.tmpdir(), `grind-blob-${process.pid}-${randomBytes(6).toString('hex')}`);
  try {
    await writeFile(temp, staged.content, { flag: 'wx', mode: 0o600 });
    const object = (await checkedGit(root, 'hash-object', '-w', '--no-filters', temp)).trim();
    await checkedGit(root, 'update-index', '--cacheinfo', `${staged.mode},${object},${toPosix(path.relative(root, file))}`);
  } finally {
    await rm(temp, { force: true });
  }
}
