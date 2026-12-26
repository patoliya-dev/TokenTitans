---
name: bug-report
description: Write a short, reproducible bug report with severity, steps, expected and actual results, and evidence. Use when a test or manual check shows an application defect. Does not fix it or post it anywhere.
argument-hint: <failing test or observed problem>
---
# Bug report

1. **Reproduce first.** Get the failure again with the fewest steps. If you cannot, mark it `not reproduced` and give what was observed.
2. **Confirm it is a defect.** The expected result must come from a spec, criterion or existing documented behaviour; name it. If nothing states it, raise a question instead. Environment failures are not bugs.
3. **One report per cause.** List other symptoms of the same cause under it.
4. **Set severity by effect on users.**
   - `CRITICAL`: security hole, data loss, or the app or main feature does not work
   - `HIGH`: a criterion is not met, a regression, or wrong results in normal use
   - `MEDIUM`: wrong behaviour in an uncommon case
   - `LOW`: minor, with little effect
5. Leave secrets and personal data out of the evidence.

```
BUG-<n> <SEVERITY> - <what goes wrong, in one line>
Requirement: <AC or spec requirement>
Steps: <numbered; exact request, input or command>
Expected: <exact result>
Actual: <exact result>
Evidence: <failing test name, key error line>
Affected files: <file:line, or "suspected: ...">
```
