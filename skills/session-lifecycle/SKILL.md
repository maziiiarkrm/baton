---
name: session-lifecycle
description: Use when checking multi-task orchestration status, approaching the 150k-175k token handover threshold, or resuming a fresh coordinator session from .work/handover.md and .work/state.md. Not for single-turn edits or subagents executing an isolated task.
---

# Session Lifecycle & Context Budget Handover

Treat `.work/state.md` and `.work/handover.md` as the sole coordinator truth across
waves and session restarts. Pause and hand over before context approaches the 250k ceiling.

## Entry conditions

- Use in the main coordinator session when inspecting multi-task progress (`status`),
  preparing a context-budget transition (`handover`), or cold-starting a replacement
  coordinator session (`resume`).
- Do not use for single-turn edits, quick factual questions, or inside subagents
  executing an isolated task (subagents stop at ~150k and return `STATUS: PARTIAL`).
- Each participating session loads `session-lifecycle` with the native `skill` tool;
  do not assume parent-loaded skill context transfers across session boundaries.
- Maintain strict middleware discipline: pass `.work/` file paths, never pasted logs.

## Token budget watermarks

Check context usage after every few subagent returns and before dispatching a new wave:

| Tier | Token range | Action | Required coordinator behavior |
|---|---|---|---|
| `OK` | `<= 150k` | Continue | Normal wave dispatch; update `.work/state.md` after each return |
| `WARN` | `150k - 175k` | Prepare handover | Finish current wave; avoid starting large multi-agent waves |
| `HANDOVER` | `175k - 200k` | Handover required | Pause new dispatches; let in-flight workers finish; write `.work/handover.md` |
| `HARD_STOP` | `> 200k` (cap `250k`) | Immediate stop | Halt dispatch immediately; write `.work/handover.md` and start fresh session |

Subagents enforce a 150k target: if a worker approaches ~150k tokens, it writes its
progress to its assigned `.work/` output file and returns `STATUS: PARTIAL` with `NEXT`.

## Lifecycle operations (status, handover, resume)

Keep the coordinator small across all three lifecycle operations:

1. **`status` (check progress):** read `.work/state.md` and verify every listed output
   path exists on disk. Maintain the required state schema after every worker return:

| Field / Column | Required content in `.work/state.md` |
|---|---|
| `Goal:` | One-line statement of the overall user goal |
| `Task` | Stable task identifier (e.g., `Task 1`) |
| `Role` | Assigned role (`planner`, `implementor`, `reviewer`, `fixer`, `researcher`) |
| `Status` | `DONE`, `IN_PROGRESS`, `PENDING`, `PARTIAL`, `BLOCKED`, or `FAILED` |
| `Output` | Task-local `.work/` report path verified on disk |
| `Review cycles` | Integer count of review-to-fix cycles (`0` to `3`) |

2. **`handover` (package session at `150k-175k+`):** wait for in-flight workers to
   complete or cleanly pause so no state is half-written. Write `.work/handover.md`
   containing these exact sections, then give the user the path:
   - **Original Goal & Key Instructions:** verbatim constraints that still govern work.
   - **Task Status Summary:** current table or snapshot synced with `.work/state.md`.
   - **Output Paths:** paths to `.work/plan.md`, `coverage.md`, and task reports.
   - **Decisions Made:** concise rationale for architectural or scope choices.
   - **Open Issues / Blockers:** unresolved findings or pending user questions.
   - **Exact Next Step:** the next task ID and role to dispatch first.
3. **`resume` (cold-start coordinator):** a fresh session reads `.work/handover.md`
   and `.work/state.md` only. Do not re-read completed task reports or source files
   unless the next dispatch requires a specific path. Resume from the exact next step
   using standard `ROLE / GOAL / INPUTS / CONSTRAINTS / DONE WHEN / OUTPUT` contracts.

## Example and red flags

After completing Tasks 1 and 2, the coordinator checks context and sees `168k` tokens
(`WARN` approaching `HANDOVER`). It updates `.work/state.md`, writes `.work/handover.md`
naming `Task 3 (implementor)` as the exact next step, and instructs the user to start a
fresh session. The new coordinator reads only `handover.md` and `state.md` and dispatches Task 3.

Red flags: launching a new wave above `175k` tokens, handing over while subagents are
mid-write, re-reading all completed `.work/` reports on resume, skipping `.work/state.md`
updates between waves, or omitting `Exact Next Step` from `.work/handover.md`.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/resuming.md
- https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md
