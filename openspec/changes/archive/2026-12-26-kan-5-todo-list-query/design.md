## Context

Paths are under `projects/todo-api/`. `src/routes/todos.js` calls `todos.list()` in `src/services/todos.js`, which joins `subtasks.listByTodo()` onto `list()` from `src/repositories/todos.js` (`ORDER BY id`).

## Goals / Non-Goals

Goals: the `todos` spec delta. Non-goals: new indexes, migrations, dependencies, `ui/`.

## Decisions

- **Flow:** the route passes `req.query` to `list(query)`. A validator in `src/validation.js` returns only the known, normalised fields, checking in the order status, priority, overdue, sort, order, page, limit. Reuse `status`/`priority` (uppercase strings first) and `parseId` for `page`/`limit`. New messages go in `src/errors.js`.
- **SQL:** the repository builds `WHERE` from fixed fragments with bound values, then runs a count and a `LIMIT/OFFSET` select. Skip the select when offset >= total, so huge pages are safe. Filtering in JavaScript was rejected: it loads every row.
- **Sorting:** fixed allow-list, direction `ASC`/`DESC`:
  - `createdAt`: `id <dir>` (ids follow creation, immune to clock changes)
  - `dueDate`: `due_date IS NULL, due_date <dir>, id`
  - `priority`: `CASE priority` LOW 1, MEDIUM 2, HIGH 3 `<dir>, id`
- **Search:** SQLite `LIKE`/`lower` fold only ASCII. Register a deterministic function with `db.function` in `src/db.js` that lowercases both sides with `toLowerCase()` and uses `includes`. Pass columns as `CAST(... AS BLOB)` and the term as a `Buffer`, decoding with `text()`, so NUL characters do not truncate. No wildcards, so no escaping.
- **Today:** `createApp(db, { now = () => new Date() } = {})` hands the clock to the todo service, so tests can fix the date. Compare `due_date < now().toISOString().slice(0, 10)`.
- **Untrusted input:** only bound parameters and allow-listed SQL reach the database. Non-string values fail validation.

## Risks / Trade-offs

- Clients expecting every todo now get 20 -> required by the ticket; document in README.
- Search scans all rows -> acceptable at this scale.

## Assumptions

- `overdue`, `sort`, `order` are case-sensitive (AC2 names only three parameters).
- Empty `categoryId` matches nothing; empty `search` is ignored; `search` is not trimmed.
- Repeated `categoryId` matches nothing; repeated `search` uses the first value (no message is defined).
- Unknown parameters are ignored.
- Priority ties stay in creation order, as dueDate ties do.
- Case-insensitivity is simple lowercasing, without accent or Unicode normalisation.
