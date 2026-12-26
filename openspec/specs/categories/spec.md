# categories Specification

## Purpose

Categories let a user group todos. This capability covers creating, listing and deleting them.

## Requirements

### Requirement: Create a category
`POST /categories` SHALL create a category with an app-set unique `id` and the given `name`, and return 201 with `{"id", "name"}`.

#### Scenario: Category created (AC1)
- **WHEN** `POST /categories` is sent with `{"name":"Work"}`
- **THEN** the response is 201 with a string `id` and `name` `Work`

### Requirement: Category name validation
The `name` MUST be a string that is not empty or only spaces, and MUST be unique ignoring case. A rejected request SHALL create nothing.

#### Scenario: Missing, blank or non-string name (AC5)
- **WHEN** `name` is missing, `null`, `""`, `"   "` or a number
- **THEN** the response is 400 `{"error":"Category name is required"}`

#### Scenario: Duplicate name in another case (AC5)
- **WHEN** `Work` exists and `POST /categories` is sent with `{"name":"wORK"}`
- **THEN** the response is 409 `{"error":"Category already exists"}`

### Requirement: List categories
`GET /categories` SHALL return 200 with `{"data": [...]}` holding every category in creation order.

#### Scenario: Listing (AC1)
- **WHEN** two categories were created and `GET /categories` is sent
- **THEN** the response is 200 and `data` holds both, oldest first

#### Scenario: No categories (AC1)
- **WHEN** none exist
- **THEN** the response is 200 `{"data":[]}`

### Requirement: Delete a category
`DELETE /categories/{id}` SHALL delete an unused category and return 204 with no body.

#### Scenario: Unused category deleted (AC1)
- **WHEN** no todo uses the category and it is deleted
- **THEN** the response is 204 and it is no longer listed

#### Scenario: Unknown or malformed id (AC5)
- **WHEN** `{id}` matches no category, for example `999` or `abc`
- **THEN** the response is 404 `{"error":"Category not found"}`

### Requirement: A category in use cannot be deleted
The system MUST refuse to delete a category used by any todo, whatever the todo's status.

#### Scenario: Category in use (AC4, AC5)
- **WHEN** a todo has the category and `DELETE /categories/{id}` is sent
- **THEN** the response is 409 `{"error":"Category is in use"}` and the category remains

#### Scenario: Category freed (AC4)
- **WHEN** every todo using it was deleted or moved off it
- **THEN** deleting it returns 204
