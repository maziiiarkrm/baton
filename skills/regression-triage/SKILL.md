---
name: regression-triage
description: Use when a task enters review-to-fix cycle 2 or 3, returns FAILED twice, or exhibits cross-cycle fix oscillation. Not for first-round minor review fixes or greenfield implementation.
---

# Fix-Loop Oscillation & Root-Cause Triage

Stop blind retry loops. Compare prior attempt diffs to isolate the root cause before
allowing a final targeted fix, splitting the task, or escalating at the three-cycle cap.

## Entry conditions

- Trigger when a task enters review-to-fix cycle `2` or `3`, when a subagent returns
  `STATUS: FAILED` twice on the same task, or when a fix exhibits oscillation (fixing
  finding A breaks previously passing behavior B or reopens an earlier finding).
- Do not use for cycle `1` routine review findings or initial greenfield implementation.
- The coordinator delegates root-cause triage to a read-only `researcher` or `reviewer`
  (or requires a triage section before a `fixer` edits code) using the standard
  `ROLE / GOAL / INPUTS / CONSTRAINTS / DONE WHEN / OUTPUT` contract, passing `.work/`
  report paths from all prior cycles rather than pasting logs or inspecting source directly.
- Each participating worker loads `regression-triage` via the native `skill` tool.

## Cross-cycle oscillation and root-cause triage

Before any cycle `2` or `3` code edit occurs, compile a cross-cycle comparison table in
`.work/<task-id>/triage.md` and return the short `STATUS / SUMMARY / OUTPUT FILES / OPEN ISSUES` summary:

| Cycle | Attempted Diff | Addressed | Regressed / Reopened | Root-Cause Hypothesis | Next Action |
|---|---|---|---|---|---|
| `Cycle 1` | Files/lines changed in fix 1 | Findings resolved | New failure or reopened issue | Why fix 1 was incomplete | Led to Cycle 2 |
| `Cycle 2` | Files/lines changed in fix 2 | Findings resolved | Oscillating test or side effect | Shared coupling or wrong assumption | `TARGETED_FIX` / `SPLIT_TASK` / `ESCALATE` |

Follow four diagnostic rules during triage:

1. **Read-only diagnosis first:** inspect the task brief, reviewer reports from every
   prior cycle, and the exact diffs attempted so far. Identify what invariant is
   fighting the fix before touching any source file.
2. **Detect oscillation:** if Cycle 2 reverted or broke a behavior that passed in
   Cycle 1, flag an architectural coupling or contradictory requirement rather than a
   coding typo.
3. **Formulate a falsifiable hypothesis:** state the single root cause that explains
   both the original finding and the regression, citing file paths and line numbers.
4. **Select the bounded action:** choose `TARGETED_FIX` only if the root cause is local
   and fits within the task's `CONSTRAINTS` and remaining cycle budget; choose
   `SPLIT_TASK` if the task is oversized or spans coupled modules; choose `ESCALATE` if
   requirements conflict or the cap is reached.

## Three-cycle breaker and escalation

Enforce the hard loop limits from `rules/sub-agent-driven.md`:

- **Two `FAILED` returns on the same task:** never re-send the identical prompt a third
  time. Run triage to split the task into smaller units (`SPLIT_TASK`) or escalate.
- **Cycle 2 (`1` fix remaining):** dispatch the `fixer` only with the completed
  `.work/<task-id>/triage.md` path and explicit instructions addressing the root cause.
- **Cycle 3 cap reached (`3` review-to-fix cycles exhausted):** trip the circuit breaker
  immediately. Stop dispatching fixers, update `.work/state.md` to `BLOCKED`, and
  escalate to the user with a concise summary and the path to `.work/<task-id>/triage.md`.

## Example and red flags

In Cycle 1, a fixer updates a parser regex to pass edge case A, breaking edge case B.
In Cycle 2, adjusting the regex fixes B but reopens A. Triggering `regression-triage`,
a researcher compares both diffs in `.work/parser/triage.md`, proves a single regex
cannot handle nested tokens without a tokenizer pass, and recommends `SPLIT_TASK`
instead of a blind third regex tweak.

Red flags: retrying the exact same prompt after two `FAILED` returns, patching symptom
lines in Cycle 2 without reading Cycle 1's report, exceeding 3 review-to-fix cycles, or
letting the coordinator debug source code directly.
Never reset a task's `Review cycles` counter in `.work/state.md` to bypass the 3-cycle
circuit breaker; only a genuine task split (`SPLIT_TASK`) or user-approved architectural
change starts a fresh task lifecycle.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/fix-loop.md
- https://github.com/obra/superpowers/blob/main/skills/systematic-debugging/SKILL.md
