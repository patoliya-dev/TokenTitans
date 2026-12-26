# Todo API

Todos with categories and subtasks. JSON in and out, stored in SQLite.

There is no login: anyone who can reach the port can read and change the data, so run it on trusted networks only.

## Run
Needs Node.js 22.20.0 or newer (with nvm, run `nvm use` in the repo root). Both commands run from the repo root and install dependencies first.

- Install and start on port 8080: `npm start --prefix projects/todo-api`
- Install and test: `npm test --prefix projects/todo-api`

## Settings
| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | Port to listen on, a whole number from 1 to 65535 |
| `DB_PATH` | `data/app.db` in this folder | SQLite database file; a relative path is resolved from this folder |

## Example
```bash
curl -i -X POST http://localhost:8080/todos \
  -H 'Content-Type: application/json' \
  -d '{"title":"Prepare demo","priority":"HIGH","dueDate":"2026-12-31"}'
```

## Endpoints
| Method and path | Body fields | Success |
|---|---|---|
| `POST /categories` | `name` | 201 |
| `GET /categories` | | 200 |
| `DELETE /categories/{id}` | | 204 |
| `POST /todos` | `title`, `description`, `status`, `priority`, `dueDate`, `categoryId` | 201 |
| `GET /todos` | none; see [Listing todos](#listing-todos) | 200 |
| `GET /todos/{id}` | | 200 |
| `PATCH /todos/{id}` | any of the todo fields | 200 |
| `DELETE /todos/{id}` | | 204 |
| `POST /todos/{id}/subtasks` | `title` | 201 |
| `PATCH /todos/{id}/subtasks/{subtaskId}` | `title`, `done` | 200 |
| `DELETE /todos/{id}/subtasks/{subtaskId}` | | 204 |

Errors are `{"error": "<message>"}`.

## Listing todos
`GET /todos` returns `{"data": [...], "total": n, "page": n, "limit": n}`: one page of todos with their subtasks, and the number of matches across all pages. All query parameters are optional, and a todo must match every filter sent.

| Parameter | Default | Values |
|---|---|---|
| `status` | all | `TODO`, `IN_PROGRESS`, `DONE`, in any case |
| `priority` | all | `LOW`, `MEDIUM`, `HIGH`, in any case |
| `categoryId` | all | a category id; an unknown one matches nothing |
| `search` | none | text in the title or description, in any case, taken literally |
| `overdue` | `false` | `true` keeps unfinished todos due before today (UTC); `false` |
| `sort` | `createdAt` | `createdAt`, `dueDate` (todos without one come last), `priority` |
| `order` | `asc` | `asc`, `desc` |
| `page` | `1` | a whole number from 1 |
| `limit` | `20` | a whole number from 1 to 100 |

```bash
curl -i 'http://localhost:8080/todos?status=TODO&priority=HIGH&sort=dueDate&page=1&limit=10'
```
