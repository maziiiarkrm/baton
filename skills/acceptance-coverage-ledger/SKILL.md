---
name: acceptance-coverage-ledger
description: Use when creating, updating, or auditing .work/<task-id>/coverage.md for multi-task implementation plans to map AC-* IDs, separate planned checks from executed evidence, and detect scope creep. Not for quick questions or single small edits.
---

# Acceptance Coverage Ledger

Track every user requirement with a stable `AC-*` identifier from planning through final
review. Separate planned verification from executed evidence, and reject unmapped scope creep.

## Entry conditions

- Use on substantial multi-task implementation plans when creating the initial ledger,
  updating task evidence after implementation, or running the final coverage audit.
- Do not require a coverage ledger for quick factual questions, explanations, or a
  single small localized edit.
- The coordinator delegates ledger creation to the `planner`, evidence updates to the
  authorized `implementor`/`fixer` (or planner), and final verification to the `reviewer`.
  Each worker loads `acceptance-coverage-ledger` via the native `skill` tool and passes
  `.work/` file paths rather than pasting full artifacts into the coordinator session.

## Ledger schema and lifecycle

Store the canonical ledger in `.work/<task-id>/coverage.md` with this exact table structure:

| ID | Criterion | Task(s) | Planned Verification | Status | Executed Evidence |
|---|---|---|---|---|---|
| `AC-1` | Concise testable requirement | `Task 1, Task 3` | Command or inspection check | `PLANNED` / `PARTIAL` / `PASS` / `FAIL` / `BLOCKED` | Concrete test output + `.work/` report path |

Follow four lifecycle rules across the workflow:

1. **Plan (`planner`):** extract every explicit acceptance criterion from the user goal,
   assign stable `AC-1..AC-N` IDs, map each criterion to one or more tasks, define the
   `Planned Verification` command or check, and initialize `Status` to `PLANNED` with
   `Executed Evidence` set to `Pending implementation`.
2. **Update (`implementor` / `fixer`):** as tasks complete and tests run, record the
   actual verification outcome and output file paths under `Executed Evidence`. Never
   mark a row `PASS` or `DONE` while `Executed Evidence` is blank, `Pending`, or merely
   repeats the `Planned Verification` string.
3. **Sync on changes (`planner`):** if the user modifies requirements mid-flight, update
   affected `AC-*` rows and reset invalidated `PASS` rows back to `PLANNED` or `PARTIAL`.
4. **Preserve honesty:** if a test tool or environment is unavailable, mark the row
   `BLOCKED` or `PARTIAL` and record the exact limitation in `Executed Evidence`. Never
   fabricate test runs or claim complete coverage without executed evidence.

## Final audit: uncovered criteria and scope creep

Before completing the workflow, dispatch a read-only `reviewer` using the standard
`ROLE / GOAL / INPUTS / CONSTRAINTS / DONE WHEN / OUTPUT` contract with `plan.md`,
`coverage.md`, and the task report paths to audit both directions:

- **Forward check (uncovered criteria):** flag any `AC-*` row with zero mapped tasks,
  status still `PLANNED`/`FAIL`/`BLOCKED`, or `PASS` lacking concrete executed evidence.
- **Reverse check (scope creep):** verify every task in `plan.md` and every modified
  file in task reports maps back to at least one authorized `AC-*` criterion. Flag
  unrequested features or tasks not backed by a user requirement.
- **Reviewer boundary:** the reviewer is strictly read-only across the repository and
  writes findings only to its `.work/` report, returning `STATUS / SUMMARY / OUTPUT FILES /
  OPEN ISSUES`; delegate authorized fixes to a `fixer` or `planner`.

## Example and red flags

A planner maps 4 user requirements to `AC-1..AC-4` in `.work/auth/coverage.md`. After
Task 1 finishes, the implementor updates `AC-1` with `Executed Evidence: node --test
tests/auth.test.mjs (6 pass) — see .work/auth/task-1-report.md`. During final audit,
the reviewer catches an unmapped `Task 5 (add telemetry)` as scope creep and flags `AC-4`
because its evidence column copied the planned command without a test result.

Red flags: marking `PASS` with `Pending` or copied `Planned Verification` text, tasks in
`plan.md` that map to no `AC-*` ID, reviewer directly editing `coverage.md`, or claiming
all criteria pass when verification was skipped.
Never invent numerical coverage percentages to mask an unverified criterion; a single
unverified `AC-*` row keeps the overall delivery partial or blocked until resolved or
explicitly waived by the user.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md
