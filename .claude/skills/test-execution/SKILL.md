---
name: test-execution
description: Find and run a project's existing automated tests and report the actual results, separating application failures from environment problems. Use when tests need to be run or a test failure needs classifying. Does not write tests or fix code.
argument-hint: [app folder or test file]
---
# Test execution

1. **Find the command.** Use the one in the `coding-standards` skill for apps in `projects/`. Otherwise read the project's own manifest scripts, then its README. Never invent a command or install a new test tool. If there are no tests or no command, say so.
2. **Check the environment.** Compare the runtime version with the one the project requires. If it does not match, report an environment problem instead of running.
3. **Run.** Start with the relevant test files if the project's runner supports it, then run the full suite once. Keep only the totals and failing output, but preserve the real exit code: do not hide it behind a pipe.
4. **Classify each failure.**
   - **Application**: an assertion about specified behaviour fails, or the app crashes on valid use.
   - **Test**: the test contradicts the spec, or depends on order, time or another test.
   - **Environment**: wrong runtime, failed install, port in use, missing variable, network or permission.

   Rerun a failing test once on its own when the cause is unclear. If the result changes, report it as flaky, not as passed.
5. **Stop** any process you started. Files in `/tmp` can stay.

Output:

```
Run: <exact command> (exit <code>) -> <passed>/<total>, <failed> failed, <skipped> skipped
Failure: <test name> | application / test / environment / flaky | <key error line> | <file:line>
```

If nothing ran, give the reason. Never estimate totals.
