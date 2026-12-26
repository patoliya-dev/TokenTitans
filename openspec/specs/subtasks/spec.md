# subtasks Specification

## Purpose

Subtasks break a todo into steps. This capability covers managing them and the rules that link them to the todo's status.

## Requirements

### Requirement: Add a subtask
`POST /todos/{id}/subtasks` SHALL add `{id, title, done}` with an app-set `id` and `done` false, update the todo's `updatedAt` and return 201 with the todo. Only `title` is read from the body.

#### Scenario: Subtask added (AC1, AC2)
- **WHEN** `{"title":"Slides"}` is sent
- **THEN** the response is 201 with the todo, whose last subtask has a string `id`, `title` `Slides` and `done` `false`

### Requirement: Change a subtask
`PATCH /todos/{id}/subtasks/{subtaskId}` SHALL change only the sent `title` and `done`, update the todo's `updatedAt` and return 200 with the todo.

#### Scenario: Only done changed (AC1, AC3)
- **WHEN** `{"done":true}` is sent
- **THEN** the response is 200, the subtask is done, its title is unchanged and the todo's `updatedAt` is later

#### Scenario: Only title changed (AC3)
- **WHEN** only `title` is sent
- **THEN** `done` is unchanged

### Requirement: Delete a subtask
`DELETE /todos/{id}/subtasks/{subtaskId}` SHALL delete the subtask, update the todo's `updatedAt` and return 204 with no body. This is allowed whatever the todo's status.

#### Scenario: Subtask deleted (AC1)
- **WHEN** an existing subtask is deleted
- **THEN** the response is 204 and the todo no longer lists it

### Requirement: Subtask input and lookup errors
Subtask `title` MUST follow the todo title rules and `done` MUST be a boolean. A subtask is found only under its own todo. Rejected requests SHALL change nothing.

#### Scenario: Invalid title (AC5)
- **WHEN** `title` is missing on add, blank, `null` or not a string
- **THEN** the response is 400 `{"error":"Title is required"}`

#### Scenario: Title too long (AC5)
- **WHEN** `title` has 101 characters
- **THEN** the response is 400 `{"error":"Title must be 100 characters or less"}`

#### Scenario: Non-boolean done (AC5)
- **WHEN** `done` is `"true"`, `1` or `null`
- **THEN** the response is 400 `{"error":"Invalid request body"}`

#### Scenario: Unknown todo (AC5)
- **WHEN** any subtask endpoint uses an unknown or malformed todo id
- **THEN** the response is 404 `{"error":"Todo not found"}`

#### Scenario: Unknown subtask (AC5)
- **WHEN** `{subtaskId}` is unknown, malformed or belongs to another todo
- **THEN** the response is 404 `{"error":"Subtask not found"}`

### Requirement: DONE requires all subtasks done
A todo MUST NOT be set to `DONE` while any of its subtasks is not done.

#### Scenario: Open subtask (AC4, AC5)
- **WHEN** `PATCH /todos/{id}` sends `{"status":"DONE"}` while a subtask is not done
- **THEN** the response is 409 `{"error":"Complete all subtasks first"}` and nothing changes

#### Scenario: All done or none (AC4)
- **WHEN** every subtask is done, or there are none, and `DONE` is sent
- **THEN** the response is 200 with `status` `DONE`

### Requirement: A DONE todo stays complete
While a todo is `DONE`, the system MUST reject adding a subtask and setting a subtask's `done` to false, until the status is changed.

#### Scenario: Add to a DONE todo (AC4, AC5)
- **WHEN** a valid subtask is posted to a `DONE` todo
- **THEN** the response is 409 `{"error":"Todo is already done"}` and no subtask is added

#### Scenario: Reopen on a DONE todo (AC4, AC5)
- **WHEN** `{"done":false}` is sent for a subtask of a `DONE` todo
- **THEN** the response is 409 `{"error":"Todo is already done"}` and the subtask stays done

#### Scenario: Moved out of DONE (AC4)
- **WHEN** the status is first changed to `TODO` or `IN_PROGRESS`
- **THEN** adding and reopening subtasks succeed

#### Scenario: Other changes while DONE (AC1)
- **WHEN** a subtask of a `DONE` todo is renamed
- **THEN** the response is 200
