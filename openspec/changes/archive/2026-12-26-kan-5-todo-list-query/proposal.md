## Why

`GET /todos` returns every todo in creation order, so users cannot quickly find what needs attention. KAN-5 (details manually supplied, copied from `mcp__jira__getJiraIssue`) asks for search, filters, sorting and pagination.

## What Changes

- `GET /todos` in `projects/todo-api` accepts optional `status`, `priority`, `categoryId`, `search`, `overdue`, `sort`, `order`, `page` and `limit`.
- **BREAKING**: the response becomes `{"data": [...], "total": n, "page": n, "limit": n}` and, without `limit`, holds at most 20 todos.
- Invalid values return 400 with the ticket's messages.
- README and tests are updated.

Out of scope: UI changes (including `ui/`), saved filters, filtering by several values at once.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `todos`: listing gains filters, search, sorting, pagination and query validation.

## Impact

- API: `GET /todos` only. No other endpoint, database schema or dependency changes.
- Code: todo route, service and repository, `src/validation.js`, `src/errors.js`, `src/db.js`, `src/app.js`.
- Tests: exact-body assertions of the list response need `page` and `limit`.
