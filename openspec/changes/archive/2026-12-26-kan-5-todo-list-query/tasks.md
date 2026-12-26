Paths are under `projects/todo-api/`. Read `design.md` first. Run tests with `npm test --prefix projects/todo-api`. New tests go in `test/list.test.js`, use fixed far-past and far-future dates or the injected clock, and name their AC.

## 1. Response shape, pagination and validation

- [x] 1.1 Add the query validator in `src/validation.js` and the five new messages in `src/errors.js` (status and priority exist), pass `req.query` from `src/routes/todos.js`, and verify with tests for every invalid value, case variant, repeated parameter and message precedence (AC2, AC6)
- [x] 1.2 Return `page` and `limit` with `total` and paginate in `src/services/todos.js` and `src/repositories/todos.js`, and verify defaults, pages, past-the-end, huge page and limit 1/20/100 over 101 todos (AC5)
- [x] 1.3 Add `page: 1, limit: 20` to the exact list bodies in `test/todos.test.js`, `test/validation.test.js` and `test/acceptance.test.js`, and verify all existing tests pass (AC8)

## 2. Filters and search

- [x] 2.1 Add `status`, `priority` and `categoryId` filters in the repository and verify each alone, combined, case-insensitive values and unknown, malformed or empty category (AC1, AC2, AC7)
- [x] 2.2 Register the search function in `src/db.js`, apply `search`, and verify title and description matches, `É`/`é`, literal `%`, `_`, `'`, a title containing NUL, null description and empty search (AC1, AC2)
- [x] 2.3 Add `overdue` with the injectable clock in `src/app.js` and the todo service, and verify yesterday/today around a fixed time, `DONE`, no due date, `false`, and all filters combined (AC1)

## 3. Sorting

- [x] 3.1 Add allow-listed `sort` and `order` in the repository and verify createdAt both ways, priority ranking, undated todos last in both orders, ties in creation order, and sorting combined with filters and pages (AC3, AC4, AC5)

## 4. Documentation

- [x] 4.1 Document the query parameters, defaults, response shape and the ticket's example `GET /todos?status=TODO&priority=HIGH&sort=dueDate&page=1&limit=10` in `README.md`, and verify the example returns 200 and the full test run passes (AC8)
