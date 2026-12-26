# api-service Specification

## Purpose

Behaviour shared by the whole API: error format, request bodies, persistence and how the app is run and tested.

## Requirements

### Requirement: Error format
Every error SHALL be JSON `{"error": "<message>"}` with no stack trace, SQL or file path. Unknown routes return 404 `Not found`, bodies over 100 KB return 413 `Request body too large`, and unexpected failures return 500 `Internal server error`.

#### Scenario: Unknown route (AC5)
- **WHEN** `GET /nope` is sent
- **THEN** the response is 404 `{"error":"Not found"}`

#### Scenario: Oversized body (AC5)
- **WHEN** a body over 100 KB is sent
- **THEN** the response is 413 `{"error":"Request body too large"}`

### Requirement: Invalid request body
`POST` and `PATCH` endpoints MUST reject a body that is not a JSON object.

#### Scenario: Not a JSON object (AC5)
- **WHEN** the body is `{bad`, `[]`, `"text"` or absent
- **THEN** the response is 400 `{"error":"Invalid request body"}`

### Requirement: Data persists
Categories, todos and subtasks SHALL survive an app restart.

#### Scenario: Restart (AC6)
- **WHEN** data is created and the app is stopped and started with the same database
- **THEN** the same data is returned

### Requirement: Run and test from a fresh clone
`npm start --prefix projects/todo-api` SHALL install and start the app on port 8080 by default, and `npm test --prefix projects/todo-api` SHALL install and run the tests. The app README MUST state both.

#### Scenario: Start (AC7)
- **WHEN** the start command is run on a fresh clone
- **THEN** the API answers on port 8080

#### Scenario: Test (AC7, AC8)
- **WHEN** the test command is run on a fresh clone
- **THEN** tests covering AC1 to AC5 run and all pass

#### Scenario: Invalid port (AC7)
- **WHEN** `PORT` is not a whole number from 1 to 65535
- **THEN** one clear line is printed and the process exits with code 1
