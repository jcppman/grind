---
name: create
description: Create a Grind init (initiative), the working log for a coherent development outcome. Use when the user asks to create an init or initiative, or when substantial work starts without one.
---

Read [creation](../../docs/protocol/create.md). Resolve the plugin root from this
SKILL.md; Node.js 24+ and Git are required. Check existing records first with
`node <plugin-root>/scripts/grind.mjs memory search <topic> --workspace <directory> --json`
and `list --filter <topic>`, so that you reuse an init that already owns the outcome and
link relevant memories.

- **The work has a branch:** run
  `node <plugin-root>/scripts/grind.mjs log '<text>' --json` in its checkout. When no
  init owns the branch, this creates and commits `initiatives/scratch/<branch>.md`.
- **The work has no branch yet:** write `initiatives/<scope>/<name>.md` in the state
  repository as the protocol shows, and commit it with the
  [save workflow](../save/SKILL.md). Choose the scope by the protocol's placement rule.
- **The work already needs separate specifications or plans:** write a folder init,
  following [artifact contracts](../../docs/protocol/artifacts.md) and
  [Choosing what to preserve](../../docs/protocol/checkpoints.md#choosing-what-to-preserve).

Do not create an init to park an idea for later; that belongs in the tracker, or in a
memory when it is knowledge. Link JIRA and GitHub refs instead of duplicating ticket
descriptions. Record a proposal as a proposal: only what the user stated or confirmed
is agreed. Record only branches that belong to this work.

Never overwrite an existing record. A held lock requires verifying the owner has exited
before manual removal; do not retry in a loop or steal it.
