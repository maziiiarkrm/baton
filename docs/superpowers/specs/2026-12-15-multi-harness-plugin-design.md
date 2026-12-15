# Baton Multi-Harness Plugin Design

## Intent & Why
Make **Baton** an installable, zero-dependency, harness-neutral plugin that works across OpenCode (V1 and V2), Claude Code, Cursor, and Codex from a single Git repository, while keeping **Superpowers** as an optional/complementary companion rather than a hard requirement.

## Goals, Non-Goals, Anti-Goals
- **Goals:**
  - Harness-neutral wording in `rules/sub-agent-driven.md` (Superpowers optional/complementary) and `rules/workflow-routing.md` (generic skill discovery/loading).
  - OpenCode V1/V2 plugin support (`package.json`, `index.js`, `.opencode/plugins/baton.js`) that registers `skills/*` for all sessions and injects `rules/*.md` only into top-level coordinator sessions (skipping child subagent sessions).
  - Claude Code, Cursor, and Codex plugin manifests (`.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, `.codex-plugin/plugin.json`) and startup hooks (`hooks/hooks.json`, `hooks/hooks-cursor.json`, `hooks/run-hook.cmd`, `hooks/session-start`).
  - Updated `README.md` with multi-harness installation instructions.
  - Zero personal/work data in any file.
- **Non-Goals:**
  - Bundling or duplicating `superpowers` skills inside `baton`.
  - Requiring external npm runtime dependencies.
- **Anti-Goals:**
  - Injecting orchestrator rules into child subagent sessions in OpenCode (which would cause workers to recursively act as orchestrators).

## Constraints
- Pure ESM JavaScript (`"type": "module"`) with zero external dependencies.
- Author metadata must use `maziar karimi <maziiiarkrm@gmail.com>` and `https://github.com/maziiiarkrm/baton`.

## Approaches Considered
1. **Zero-dependency multi-harness plugin layout (Selected):** Single repo containing `rules/`, `skills/`, `.opencode/plugins/baton.js`, `index.js`, `package.json`, `.claude-plugin/`, `.cursor-plugin/`, `.codex-plugin/`, and `hooks/`. Matches `superpowers` architecture so every harness installs directly from git.
2. **Manual symlink/install script only:** Rejected because OpenCode `"plugins": ["baton@git+..."]` and Claude/Cursor plugin installers expect native plugin manifests.
3. **Separate per-harness repositories:** Rejected because rules and skills would drift across repos.

## Design Decisions
- **Superpowers relationship:** Optional/complementary. `rules/sub-agent-driven.md` instructs the orchestrator to use `superpowers` skills (`subagent-driven-development`, `dispatching-parallel-agents`) when available, or fall back to the host's native subagent tool (`subagent` / `Task`).
- **Bootstrap injection:** `.opencode/plugins/baton.js` concatenates `rules/sub-agent-driven.md`, `rules/workflow-quality.md`, and `rules/workflow-routing.md` into a cached `<BATON_ORCHESTRATOR>` block injected once into the first user message of top-level sessions (`session.parentID === undefined`), and registers `skills/blind-ab-review` and `skills/iterative-context-retrieval` via `ctx.skill.transform`.
- **SessionStart hook (`hooks/session-start`):** Reads the three `rules/*.md` files and emits JSON in Cursor (`additional_context`), Claude Code (`hookSpecificOutput.additionalContext`), or SDK standard (`additionalContext`) format.
