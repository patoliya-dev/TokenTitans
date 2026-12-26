---
name: coding-standards
description: Stack, structure, conventions and test commands for apps in projects/. Use when writing, testing or reviewing application code.
---
# Coding standards

## Stack
Node.js 22.20+, JavaScript ES modules, Express 5, SQLite through built-in `node:sqlite`, tests with built-in `node:test` and `fetch`. Do not add a dependency when Node already does the job.

## Structure of `projects/<app-name>/`
- `package.json`, `package-lock.json`
- `src/server.js` - reads env and listens; `src/app.js` - `createApp(db)`, with no listening
- `src/db.js` - opens the database and runs migrations
- `src/routes/` - HTTP only; `src/services/` - business rules; `src/repositories/` - SQL only
- `src/validation.js`, `src/errors.js` - shared validators, and `AppError(status, message)` with one error handler
- `test/*.test.js`, `test/helpers.js`

## Commands (from the repo root)
- Install and start: `npm start --prefix projects/<app-name>`
- Install and test: `npm test --prefix projects/<app-name>`

`prestart` and `pretest` run `npm install --no-audit --no-fund`, so each works from a fresh clone. `PORT` defaults to 8080. `DB_PATH` defaults to `data/app.db` inside the app folder, whatever the working directory. Create the folder if missing. `.nvmrc` in the repo root pins the Node version; run `nvm use` first.

## Working fast
Commands outside a safe list wait for the user to click Allow, so avoid needing one:
- Create and change files with Write and Edit, several per message. Never use `cat >`, `sed -i` or Python scripts for that.
- Run plain commands: `npm test`, `node`, `curl` to localhost, `git status`. Avoid `rm`, `pkill`, `tar` and shell functions. Stop a server you started with `kill $!`. Files in `/tmp` can stay.
- Never wait on a command without a time limit: use `timeout 60` for anything that could hang.

## Startup
- Check settings before listening. `PORT` must be a whole number from 1 to 65535; otherwise print one clear line and exit with code 1.
- The README lists every setting with its default, and one working example request.

## API
- JSON in and out, camelCase fields. Errors are always `{"error": "<message>"}`, including unknown routes and unexpected errors (500 `Internal server error`, details only in the log).
- A body that is not a JSON object is treated as an invalid body.
- Check types before using a value; wrong-type input gives the field's 400 message, never a 500.
- Validate everything before writing anything. In PATCH, tell a missing field from `null`.
- Check that dates are real calendar dates. Store and return times as UTC ISO 8601.
- An id that is malformed or unknown is simply not found.
- Reuse one validator and one message constant per rule.

## Data
- Open SQLite with a busy `timeout` of 5000 ms, so a short lock by another program waits instead of returning 500.
- Parameterised SQL only. Sort columns come from a fixed allow-list. Escape `%` and `_` in LIKE searches.
- Turn on foreign keys. Use a transaction when one action makes several writes.
- Change the schema only by adding a numbered migration tracked with `PRAGMA user_version`. Never edit an old migration; existing data must survive.
- Give every list a deterministic order, with creation order as the tie-breaker.

## Security
- Treat body, query, path and header values as untrusted. Copy only the known fields from a body; never pass or spread the whole object into a query or record.
- Malformed JSON returns the invalid-body 400. Keep a body size limit, and return a JSON error when it is exceeded.
- Never return or log secrets, tokens or passwords. Never return stack traces, SQL or file paths.
- No secrets in code, tests or fixtures: read them from the environment and list the names in `.env.example`.
- Never build shell commands, file paths, regular expressions or code from user input.
- Disable the `x-powered-by` header.
- If the ticket defines access rules, enforce them on the server for every route that reaches the data.
- A ticket's stated behaviour wins over these defaults. If it would open a security hole, raise it instead of building it.

## Tests
- Each test file starts the app on port 0 with its own temporary database, and closes and deletes both afterwards.
- The `test` script is `node --test --test-timeout=30000 --test-force-exit "test/*.test.js"`. Both flags are needed: without them one hanging request stalls the whole run.
- Test through HTTP. Tests must not depend on each other, the real clock's date or the network.

## Style
Small functions, clear names, `const` by default, no dead code. Comments explain why, not what.
