---
name: triage
description: Assess an idea, bug, or request against Grind inits, workspace memories, and external issue trackers (GitHub Issues, JIRA), then propose where it belongs — an existing or new ticket/issue, a local Desk or Parked init, a memory link, or a combination — and apply only what the user confirms. Use when capturing or routing work before choosing its home.
---

Read [creation](../../docs/protocol/create.md),
[Choosing what to preserve](../../docs/protocol/checkpoints.md#choosing-what-to-preserve),
[Roadmaps](../../docs/protocol/roadmaps.md), and
[Execution authorization and verification](../../docs/protocol/artifacts.md#execution-authorization-and-verification).
Triage is read-only until the user confirms a concrete placement proposal. Invoking
this skill alone does not authorize creating or editing Grind records, GitHub issues,
or JIRA tickets.

## Search local and external sources

Establish the requested outcome and target project or repository from the conversation.
Ask only when missing intent would materially affect placement. An automatic checkout
association does not select the owner.

Resolve the plugin root from this SKILL.md (Node.js 24+ and Git are required). Check
both local Grind state and the project's external tracker before proposing placement:

1. **Local Desk, Parked inits, and Memories:**
   - Run `node <plugin-root>/scripts/grind.mjs list [scope] --workspace <directory> --json`
     to inspect active (`desk`) and `parked` inits, including their recorded `refs` and
     linked `memories`. Include cross-repository inits outside the scope folder when
     their outcomes may cover the request.
   - Run `node <plugin-root>/scripts/grind.mjs memory search <query> --workspace <directory> --json`
     (or `memory list --json`) to find domain memories, settled decisions, and computed
     backlinks to past or active inits in that area.
   - Use the [context workflow](../context/SKILL.md) for plausible local candidates to
     verify scope and constraints.

2. **External issue trackers (read-only):**
   - Check the target repository's **GitHub Issues and open PRs** using `gh` (following
     the user's GitHub identity rules) when the project uses GitHub.
   - Check **JIRA** using the workspace's configured JIRA tool or CLI when the project
     tracks work in JIRA (follow repository or workspace instructions for project keys
     and boards).
   - If an external tracker is unavailable or unconfigured, state that gap explicitly
     instead of assuming no ticket exists.

## Assess fit and actual progress

Match intended outcomes, constraints, and execution boundaries, not just keywords.
When a plausible init or ticket is already underway, check its actual code, branch,
or PR state in proportion to the request (without switching branches, creating
worktrees, or modifying code).

- Prefer attaching to an existing local init or ticket when the addition is a blocker
  or regression within its agreed scope.
- When an init is already mid-flight (especially in another session or an active
  autonomous run), prefer a separate follow-up ticket or init rather than expanding
  live execution scope.
- Do not create a local init merely to park a distant idea: if the project uses
  GitHub Issues or JIRA, keep unstarted backlog items in the external tracker and
  create a local Desk card only when the work is near-term or active.
- Conversely, do not force an external ticket when the work is exploratory, personal,
  or has no tracker home; a local single-file init or memory note is sufficient.
- For trivial work that needs neither a ticket nor an init, say so and let the user
  decide.

## Confirm a two-axis proposal

Before writing anything, present one concise proposal covering both axes and wait
for user confirmation:

1. **External tracker (JIRA / GitHub Issues):**
   - Reuse or comment on an existing ticket/issue (naming its key/URL),
   - Create a new ticket/issue (naming the exact project/repo, proposed title, and summary), or
   - No external ticket needed.
2. **Local Grind (Desk, Parked, and Memories):**
   - Update an existing Desk/Parked init (and attach any found `refs:` or `memories:`),
   - Create a new lightweight single-file init (`desk` or `parked`, with `refs:`, linked `memories:`, and `next_action`) — or a folder init only if it already warrants separate specs/plans,
   - Keep in external tracker only (no local init yet), or
   - Record a concise note in an existing memory without creating an init.

Explain any overlap with in-flight work, rework consequences, and missing tracker
access. Do not create tickets, create inits, or save checkpoints while confirmation
is pending.

## Apply the confirmed placement

Inspect the state repository's dirty/staged state first and preserve unrelated work.

- **External tracker:** create or update only the confirmed GitHub issue or JIRA
  ticket using the required identity and workspace rules, and capture its key/URL.
- **New local init:** use the [create workflow](../create/SKILL.md) (preferring
  `grind create <name> --file` with `--scope`, `--lane`, `--refs`, `--memories`, and
  `--next` for lightweight cards).
- **Existing local init:** update its working state, `refs`, or `memories` links,
  and save with the [save workflow](../save/SKILL.md).
- **Memory updates:** update the relevant `memories/<topic>.md` note only when the
  user confirmed capturing durable context there.

Report the created/updated ticket links, local init or memory paths, checkpoint
result, and remaining uncertainty. Confirming placement does not itself start
implementation.
