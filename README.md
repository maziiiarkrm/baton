# Baton

**Baton** is a zero-dependency, multi-harness subagent orchestration, workflow quality, and progressive skill-routing plugin for coding agents including **[OpenCode](https://opencode.ai)** (V1 & V2), **Claude Code**, **Cursor**, and **Codex CLI**.

Instead of letting a single agent session accumulate massive source files, logs, and intermediate thoughts, **Baton** turns the main session into lean middleware: it dispatches specialized subagents, passes **file paths** (never raw content dumps) between roles, enforces strict token ceilings with clean session handovers, and verifies work against an acceptance coverage ledger and zero-dependency mechanical validators.

---

## Core Concepts

1. **Main Session as Middleware (`rules/sub-agent-driven.md`)**
   - Delegates planning, implementation, review, fixing, and research to dedicated subagents (`Planner`, `Implementor`, `Reviewer`, `Fixer`, `Researcher`) with strict per-role write boundaries.
   - Passes **references (`OUTPUT FILES`)** under `.work/<task-id>/` rather than pasting code or logs into prompts, and caps worker returns at `<= 300` words.
   - Enforces a **4-tier token budget watermark system** (`OK <= 150k`, `WARN 150k–175k`, `HANDOVER 175k–200k`, `HARD_STOP > 200k` below the `250k` ceiling) with structured `.work/handover.md` and `.work/state.md` continuity.

2. **Conditional Workflow Quality Gates (`rules/workflow-quality.md`)**
   - **Acceptance Coverage Ledger:** Tracks every acceptance criterion (`AC-*` in `.work/<task-id>/coverage.md`) from planned verification to actual executed evidence, auditing for uncovered criteria and unmapped scope-creep tasks.
   - **Decision Propagation:** Ensures mid-flight user requirement changes pause affected dependent work, replace superseded statements across `plan.md`, task briefs, and `coverage.md`, and reconcile active workers.
   - **Impact-Based Question Budget:** Prioritizes clarifying questions by `impact × uncertainty`.
   - **Routing Checks & Reusable Validators:** Keeps quick questions and small edits lightweight while providing zero-dependency mechanical validators in `lib/validators.js`.

3. **Progressive Skill Routing (`rules/workflow-routing.md`)**
   - Loads specialized skills on demand via the host agent's native `skill` (or `Skill`) tool instead of preloading every procedural workflow into always-on context.
   - Defines explicit positive triggers and near-miss negative exclusions so explanations, routine lookups, and single small edits never trigger heavyweight worker waves.

---

## The 9 Workflow & Quality Capabilities

| # | Capability ID | Rule / Skill / Validator Surface | What It Enforces |
|---|---|---|---|
| 1 | `contract-validation` | `rules/sub-agent-driven.md` + `validateTaskBrief`, `validateSubagentReturn` | Enforces `ROLE / GOAL / INPUTS / CONSTRAINTS / DONE WHEN / OUTPUT` in task briefs and `STATUS / SUMMARY / OUTPUT FILES / OPEN ISSUES` (`+ NEXT` when `PARTIAL`/`BLOCKED`), `<= 300` words, and on-disk `.work/` file existence. |
| 2 | `context-budget-handover` | `rules/sub-agent-driven.md` + `skills/session-lifecycle/SKILL.md` + `evaluateTokenBudget` | Enforces 4-tier token watermarks (`<= 150k` `OK`, `150k–175k` `WARN`, `175k–200k` `HANDOVER`, `> 200k` `HARD_STOP` below `250k` ceiling). |
| 3 | `role-scope-guardrails` | `rules/sub-agent-driven.md` + `validateRoleScope` | Enforces per-role write boundaries: `reviewer` and `researcher` are strictly read-only outside their assigned `.work/` report; `planner` writes only `.work/` planning/coverage files; `implementor` and `fixer` edit only `CONSTRAINTS`-listed paths. |
| 4 | `session-lifecycle` | `skills/session-lifecycle/SKILL.md` + `validateStateFile`, `validateHandoverDoc` | Defines `status`, `handover`, and cold-start `resume` workflows from `.work/state.md` and `.work/handover.md` without re-reading prior task reports. |
| 5 | `parallel-conflict-check` | `skills/parallel-conflict-check/SKILL.md` + `checkParallelConflicts` | Scans candidate parallel task pairs for shared target files, overlapping module directories, and producer/consumer interface dependencies (`PARALLEL`, `SERIALIZE`, or `WORKTREE`). |
| 6 | `acceptance-coverage-ledger` | `skills/acceptance-coverage-ledger/SKILL.md` + `validateCoverageLedger` | Maps stable `AC-*` IDs to tasks, separates `Planned Verification` from `Executed Evidence`, and flags uncovered criteria or unmapped scope-creep tasks. |
| 7 | `blind-ab-review` | `skills/blind-ab-review/SKILL.md` + `validateAbSnapshot` | Stages isolated comparison copies in `.work/ab/A/` and `.work/ab/B/`, strips producer/model identity and advocacy, and isolates `.work/ab/provenance.json` from reviewer inputs. |
| 8 | `decision-propagation` | `skills/decision-propagation/SKILL.md` + `rules/workflow-quality.md` (#2) | Pauses affected dependent tasks on mid-flight user changes, replaces superseded statements across `plan.md`, task briefs, and `coverage.md`, and briefs or replaces in-flight workers. |
| 9 | `regression-triage` | `skills/regression-triage/SKILL.md` + `rules/sub-agent-driven.md` | Triggers on review-to-fix cycle #2/#3, repeated `FAILED` returns, or cross-cycle fix oscillation; requires a root-cause triage table in `.work/<task-id>/triage.md` before a final targeted fix, task split, or 3-cycle circuit-breaker escalation. |

---

## On-Demand Orchestration Skills (`skills/`)

Baton ships **7 on-demand skills** under `skills/`, each routed progressively via `rules/workflow-routing.md`:

- **`acceptance-coverage-ledger`** (`skills/acceptance-coverage-ledger/SKILL.md`): Create, update, and audit `.work/<task-id>/coverage.md` (`AC-*` mapping, planned verification vs. executed evidence, and forward/reverse scope-creep checks).
- **`blind-ab-review`** (`skills/blind-ab-review/SKILL.md`): Best-effort blind comparison of two existing meaningful alternatives against agreed criteria using deterministic `.work/ab/A/` and `.work/ab/B/` snapshots and isolated `.work/ab/provenance.json`.
- **`decision-propagation`** (`skills/decision-propagation/SKILL.md`): Ripple analysis, pause protocol, contradiction replacement, and worker reconciliation when user requirements change mid-flight.
- **`iterative-context-retrieval`** (`skills/iterative-context-retrieval/SKILL.md`): Bounded (max 3 passes) hypothesis-driven context retrieval when a worker is blocked on pivotal decision evidence.
- **`parallel-conflict-check`** (`skills/parallel-conflict-check/SKILL.md`): Pre-dispatch disjointness scan across files, module directories, and shared interfaces before launching 2+ concurrent implementors or fixers.
- **`regression-triage`** (`skills/regression-triage/SKILL.md`): Cross-cycle diff comparison, oscillation detection, and root-cause triage for review-to-fix cycle #2/#3 or repeated task failures.
- **`session-lifecycle`** (`skills/session-lifecycle/SKILL.md`): Coordinator `status`, context-budget `handover` (`150k–175k+` tokens), and cold-start `resume` operations anchored on `.work/state.md` and `.work/handover.md`.

---

## Zero-Dependency Mechanical Validators (`lib/validators.js`)

Baton exports pure Node.js ESM validators from `lib/validators.js` (also re-exported from `index.js` and `.opencode/plugins/baton.js`):

```js
import {
  VALID_ROLES,
  VALID_STATUSES,
  validateTaskBrief,
  validateSubagentReturn,
  evaluateTokenBudget,
  validateRoleScope,
  validateStateFile,
  validateHandoverDoc,
  checkParallelConflicts,
  validateCoverageLedger,
  validateAbSnapshot,
} from 'baton';
```

- `validateTaskBrief(text)` — verifies `ROLE`, `GOAL`, `INPUTS`, `CONSTRAINTS`, `DONE WHEN`, `OUTPUT` and valid role enum.
- `validateSubagentReturn(text, { baseDir, checkFilesExist, maxWords })` — verifies `STATUS`, `SUMMARY`, `OUTPUT FILES`, `OPEN ISSUES`, conditional `NEXT` on `PARTIAL`/`BLOCKED`, `<= 300` word count, and on-disk file existence.
- `evaluateTokenBudget(tokens, { warnAt, handoverAt, hardStopAt, ceiling })` — returns `OK`, `WARN`, `HANDOVER`, `HARD_STOP`, or `CEILING_EXCEEDED` with remaining budget to hard stop.
- `validateRoleScope({ role, modifiedFiles, allowedFiles, assignedOutput })` — enforces read-only and whitelist write boundaries per role.
- `validateStateFile(markdown)` & `validateHandoverDoc(markdown)` — checks `.work/state.md` and `.work/handover.md` schemas.
- `checkParallelConflicts(tasks)` — detects overlapping target files (`SERIALIZE`), producer/consumer interface coupling (`SERIALIZE`), and shared module directories (`WORKTREE`).
- `validateCoverageLedger(markdown, { knownTasks, requireExecutedEvidenceForPass })` — validates `AC-*` rows, rejects `PASS`/`DONE` rows lacking concrete executed evidence, and detects unmapped scope-creep tasks.
- `validateAbSnapshot({ dirA, dirB, provenancePath, reviewerInputs, forbiddenTerms })` — verifies `.work/ab/A` and `.work/ab/B` snapshots, ensures `provenance.json` is excluded from `reviewerInputs`, and scans for leaked identity/advocacy terms.

---

## Relationship with Superpowers

Baton works **standalone** out of the box and also integrates seamlessly with **[Superpowers](https://github.com/obra/superpowers)** when both are installed:

- **Standalone mode:** Baton dispatches subagents directly using the host harness's native subagent mechanism (`subagent` or `Task` tool) and enforces file-based handoffs, token ceilings, and acceptance coverage ledgers.
- **With Superpowers installed:** Baton automatically leverages complementary Superpowers workflows—such as `superpowers:subagent-driven-development` for sequential task execution and `superpowers:dispatching-parallel-agents` for independent parallel waves—while adding Baton's strict token-budget middleware, `.work/` artifact contracts, mechanical validators, and all 7 specialized orchestration skills.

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

In OpenCode V1 and V2, the plugin automatically registers all 7 Baton skills (`acceptance-coverage-ledger`, `blind-ab-review`, `decision-propagation`, `iterative-context-retrieval`, `parallel-conflict-check`, `regression-triage`, and `session-lifecycle`) and injects Baton's orchestration rules into top-level sessions while keeping child subagent sessions lean.

### 2. Claude Code

Install Baton as a Claude Code plugin (via `.claude-plugin/plugin.json` and `hooks/session-start`):

```bash
claude plugin add https://github.com/maziiiarkrm/baton
```

Or install manually by symlinking skills into `~/.claude/skills/` and referencing the rules in `~/.claude/CLAUDE.md`:

```bash
git clone https://github.com/maziiiarkrm/baton.git ~/.claude/baton
mkdir -p ~/.claude/skills
for skill in ~/.claude/baton/skills/*; do
  ln -sf "$skill" "$HOME/.claude/skills/$(basename "$skill")"
done
```

### 3. Cursor

Baton includes `.cursor-plugin/plugin.json` and `hooks/hooks-cursor.json` for native Cursor plugin discovery. You can also link or copy `rules/*.md` into your project's `.cursor/rules/` directory and `skills/*` into `~/.cursor/skills/`.

### 4. Codex CLI

Baton includes `.codex-plugin/plugin.json` for Codex plugin support. For manual setup with Codex CLI, symlink the skills into `~/.codex/skills/` and include `rules/sub-agent-driven.md`, `rules/workflow-quality.md`, and `rules/workflow-routing.md` in your global `~/.codex/AGENTS.md`:

```bash
git clone https://github.com/maziiiarkrm/baton.git ~/.codex/baton
mkdir -p ~/.codex/skills
for skill in ~/.codex/baton/skills/*; do
  ln -sf "$skill" "$HOME/.codex/skills/$(basename "$skill")"
done
```

### 5. Manual Symlinks (Standalone Rules & Skills Fallback)

If you prefer managing raw rule and skill files manually (for example in `~/.config/opencode/`):

```bash
mkdir -p ~/.config/opencode/rules ~/.config/opencode/skills

# Link rules
ln -sf "$(pwd)/rules/sub-agent-driven.md" ~/.config/opencode/rules/sub-agent-driven.md
ln -sf "$(pwd)/rules/workflow-quality.md" ~/.config/opencode/rules/workflow-quality.md
ln -sf "$(pwd)/rules/workflow-routing.md" ~/.config/opencode/rules/workflow-routing.md

# Link all 7 skills
for skill in "$(pwd)"/skills/*; do
  ln -sf "$skill" "$HOME/.config/opencode/skills/$(basename "$skill")"
done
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
│       └── baton.js                       # OpenCode V1 & V2 plugin + validator re-exports
├── .claude-plugin/
│   └── plugin.json                        # Claude Code plugin manifest
├── .cursor-plugin/
│   └── plugin.json                        # Cursor plugin manifest
├── .codex-plugin/
│   └── plugin.json                        # Codex CLI plugin manifest
├── hooks/
│   ├── hooks.json                         # SessionStart hook config (Claude Code)
│   ├── hooks-cursor.json                  # sessionStart hook config (Cursor)
│   ├── run-hook.cmd                       # Cross-platform hook runner
│   └── session-start                      # Injects Baton rules via SessionStart hook
├── lib/
│   └── validators.js                      # Zero-dependency mechanical workflow validators
├── rules/
│   ├── sub-agent-driven.md                # Core subagent orchestrator & token budget contract
│   ├── workflow-quality.md                # Coverage ledger, decision propagation & quality gates
│   └── workflow-routing.md                # Progressive skill routing table & exclusions
├── skills/
│   ├── acceptance-coverage-ledger/
│   │   └── SKILL.md                       # AC-* coverage ledger & scope-creep audit skill
│   ├── blind-ab-review/
│   │   └── SKILL.md                       # Blind A/B snapshot preparation & comparison skill
│   ├── decision-propagation/
│   │   └── SKILL.md                       # Mid-flight decision-change ripple analysis skill
│   ├── iterative-context-retrieval/
│   │   └── SKILL.md                       # Bounded 3-pass evidence retrieval skill
│   ├── parallel-conflict-check/
│   │   └── SKILL.md                       # Pre-dispatch file/module/interface conflict scan
│   ├── regression-triage/
│   │   └── SKILL.md                       # Fix-loop oscillation & 3-cycle root-cause triage
│   └── session-lifecycle/
│       └── SKILL.md                       # Status, context handover & cold-start resume skill
├── tests/                                 # Node.js built-in test suite (node --test)
├── index.js                               # Root ESM entrypoint re-exporting plugin & validators
└── package.json                           # Package metadata & multi-harness exports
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
