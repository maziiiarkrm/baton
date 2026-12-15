# Baton

**Baton** is a lightweight subagent orchestration, workflow quality, and progressive skill-routing system for [OpenCode](https://opencode.ai).

Instead of letting a single agent session accumulate massive source files, logs, and intermediate thoughts, **Baton** turns the main session into lean middleware: it dispatches specialized subagents, passes **file paths** (never raw content dumps) between roles, enforces strict token ceilings with clean session handovers, and verifies work against an acceptance coverage ledger.

---

## Core Concepts

1. **Main Session as Middleware (`rules/sub-agent-driven.md`)**
   - Delegates planning, implementation, review, fixing, and research to dedicated subagents (`Planner`, `Implementor`, `Reviewer`, `Fixer`, `Researcher`).
   - Passes **references (`OUTPUT FILES`)** under `.work/<task-id>/` rather than pasting code or logs into prompts.
   - Enforces a strict **250k token ceiling** (~150k target, ~200k hard stop) per subagent and for the main session, with structured `.work/handover.md` and `.work/state.md` continuity.

2. **Conditional Workflow Quality Gates (`rules/workflow-quality.md`)**
   - **Acceptance Coverage Ledger:** Tracks every acceptance criterion (`coverage.md`) from planned verification to actual executed evidence.
   - **Decision Propagation:** Ensures mid-task user requirement changes propagate cleanly to plans, task briefs, and active workers.
   - **Impact-Based Question Budget:** Prioritizes clarifying questions by `impact × uncertainty`.
   - **Routing Checks & Reusable Validators:** Keeps quick questions and small edits lightweight while validating multi-step workflows.

3. **Progressive Skill Routing (`rules/workflow-routing.md`)**
   - Loads specialized skills on demand via OpenCode's native `skill` tool instead of preloading every instruction into context.

4. **Specialized Orchestration Skills (`skills/`)**
   - **`blind-ab-review`** (`skills/blind-ab-review/SKILL.md`): Best-effort blind comparison of two meaningful alternatives against a shared rubric using separate preparer and reviewer roles.
   - **`iterative-context-retrieval`** (`skills/iterative-context-retrieval/SKILL.md`): Bounded (max 3 passes) hypothesis-driven context retrieval when a subagent is blocked on a specific decision gap.

---

## Repository Structure

```text
baton/
├── rules/
│   ├── sub-agent-driven.md      # Core subagent orchestrator & token budget contract
│   ├── workflow-quality.md      # Acceptance coverage ledger, decision propagation & quality gates
│   └── workflow-routing.md      # Progressive skill routing rules
└── skills/
    ├── blind-ab-review/
    │   └── SKILL.md             # Blind A/B comparison workflow skill
    └── iterative-context-retrieval/
        └── SKILL.md             # Bounded 3-pass evidence retrieval skill
```

---

## Installation & Setup (OpenCode)

### 1. Copy or symlink the rules and skills

```bash
mkdir -p ~/.config/opencode/rules ~/.config/opencode/skills

# Link rules
ln -sf "$(pwd)/rules/sub-agent-driven.md" ~/.config/opencode/rules/sub-agent-driven.md
ln -sf "$(pwd)/rules/workflow-quality.md" ~/.config/opencode/rules/workflow-quality.md
ln -sf "$(pwd)/rules/workflow-routing.md" ~/.config/opencode/rules/workflow-routing.md

# Link skills
ln -sf "$(pwd)/skills/blind-ab-review" ~/.config/opencode/skills/blind-ab-review
ln -sf "$(pwd)/skills/iterative-context-retrieval" ~/.config/opencode/skills/iterative-context-retrieval
```

### 2. Reference the rules in `~/.config/opencode/opencode.jsonc`

Add the rules to your `instructions` array in `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [
    "~/.config/opencode/rules/sub-agent-driven.md",
    "~/.config/opencode/rules/workflow-quality.md",
    "~/.config/opencode/rules/workflow-routing.md"
  ]
}
```

OpenCode automatically discovers skills placed under `~/.config/opencode/skills/`.

---

## Subagent Task Contract

Every subagent dispatched under Baton receives a structured brief:

```text
ROLE: <planner | implementor | reviewer | fixer | researcher>
GOAL: <one sentence>
INPUTS: <file paths only>
CONSTRAINTS: <files it may touch, files it must not touch, budget rules>
DONE WHEN: <objective completion criteria>
OUTPUT: write full details to <path>; return only the summary below
```

And returns a compact summary (max ~300 words) to keep the coordinator session lean:

```text
STATUS: DONE | PARTIAL | BLOCKED | FAILED
SUMMARY: <what was done, 3-6 lines>
OUTPUT FILES: <paths>
OPEN ISSUES: <short list or "none">
NEXT: <what remains, only if PARTIAL or BLOCKED>
```
