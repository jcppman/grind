---
name: save
description: Prepare and persist a resumable Grind init (initiative) checkpoint after meaningful work or on explicit request. Use for initiative records, not automatic commits of application code.
---

Read [checkpoint preparation](../../docs/protocol/checkpoints.md). Inspect current repository state and
validation evidence. Rewrite current state, remove superseded observations and
duplicate history, and retain relevant verification references and open questions.
Reconcile frontmatter, working state, and verification as one checkpoint; identify
which revision each retained result covers. Record branches, not where they are
checked out; for a pull request stack, record its current top branch. Check
relevant external facts when they change, and label unavailable verification. Apply the protocol's evidence retention
rules even when another workflow supplies the checkpoint requirements.
Preserve lifecycle recovery records; leave `grind.updated_at` alone, because save
sets it to the time of the save. Record a concrete candidate
next task, not routine workflow instructions;
update other artifacts only when their corresponding facts changed. Preserve
Reference snapshots and follow the protocol’s [Reference documents](../../docs/protocol/artifacts.md#reference-documents) for
corrections or successors. Keep artifact content paths workspace-relative. Reading context alone earns no checkpoint.

Resolve the plugin root from this SKILL.md and run
`node <plugin-root>/scripts/grind.mjs save [initiative] --message <checkpoint> --json`,
with `--workspace <directory>` if needed (works on both single-file and folder inits).
Report the returned commit or no-op. When a session settles durable architectural
decisions, constraints, or operational findings that outlive the current card, fold
a concise summary into the relevant `memories/<topic>.md` note and keep the init
itself thin and current-state-first.
When another session already owns `ledger.md` or left uncommitted work in the init
folder, use `grind contribute [initiative] --title <title>` instead of editing
`ledger.md` or staging unrelated files. When compacting pending `updates/*.md`
contributions into `ledger.md`, remove only the specific files reconciled.
Newly added or modified binary/media files are blocked by default; pass `--allow-blobs`
only when retention is justified by the protocol.
Do not stage unrelated work, reset an index, push, or retry failed commits blindly.
A failed commit preserves staged changes: inspect and resolve that state before
retrying. A pending lifecycle journal must be resumed with its original close or archive
command before saving. Verify a lock owner has exited before removing its
lock directory.
