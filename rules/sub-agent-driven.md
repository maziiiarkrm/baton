---
name: subagent-orchestrator
description: Run multi-step or large cross-module tasks as a pure orchestrator. The main session only dispatches work to subagents via the host's native subagent or Task tool (or with superpowers skills when superpowers is installed), collects short results, and hands them to the next subagent, never doing the work itself. Enforces a 250k token ceiling per subagent and for the main session, with handover to a fresh session when the budget is near. Use this skill ONLY when the task spans several distinct implementation steps, touches multiple modules (>2 files across modules), or would otherwise grow one session's context. Do NOT use for quick questions, read-only investigations, system/process diagnostics, single-area bug fixes, or simple 1-2 file tasks — execute those directly in the main session.
---

# Subagent Orchestrator

For substantial, multi-module tasks, the main session is **middleware**. It routes input to subagents, receives their results, and routes those results to the next subagent. Do not spawn Planner -> Implementor -> Reviewer subagent chains for quick questions, read-only investigations, diagnostics, or 1–2 file tasks (which bloats session tables and polling overhead).

## Core rules

1. **Delegate substantial multi-step work.** When a task qualifies for orchestration, planning detail, implementation, review, fixing, research, and testing run in subagents. When superpowers is installed and a matching skill is available (e.g. `superpowers:subagent-driven-development` for sequential task execution and `superpowers:dispatching-parallel-agents` for independent parallel work), invoke it instead of improvising; otherwise dispatch subagents directly using the host's native subagent or `Task` tool.
2. **Pass references, not content.** Subagents write full output to files under `.work/<task-id>/`. The main session passes **file paths** between subagents, never pasted code, logs, or documents.
3. **Keep the main session small.** During orchestrated runs, it only reads: the user's input, each subagent's short return message, and the state file. It never opens source files or large outputs itself.
4. **Respect the token budget** (see below). Neither the main session nor any subagent may exceed 250k tokens.
5. **Never use file-editing tools on large generated data or JSON artifacts.** Do not use `write`, `edit`, or `patch` on large generated files or JSON artifacts (`>100 KB`, lockfiles, build outputs, or `graphify-out/*.json` / `.graphify_*.json`), because tool inputs/diffs are stored verbatim in session history and bloat the database. Always generate or update large data/JSON files via shell or Python scripts (`python3 -c ...`, `jq`, `node -e`).
6. **Prevent orphaned background processes after shell timeouts.** Foreground `shell` commands that hit their timeout may move to the background instead of stopping. Prefer scoped lint/test commands over whole-repo runs, never leave linters, test runners, or watchers (`eslint`, `nx`, `jest`, `vitest`, `tsc --watch`, `graphify --watch`) running in the background after a timeout, and check `ps` / terminate leftover runaway processes (`kill -TERM`) before completing a task.

### What the main session MAY do directly
- Execute read-only investigations, diagnostics, quick questions, and simple 1–2 file edits or bug fixes directly without spawning subagents.
- Ask the user clarifying questions.
- Run trivial commands (`git status`, listing `.work/`) to check state.
- Validate a result's *shape* (status present, `NEXT` present when `PARTIAL`/`BLOCKED`, word count `<= 300`, `OUTPUT FILES` exist on disk, and role write scope respected).
- Make accept / reject / escalate decisions.
- Write and update `.work/state.md` and `.work/handover.md` (via `session-lifecycle` when needed).

Anything beyond that in a multi-step orchestrated task goes to a subagent.

## Roles

| Role | Does | Write Scope & Limits (`role-scope-guardrails`) |
|---|---|---|
| Planner | Breaks the goal into small tasks with inputs, outputs, dependencies, and `AC-*` coverage | Writes `.work/<task-id>/plan.md` and `coverage.md` only; no product/source edits |
| Implementor | Builds exactly one task | Edits only files listed in its task `CONSTRAINTS` plus its assigned `.work/` report |
| Reviewer | Reviews the implementor's result and coverage | **Strictly read-only** across repo; writes only its assigned `.work/` review report |
| Fixer | Resolves reviewer findings | Edits only files implicated by reviewer findings and listed in `CONSTRAINTS` plus its `.work/` report |
| Researcher | Explores code or docs, answers specific questions, or prepares A/B snapshots | **Strictly read-only** across repo; writes only its assigned `.work/` research/gap/snapshot files |

Use a stronger model for planning and implementation and a lighter one for exploration and review where the platform allows it.

## Subagent task contract

Every subagent prompt contains these sections, because a subagent has none of the main session's context:

```
ROLE: <planner | implementor | reviewer | fixer | researcher>
GOAL: <one sentence>
INPUTS: <file paths only>
CONSTRAINTS: <files it may touch, files it must not touch, budget rules below>
DONE WHEN: <objective completion criteria>
OUTPUT: write full details to <path>; return only the summary below
```

### Required return format (max ~300 words)

```
STATUS: DONE | PARTIAL | BLOCKED | FAILED
SUMMARY: <what was done, 3-6 lines>
OUTPUT FILES: <paths>
OPEN ISSUES: <short list or "none">
NEXT: <what remains, only if PARTIAL or BLOCKED>
```

Contract validation (`contract-validation`): `STATUS: PARTIAL` or `BLOCKED` requires a non-empty `NEXT` field, every path in `OUTPUT FILES` must exist on disk, and the return message must stay `<= 300` words. If a subagent returns anything else, the main session asks it once to reformat from its output file without reading the full output itself.

## Token budget (250k hard ceiling)

Token counts cannot be measured exactly, so enforce 4-tier watermarks (`context-budget-handover`):

| Tier | Token Range | Action |
|---|---|---|
| `OK` | `<= 150k` | Normal target for both main session and subagents |
| `WARN` | `150k–175k` | Prepare `.work/handover.md`; subagents stop and return `STATUS: PARTIAL` with `NEXT` |
| `HANDOVER` | `175k–200k` | Handover required before dispatching the next wave (`session-lifecycle`) |
| `HARD_STOP` | `> 200k` | Immediate stop before the 250k hard ceiling; write `.work/handover.md` and start a fresh session |

- **Subagents** stay small by design: one task per subagent, targeted line ranges or `grep` instead of whole large files, no pasted logs, ~15 files max per task (split oversized tasks in planning), and stop with `STATUS: PARTIAL` + `NEXT` if approaching `150k`.
- **Main session:** check context usage after every few subagent returns and before dispatching a new wave. At ~60–70% of budget (`150k–175k`), trigger a handover.

## Handover and new main session

When the main session reaches the handover threshold, or the user asks for it:

1. Finish or cleanly pause in-flight subagents (no half-written state).
2. Write `.work/handover.md`:
   - Original goal and the user's key instructions, verbatim where they matter.
   - Current status per task (from `.work/state.md`): done / in progress / pending / blocked.
   - Paths to every relevant output file.
   - Decisions made and why (short).
   - Known issues and open questions.
   - The exact next step and which role to dispatch.
3. Tell the user the handover is ready and give them the path.
4. **Start a new session as the new main session.** It reads `.work/handover.md` and `.work/state.md`, then continues the loop. It does not re-read earlier outputs unless a task requires it.

## State file

Maintain `.work/state.md`, updated after every subagent return:

```
# State
Goal: <one line>
| Task | Role | Status | Output | Review cycles |
|------|------|--------|--------|---------------|
```

This makes the workflow resumable at any point and feeds the handover document.

## Workflow loop

1. **Plan:** dispatch a planner. Receive `.work/<task-id>/plan.md` and `coverage.md`.
2. **Implement:** dispatch implementors per task. Before launching 2+ concurrent implementors or fixers, run `parallel-conflict-check` to verify **disjoint files, modules, and interfaces**; otherwise serialize or isolate in git worktrees. Max 3–4 concurrent subagents.
3. **Review:** dispatch a reviewer per completed task with the task spec and result paths.
4. **Fix:** if the reviewer reports findings, dispatch a fixer with the findings file. Then review again.
5. **Accept:** when the review is clean, the main session marks the task done and moves to the next one.
6. **Repeat** until all tasks are done, then dispatch a final reviewer for an overall check.

## Failure and loop control

- **Max 3 review -> fix cycles per task.** On review->fix cycle #2 or #3, or when cross-cycle fix oscillation appears (fixing A breaks B), load `regression-triage` to require a root-cause triage brief before allowing a final targeted fix. After 3 cycles, stop and escalate to the user with a short summary and file paths.
- A subagent that returns `FAILED` twice on the same task: trigger `regression-triage`, then split the task or escalate. Never retry the same prompt blindly.
- `BLOCKED`: resolve the blocker (ask the user, or dispatch a researcher via `iterative-context-retrieval`), then re-dispatch.
- `PARTIAL`: dispatch a continuation subagent with the previous output file plus the `NEXT` list.
- Conflicting edits between parallel subagents: stop the wave, serialize the conflicting tasks (`parallel-conflict-check`).

## Anti-patterns

- Spawning Planner/Implementor/Reviewer subagent chains for read-only investigations, diagnostics, or 1–2 file fixes.
- Using `write`, `edit`, or `patch` tools on large generated data or JSON files (`>100 KB`), or leaving timed-out background `shell` processes (`eslint`, `nx`, `jest`, `vitest`, watchers) running.
- Reading source files or full outputs in the main session "just to check" during an orchestrated multi-task workflow.
- Pasting subagent output into the next subagent's prompt instead of passing a path.
- Letting a reviewer or researcher edit product code.
- Giving a subagent several unrelated tasks.
- Continuing past the hard stop instead of handing over.
- Skipping the state file update.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md
- https://github.com/obra/superpowers/blob/main/skills/dispatching-parallel-agents/SKILL.md
- https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md
