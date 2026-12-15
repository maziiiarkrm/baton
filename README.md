# Baton

**Baton** is a zero-dependency, multi-harness subagent orchestration, workflow quality, and progressive skill-routing plugin for coding agents including **[OpenCode](https://opencode.ai)** (V1 & V2), **Claude Code**, **Cursor**, and **Codex CLI**.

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
   - Loads specialized skills on demand via the host agent's native `skill` (or `Skill`) tool instead of preloading every instruction into context.

4. **Specialized Orchestration Skills (`skills/`)**
   - **`blind-ab-review`** (`skills/blind-ab-review/SKILL.md`): Best-effort blind comparison of two meaningful alternatives against a shared rubric using separate preparer and reviewer roles.
   - **`iterative-context-retrieval`** (`skills/iterative-context-retrieval/SKILL.md`): Bounded (max 3 passes) hypothesis-driven context retrieval when a subagent is blocked on a specific decision gap.

---

## Relationship with Superpowers

Baton works **standalone** out of the box and also integrates seamlessly with **[Superpowers](https://github.com/obra/superpowers)** when both are installed:

- **Standalone mode:** Baton dispatches subagents directly using the host harness's native subagent mechanism (`subagent` or `Task` tool) and enforces file-based handoffs, token ceilings, and acceptance coverage ledgers.
- **With Superpowers installed:** Baton automatically leverages complementary Superpowers workflows—such as `superpowers:subagent-driven-development` for sequential task execution and `superpowers:dispatching-parallel-agents` for independent parallel waves—while adding Baton's strict token-budget middleware, `.work/` artifact contracts, `blind-ab-review`, and `iterative-context-retrieval` skills.

---

## Installation & Setup

### 1. OpenCode (Plugin — Recommended)

Add Baton directly to `plugins` in `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "baton@git+https://github.com/maziiiarkrm/baton.git"
  ]
}
```

In OpenCode V1 and V2, the plugin automatically registers Baton's skills (`blind-ab-review` and `iterative-context-retrieval`) and injects Baton's orchestration rules into top-level sessions while keeping child subagent sessions lean.

### 2. Claude Code

Install Baton as a Claude Code plugin (via `.claude-plugin/plugin.json` and `hooks/session-start`):

```bash
claude plugin add https://github.com/maziiiarkrm/baton
```

Or install manually by symlinking skills into `~/.claude/skills/` and referencing the rules in `~/.claude/CLAUDE.md`:

```bash
git clone https://github.com/maziiiarkrm/baton.git ~/.claude/baton
mkdir -p ~/.claude/skills
ln -sf ~/.claude/baton/skills/blind-ab-review ~/.claude/skills/blind-ab-review
ln -sf ~/.claude/baton/skills/iterative-context-retrieval ~/.claude/skills/iterative-context-retrieval
```

### 3. Cursor

Baton includes `.cursor-plugin/plugin.json` and `hooks/hooks-cursor.json` for native Cursor plugin discovery. You can also link or copy `rules/*.md` into your project's `.cursor/rules/` directory and `skills/*` into `~/.cursor/skills/`.

### 4. Codex CLI

Baton includes `.codex-plugin/plugin.json` for Codex plugin support. For manual setup with Codex CLI, symlink the skills into `~/.codex/skills/` and include `rules/sub-agent-driven.md`, `rules/workflow-quality.md`, and `rules/workflow-routing.md` in your global `~/.codex/AGENTS.md`:

```bash
git clone https://github.com/maziiiarkrm/baton.git ~/.codex/baton
mkdir -p ~/.codex/skills
ln -sf ~/.codex/baton/skills/blind-ab-review ~/.codex/skills/blind-ab-review
ln -sf ~/.codex/baton/skills/iterative-context-retrieval ~/.codex/skills/iterative-context-retrieval
```

### 5. Manual Symlinks (Standalone Rules & Skills Fallback)

If you prefer managing raw rule and skill files manually (for example in `~/.config/opencode/`):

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

Then reference the rules in `~/.config/opencode/opencode.jsonc`:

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

---

## Repository Structure

```text
baton/
├── .opencode/
│   └── plugins/
│       └── baton.js             # OpenCode V1 & V2 plugin implementation
├── .claude-plugin/
│   └── plugin.json              # Claude Code plugin manifest
├── .cursor-plugin/
│   └── plugin.json              # Cursor plugin manifest
├── .codex-plugin/
│   └── plugin.json              # Codex CLI plugin manifest
├── hooks/
│   ├── hooks.json               # SessionStart hook config (Claude Code)
│   ├── hooks-cursor.json        # sessionStart hook config (Cursor)
│   ├── run-hook.cmd             # Cross-platform hook runner
│   └── session-start            # Injects Baton rules via SessionStart hook
├── rules/
│   ├── sub-agent-driven.md      # Core subagent orchestrator & token budget contract
│   ├── workflow-quality.md      # Acceptance coverage ledger, decision propagation & quality gates
│   └── workflow-routing.md      # Progressive skill routing rules
├── skills/
│   ├── blind-ab-review/
│   │   └── SKILL.md             # Blind A/B comparison workflow skill
│   └── iterative-context-retrieval/
│       └── SKILL.md             # Bounded 3-pass evidence retrieval skill
├── index.js                     # Root ESM entrypoint re-exporting .opencode/plugins/baton.js
└── package.json                 # Package metadata & multi-harness exports
```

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
