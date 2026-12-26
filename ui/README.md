# TokenTitans UI

A local web page that runs `/build-ticket` and shows each step, question and approval. It uses the agents and skills in `.claude/` unchanged, so the terminal command keeps working.

## Start
1. Complete the setup in the main README. `claude` must be signed in, and `jira` must be connected through `/mcp`.
2. Run `npm install --prefix ui` once.
3. Run `npm start --prefix ui` and open http://localhost:4400.

Tests: `npm test --prefix ui`. They call no model.

## Settings (environment variables)
| Name | Default | Use |
|---|---|---|
| `UI_PORT` | `4400` | Port of the page |
| `UI_MODEL` | your Claude Code default | Starting model for the coordinator, until you choose one on the page |
| `UI_JQL` | `statusCategory != Done ORDER BY updated DESC` | Which tickets are listed (first 50) |

## Rules the server enforces
- No developer, tester or reviewer starts, and no app file is edited, before you approve the spec. If the spec files change later, a new approval is needed.
- No commit and no Jira comment without your approval on the last screen. Push, merge, rebase, reset and clean are always refused.
- Unknown commands and network access open a permission screen.

These rules check what the agents ask to do. They are not a sandbox: after you approve a spec, agents can run Node code, as they can in the terminal.

## Good to know
- One ticket runs at a time, because all runs use this one folder.
- Runs are saved in `ui/.runs/` (not in Git). After a server restart, open the ticket and press **Continue**.
- Tickets load straight from Jira through one idle `claude` process. No model runs, so it uses no tokens. The process closes after 10 minutes without use.
- Choose the model of each agent under **Models**. An agent left on Automatic uses the model `/build-ticket` picks by ticket size. A change applies to the next agent that starts.
- **Reset** returns a stopped ticket to "Not started", and can delete its draft spec. If you remove the spec files and the ticket branch yourself, a stopped ticket resets when the page loads or refreshes.
- The page is only reachable from this computer.
- `lib/usage.js` reads Claude Code's session files for final output counts. If that format changes, the counts will be too low.
