import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const subAgentDriven = fs.readFileSync(new URL('../rules/sub-agent-driven.md', import.meta.url), 'utf8');
const workflowQuality = fs.readFileSync(new URL('../rules/workflow-quality.md', import.meta.url), 'utf8');
const workflowRouting = fs.readFileSync(new URL('../rules/workflow-routing.md', import.meta.url), 'utf8');

test('sub-agent-driven.md treats superpowers as optional and supports native subagent tools', () => {
  assert.doesNotMatch(subAgentDriven, /created with superpowers\)/);
  assert.match(subAgentDriven, /when superpowers is installed|if superpowers is available/i);
  assert.match(subAgentDriven, /native subagent|Task tool/i);
});

test('sub-agent-driven.md defines role write guardrails, contract validation, 4-tier token watermarks, and regression-triage', () => {
  // Role-based write guardrails (#3)
  assert.match(subAgentDriven, /role-scope-guardrails/);
  assert.match(subAgentDriven, /Writes `\.work\/<task-id>\/plan\.md` and `coverage\.md` only/);
  assert.match(subAgentDriven, /Edits only files listed in its task `CONSTRAINTS`/);
  assert.match(subAgentDriven, /\*\*Strictly read-only\*\* across repo; writes only its assigned `\.work\/` review report/);
  assert.match(subAgentDriven, /\*\*Strictly read-only\*\* across repo; writes only its assigned `\.work\/` research\/gap\/snapshot files/);

  // Contract validation (#1)
  assert.match(subAgentDriven, /contract-validation/);
  assert.match(subAgentDriven, /`STATUS: PARTIAL` or `BLOCKED` requires a non-empty `NEXT` field/);
  assert.match(subAgentDriven, /`<= 300` words/);

  // 4-tier token budget watermarks (#2)
  assert.match(subAgentDriven, /context-budget-handover/);
  for (const tier of ['OK', 'WARN', 'HANDOVER', 'HARD_STOP']) {
    assert.match(subAgentDriven, new RegExp(`\`${tier}\``));
  }
  assert.match(subAgentDriven, /<= 150k/);
  assert.match(subAgentDriven, /150k–175k/);
  assert.match(subAgentDriven, /175k–200k/);
  assert.match(subAgentDriven, /> 200k/);

  // Pre-dispatch parallel check & failure/oscillation control (#5, #9)
  assert.match(subAgentDriven, /parallel-conflict-check/);
  assert.match(subAgentDriven, /regression-triage/);
  assert.match(subAgentDriven, /cross-cycle fix oscillation/i);
});

test('workflow-quality.md links acceptance-coverage-ledger, decision-propagation, routing checks, and mechanical validators', () => {
  assert.match(workflowQuality, /acceptance-coverage-ledger/);
  assert.match(workflowQuality, /decision-propagation/);
  assert.match(workflowQuality, /positive cases and near-miss negative cases/i);
  assert.match(workflowQuality, /lib\/validators\.js/);
  for (const validatorRef of [
    'validateTaskBrief',
    'validateSubagentReturn',
    'evaluateTokenBudget',
    'validateRoleScope',
    'checkParallelConflicts',
    'validateCoverageLedger',
    'validateAbSnapshot',
  ]) {
    assert.match(workflowQuality, new RegExp(validatorRef));
  }
});

test('workflow-routing.md is harness-neutral and routes all 7 skills with positive triggers and near-miss exclusions', () => {
  assert.doesNotMatch(workflowRouting, /^OpenCode discovers global skills/m);
  assert.match(workflowRouting, /native `skill` \(or `Skill`\) tool/i);

  const expectedSkills = [
    'blind-ab-review',
    'iterative-context-retrieval',
    'session-lifecycle',
    'parallel-conflict-check',
    'acceptance-coverage-ledger',
    'decision-propagation',
    'regression-triage',
  ];
  for (const skillId of expectedSkills) {
    assert.match(workflowRouting, new RegExp(`\`${skillId}\``), `Missing routed skill ${skillId}`);
  }

  // Near-miss negative exclusions
  assert.match(workflowRouting, /Explain A\/B review/);
  assert.match(workflowRouting, /Fix a typo in README\.md/);
  assert.match(workflowRouting, /single-file bugfix/i);
  assert.match(workflowRouting, /First-round minor review comment/);
  assert.match(workflowRouting, /Routine grep lookup/);
});

test('sub-agent-driven.md includes guardrails against unnecessary subagent fan-out, large JSON write/edit/patch bloat, and orphaned background processes', () => {
  assert.match(subAgentDriven, /read-only investigations|diagnostics/i);
  assert.match(subAgentDriven, /1[–-]2 file/i);
  assert.match(subAgentDriven, /Never use file-editing tools on large generated data or JSON artifacts/i);
  assert.match(subAgentDriven, />100 KB/);
  assert.match(subAgentDriven, /Prevent orphaned background processes after shell timeouts/i);
  assert.match(subAgentDriven, /kill -TERM/);
});

test('all core rule files stay concise and follow personal .md line-count discipline', () => {
  for (const [name, content] of [
    ['rules/sub-agent-driven.md', subAgentDriven],
    ['rules/workflow-quality.md', workflowQuality],
    ['rules/workflow-routing.md', workflowRouting],
  ]) {
    const lines = content.split('\n').length;
    assert.ok(lines <= 145, `${name} should stay concise (<= 145 lines), got ${lines}`);
  }
});
