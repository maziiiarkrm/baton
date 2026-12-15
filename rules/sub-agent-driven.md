---
name: subagent-orchestrator
description: Run multi-step or large tasks as a pure orchestrator. The main session only dispatches work to subagents via the host's native subagent or Task tool (or with superpowers skills when superpowers is installed), collects short results, and hands them to the next subagent, never doing the work itself. Enforces a 250k token ceiling per subagent and for the main session, with handover to a fresh session when the budget is near. Use this skill whenever the task has several steps or roles (plan, implement, review, fix), touches many files, or would otherwise grow one session's context, even if the user does not say "subagent" or "orchestrate". Do NOT use for small, single-step edits or quick questions.
---

# Subagent Orchestrator

The main session is **middleware**. It routes input to subagents, receives their results, and routes those results to the next subagent. It does not implement, review, or debug anything itself.

## Core rules

1. **Delegate everything.** Planning detail, implementation, review, fixing, research, and testing all run in subagents. When superpowers is installed and a matching skill is available (e.g. `superpowers:subagent-driven-development` for sequential task execution and `superpowers:dispatching-parallel-agents` for independent parallel work), invoke it instead of improvising; otherwise dispatch subagents directly using the host's native subagent or `Task` tool.
2. **Pass references, not content.** Subagents write full output to files under `.work/<task-id>/`. The main session passes **file paths** between subagents, never pasted code, logs, or documents.
3. **Keep the main session small.** It only reads: the user's input, each subagent's short return message, and the state file. It never opens source files or large outputs itself.
4. **Respect the token budget** (see below). Neither the main session nor any subagent may exceed 250k tokens.

### What the main session MAY do directly
- Ask the user clarifying questions.
- Run trivial commands (`git status`, listing `.work/`) to check state.
- Validate a result's *shape* (status present, output file exists, contract followed).
- Make accept / reject / escalate decisions.
- Write and update the state file and handover document.

Anything beyond that goes to a subagent.

## Roles

| Role | Does | Limits |
|---|---|---|
| Planner | Breaks the goal into small tasks with inputs, outputs, and dependencies | Writes `.work/plan.md`, no code changes |
| Implementor | Builds exactly one task | Edits only the files its task names |
| Reviewer | Reviews the implementor's result | **Read-only**, never edits |
| Fixer | Resolves reviewer findings | Receives only the findings and relevant files |
| Researcher | Explores code or docs, answers specific questions | Read-only, returns a summary plus file references |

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

If a subagent returns anything else, the main session asks it once to reformat from its output file. It does not read the full output itself.

## Token budget (250k hard ceiling)

Token counts cannot be measured exactly, so use margins:

- **Target:** stay under ~150k. **Hard stop:** ~200k, which leaves headroom below 250k.
- **Subagents** stay small by design:
  - One task per subagent.
  - Read targeted line ranges or use grep, never whole large files.
  - Never paste large logs or file dumps into context.
  - Limit the number of files read per task (about 15 unless the task requires more; if it does, split the task).
  - If approaching ~150k: stop, write progress to the output file, and return `STATUS: PARTIAL` with `NEXT` describing what remains.
- **Main session:** check `/context` after every few subagent returns and before dispatching a new wave. At ~60-70% of budget (about 150-175k), trigger a handover.
- **Oversized task:** the planner must split it. A task that cannot plausibly fit in one subagent under the limits is a planning error.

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

1. **Plan:** dispatch a planner. Receive `plan.md`.
2. **Implement:** dispatch implementors per task. Run in parallel only when tasks touch **disjoint files or modules**; otherwise run sequentially (or use separate git worktrees). Max 3-4 concurrent subagents.
3. **Review:** dispatch a reviewer per completed task with the task spec and result paths.
4. **Fix:** if the reviewer reports findings, dispatch a fixer with the findings file. Then review again.
5. **Accept:** when the review is clean, the main session marks the task done and moves to the next one.
6. **Repeat** until all tasks are done, then dispatch a final reviewer for an overall check.

## Failure and loop control

- **Max 3 review -> fix cycles per task.** After that, stop and escalate to the user with a short summary and file paths.
- A subagent that returns `FAILED` twice on the same task: split the task or escalate. Never retry the same prompt blindly.
- `BLOCKED`: resolve the blocker (ask the user, or dispatch a researcher), then re-dispatch.
- `PARTIAL`: dispatch a continuation subagent with the previous output file plus the `NEXT` list.
- Conflicting edits between parallel subagents: stop the wave, serialize the conflicting tasks.

## Anti-patterns

- Reading source files or full outputs in the main session "just to check".
- Pasting subagent output into the next subagent's prompt instead of passing a path.
- Letting a reviewer edit code.
- Giving a subagent several unrelated tasks.
- Continuing past the hard stop instead of handing over.
- Skipping the state file update.
