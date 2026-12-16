# Grind

Grind is a vendor-neutral plugin and CLI for resumable development initiatives.
It separates shared workflow instructions, private initiative state, and application
repositories. Repository contents and Git state remain the final authority.

Call an initiative an **init** for short: “create an init for xxx,” “start this
init,” or “save this init.” Both names select the same workflows. For an explicit
command, use `/grind:create xxx`.

Read [the operating protocol](docs/protocol.md) for the workflow. Grind will ship
shared context, triage, coordinate, create, start, save, close, and housekeeping
skills with Codex and Claude Code plugin manifests. The CLI will own deterministic filesystem and Git mechanics.

Initiative artifacts belong in the workspace's configured private state repository,
not in this implementation repository. Find `grind-workspace.json` by walking
upward to the nearest enclosing workspace boundary.

## Status

Grind provides per-init worktrees, foreground switching of the canonical checkout,
review notes kept with each init, closure, retention archival, and scoped
checkpoint saves. The matching
compiled CLI and shared skills run in Codex and Claude Code from the same
relocatable package.

See [installation and recovery](docs/installation.md) for packaging, workspace
setup and terminal use.

`grind context [initiative]` assembles read-only context in one call. Automatic
SessionStart loading is deprecated; use `/grind:context` or `/grind:start` explicitly.

Say "let's work on init X" or run `/grind:start X`: the agent loads the init's
context and finds the init's working checkout. It normally uses a worktree at
`.worktrees/<repository>/<init>`; if the branch is already in your canonical checkout,
the agent follows your existing authorization and checks for unrelated edits before
working there. From an initiative folder or a checkout of one of its
branches, Grind resolves the init automatically; elsewhere, invoke `/grind:context`
or `/grind:start` without an argument to choose one.

To take over an agent's work yourself, run `grind switch <init>` in the canonical
checkout. It moves your current work to its init's worktree and brings the target
branch to the foreground, keeping staged, unstaged, and untracked changes. Inside a
repository, `grind status` names the init owning the current branch and where the
repository's other inits live. Review notes from `grind note add` go to the init
owning the file's branch and are committed with it. Batch reviews of Claude replies
stay private to this machine; see [batch reviews](docs/reviews.md).

Worktrees accumulate under `.worktrees`. `grind close ... --remove-worktrees` removes
the closed init's linked worktrees after the close, and `grind worktree prune
[--dry-run] [--idle-days N]` removes finished worktrees that no open init owns
(merged into the default branch, upstream deleted, or idle for N days, default 14).
Both remove a worktree only when it is under `.worktrees`, has no uncommitted or
untracked files and no commits missing from a remote, has no merge or rebase in
progress, and no running process has its working directory inside it (checked with
`lsof`). Branches are never deleted.

On macOS, `grind discuss` (skill `/grind:discuss`) runs a bounded discussion between
configured Codex, Claude and Antigravity CLI agents that sees the owning init's context and
applies a plan change only when every participant accepts the same revision; see
[discussions](docs/discussions.md).

`/grind:cold-read` uses such a discussion to refine a document, such as a PR
description, design, plan, README, or release notes. Managed agents act as the
document's audience and re-describe it from the text and the artifact it describes.
The calling session revises the text until every reader accepts it. Publishing the
result is a separate step.

## Desk, single-file inits, and memories

Inits represent active items on your **Desk** (`desk`, `parked`, or `done`), not a rigid delivery oath.

- **Single-file inits**: `grind create <name> --file [--scope <folder>] [--lane desk|parked] [--refs <csv>] [--memories <csv>] [--next <text>]` creates a lightweight `initiatives/<scope>/<name>.md` card alongside legacy folder inits.
- **Lightweight moves**: `grind move <init> <desk|parked|done>` updates `grind.lane` and commits the init cleanly without heavy closure ceremony. Filter listings with `grind list --lane <desk|parked|done>`.
- **Mixed memories (`memories/`)**: Lifecycle-free topic and decision notes under `memories/**/*.md`. Forward links (`grind.memories` on inits and `related` / Markdown links between memories) automatically compute symmetric memory links and bi-directional `memory <- init` backlinks. Use `grind memory list [scope]`, `grind memory search <query>`, and `grind memory show <id>`; `grind context <init>` auto-loads linked memories.

## Dashboard

Run `grind dashboard` and open the printed local URL for the local **Desk & Memory** view:

- **Desk surface**: Shows only cards currently on your `Desk`. Drag a card by its `⋮⋮` handle onto the bottom `Park` / `Done` dock, click `+ New card` to create a single-file init, or click any card to inspect/edit `next_action`, jump to linked memories, switch checkouts, or open in VS Code / WebStorm.
- **Parked & Done drawer**: Click `Parked & Done` in the header to open a non-modal docked table beside the Desk; drag any row onto the Desk or click `→ Desk`.
- **Memories tab**: Scannable responsive table of all `memories/` notes with computed bi-directional init backlinks and connected memories.

Refresh rereads local state; Ctrl-C stops the server.

## Development

Requires Node.js 24 or later. Tests and the source entry point run directly on
Node's native TypeScript type stripping; consumers use the compiled output.

```sh
npm install
npm test          # node --test over src/**/*.test.ts
npm run typecheck
npm run build     # emits dist/, including the grind bin entry
npm run test:package # builds and exercises the relocatable plugin
npm run update-plugin # reinstalls the published plugin in Claude Code, Codex and Antigravity
node dist/cli.js --help
```

Optional `type: Roadmap` documents describe broader vision and cross-init priorities.
Give each roadmap a unique `grind.id` within the state directory and reference it
with `grind.roadmap` on an init’s intent or another document. `roadmap.md` beside a
project index is the conventional location; IDs continue to resolve after moves.
See [Roadmaps](docs/protocol.md#roadmaps) for the metadata and discovery contract.

Use `/grind:housekeeping` for a project or roadmap to reconcile milestone
contributions, init scope, stale checkpoints, and completed work. The skill checks
delivery evidence and raises unresolved conflicts in intent or priorities with
the user. Ask for an audit only when you want findings without record changes.

Use `$grind:triage` in Codex or `/grind:triage` in Claude Code to bring up a bug,
idea, or request without choosing its home first. The skill checks local Desk/Parked
inits, `memories/`, and external issue trackers (GitHub Issues via `gh` and JIRA when
configured), then proposes a two-axis placement (external ticket and/or local Desk,
Parked, or Memory placement) and waits for your confirmation before writing anything.
Confirming placement does not itself start implementation.

Use `$grind:coordinate` in Codex or `/grind:coordinate` in Claude Code to add a
coordination note to another init’s ledger and get a prompt to relay to its working
session. The note links to the source design and preserves the receiving init’s
current work. The skill does not send the prompt or start work in another session.

### Batch workspace inspection

`grind inspect [scope] --json` collects recorded state, observed checkouts and heads,
index-link diagnostics, review-note counts, and pending lifecycle operations without
fetching or modifying anything. `--open` and `--closed` use the list command's filters;
unfiltered inspection includes malformed unarchived records. This is a factual snapshot,
not a readiness or completion verdict. Load context to judge the actual outcome.

Add `--remote` to read recorded GitHub PRs once per URL, after verifying the active
identity is `jcppman`. Authentication and access failures remain explicit while local
inspection continues. PR observations include revisions, checks and review state;
they do not prove acceptance or integration into the intended final branch. Index
links are checked locally, not recursively or over the network. Snapshot diagnostics
and unavailable observations must be inspected even when the command exits zero.
