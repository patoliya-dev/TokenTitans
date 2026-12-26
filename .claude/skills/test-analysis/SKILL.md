---
name: test-analysis
description: Turn an OpenSpec change's requirements into a short, traceable list of test scenarios and show which are already covered. Use when planning tests or checking coverage for a change. Does not write or run tests.
argument-hint: <change-name>
---
# Test analysis

Input: the change name. Read `openspec/changes/<change-name>/specs/`, plus the acceptance criteria if they were given.

1. **List behaviours.** Take each requirement and `#### Scenario`, with its criterion ID (`AC1`). If a criterion has no scenario, list it as a gap. If the expected result is not stated, list a question; do not invent one.
2. **Derive cases.** For each behaviour take the normal path, then only the cases that apply:
   - limits: 0, 1, max, max+1
   - input: missing, null, blank, wrong type, malformed
   - state: not found, duplicate, wrong status, empty list, ordering ties
   - contract: exact status code, message and field names
   - security, where input is accepted: quotes and SQL text stored as plain data, `%` and `_` in searches, malformed or oversized body, unknown extra fields, no internals in error messages, access rules if any, a write with a foreign `Origin`
   - startup, when the change creates an app or touches its settings: default `HOST`, invalid `PORT`, a database briefly locked by another connection
   - regression: existing features and existing data the change touches
3. **Choose the level.** Use the lowest level that proves the behaviour and that the project already uses: unit for pure logic, integration for storage, API for request and response contracts. Do not add a framework.
4. **Match against existing tests.** Search test names and assertions. Mark a case covered only if a test asserts the expected result.
5. **Trim.** Merge cases that would fail for the same reason.

Output one line per case, then gaps and questions:

```
AC1 | API | <input or state> -> <exact expected result> | covered: <test name> / MISSING
```
