---
name: cold-read
description: Refine a written document with cold readers. Managed Codex, Claude or Antigravity agents act as its intended audience, re-describe it from the text and the artifact it describes, and expose gaps; this session, as author, revises until every reader accepts the exact new text. Use for /grind:cold-read, or for requests to check a PR description, design, plan, README, spec, or release or operator notes "with fresh eyes", "as an outsider would read it", or "for gaps the author misses". macOS only.
---

The author knows the intent and reads it into the text. A cold reader has only the
text and the artifact it describes. This skill runs a
[Grind discussion](../discuss/SKILL.md) in which this session is the author and
writer and two or more managed agents are cold readers. Follow that skill for
starting, waiting, submitting caller turns and recovery. Read
[the roster and templates](references/roster.md) before you start.

## Prepare

1. Identify the document and the artifact it describes: a PR diff or branch, code,
   a product, or none. Copy the current document text to a scratch file, for example
   `doc.md`. For a PR description, use `gh pr view <n> --json body -q .body`.
2. Choose the audience: the person who must understand or act on the document
   without the author's background. Use the user's choice; otherwise infer it from
   the document kind (see the reference) and state it in the start update. Ask only
   when the audience is ambiguous.
3. Pick at least two readers on different engines. Take each engine and model
   from `discuss presets --json`; do not invent model names.
4. Write the brief and the setup file from the reference templates. The brief names
   the document, the artifact and how to read them, the audience, and the reader
   method. The setup roster has this session as `author` (`execution: "caller"`,
   writer) and the managed `cold-reader`s.

## Run

Start with `discuss start --brief-file brief.md --setup-file setup.json --no-init
--update-plan doc.md --json`. `--no-init` keeps init records out of the shared
context, so readers get no design documents or ledger from it. It also leaves the
discussion unlinked to any init. Grind replaces only the scratch copy.

- **Assess.** Submit your own assessment before you read any reader's: the gaps you
  expect a cold reader to hit. Do not look at peer turns first.
- **Draft.** The draft assignment holds each reader's summary and findings under
  `## Independent assessments`. Compare their re-descriptions with the real intent.
  Before you accept a reader's critical claim, verify it against the artifact.
  Write the complete revised document as the candidate. In the summary, give a
  numbered gap list: each gap with the reader who found it, what they said, what
  you verified and the wording change. Give a disposition for every finding.
- **Ratify.** Accept only text you would publish. When readers object, revise and
  ratify again until all accept or the rounds run out. Readers often catch the
  author's own fixes: claims the artifact does not support, promises that were
  never measured, or two steps merged into one.

When the run is `unresolved`, report the open objections; do not publish or save a
disagreed text as agreed.

## Finish

Report the audience, readers, outcome and the gap list. Give the path of the
scratch copy that holds the agreed text.

Publishing is a separate step. Replace a local document, update a PR body (`gh pr
edit <n> --body-file doc.md`) or post anywhere else only when the user asks in this
chat, and use the identity that the repository requires. When an init owns the
work and the user agrees, save the agreed proposal and its evidence in the init's
`evidence/` folder and record the discussion ID with `grind:save`.
