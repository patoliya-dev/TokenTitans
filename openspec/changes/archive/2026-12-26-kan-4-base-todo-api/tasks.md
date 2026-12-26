## 1. Foundation

- [x] 1.1 Create `projects/todo-api/` `package.json` (scripts, engines, Express 5), lock file, `src/server.js` (PORT check, DB_PATH), `src/app.js`, `src/db.js` (migration 1) and verify `npm start --prefix projects/todo-api` answers on 8080 and a bad PORT exits 1
- [x] 1.2 Add `src/errors.js`, `src/validation.js`, body parsing and `test/helpers.js`, and verify `test/errors.test.js` covers unknown route, non-object bodies and 413 (AC5)

## 2. Categories

- [x] 2.1 Add category repository, service and routes for create and list, and verify `test/categories.test.js` covers success, order, blank and duplicate names (AC1, AC5)

## 3. Todos

- [x] 3.1 Add `POST /todos`, `GET /todos`, `GET /todos/{id}` and verify `test/todos.test.js` covers defaults, order, total and not found (AC1, AC2)
- [x] 3.2 Add `PATCH` and `DELETE /todos/{id}` and verify tests for partial update, null clearing, `updatedAt`, unchanged on error, delete (AC1, AC3)
- [x] 3.3 Verify `test/validation.test.js` asserts every todo field error with exact status and message on create and update (AC5)
- [x] 3.4 Add `DELETE /categories/{id}` and verify 204, `Category not found`, `Category is in use` and deletion once freed (AC1, AC4, AC5)

## 4. Subtasks and rules

- [x] 4.1 Add subtask add, change and delete and verify `test/subtasks.test.js` covers success, input errors, another todo's subtask and cascade on todo delete (AC1, AC3, AC5)
- [x] 4.2 Add the `Complete all subtasks first` and `Todo is already done` rules and verify `test/rules.test.js` covers rejection with no change and success after leaving DONE (AC4, AC5)

## 5. Persistence and docs

- [x] 5.1 Verify `test/persistence.test.js` reopens the same database file and reads categories, todos and subtasks (AC6)
- [x] 5.2 Write `projects/todo-api/README.md` (both commands, PORT and DB_PATH defaults, example request, trusted networks) and verify `npm test --prefix projects/todo-api` passes (AC7, AC8)
