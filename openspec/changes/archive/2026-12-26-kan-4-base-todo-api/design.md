## Context

Greenfield: `projects/` holds only `.gitkeep`. Stack, layout, commands, security and test rules are in `.claude/skills/coding-standards/SKILL.md`; follow them.

## Goals / Non-Goals

Goals: the four specs, in `projects/todo-api/`. Non-goals: UI, login, search, filters, pagination, deployment.

## Decisions

- **Layout**: routes, services (business rules), repositories (SQL), shared `validation.js` and `errors.js`, `createApp(db)`.
- **Schema** (migration 1, `PRAGMA user_version`): `categories(id, name, name_key UNIQUE)`; `todos(id, title, description, status, priority, due_date, category_id REFERENCES categories, created_at, updated_at)`; `subtasks(id, todo_id REFERENCES todos ON DELETE CASCADE, title, done)`. Ids are `INTEGER PRIMARY KEY AUTOINCREMENT`, never reused, returned as strings. Order by id.
- **Case-insensitive names**: `name_key = name.toLowerCase().toUpperCase()`, because SQLite `NOCASE` covers ASCII only and lower case alone misses letters with several forms, such as final sigma.
- **Check order**: body size and JSON, then path resource (404), then fields in order title, description, status, priority, dueDate, categoryId (400), then business rules (409).
- **Body parsing**: `express.json` for any content type, 100 KB limit.
- **Untrusted input**: copy known fields only, parameterised SQL, path ids must match `^[1-9]\d*$`.
- **Times**: `new Date().toISOString()` (milliseconds), so quick updates still change `updatedAt`.

## Assumptions

- App folder `todo-api` (root README already links it).
- Subtask titles follow todo title rules and messages.
- Wrong-type `description` or `done` gives `Invalid request body` (no listed message).
- `subtasks` in todo bodies and `done` on subtask add are ignored.
- Titles and names are stored untrimmed; length counts all characters (code points); `" Work"` differs from `"Work"`.
- `categoryId` is accepted as a string only; ids are returned as strings.
- Subtask changes update the todo's `updatedAt`; so does an empty `PATCH`.
- `Not found`, `Request body too large`, `Internal server error` messages come from team standards or are chosen here.
- Category names and descriptions have no length limit beyond the body limit.

## Risks / Trade-offs

- [No login] Anyone who can reach the port can change data; README says trusted networks only.
- [`node:sqlite` may print an experimental warning on some Node versions] Harmless.
- [No pagination] Lists grow unbounded; out of scope.
