# TokenTitans

An AI development workspace: `/build-ticket <KEY>` turns a Jira ticket into tested, committed code using Claude Code and OpenSpec.

## Setup
1. Install Node.js 22.20.0 or newer, Git and Claude Code. With nvm, run `nvm use` in the repo root before starting Claude Code or the app.
2. Run `npm install -g @fission-ai/openspec@latest`.
3. Clone this repo and run `claude` from its root. Trust the folder and approve the `jira` server when asked.
4. Run `/mcp`, choose `jira` and sign in. No Jira token is stored in the repo.
5. Switch to `develop` with no uncommitted files, then run `/build-ticket <KEY>` with a ticket key from any Jira project you can open.

Optional settings are listed in `.env.example`.

## How it works
1. **Analyst** reads the ticket. If it is unclear, you get the questions and the work stops. They are posted to Jira only if you agree.
2. **Analyst** writes the OpenSpec proposal, specs, design and tasks.
3. An engineer approves the spec. No code is written before this.
4. **Developer** builds it, with tests, on a branch named after the ticket.
5. **Tester** independently verifies every acceptance criterion and adds missing tests, then **reviewer** checks the result. Defects go back to the developer, for at most 3 rounds.
6. You get a final report. Only after you authorise it is the spec archived, the code committed and a summary added to Jira.

## Start and test
Run these from the repo root. Run `nvm use` first (Node.js 22.20.0 or newer).

| Project | Start | Open | Run the tests |
|---|---|---|---|
| [Todo API](projects/todo-api/README.md) | `npm start --prefix projects/todo-api` | http://localhost:8080/todos | `npm test --prefix projects/todo-api` |
| [TokenTitans UI](ui/README.md) | `npm start --prefix ui` | http://localhost:4400 | `npm test --prefix ui` |

- **Todo API**: todos with categories and subtasks. Both commands install the dependencies first. It has no login, so run it on trusted networks only.
- **TokenTitans UI**: runs `/build-ticket` from a web page. Run `npm install --prefix ui` once before the first start or test. To run tickets, finish the setup above first.
- Press `Ctrl+C` to stop a running project.

## Claude models
- Claude Opus 5.6 (workspace setup). Agents run on Sonnet at medium effort by default.
- `/build-ticket` picks models by ticket size: Haiku builds and tests small tickets, Sonnet does normal ones, and Opus builds and reviews large ones or takes over after two failed rounds. The table is in `.claude/skills/build-ticket/SKILL.md`.
- The coordinator uses your session's model. Run `/model sonnet` before `/build-ticket` to save more.

## Skills
| Skill | Source |
|---|---|
| `build-ticket`, `analyse-ticket`, `coding-standards`, `test-analysis`, `test-execution`, `bug-report` | Written for this repo by Claude |
| `openspec`, `openspec-propose`, `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`, `openspec-sync-specs`, `openspec-update-change` | Installed by OpenSpec 2.4.2 |

## Manual edits
None so far.

## Key prompts
See [docs/prompts.md](docs/prompts.md).
