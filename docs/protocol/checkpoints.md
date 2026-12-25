# Checkpoints

### Choosing what to preserve

Preserve decisions with brief rationale, essential contracts and acceptance
conditions, and consequential unresolved questions. Small decisions belong in the
ledger until a coherent contract needs its own specification. Move that content
to its authoritative home and link from the ledger instead of keeping both copies.
Routine implementation detail stays in code and commits; link to existing repository
documentation for enduring contracts rather than duplicating it.

Form a working plan from current code when execution begins. Persist sequencing
only when it carries knowledge needed across sessions, such as migration order,
rollout constraints, or dependencies between repositories. Document length or task
size alone does not justify an additional artifact.

### Verification records and external workflows

Keep a concise verification summary in the ledger: the tested commit or artifact,
checks performed, results, and material limitations. Link stable CI runs or other
evidence when useful. Retain raw logs, screenshots, or binaries only when they carry
information needed for a future decision that is costly to reproduce; record why
and identify the revision and environment they describe. `grind log`, `grind save`
and `grind contribute` block newly introduced or modified binary/media files by default
(pass `--allow-blobs` only when retention is justified) and warn on text files over
256 KiB. Deletions, unchanged historical blobs, and archive moves remain permitted. A temporary output path
is not a durable reference. Routine successful command output does not need copying
into the state repository.

After changes, distinguish current verification from results on older revisions.
Replace obsolete claims; retain older evidence only when still useful, explicitly
scoped to its revision. Do not imply that an old full-suite run covers a newer head
because a targeted check passed. State what remains unverified.

External plans, goal oracles, and review loops follow these preservation rules for
initiative artifacts. Their completion checks must not require copied evidence
bundles or extra specification content. Product checks establish delivery; a
checkpoint gate checks that the relevant records are committed and reference the
verified revision. Matching a revision in prose proves neither the summary's
accuracy nor product completion; the save workflow reconciles its meaning.

Run-specific commands and authorization boundaries belong in the execution plan.
Before deleting it, preserve only decisions, still-applicable user constraints,
and unfinished work needed for resumption in the ledger or their authoritative
home. Specifications retain product contracts, not goal instructions or dated
execution status. Remove temporary-helper references and misplaced execution text
when reconciling a completed run.

### The log

`grind log '<text>'` appends one dated entry to the init's file and commits it. The
entry carries the repository, branch and commit it was written at, so do not repeat
them. Without an init argument it goes to the init owning the current folder or
branch; see [Creating an initiative](create.md#for-work-on-a-branch) for a branch that
has none.

An entry says what happened, what was found or decided and why, and what remains.
There is no template. Entries are never rewritten: when something turns out to be
wrong, log the correction. Pass `-` to read a longer entry from standard input.

Because entries are dated, they need no reconciling to stay true. Anything that must
*stay* true belongs somewhere that is kept true: a `memories/` note, a specification,
or the repository's own documentation. Work someone else should pick up belongs in
the tracker.

### Working state

The rest of the body is free. Many inits need nothing but the log. When an init does
carry a description of the current state above its log, that part is not dated, so
rewrite it to what is true now, and commit with `grind save`. Keep it focused on
resumption, and remove superseded observations, repeated completion details, and
obsolete validation results. Preserve historical rationale only when it still affects
future decisions; Git retains earlier versions.

Use consistent terms for the same component or state. Distinguish implemented
behavior, verified behavior, and proposed work. State what each check established
and what remains unverified; a passing check supports only the behavior it covers.
Preserve conditions, exceptions, and uncertainty when shortening the checkpoint.
For example: "At commit `abc123`, expired sessions return HTTP 401. The regression
test passes. Production behavior is unverified. Next: review the retry behavior."

Do not record pull request, review or CI state as current fact in the working state;
GitHub owns it, and `gh` reads it. In a log entry it is a dated observation. Context
loading does not require network access.

Do not record where a branch is checked out. Git owns the location, and `grind worktree` reports it. The user
can move work between checkouts with `grind switch`, which does not edit the ledger,
so a recorded location becomes wrong without notice.

When a review is interrupted, retain a compact handoff: reviewed head/base,
unresolved findings with links, and next action. Record the outcome when it ends.
Polling history and scheduler state stay with the review workflow.

Keep small decisions with brief rationale and essential acceptance conditions in
the init while they have no separate authoritative home. Retain them when
rewriting working state, or move them into a warranted specification. Link to rules
already owned by a specification, plan, protocol, or repository document instead
of maintaining another copy. Record the next concrete task or unresolved decision in `next_action`, not routine workflow such as
asking the user what to do. It is a candidate task, not execution authorization.
Preserve unknown metadata when trimming prose. Log and save set `grind.updated_at`; do
not write it by hand.

The init exists because conversation context is temporary and
vendor-specific. A conversation summary may help one conversation continue,
but it is internal: it may omit operational details, remains tied to that
session, and cannot hand work to a different agent or a future one. The init
is inspectable, editable, portable, and versioned.

The init is also the handoff. Because the protocol is the same for every
session, context is loaded with `/grind:context`, which can resolve an init from its
folder or a checkout of one of its branches. Accompany it with the current
request; use `/grind:start` to prepare the initiative and choose what to do next. No per-session handoff
document is written.

## During-work update policy

Log an entry when something happens that a later session would need, including:

- a planned phase or substantial task is completed
- a significant technical decision is made
- investigation reveals a fact that changes or constrains the work
- repository reality contradicts the plan or specification
- a blocker, dependency, or important open question appears or is resolved
- branch, test, migration, deployment, or rollout state changes materially

Do not log routine commands, minor edits, or every conversational turn.

Update the relevant plan when execution strategy changes. Update its specification when the
agreed behaviour or technical solution changes. Update `intent.md` only when
purpose or scope changes. Apply Choosing what to preserve before creating another
artifact; agreement or a working sequence alone does not require a document. Keep
technical decisions and execution detail out of `intent.md`. Reference snapshots
remain unchanged; follow [Reference documents](artifacts.md#reference-documents) for corrections or successors.

## Concurrent contributions

When several workers or reviewers contribute to the same initiative at once, keep one
checkpoint owner responsible for editing its working state and running `grind save`. Appending with
`grind log` is safe for anyone. Other workers record longer durable findings with `grind contribute [initiative] --title <title>
[--body <text> | --body-file <path>] [--revision <sha>] [--pr <url>]`. Each
contribution writes a standalone `type: Contribution` file under `updates/` and commits
only that file, without touching `ledger.md` or pre-existing staged changes.
For a single-file init `<name>.md`, the folder is `<name>.updates/` beside the file.

`grind context` includes pending contributions under `updates/` separately from
`ledger.md`. When the checkpoint owner reconciles them into `ledger.md`, remove only
the specific `updates/*.md` files actually incorporated so any late arrival survives.
Uncompacted contributions remaining during `grind save` are normal.

## Session-end protocol

Before yielding control after meaningful work:

1. Inspect repository and Git state again.
2. Run proportionate validation or record what remains unverified.
3. Log what was done, decided and found, and what remains.
4. If the init carries working state or a `next_action`, update them to what is true
   now and run `grind save`.
5. Put durable decisions in their authoritative documents, and correct affected plans,
   specifications, or `intent.md` if their corresponding truths changed.
6. Ensure a fresh agent with no conversation history can resume from the files alone.

No entry is needed when the session produced nothing useful to preserve.
