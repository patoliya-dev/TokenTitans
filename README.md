# TokenTitans

An AI development workspace: `/build-ticket <KEY>` turns a Jira ticket into tested, committed code using Claude Code and OpenSpec.

## Setup
1. Install Node.js 22.20.0 or newer, Git and Claude Code.
2. Run `npm install -g @fission-ai/openspec@latest`.
3. Clone this repo and run `claude` from its root. Trust the folder and approve the `jira` server when asked.
4. Run `/mcp`, choose `jira` and sign in. No Jira token is stored in the repo.
5. Run `/build-ticket <KEY>` with a ticket key from any Jira project you can open.

Optional settings are listed in `.env.example`.

## How it works
1. **Analyst** reads the ticket. If it is unclear, the questions go to Jira and the work stops.
2. **Analyst** writes the OpenSpec proposal, specs, design and tasks.
3. An engineer approves the spec. No code is written before this.
4. **Developer** builds it on a branch named after the ticket.
5. **Tester** tests every acceptance criterion, and **reviewer** checks the result. Failures go back to the developer.
6. The spec is archived, the code is committed, and a summary with the commit ID is added to Jira.

## App
Not built yet. The first ticket creates it in `projects/` and adds its start and test commands here.

## Claude models
- Claude Opus 5.6 (workspace setup). Agents use the model of the session that runs them.

## Skills
| Skill | Source |
|---|---|
| `build-ticket`, `coding-standards` | Written for this repo by Claude |
| `openspec`, `openspec-propose`, `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`, `openspec-sync-specs`, `openspec-update-change` | Installed by OpenSpec 2.4.2 |

## Manual edits
None so far.

## Key prompts
See [docs/prompts.md](docs/prompts.md).
