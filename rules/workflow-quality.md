# Conditional Workflow Quality

Apply only the relevant triggers below. These rules supplement existing delegation
and flowchart rules; they do not expand task scope, grant permissions, or require
planning, workers, ledgers, or routing tests for quick questions or small edits.
Under the orchestrator, delegate detailed research, artifact updates, and review.
The main session gets short summaries and paths, not source or full artifacts.
If a required tool is unavailable, report the limitation; do not bypass it or
pretend that delegation, verification, or automatic enforcement occurred.

## 1. Acceptance coverage ledger

Trigger: substantial implementation tasks with a plan or delegated task sequence.

- Have the planner record every acceptance criterion with a stable ID in the
  task-local `.work/<task-id>/coverage.md`. Map each ID to task(s), planned
  verification, current status, and evidence references.
- Delegate ledger updates to an authorized planner or implementor as work proceeds.
  Keep planned verification separate from executed evidence: a planned test is
  not a passed test. Record actual results and relevant output paths.
- Have the final reviewer check the criteria, plan, ledger, and delivered work for
  uncovered criteria AND tasks or changes not requested by the user. The reviewer
  reports findings without editing; delegate any authorized corrections.
- Missing verification is a reported blocker or explicitly unverified result,
  never fabricated evidence. Do not claim complete coverage without evidence.
- Do not require a ledger for quick questions or a single small edit.

## 2. Propagate changed decisions

Trigger: the user changes a decision during ongoing planned or delegated work.

- Pause dispatch of affected dependent tasks; unaffected authorized work can proceed.
- Delegate updates to the canonical plan, affected task briefs, acceptance criteria,
  and coverage ledger. Replace superseded statements and check for contradictions
  so subsequent work uses the current decision, not stale instructions.
- Keep updates within affected authorized artifacts. Do not retroactively rewrite
  unrelated artifacts or alter their scope without authorization.
- Do not assume an in-flight worker received the change. Brief it explicitly, or
  cleanly pause and replace it when tools permit; preserve work and report any
  inability to communicate or pause. Reconcile affected results before acceptance.
- Resume affected dispatch from the updated decision after the updater's short
  confirmation; the main session need not read the full artifacts.

## 3. Impact-based question budget

Trigger: an unresolved choice could materially affect the requested work.

- Prioritize questions by impact times uncertainty, qualitatively; do not invent
  numerical confidence or impose a question quota.
- Explain what the answer changes and recommend a default when supportable.
- Ask before proceeding when ambiguous choices have meaningful security, cost,
  scope, or irreversible consequences.
- Do not block low-risk choices already supported by established patterns. State
  useful assumptions briefly and proceed within the user's authorization.

## 4. Routing checks for trigger changes

Trigger: creating or changing a skill or workflow trigger description, not every
normal answer or implementation task.

- Review realistic positive cases and near-miss negative cases for the changed
  trigger. Confirm that quick questions and small tasks remain excluded from
  heavyweight workflows; document expected routing and any observed results.
- Examples: "Explain the orchestrator" routes to explanation (with the existing
  flowchart preference), not workers; a spelling-only edit routes directly;
  substantial cross-module implementation routes to the orchestrator.
- Where actual behavioral tests are feasible, run them and record results. Label
  a manually inspected routing table as manual review, not behavioral testing.
  Instructions or example inspection alone do not guarantee model behavior.
- Under orchestration, delegate these checks and receive only their short summary
  and evidence paths. Do not add routing tests to normal user answers.

## 5. Reusable validators for repeated busywork

Trigger: repeated deterministic checks are consuming effort or causing errors.

- Reuse available tools or existing validators first. If repetition warrants it,
  propose a reusable script or schema validator and explain its narrow purpose.
- Examples: handoff status and required fields, referenced output existence, or
  acceptance coverage IDs. Keep judgment-based review separate from mechanical
  validation and distinguish proposed checks from checks actually executed.
- Obtain approval before adding tooling or dependencies. Respect tool availability
  and permissions; do not install a validator merely because these rules suggest it.
- Instructions alone provide guidance, not enforced validation.

## Sources

Local adaptations, not upstream workflows to fetch or load on every task:
- https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md
- https://github.com/github/spec-kit/blob/main/templates/commands/clarify.md
- https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md
