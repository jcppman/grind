# Cold-read roster and templates

## Audience by document kind

| Document | Default audience |
|---|---|
| PR description | A maintainer of that repository who never saw the design or the init |
| Design or spec | An engineer who must implement or review it without the discussion behind it |
| Plan | The agent or engineer who executes it, starting from this document alone |
| README | A first-time user or contributor |
| Release or operator notes | The operator who runs the steps, including when they go wrong |

Name the audience concretely in the brief, for example "a maintainer of the billing
service who never saw the migration design".

## Brief

```markdown
# Cold read: <document>

## Goal
Find where <audience> would misunderstand <document>, have to dig the meaning out
of <artifact>, or find it missing or contradicted by <artifact>.

## Material
- Document: the authorized target <scratch path> (copied from <source>).
- Artifact: <how to read it: `gh pr diff <n> --repo <owner/repo>`, a checkout at <path> and <revision>, or "none">.

## Method
- Readers: act as <audience>. Use ONLY the document and the artifact. Do not use
  design documents, plans, ledgers or other records you find on disk.
- First re-describe the document in your own words, in its own structure (for a
  change: why, what, how it rolls out). Then list: where you were unsure or
  guessed; what you had to read the artifact to understand; contradictions between
  document and artifact; omissions; hazards for whoever acts on the document.
- Author (writer): compares the re-descriptions with the intent and writes the
  complete revised document, with a numbered gap list and evidence in the summary.

## Constraints
- Read-only. Do not comment, push, post or change anything.
- This reviews the document's clarity and accuracy, not the artifact. Report
  artifact defects only where they make the document wrong.
```

## Setup file

Copy the engine and model of each reader from `discuss presets --json`. Use two or
more readers on different engines.

```json
{
  "participants": [
    {
      "id": "author",
      "execution": "caller",
      "role": "author",
      "instructions": "You wrote the document. Assess first which gaps a cold reader will hit. Then compare the readers' re-descriptions with the actual intent, verify their critical claims against the artifact, and write the complete revised document with a numbered gap list: each gap with the reader who found it, the evidence and the wording change."
    },
    {
      "id": "codex-reader",
      "engine": "codex",
      "model": "<from presets>",
      "role": "cold-reader",
      "instructions": "Act as <audience>. Use only the document and the artifact it describes. Re-describe it in your own words, then list confusions, guesses, omissions, contradictions and hazards precisely. When reviewing a revision, check that it closes the gaps you found and adds nothing the artifact contradicts or does not support."
    },
    {
      "id": "gemini-reader",
      "engine": "antigravity",
      "model": "<from presets>",
      "role": "cold-reader",
      "instructions": "<same as codex-reader>"
    }
  ],
  "writer": "author"
}
```

## Limits

- "Cold" is partly an instruction. `--no-init` removes init records from the shared
  context, but readers can still read the files on disk, and their user-level
  instructions still load.
- The shared context holds the original document as the authorized target, and
  every turn repeats it. For a very long document, the candidate can instead be a
  gap list in a scratch `proposal.md` (the target), with the wording applied after
  agreement. Say so in the brief, because then the readers do not ratify the final
  text.
