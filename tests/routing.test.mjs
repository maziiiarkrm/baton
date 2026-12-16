import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillsDir = path.join(root, 'skills');
const routingRulePath = path.join(root, 'rules', 'workflow-routing.md');

const EXPECTED_SKILL_IDS = [
  'acceptance-coverage-ledger',
  'blind-ab-review',
  'decision-propagation',
  'iterative-context-retrieval',
  'parallel-conflict-check',
  'regression-triage',
  'session-lifecycle',
];

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key) data[key] = val;
  }
  return { data, body: match[2] };
}

function parseRoutingTable(markdown) {
  const lines = markdown.split(/\r?\n/);
  const rows = new Map();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('| `')) continue;
    const cells = trimmed
      .slice(1, -1)
      .split('|')
      .map((c) => c.trim());
    if (cells.length >= 3) {
      const skillId = cells[0].replace(/^`|`$/g, '');
      rows.set(skillId, {
        skillId,
        positiveTrigger: cells[1],
        negativeExclusion: cells[2],
      });
    }
  }
  return rows;
}

/**
 * Deterministic router evaluator modeling the trigger rules in rules/workflow-routing.md
 * to verify positive cases and near-miss negative exclusions (workflow-quality.md #4).
 */
function evaluateRoutingScenario(scenario) {
  if (
    scenario.isExplanation ||
    scenario.isSingleSmallEdit ||
    scenario.isQuickQuestion ||
    scenario.isRoutineLookup ||
    scenario.isReadOnlyDiagnostic
  ) {
    return { route: 'DIRECT', skill: null };
  }

  if (scenario.alternativesCount === 2 && scenario.hasAgreedCriteria) {
    return { route: 'SKILL', skill: 'blind-ab-review' };
  }

  if (scenario.workerBlockedOnMissingEvidence && !scenario.isRoutineLookup) {
    return { route: 'SKILL', skill: 'iterative-context-retrieval' };
  }

  if (
    scenario.isMultiTaskCoordinator &&
    (scenario.lifecycleOp === 'status' ||
      scenario.lifecycleOp === 'handover' ||
      scenario.lifecycleOp === 'resume' ||
      (typeof scenario.tokens === 'number' && scenario.tokens >= 150000))
  ) {
    return { route: 'SKILL', skill: 'session-lifecycle' };
  }

  if (scenario.concurrentWriteWorkers >= 2) {
    return { route: 'SKILL', skill: 'parallel-conflict-check' };
  }

  if (scenario.isMultiTaskPlan && scenario.coverageAction) {
    return { route: 'SKILL', skill: 'acceptance-coverage-ledger' };
  }

  if (scenario.midFlightDecisionChange && scenario.hasActivePlanOrWorkers) {
    return { route: 'SKILL', skill: 'decision-propagation' };
  }

  if (
    scenario.reviewFixCycle >= 2 ||
    scenario.failedCount >= 2 ||
    scenario.hasCrossCycleOscillation
  ) {
    return { route: 'SKILL', skill: 'regression-triage' };
  }

  return { route: 'STANDARD_FLOW', skill: null };
}

test('all 7 skills follow Baton personal .md style, frontmatter, table, example, and Reference rules', () => {
  const dirs = fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  assert.deepEqual(dirs, EXPECTED_SKILL_IDS);

  for (const id of EXPECTED_SKILL_IDS) {
    const skillPath = path.join(skillsDir, id, 'SKILL.md');
    assert.ok(fs.existsSync(skillPath), `Missing ${skillPath}`);
    const raw = fs.readFileSync(skillPath, 'utf8');
    const lines = raw.trimEnd().split(/\r?\n/);

    // Compact personal .md style check (70 to 120 lines)
    assert.ok(
      lines.length >= 70 && lines.length <= 120,
      `Expected ${id}/SKILL.md to be 70-120 lines, got ${lines.length}`,
    );

    const { data, body } = parseFrontmatter(raw);
    assert.equal(data.name, id, `Frontmatter name in ${id}/SKILL.md must equal "${id}"`);
    assert.ok(
      data.description && data.description.startsWith('Use when '),
      `Frontmatter description in ${id}/SKILL.md must start with "Use when "`,
    );
    assert.ok(
      data.description.includes('Not for '),
      `Frontmatter description in ${id}/SKILL.md must include negative exclusion "Not for "`,
    );

    // Must contain a Markdown table
    assert.match(body, /\|---\|---/, `${id}/SKILL.md must include a compact Markdown table`);

    // Must contain Example and Red flags
    assert.match(
      body,
      /## Example and (red flags|common mistakes)/,
      `${id}/SKILL.md must include "## Example and red flags" (or common mistakes)`,
    );
    assert.match(body, /Red flags:/, `${id}/SKILL.md must include "Red flags:"`);

    // Must contain ## Reference with local bounded adaptation notice and GitHub URL
    assert.match(body, /## Reference/, `${id}/SKILL.md must include "## Reference"`);
    assert.match(
      body,
      /Local bounded adaptation; upstream references are not fetched on normal use:/,
      `${id}/SKILL.md must include local bounded adaptation notice`,
    );
    assert.match(
      body,
      /https:\/\/github\.com\//,
      `${id}/SKILL.md must reference an upstream https://github.com/ URL`,
    );
  }
});

test('rules/workflow-routing.md maps all 7 skills with positive triggers and near-miss negative exclusions', () => {
  const routingMd = fs.readFileSync(routingRulePath, 'utf8');
  const tableRows = parseRoutingTable(routingMd);

  assert.deepEqual([...tableRows.keys()].sort(), EXPECTED_SKILL_IDS);

  for (const id of EXPECTED_SKILL_IDS) {
    const row = tableRows.get(id);
    assert.ok(row.positiveTrigger.length > 20, `Skill ${id} positive trigger is too short`);
    assert.ok(row.negativeExclusion.length > 15, `Skill ${id} negative exclusion is too short`);
  }
});

test('routing checks (workflow-quality.md #4): realistic positive cases route to all 7 skills and near-miss negative cases stay excluded', () => {
  const routingMd = fs.readFileSync(routingRulePath, 'utf8');
  const tableRows = parseRoutingTable(routingMd);

  const positiveCases = [
    {
      name: 'Two existing retry implementations with agreed rubric -> blind-ab-review',
      scenario: { alternativesCount: 2, hasAgreedCriteria: true },
      expectedSkill: 'blind-ab-review',
      expectedKeywordInRule: /TWO existing meaningful alternatives/i,
    },
    {
      name: 'Implementor blocked on missing pivotal token-refresh evidence -> iterative-context-retrieval',
      scenario: { workerBlockedOnMissingEvidence: true, isRoutineLookup: false },
      expectedSkill: 'iterative-context-retrieval',
      expectedKeywordInRule: /missing pivotal decision evidence/i,
    },
    {
      name: 'Coordinator at 168k tokens packaging .work/handover.md -> session-lifecycle',
      scenario: { isMultiTaskCoordinator: true, lifecycleOp: 'handover', tokens: 168000 },
      expectedSkill: 'session-lifecycle',
      expectedKeywordInRule: /150k–175k|handover|resume/i,
    },
    {
      name: 'Wave launching 3 concurrent implementor subagents -> parallel-conflict-check',
      scenario: { concurrentWriteWorkers: 3 },
      expectedSkill: 'parallel-conflict-check',
      expectedKeywordInRule: /2\+ concurrent implementor or fixer/i,
    },
    {
      name: 'Auditing .work/task/coverage.md AC-* rows across multi-task plan -> acceptance-coverage-ledger',
      scenario: { isMultiTaskPlan: true, coverageAction: 'audit' },
      expectedSkill: 'acceptance-coverage-ledger',
      expectedKeywordInRule: /coverage\.md.*AC-\*/i,
    },
    {
      name: 'User switches auth requirement from cookies to JWT mid-flight -> decision-propagation',
      scenario: { midFlightDecisionChange: true, hasActivePlanOrWorkers: true },
      expectedSkill: 'decision-propagation',
      expectedKeywordInRule: /mid-flight during active planned or delegated work/i,
    },
    {
      name: 'Task enters review-to-fix cycle #2 with oscillating test failure -> regression-triage',
      scenario: { reviewFixCycle: 2, hasCrossCycleOscillation: true },
      expectedSkill: 'regression-triage',
      expectedKeywordInRule: /cycle #2 or #3|oscillation/i,
    },
  ];

  for (const pos of positiveCases) {
    const result = evaluateRoutingScenario(pos.scenario);
    assert.equal(result.route, 'SKILL', `Positive case failed route: ${pos.name}`);
    assert.equal(result.skill, pos.expectedSkill, `Positive case routed to wrong skill: ${pos.name}`);
    const row = tableRows.get(pos.expectedSkill);
    assert.match(row.positiveTrigger, pos.expectedKeywordInRule);
  }

  const nearMissNegativeCases = [
    {
      name: '"Explain A/B review" or "Explain the orchestrator" stays a direct explanation',
      scenario: { isExplanation: true, alternativesCount: 2 },
      expectedRoute: 'DIRECT',
      excludedSkill: 'blind-ab-review',
      expectedExclusionPattern: /Explain A\/B review/i,
    },
    {
      name: 'Single alternative or small edit does not trigger blind-ab-review',
      scenario: { alternativesCount: 1, hasAgreedCriteria: true },
      expectedRoute: 'STANDARD_FLOW',
      excludedSkill: 'blind-ab-review',
      expectedExclusionPattern: /One alternative/i,
    },
    {
      name: '"Routine grep lookup" stays direct and does not trigger iterative-context-retrieval',
      scenario: { isRoutineLookup: true, workerBlockedOnMissingEvidence: true },
      expectedRoute: 'DIRECT',
      excludedSkill: 'iterative-context-retrieval',
      expectedExclusionPattern: /Routine grep lookups/i,
    },
    {
      name: '"Fix a typo in README.md" stays direct without coverage ledger or session-lifecycle',
      scenario: { isSingleSmallEdit: true },
      expectedRoute: 'DIRECT',
      excludedSkill: 'acceptance-coverage-ledger',
      expectedExclusionPattern: /single small edit/i,
    },
    {
      name: 'Sequential single-worker task or read-only review wave does not trigger parallel-conflict-check',
      scenario: { concurrentWriteWorkers: 1 },
      expectedRoute: 'STANDARD_FLOW',
      excludedSkill: 'parallel-conflict-check',
      expectedExclusionPattern: /Sequential single-worker tasks/i,
    },
    {
      name: 'Initial greenfield planning before tasks exist does not trigger decision-propagation',
      scenario: { midFlightDecisionChange: false, hasActivePlanOrWorkers: false },
      expectedRoute: 'STANDARD_FLOW',
      excludedSkill: 'decision-propagation',
      expectedExclusionPattern: /Initial planning before tasks exist/i,
    },
    {
      name: '"First-round minor review comment" (cycle #1) uses standard fixer, not regression-triage',
      scenario: { reviewFixCycle: 1, failedCount: 0, hasCrossCycleOscillation: false },
      expectedRoute: 'STANDARD_FLOW',
      excludedSkill: 'regression-triage',
      expectedExclusionPattern: /Cycle #1 minor review comments/i,
    },
    {
      name: 'Read-only system/process diagnostic stays direct without spawning orchestrator or coverage ledger',
      scenario: { isReadOnlyDiagnostic: true, isMultiTaskPlan: true, coverageAction: 'audit' },
      expectedRoute: 'DIRECT',
      excludedSkill: 'acceptance-coverage-ledger',
      expectedExclusionPattern: /single small edit|read-only diagnostics/i,
    },
  ];

  for (const neg of nearMissNegativeCases) {
    const result = evaluateRoutingScenario(neg.scenario);
    assert.equal(result.route, neg.expectedRoute, `Near-miss case failed route: ${neg.name}`);
    assert.equal(result.skill, null, `Near-miss case should not load a heavyweight skill: ${neg.name}`);
    const row = tableRows.get(neg.excludedSkill);
    assert.match(row.negativeExclusion, neg.expectedExclusionPattern);
  }
});
