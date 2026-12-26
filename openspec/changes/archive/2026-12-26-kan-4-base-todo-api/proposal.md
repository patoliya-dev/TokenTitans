## Why

Users need to organise work as todos with categories, priorities, due dates and subtasks. The repo has no application code yet.

Source: Jira KAN-4 "Create the base Todo API with categories and subtasks" (retrieved via mcp__jira__getJiraIssue).

## What Changes

- New app `projects/todo-api/` (path already linked from the root README), using the team stack.
- JSON API for categories, todos and subtasks, with defaults, partial updates, three business rules and fixed error messages.
- Persistent SQLite storage.
- One command to install and start on port 8080, one to install and test, both in the app README. Automated tests.

Out of scope: UI (including `ui/`), login, search, filters, pagination and deployment.

## Capabilities

### New Capabilities
- `categories`: create, list and delete categories.
- `todos`: create, list, read, update and delete todos.
- `subtasks`: add, change and delete subtasks, and the rules linking them to todo status.
- `api-service`: error format, invalid bodies, persistence, run and test commands.

### Modified Capabilities

None.

## Impact

- Adds `projects/todo-api/` only. Root `README.md` and `.gitignore` already cover it.
- Dependency: Express 5. Requires Node.js 22.20+.
- No login, so run on trusted networks only.
