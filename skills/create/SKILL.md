---
name: create
description: Create a Grind init (initiative) for a coherent development outcome and clarify its intent. Use when the user asks to create an init or initiative, or start tracking substantial work.
---

Read [creation](../../docs/protocol/create.md) and
[artifact contracts](../../docs/protocol/artifacts.md). Clarify material uncertainty about intent before writing it; defer
unresolved design and execution choices as open questions rather than assumed
requirements. Follow the protocol's placement rule: unless the user explicitly
chooses another location, pass the target repository's workspace-relative folder
as `--scope` for single-repository work, even when the working directory is a
parent folder. Verify the repository path; do not substitute a repository name
prefix in the initiative name. For multiple target repositories, pass their
narrowest common containing folder. Omit scope only when no target repository is
known; an empty `grind.repositories` does not mean the target is unknown.

Resolve the plugin root from this SKILL.md. Check existing memories first with
`node <plugin-root>/scripts/grind.mjs memory search <topic> --workspace <directory> --json`
so the new init links relevant prior context.

Prefer a lightweight **single-file init** for most Desk cards, external-ticket-backed
work, and focused tasks:
`node <plugin-root>/scripts/grind.mjs create <name> --file [--scope <folder>] [--lane desk|parked] [--refs <csv>] [--memories <csv>] [--next <text>] --json`.

Use a full **folder init** (`create <name> [--scope <folder>] --json` without `--file`)
only when the work already warrants separate specifications, plans, or evidence files.
Node.js 24+ and Git are required. Neither mode infers branch ownership, creates
branches, or commits automatically. Keep working state concise and link external
JIRA/GitHub refs instead of duplicating ticket descriptions. Track only established
initiative branches; otherwise leave `grind.repositories` empty and defer branches
and worktrees until execution needs them. Use
[Choosing what to preserve](../../docs/protocol/checkpoints.md#choosing-what-to-preserve)
before adding specifications or plans, and use the [save workflow](../save/SKILL.md)
for the resulting checkpoint.

On a collision or incomplete creation, inspect the reported destination and preserve
its contents. A held lock requires verifying the owner has exited before manual
removal; do not retry in a loop or steal it.
