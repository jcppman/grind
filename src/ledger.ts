import { diagnostic, hasErrors, type Diagnostic } from './errors.ts';
import { getString, isRecord, type Frontmatter } from './frontmatter.ts';
import { isContainedRelativePath, normalizeRepositoryPath } from './paths.ts';

/** The `type` values that mark an init: `ledger.md` of a folder init, and a single-file init. */
export const LEDGER_TYPE = 'Initiative Ledger';
export const SINGLE_FILE_INIT_TYPE = 'Init';

export interface RepositoryEntry {
  /** Workspace-relative path of the repository. */
  path: string;
  branch: string;
}

export interface LedgerState {
  repositories: RepositoryEntry[];
  /** Null when no write has stamped the init yet. */
  updated_at: string | null;
  next_action: string | null;
  refs: string[];
  memories: string[];
  result: string | null;
}

export interface LedgerValidation {
  /** Structured state, or null when required Grind fields are malformed. */
  state: LedgerState | null;
  /** True when the record predates frontmatter and needs explicit migration. */
  legacy: boolean;
  diagnostics: Diagnostic[];
}

const TIMESTAMP_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const BRANCH_FORBIDDEN = /[\s\p{Cc}]/u;

export function isTimestampWithOffset(value: string): boolean {
  return TIMESTAMP_WITH_OFFSET.test(value) && !Number.isNaN(Date.parse(value));
}

/** Validates the machine-read fields of an init's `grind` frontmatter; other keys are ignored. */
export function validateLedger(frontmatter: Frontmatter, path: string): LedgerValidation {
  const diagnostics: Diagnostic[] = [];
  const fail = (code: string, message: string): void => {
    diagnostics.push(diagnostic('error', code, message, path));
  };
  if (!frontmatter.hasFrontmatter) {
    diagnostics.push(
      diagnostic('warning', 'LEGACY_RECORD', 'Ledger has no frontmatter; add it before mutating operations', path),
    );
    return { state: null, legacy: true, diagnostics };
  }
  if (frontmatter.error !== undefined || frontmatter.data === null) {
    fail('FRONTMATTER_INVALID', frontmatter.error ?? 'Invalid frontmatter');
    return { state: null, legacy: false, diagnostics };
  }
  const grind = frontmatter.data['grind'];
  if (!isRecord(grind)) {
    fail('MISSING_GRIND_STATE', 'Init frontmatter has no `grind` mapping');
    return { state: null, legacy: false, diagnostics };
  }

  const updatedAt = grind['updated_at'] ?? null;
  if (updatedAt !== null && (typeof updatedAt !== 'string' || !isTimestampWithOffset(updatedAt))) {
    fail('INVALID_TIMESTAMP', '`grind.updated_at` must be an ISO 8601 timestamp with a UTC offset');
  }
  const state: LedgerState = {
    repositories: parseRepositories(grind['repositories'], fail),
    updated_at: updatedAt as string | null,
    next_action: getString(grind, 'next_action'),
    refs: parseOptionalStringList(grind['refs'], 'grind.refs', fail),
    memories: parseOptionalStringList(grind['memories'], 'grind.memories', fail),
    result: getString(grind, 'result'),
  };
  return { state: hasErrors(diagnostics) ? null : state, legacy: false, diagnostics };
}

export function parseOptionalStringList(
  value: unknown,
  label: string,
  fail: (code: string, message: string) => void,
): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    fail('INVALID_LIST', `\`${label}\` must be a list of strings`);
    return [];
  }
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      fail('INVALID_LIST', `\`${label}\` entries must be nonempty strings`);
    } else {
      items.push(item.trim());
    }
  }
  return [...new Set(items)];
}

function parseRepositories(
  value: unknown,
  fail: (code: string, message: string) => void,
): RepositoryEntry[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    fail('INVALID_REPOSITORIES', '`grind.repositories` must be a list of path and branch entries');
    return [];
  }
  const entries: RepositoryEntry[] = [];
  const seen = new Set<string>();
  value.forEach((item, index) => {
    const label = `grind.repositories[${index}]`;
    if (!isRecord(item)) {
      fail('INVALID_REPOSITORY_ENTRY', `${label} must be a mapping`);
      return;
    }
    const repoPath = getString(item, 'path');
    const branch = getString(item, 'branch');
    let valid = true;
    if (repoPath === null || !isContainedRelativePath(repoPath)) {
      fail('INVALID_REPOSITORY_PATH', `${label}.path must be a workspace-relative path without ".." segments`);
      valid = false;
    }
    if (branch === null || BRANCH_FORBIDDEN.test(branch)) {
      fail('INVALID_REPOSITORY_BRANCH', `${label}.branch must be an exact branch name without whitespace or control characters`);
      valid = false;
    }
    if (repoPath !== null) {
      const normalized = normalizeRepositoryPath(repoPath);
      if (seen.has(normalized)) {
        fail('DUPLICATE_REPOSITORY', `${label}.path duplicates an earlier entry`);
        valid = false;
      }
      seen.add(normalized);
    }
    if (valid) {
      entries.push({ path: repoPath as string, branch: branch as string });
    }
  });
  return entries;
}
