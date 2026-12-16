---
name: blind-ab-review
description: Use when the user explicitly requests a comparison, or a consequential choice requires review, with two existing meaningful alternatives and agreed evaluation criteria. Not for explanations, one alternative, simple factual questions, or small edits.
---

# Blind A/B Review

Judge alternatives against the task, not their producer or an advocated winner.
Blindness is best-effort, not guaranteed anonymity or automated enforcement.

## Entry conditions

- Require TWO existing meaningful alternatives and agreed criteria. Resolve missing
  criteria before review; ground them in the original task's acceptance rubric.
- With one alternative, trivial differences, or a small edit, use ordinary review.
- Proposing alternatives is allowed; creating duplicate implementations requires
  explicit user authorization for that extra scope and cost. Do not double-code by default.
- Explaining A/B review is an explanation, not a request to launch workers.

## Roles and file handoffs

Follow existing orchestration rules when they apply. The coordinator routes short
returns and file paths; it does not inspect sources or perform the comparison.
Workers load `blind-ab-review` themselves using the native `skill` tool.
Use existing ROLE / GOAL / INPUTS / CONSTRAINTS / DONE WHEN / OUTPUT contracts;
include the skill ID, concise goal and constraints, and artifact paths, not pasted logs.

1. **Coordinator:** identify the original brief, two artifact paths, shared rubric,
   authorized output directory, and permissions. Delegate preparation separately.
2. **Preparer (researcher):** stage comparison-only snapshots in `.work/ab/A/` and
   `.work/ab/B/`. Strip producer/model identity and advocacy while preserving facts.
   Write identity mapping only to `.work/ab/provenance.json`, strictly excluded from
   reviewer `INPUTS`. Never alter canonical artifacts or copy secrets.
3. **Fresh reviewer:** not a producer and separate from the preparer; read-only
   except its assigned report. Receive the original task brief, shared criteria,
   and `.work/ab/A/` + `.work/ab/B/` paths, never `.work/ab/provenance.json` or a
   claimed winner. Flag brief-level identity leaks rather than promising blindness.
4. **Reviewer:** compare correctness, security, fit, maintainability, and evidence
   against the agreed rubric. Cite specific evidence and tradeoffs. Existing test
   reports are evidence, not proof the reviewer executed tests. Do not execute code
   or tests unless separately authorized, or invent results or scores.
5. **Coordinator:** receive the short verdict and detailed comparison path. Accept,
   reject, or escalate within the original scope; selection does not authorize edits.

## Snapshot preparation checklist

The preparer must verify every item before returning snapshot paths:

- Stage isolated copies under `.work/ab/A/` and `.work/ab/B/` with normalized file layout.
- Strip model names, agent IDs, author labels, git commit metadata, and self-advocacy comments.
- Record provenance only in `.work/ab/provenance.json`:
  `{ "A": "<source>", "B": "<source>", "criteria": "<path>", "randomized": true|false }`.
- Confirm `.work/ab/provenance.json` is omitted from reviewer `INPUTS` and snapshot trees.
- Preserve unequal test results or missing evidence explicitly; never fabricate parity.

## Required comparison output

Write full findings to the assigned comparison path; return the existing short
STATUS / SUMMARY / OUTPUT FILES / OPEN ISSUES format (NEXT if blocked or partial).
Include these fields in the report and summarize the verdict in the short return:

| Field | Required content |
|---|---|
| Verdict | A, B, TIE, or INADEQUATE EVIDENCE; reason tied to criteria |
| Blindness | Best-effort blind or NONBLIND; detected leaks/limitations |
| Criteria | Per-alternative findings, evidence paths, and tradeoffs |
| Evidence | Executed vs reported vs missing; outstanding verification |

Ties and inadequate evidence are legitimate. Do not force a winner, hide a failure,
or treat missing verification as a pass. If reviewer isolation/tools are unavailable,
report that blocker; ordinary nonblind review requires an explicit, disclosed fallback.

## Example and red flags

The user asks to compare two existing retry designs under agreed criteria for
idempotency, bounded retries, and maintainability. A preparer stages `.work/ab/A/`
and `.work/ab/B/`, strips author labels, and writes `.work/ab/provenance.json`; a
fresh reviewer compares both and reports that missing timeout evidence prevents selection.

Red flags: identity leaks in `.work/ab/A/` or `.work/ab/B/`, passing `provenance.json`
to the reviewer, producer-as-reviewer, unequal framing, or forcing a winner without
evidence. Disclose NONBLIND rather than claiming fairness from renaming files alone.

## Reference

Local bounded adaptation; upstream references are not fetched on normal use:
- https://github.com/anthropics/skills/blob/main/skills/skill-creator/agents/comparator.md
