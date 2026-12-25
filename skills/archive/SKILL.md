---
name: archive
description: Wrap up a finished Grind init (initiative) and archive inits whose work is done. Use when work on an init is finished or dropped, or to clear finished inits out of the list. Inits have no status, so there is nothing to close.
---

Follow [Finishing and archiving](../../docs/protocol/lifecycle.md).

## When work finishes

1. Move what must stay true into `memories/<topic>.md` or the repository's own
   documentation. Leave the rest in the log.
2. Log the outcome with `node <plugin-root>/scripts/grind.mjs log <init> '<text>' --json`,
   resolving the plugin root from this SKILL.md. Claim integration only after you
   verify the change on the remote default branch, or on the branch the user chose.
3. If the init has a `next_action` that no longer applies, remove it and use the
   [save workflow](../save/SKILL.md).
4. When this session worked on the init, call `mcp__grind__set-init` with `null` when
   the tool is available.

Do not run `archive` at this point: it refuses an init updated in the last 60 days.
Worktrees are removed by `grind worktree prune`; see
[housekeeping](../housekeeping/SKILL.md).

## Archiving

Run `node <plugin-root>/scripts/grind.mjs archive <init> --json`, adding
`--workspace <directory>` when needed. No confirmation is needed: the command only
moves the init's files and commits, and refuses unless the init is idle for 60 days,
has no unresolved notes or reviews and no checked-out branch, and GitHub shows its work
as finished or it ends with a migrated `Closed as` entry.

`ARCHIVE_BLOCKED` names the reasons. Leave the init in place when its state is unknown;
do not edit its branches, refs or `updated_at`, or write a closure entry, to make the check pass. After
`COMMIT_FAILED`, fix the cause and rerun the same command to finish the move.
