---
name: parallel-conflict-check
description: Use when dispatching 2+ concurrent implementor or fixer subagents to verify disjoint file, module, and shared-interface boundaries before wave launch. Not for sequential single-agent tasks or read-only research/review waves.
---

# Parallel Task Conflict & Disjointness Check

Verify disjoint write scopes and interface boundaries before launching concurrent
implementors or fixers. Serialize or isolate any task pair that shares files or contracts.

## Entry conditions

- Use before dispatching 2 or more concurrent `implementor` or `fixer` subagents in
  the same wave (maximum 3–4 concurrent subagents per wave).
- Not for single-agent sequential execution, initial planning, or read-only waves
  (`researcher` or `reviewer` tasks writing only to separate `.work/` output files).
- Load `parallel-conflict-check` via the native `skill` tool when preparing a parallel
  wave or delegating pre-flight conflict analysis to a planner.
- Preserve middleware boundaries: inspect task briefs and `.work/plan.md` paths rather
  than reading full source files in the coordinator session.

## Pre-dispatch conflict scan

Inspect each candidate task's `CONSTRAINTS` (allowed files), directory/module footprint,
and produced/consumed exports or schemas. Record a ruling for every task pair in
`.work/<task-id>/plan.md` (or `.work/<task-id>/conflict-scan.md`) before dispatching the wave:

| Task Pair | Target Files | Shared Module / Interface | Ruling: PARALLEL / SERIALIZE / WORKTREE |
|---|---|---|---|
| `Task A vs Task B` | Disjoint file lists | None | `PARALLEL` (safe in shared workspace) |
| `Task A vs Task C` | Same file or directory module | Shared helper or barrel export | `SERIALIZE` (run C after A is accepted) |
| `Task B vs Task D` | Disjoint files, coupled schema | Producer B exports contract used by D | `SERIALIZE` (or `WORKTREE` with frozen stub) |

Apply these three disjointness checks across all candidate pairs:

1. **Direct file overlap:** two tasks list the same file path in `CONSTRAINTS` -> `SERIALIZE`.
   Never allow two active subagents in the same worktree to edit the same file.
2. **Module / directory overlap:** two tasks edit tightly coupled files in the same module
   directory or barrel export (`index.js`, `package.json`, shared config) -> `SERIALIZE`
   or isolate in separate git worktrees (`WORKTREE`) only when changes are orthogonal.
3. **Producer / consumer interface dependency:** Task B consumes a function signature,
   schema, or artifact produced by Task A -> `SERIALIZE` so Task A finishes implementation,
   passes review, and locks its interface before Task B starts.

## Resolution and mid-wave collision recovery

Every worker prompt in a parallel wave must use the standard `ROLE / GOAL / INPUTS /
CONSTRAINTS / DONE WHEN / OUTPUT` contract and return `STATUS / SUMMARY / OUTPUT FILES /
OPEN ISSUES` (`NEXT` if partial or blocked):

- **When `PARALLEL`:** dispatch the disjoint tasks concurrently using explicit file
  whitelists and `must not touch` lists in each task's `CONSTRAINTS`.
- **When `SERIALIZE`:** keep the dependent task `PENDING` in `.work/state.md` until the
  prerequisite task completes implementation, review, and coordinator acceptance.
- **When `WORKTREE`:** assign isolated git worktrees so concurrent edits cannot overwrite
  each other, and schedule an explicit merge and verification task afterward.
- **Mid-wave collision recovery:** if a subagent violates scope or two parallel workers
  unexpectedly touch the same file, stop the wave immediately, reject or revert the
  out-of-scope edit, update `.work/state.md`, and re-run the conflicting tasks sequentially.

## Example and red flags

A plan defines Task 1 (`rules/*.md`), Task 2 (`skills/*/SKILL.md`), Task 3 (`lib/validators.js`),
and Task 4 (`index.js` re-exporting `lib/validators.js`). The pre-dispatch scan rules
Tasks 1, 2, and 3 `PARALLEL` (strictly disjoint paths and interfaces) and rules Task 4
`SERIALIZE` behind Tasks 1–3 because it consumes their exports and skill registrations.

Red flags: launching parallel implementors with vague file globs, running two tasks that
both edit `index.js` or `README.md` in the same workspace, ignoring producer/consumer
interface coupling, or attempting manual conflict merges inside the coordinator session.
Never skip the pre-dispatch conflict table when a wave contains 2 or more write roles.
If a task's file list is unknown at planning time, dispatch a read-only researcher first
to pin down the exact file scope before scheduling parallel implementation.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/preflight.md
- https://github.com/obra/superpowers/blob/main/skills/dispatching-parallel-agents/SKILL.md
