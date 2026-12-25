# Creating an initiative

An init is a working log. The agent doing the work creates it, appends to it and
archives it without asking; the user does not maintain it.

## For work on a branch

Run `grind log '<text>'` in the checkout where the work happens. When no init owns
the current repository and branch, this creates the single-file init
`initiatives/scratch/<branch>.md`, records the repository and branch, and writes the
text as its first entry. There is nothing to fill in. Later calls append.

Move a card out of `scratch/` with `git mv`, together with its `<name>.notes.md` and
`<name>.updates/` when they exist, only if a scope helps someone find it. Its ID is
its path, so nothing else needs editing.

## For work without a branch

Write `initiatives/<scope>/<name>.md` by hand and commit it with `grind save`:

```markdown
---
type: Init
grind:
  root: true
  next_action: Compare the two export formats
  refs: [https://github.com/example/app/issues/12]
---

What this is about.
```

Only `type: Init` and `grind.root: true` are required. Add `next_action`, `refs`,
`memories` or `repositories` when they hold something; see
[init fields](artifacts.md#init-fields).

Use a folder init, `initiatives/<scope>/<name>/ledger.md`, only when the work already
needs separate specifications or plans. `index.md` and `intent.md` are optional.

## Placement

Choose the scope from the repositories the work targets, not from the current working
directory. Work on one repository uses that repository's workspace-relative folder:
with a workspace containing `audio/rytho`, work on Rytho goes under
`initiatives/audio/rytho/`. For several repositories, use their narrowest common
folder. Repositories consulted only as references do not widen the scope.

## Recorded branches

`grind.repositories` lists each repository, by the workspace-relative path of its
canonical checkout, and the exact branch assigned to this work. It is how Grind
resolves an init from a checkout, so one branch should have one init. A checkout's
current branch does not by itself mean the branch belongs to the init you have in
mind; do not invent branch names or record placeholders. `grind worktree` records a
branch named after the init when it creates one for a repository that is not tracked.

A repository entry holds one branch, and `grind switch` and `grind worktree` act on
it. For a stack of dependent pull requests, record the top branch and list the layers
in order in the body. Update the entry when a layer is added on top.

## Agreed and proposed

Do not turn plausible assumptions into agreed requirements; the agent's own earlier
proposals count as assumptions until the user confirms them. When an init has an
`intent.md`, follow its [contract](artifacts.md#intentmd). Creating an init captures
work; it does not authorize implementation.
