---
name: save
description: Record progress on a Grind init (initiative) by appending to its log, and commit edits to its files. Use after meaningful work or on explicit request. For initiative records, not automatic commits of application code.
---

Read [checkpoints](../../docs/protocol/checkpoints.md). Resolve the plugin root from
this SKILL.md and add `--workspace <directory>` when needed. Reading context alone earns
no entry.

## Log what happened

Run `node <plugin-root>/scripts/grind.mjs log [<init>|.] '<text>' --json` in the checkout
where the work happened, or with `-` to read the text from standard input. It appends a
dated entry stamped with the branch and commit, and commits it. This is the usual way
to record progress and needs no save.

Say what was done, found or decided and why, and what remains unverified or undone.
Do not rewrite earlier entries; log a correction. `INITIATIVE_AMBIGUOUS` means several
inits record this branch: name the one you mean.

## Save edits

When you edit an init's files, commit them with
`node <plugin-root>/scripts/grind.mjs save [initiative] --message <checkpoint> --json`.
It works on both single-file and folder inits, and reports a commit or a no-op.

- Update `next_action` and any undated working state to what is true now. Do not record
  pull request or CI state there, nor where a branch is checked out. For a pull request
  stack, record its current top branch.
- Leave `grind.updated_at` alone; log and save set it.
- Update other artifacts only when their facts changed. Preserve Reference snapshots and
  follow [Reference documents](../../docs/protocol/artifacts.md#reference-documents) for
  corrections. Keep artifact paths workspace-relative.

Fold durable decisions, constraints and operational findings into the relevant
`memories/<topic>.md` note rather than keeping them only in the log.

When another session is editing the init's files, use `log` or
`grind contribute [initiative] --title <title>` instead of editing them. When
incorporating pending `updates/*.md` contributions, remove only the files reconciled.

Newly added or modified binary/media files are blocked by default; pass `--allow-blobs`
only when retention is justified by the protocol. Do not stage unrelated work, reset an
index, push, or retry failed commits blindly. A failed `save` preserves staged changes:
inspect and resolve that state before retrying. A pending archive must be resumed with
its original command before saving. Verify a lock owner has exited before removing its
lock directory.
