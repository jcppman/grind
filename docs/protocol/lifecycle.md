# Finishing and archiving

An init has no status. Nobody closes it, and no field says whether it is open: the
branches, pull requests and issues it records already say so, and a copy goes stale.

## Finishing an initiative

When the outcome is delivered or the work is dropped:

1. Move what must stay true to where it is kept true: a `memories/` note, or the
   documentation of the repository concerned, checked against the actual code. Avoid
   copying the log, restating code, or presenting superseded proposals as guidance. If
   nothing qualifies, write nothing.
2. Before you claim that code was delivered, verify that it is integrated into each
   repository's remote default branch, or into another branch the user explicitly
   chose. Check the resulting code and the pull request's base, accounting for squash
   and rebase merges. A merge into an epic branch is an intermediate result.
3. Log the outcome: what was delivered at which revision, or why the work stopped.
   `grind.result` may hold a one-line summary, and `next_action` is best removed when
   nothing remains.
4. Resolve the review notes that were handled.

These steps do not authorize merging, publishing or changing scope. Continue the same
init when work resumes on its branch; there is nothing to reopen.

## Archiving

`grind archive <init>` moves a finished init to `initiatives/_archive/<scope>/<name>`
and commits the move. It is housekeeping and an agent may run it without asking. It
refuses unless all of the following hold:

- `grind.updated_at` is more than 60 days old.
- No unresolved review notes or unresolved review batches exist.
- No recorded branch is checked out anywhere.
- No other archive operation is pending, and the init has no malformed state.
- GitHub shows that the work is finished.

The last check runs only here, through `gh`, and its answer is not stored. Every
recorded branch and every GitHub URL in `refs` must be done:

| Observed | Verdict |
|---|---|
| Every pull request of the branch merged into the default branch, ignoring closed ones before the latest | finished |
| A referenced pull request merged into the default branch, or a referenced issue closed | finished |
| An open pull request or issue | unfinished |
| A branch that never had a pull request | unknown |
| A pull request merged into another branch, such as an epic | unknown |
| A latest pull request closed without merging | unknown |
| A repository without a GitHub remote, or not checked out here | unknown |
| GitHub cannot be read | unknown |
| An init that records no branch, pull request or issue | unknown |

`unknown` is never treated as finished, so the init stays where it is. That costs
nothing: an init that is not archived is only a longer list. References to other
trackers, such as a JIRA key, are not checked.

`grind status <init>` shows what blocks archiving an init that has been idle for 60
days, without asking GitHub. An archived init is read-only history. Work that resumes
on the same subject starts a new init that links to the archived one.
