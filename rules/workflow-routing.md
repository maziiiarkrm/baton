# Progressive Routing for New Workflow Additions

These additions supplement existing rules; they do not migrate, replace, or unload
existing instructions or skills. Apply existing orchestration triggers unchanged.

The host agent discovers available skills and advertises their IDs/descriptions without
their full bodies. When the conditions below match, load the exact ID using the
native `skill` (or `Skill`) tool before applying the technique. Do not preload every skill.

## Skill routing table

| Skill ID | Load When (Positive Trigger) | Do Not Load For (Near-Miss Exclusion) |
|---|---|---|
| `blind-ab-review` | Explicit comparison or consequential selection with TWO existing meaningful alternatives and agreed criteria | One alternative, trivial diffs, factual questions, "Explain A/B review", or small edits |
| `iterative-context-retrieval` | A worker is blocked missing pivotal decision evidence or broad searches remain unproductive | Routine grep lookups, single-file reads, or tasks with sufficient context |
| `session-lifecycle` | Checking multi-task progress (`status`), packaging `.work/handover.md` at `150k–175k` tokens (`handover`), or cold-starting a fresh coordinator from `.work/handover.md` + `.work/state.md` (`resume`) | Single-turn edits, quick questions, or isolated worker execution |
| `parallel-conflict-check` | Pre-dispatch verification before launching 2+ concurrent implementor or fixer subagents | Sequential single-worker tasks, single-file bugfixes, or read-only research/review waves |
| `acceptance-coverage-ledger` | Creating, updating, or auditing `.work/<task-id>/coverage.md` (`AC-*` mapping, planned vs. executed evidence, scope-creep check) on multi-task plans | Quick questions, explanations, or a single small edit |
| `decision-propagation` | The user changes a requirement, constraint, or design decision mid-flight during active planned or delegated work | Initial planning before tasks exist or minor local implementation details |
| `regression-triage` | Review->fix cycle #2 or #3, a second `FAILED` return on the same task, or cross-cycle fix oscillation (fixing A breaks B) | Cycle #1 minor review comments or greenfield implementation |

## Routing boundaries and near-miss exclusions

- Load `blind-ab-review` only when two meaningful candidates already exist; never create duplicate implementations without user authorization for cost and scope.
- Load `iterative-context-retrieval` when a worker returns a gap file; the coordinator dispatches a read-only researcher and routes only file paths back. Direct research on a quick question does not force subagents.
- Near-miss negative cases stay direct and excluded from heavyweight skills or workers:
  - "Explain A/B review" or "Explain the orchestrator" -> direct explanation (using the user's flowchart preference), not comparison or worker execution.
  - "Fix a typo in README.md" or a single-file bugfix -> direct edit, no `.work/` ledger or planner wave.
  - "First-round minor review comment" -> standard cycle #1 fixer, not `regression-triage`.
  - "Routine grep lookup" -> direct `grep`/`read`, not `iterative-context-retrieval`.

## Worker handoff discipline

Each worker loads its own relevant skills; do not assume parent-loaded context
transfers. Include exact relevant skill IDs, concise goal/constraints, and file-based
brief/evidence/output paths in existing worker contracts, not pasted source/logs.
The coordinator only routes short returns and paths under the existing orchestrator.

If a skill or required worker tool is unavailable, disclose the precise limitation
and any permitted fallback; do not pretend delegation happened or bypass permissions.
Routing is model-applied guidance, not automated enforcement or guaranteed behavior.
Detailed bodies remain in native skill files, not the config instructions array.
Static source links are references, not a requirement to fetch upstream on each use.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/obra/superpowers/blob/main/skills/using-superpowers/SKILL.md
- https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md
