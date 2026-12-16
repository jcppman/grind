---
name: close
description: Clear a Grind init off the Desk (`move <init> done|parked`), or formally close/archive a legacy folder init when requested. Use when finishing, pausing, or archiving work.
---

## Lightweight desk clearance (default)

Inits represent active items on the user's Desk, not a rigid delivery oath. When a
slice finishes (for example, PR merged to the default branch) or pauses:

1. Fold any durable decisions, constraints, or findings that outlive the card into
   the relevant `memories/<topic>.md` note (or repository docs) so future sessions
   find them quickly.
2. Run `node <plugin-root>/scripts/grind.mjs move <initiative> done --json` (or
   `parked` if pausing). This updates `grind.lane` and commits the init cleanly
   without enforcing heavy closure ceremony.
3. Keep code-delivery claims truthful: never claim code is integrated into the
   default branch without verifying `origin/main` (or the user's chosen target branch).
4. After clearing an init that this session owned, call `mcp__grind__set-init` with
   `null` when available.

## Formal closure and archival (when explicitly needed)

When formal delivery outcome recording, `--remove-worktrees` cleanup, or 60-day
retention archival is requested, load the [context workflow](../context/SKILL.md) and
follow Closing an initiative in [closing and archiving](../../docs/protocol/lifecycle.md).
Confirm the outcome and result location from the work itself, handle or park review
notes, verify remote-default integration for delivered code, and respect any active
`grind.need_verify` gate.

Resolve the plugin root from this SKILL.md and run
`node <plugin-root>/scripts/grind.mjs close [initiative] --outcome <delivered|abandoned> --result <location-or-summary> --notes <handled|parked> --remove-worktrees --json`,
adding `--workspace <directory>` when needed. Close never commits application code
or switches branches. With `--remove-worktrees` it removes only clean, pushed,
unused worktrees under `.worktrees` and never deletes branches or the canonical
checkout. Report removed and skipped worktrees with skip reasons.

For retention archival, run
`node <plugin-root>/scripts/grind.mjs archive [initiative] --json` (allowed after
60 days with no unresolved notes, pending operation, or checked-out branch).
