# todos Specification

## Purpose

Todos are the unit of work a user organises. This capability covers creating, listing, reading, updating and deleting them.

## Requirements

### Requirement: Create a todo with defaults
`POST /todos` SHALL return 201 with `id`, `title`, `description`, `status`, `priority`, `dueDate`, `categoryId`, `subtasks`, `createdAt` and `updatedAt`. Unsent fields default to `status` `TODO`, `priority` `MEDIUM`, `subtasks` `[]` and `null` otherwise. `id` and both times are set by the app; times are UTC ISO 8601 ending in `Z`.

#### Scenario: Example request (AC1, AC2)
- **WHEN** `POST /todos` is sent with `{"title":"Prepare demo","priority":"HIGH","dueDate":"2026-12-31"}`
- **THEN** the response is 201 with those values, `status` `TODO`, `description` `null`, `categoryId` `null`, `subtasks` `[]` and `createdAt` equal to `updatedAt`

#### Scenario: Title only (AC2)
- **WHEN** only `title` is sent
- **THEN** `status` is `TODO`, `priority` is `MEDIUM` and `subtasks` is `[]`

#### Scenario: All optional fields (AC1)
- **WHEN** a description, status `IN_PROGRESS`, priority `LOW`, due date and existing `categoryId` are sent
- **THEN** the response is 201 with those values

#### Scenario: App-set and unknown fields ignored (AC1)
- **WHEN** the body also has `id`, `createdAt`, `updatedAt`, `subtasks` or unknown fields
- **THEN** they are ignored and the todo has app-set values and `subtasks` `[]`

### Requirement: Title validation
On create, and on update when sent, `title` MUST be a string, not empty or only spaces, of at most 100 characters. It SHALL be stored as sent.

#### Scenario: Title missing or blank (AC5)
- **WHEN** `title` is missing on create, or is `null`, `""`, `"   "` or not a string
- **THEN** the response is 400 `{"error":"Title is required"}`

#### Scenario: Title length (AC5)
- **WHEN** `title` has 101 characters
- **THEN** the response is 400 `{"error":"Title must be 100 characters or less"}`, while 100 characters is accepted

### Requirement: Field validation
Invalid `status`, `priority`, `dueDate`, `categoryId` or `description` values MUST be rejected with 400 on create and update, with nothing written.

#### Scenario: Invalid status (AC5)
- **WHEN** `status` is `DOING`, `done` or `null`
- **THEN** the response is 400 `{"error":"Invalid status. Allowed values: TODO, IN_PROGRESS, DONE"}`

#### Scenario: Invalid priority (AC5)
- **WHEN** `priority` is `URGENT` or `null`
- **THEN** the response is 400 `{"error":"Invalid priority. Allowed values: LOW, MEDIUM, HIGH"}`

#### Scenario: Invalid due date (AC5)
- **WHEN** `dueDate` is `31-12-2026`, `2026-02-30` or a number
- **THEN** the response is 400 `{"error":"Invalid due date. Use YYYY-MM-DD"}`

#### Scenario: Unknown category (AC5)
- **WHEN** `categoryId` is neither `null` nor the id of an existing category
- **THEN** the response is 400 `{"error":"Category does not exist"}`

#### Scenario: Non-text description (AC5)
- **WHEN** `description` is neither a string nor `null`
- **THEN** the response is 400 `{"error":"Invalid request body"}`

### Requirement: List todos
`GET /todos` SHALL return 200 with `{"data": [...], "total": n}`, all todos in the order they were created, each with its subtasks, where `n` is their number.

#### Scenario: Order and total (AC1)
- **WHEN** three todos were created, the first then updated, and `GET /todos` is sent
- **THEN** `data` is in creation order and `total` is 3

#### Scenario: Empty list (AC1)
- **WHEN** no todos exist
- **THEN** the response is 200 `{"data":[],"total":0}`

### Requirement: Read a todo
`GET /todos/{id}` SHALL return 200 with the full todo.

#### Scenario: Existing todo (AC1)
- **WHEN** an existing id is requested
- **THEN** the response is 200 with that todo

#### Scenario: Unknown todo (AC5)
- **WHEN** `GET`, `PATCH` or `DELETE` uses an unknown or malformed todo id
- **THEN** the response is 404 `{"error":"Todo not found"}`

### Requirement: Partial update
`PATCH /todos/{id}` SHALL change only the fields sent among `title`, `description`, `status`, `priority`, `dueDate` and `categoryId`, set `updatedAt` to the current time and return 200 with the todo.

#### Scenario: One field changed (AC3)
- **WHEN** only `priority` is sent
- **THEN** the other fields and `createdAt` are unchanged and `updatedAt` is later than before

#### Scenario: Null clears optional fields (AC3)
- **WHEN** `description`, `dueDate` or `categoryId` is sent as `null`
- **THEN** that field becomes `null`

#### Scenario: One invalid field (AC3, AC5)
- **WHEN** a valid `title` and an invalid `priority` are sent
- **THEN** the response is the priority error and the todo is unchanged

### Requirement: Delete a todo
`DELETE /todos/{id}` SHALL delete the todo and its subtasks and return 204 with no body.

#### Scenario: Todo deleted (AC1)
- **WHEN** a todo with subtasks is deleted
- **THEN** the response is 204, later reads return 404 `{"error":"Todo not found"}` and its subtasks no longer exist
