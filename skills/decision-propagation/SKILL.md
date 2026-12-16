---
name: decision-propagation
description: Use when the user changes a requirement, constraint, or design decision during ongoing planned or delegated work. Not for initial planning before tasks exist or minor local implementation details.
---

# Decision-Change Ripple Analysis & Propagation

When a user changes a decision mid-flight, pause affected work, replace superseded
statements across planning and coverage artifacts, and reconcile active workers before resuming.

## Entry conditions

- Use when the user modifies a requirement, constraint, interface, or scope choice
  after `.work/<task-id>/plan.md` or delegated task dispatches already exist.
- Do not use during initial greenfield planning before tasks exist, or for minor local
  implementation choices that do not alter task contracts or acceptance criteria.
- The coordinator pauses affected dispatches immediately and delegates artifact updates
  to an authorized `planner` (or `fixer`) via the standard `ROLE / GOAL / INPUTS /
  CONSTRAINTS / DONE WHEN / OUTPUT` contract, passing `.work/` file paths rather than
  editing plans inline or pasting full specs into prompts.
- Each participating worker loads `decision-propagation` via the native `skill` tool.

## Ripple analysis and pause protocol

Classify every task, artifact, and active subagent against the changed decision before
dispatching further work:

| Artifact / Worker | Impact | Action: PAUSE / UPDATE / BRIEF / REPLACE / UNAFFECTED |
|---|---|---|
| Pending dependent tasks | Contract or inputs invalidated | `PAUSE` dispatch in `.work/state.md` until artifacts are updated |
| `plan.md` & `coverage.md` | Contains superseded requirement or `AC-*` | `UPDATE` via planner; replace old text and revise `AC-*` mappings |
| Completed task outputs | Built against superseded specification | `UPDATE` status to `PENDING`/`PARTIAL` and schedule delta fix task |
| In-flight worker (affected) | Running with stale task brief | `BRIEF` explicitly with delta, or cleanly stop and `REPLACE` worker |
| Disjoint tasks / workers | Orthogonal to the changed decision | `UNAFFECTED`; allow execution to continue without interruption |

Never assume an in-flight worker automatically knows about a user decision change made
in the main session. If the platform cannot message or pause an in-flight worker, allow
it to finish, quarantine its output against the updated contract, and reconcile via a
targeted `fixer` or replacement `implementor` before coordinator acceptance.

## Contradiction removal and resumption

The updater writes a ripple summary to `.work/<task-id>/decision-ripple.md` (and updates
`plan.md` and `coverage.md` as authorized), returning only the short `STATUS / SUMMARY /
OUTPUT FILES / OPEN ISSUES` message after applying these four rules:

1. **Replace, do not append contradictions:** locate every superseded statement in
   `plan.md`, task briefs, and `coverage.md` and overwrite it with the current decision.
   Never leave conflicting instructions in the same artifact.
2. **Preserve unaffected scope:** touch only the tasks, files, and `AC-*` rows impacted
   by the change. Do not rewrite unrelated task specs or broaden scope without authorization.
3. **Invalidate stale evidence:** if an already-passed `AC-*` row is affected by the
   new decision, reset its `Status` in `coverage.md` from `PASS` back to `PLANNED` or
   `PARTIAL` until re-verified against the updated criteria.
4. **Resume from confirmation:** once the updater returns `STATUS: DONE` with the
   updated artifact paths, the coordinator updates `.work/state.md` and resumes affected
   dispatches using the revised task briefs.

## Example and red flags

Midway through an API implementation, the user changes authentication from session
cookies to Bearer JWTs. The coordinator keeps Task 3 (database schema, `UNAFFECTED`)
running, pauses Task 4 (auth middleware), and dispatches the planner to update `plan.md`
and `AC-2` in `coverage.md`. Completed Task 1 (cookie parser) is marked for replacement
before Task 4 resumes.

Red flags: appending a new requirement at the bottom of `plan.md` while leaving the
contradictory old requirement intact, assuming an in-flight subagent saw the user's chat
message, keeping stale `PASS` evidence on modified `AC-*` rows, or halting unrelated disjoint work.
Never silently expand scope beyond what the user's updated decision requires, and never
accept a pre-change worker output without checking it against the revised task contract
and updated `coverage.md` criteria.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/github/spec-kit/blob/main/templates/commands/clarify.md
