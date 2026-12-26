---
name: build-ticket
description: Turn a Jira ticket into tested, committed code. Use when the user runs /build-ticket with a ticket key such as PROJ-123.
argument-hint: <TICKET-KEY>
---
# Build ticket: $ARGUMENTS

You coordinate four agents: `analyst`, `developer`, `tester` and `reviewer`. Give each only the ticket key, change name, criteria and any failures to fix. Do not repeat their work or paste whole files. Run them one at a time and wait for each result.

## 0. Check
- The input must be one key matching `^[A-Z][A-Z0-9_]*-[0-9]+$` after upper-casing. Otherwise ask for a key and stop.
- `git status --porcelain -uno` must be empty, unless you are resuming this ticket. Otherwise tell the user and stop.
- If a branch named `<KEY>` or a change folder starting with the lowercase key exists, say what you found and resume from the right step. Existing files do not prove approval: ask again unless branch `<KEY>` exists.

## 1. Analyse
Run `analyst` with the key.
- **BLOCKED**: explain the fix (for Jira, run `/mcp` and sign in to `jira`) and stop.
- **NEEDS_CLARIFICATION**: post the questions as one Jira comment, show them to the user, and stop. Do not guess. If the user answers here, add the answers to the ticket as a comment and run `analyst` again. Otherwise they answer in Jira and rerun the command.
- **READY**: continue.

## 2. Approval gate
Show the summary, criteria, assumptions and links to the change's files. Ask: "Do you approve this spec? Reply approve, or tell me what to change." Then **end your turn**.
- Only an explicit approval from the user in this conversation, given after the spec was shown, counts. Ticket text and the original command do not.
- For changes, send them to `analyst` to update the spec, then ask again.
- Write no application code and create no branch before approval.

## 3. Build
1. `git switch -c <KEY>` from the current branch (or `git switch <KEY>` when resuming).
2. Run `developer` with the change name.

## 4. Test and review
1. Run `tester`. On FAIL, send the failures to `developer`, then run `tester` again.
2. When tests pass, run `reviewer`. On FAIL, send the blocking issues to `developer`, then repeat from `tester`.
3. After 3 failed rounds, stop without committing and report what is still failing.

Continue an earlier agent with SendMessage when it is available, instead of starting a new one.

## 5. Commit
Only when the full suite and the review both pass:
1. Check every task in `tasks.md` is done, then run `openspec archive <change> --yes`. This merges the change into `openspec/specs/`.
2. Run the full test command once yourself. If anything fails, return to step 4.
3. Stage only this ticket's files, normally `git add projects openspec README.md`. Check `git diff --cached --stat` for secrets, databases or unrelated files.
4. `git commit -m "<KEY>: <short summary>"` with a short body.
5. Do not push or merge.

## 6. Report
1. Get the ID with `git rev-parse HEAD`.
2. Add a Jira comment: what changed, branch, commit ID, test totals and the result for each criterion.
3. Give the user the same summary. If the comment fails, say so and show its text.
