import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
} from '../lib/validators.js';

test('validateTaskBrief: accepts valid brief and rejects missing fields or unknown roles', () => {
  assert.deepEqual(VALID_ROLES, [
    'planner',
    'implementor',
    'reviewer',
    'fixer',
    'researcher',
  ]);

  const validBrief = [
    'ROLE: implementor',
    'GOAL: Implement zero-dependency validators in lib/validators.js.',
    'INPUTS: .work/task-3/plan.md',
    'CONSTRAINTS: Touch only lib/validators.js and tests/validators.test.mjs.',
    'DONE WHEN: node --test tests/validators.test.mjs passes.',
    'OUTPUT: write details to .work/task-3/report.md; return short summary.',
  ].join('\n');

  const res = validateTaskBrief(validBrief);
  assert.equal(res.valid, true);
  assert.deepEqual(res.errors, []);
  assert.equal(res.parsed.role, 'implementor');
  assert.match(res.parsed.goal, /zero-dependency validators/);

  const invalidRoleBrief = validBrief.replace('ROLE: implementor', 'ROLE: coder');
  const badRoleRes = validateTaskBrief(invalidRoleBrief);
  assert.equal(badRoleRes.valid, false);
  assert.ok(badRoleRes.errors.some((e) => e.includes('Invalid ROLE')));

  const missingSectionBrief = [
    'ROLE: reviewer',
    'GOAL: Review task 3.',
    'INPUTS: .work/task-3/report.md',
  ].join('\n');
  const missingRes = validateTaskBrief(missingSectionBrief);
  assert.equal(missingRes.valid, false);
  assert.ok(missingRes.errors.some((e) => e.includes('CONSTRAINTS')));
  assert.ok(missingRes.errors.some((e) => e.includes('DONE WHEN')));
  assert.ok(missingRes.errors.some((e) => e.includes('OUTPUT')));
});

test('validateSubagentReturn: enforces required fields, conditional NEXT, word cap, and disk existence', () => {
  assert.deepEqual(VALID_STATUSES, ['DONE', 'PARTIAL', 'BLOCKED', 'FAILED']);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baton-validator-return-'));
  try {
    const workFile = path.join(tmpDir, '.work', 'task-3', 'report.md');
    fs.mkdirSync(path.dirname(workFile), { recursive: true });
    fs.writeFileSync(workFile, '# Report\nAll checks passed.\n', 'utf8');

    const validDone = [
      'STATUS: DONE',
      'SUMMARY: Implemented validators and unit tests.',
      'OUTPUT FILES: .work/task-3/report.md',
      'OPEN ISSUES: none',
    ].join('\n');

    const doneRes = validateSubagentReturn(validDone, {
      baseDir: tmpDir,
      checkFilesExist: true,
    });
    assert.equal(doneRes.valid, true);
    assert.equal(doneRes.status, 'DONE');
    assert.deepEqual(doneRes.outputFiles, ['.work/task-3/report.md']);
    assert.ok(doneRes.wordCount <= 300);

    const partialWithoutNext = [
      'STATUS: PARTIAL',
      'SUMMARY: Completed half of the validators before hitting 150k token watermark.',
      'OUTPUT FILES: .work/task-3/report.md',
      'OPEN ISSUES: none',
    ].join('\n');

    const partialFailRes = validateSubagentReturn(partialWithoutNext);
    assert.equal(partialFailRes.valid, false);
    assert.ok(partialFailRes.errors.some((e) => e.includes('NEXT:')));

    const partialWithNext = `${partialWithoutNext}\nNEXT: Implement validateCoverageLedger and validateAbSnapshot.`;
    const partialOkRes = validateSubagentReturn(partialWithNext, {
      baseDir: tmpDir,
      checkFilesExist: true,
    });
    assert.equal(partialOkRes.valid, true);

    const missingDiskFile = [
      'STATUS: DONE',
      'SUMMARY: Done.',
      'OUTPUT FILES: .work/task-3/missing.md',
      'OPEN ISSUES: none',
    ].join('\n');
    const missingFileRes = validateSubagentReturn(missingDiskFile, {
      baseDir: tmpDir,
      checkFilesExist: true,
    });
    assert.equal(missingFileRes.valid, false);
    assert.ok(
      missingFileRes.errors.some((e) => e.includes('does not exist on disk'))
    );

    const bloatedSummary = Array.from({ length: 305 }, (_, i) => `word${i}`).join(' ');
    const overWordLimit = [
      'STATUS: DONE',
      `SUMMARY: ${bloatedSummary}`,
      'OUTPUT FILES: .work/task-3/report.md',
      'OPEN ISSUES: none',
    ].join('\n');
    const wordCapRes = validateSubagentReturn(overWordLimit, { maxWords: 300 });
    assert.equal(wordCapRes.valid, false);
    assert.ok(wordCapRes.errors.some((e) => e.includes('exceeds word limit')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('evaluateTokenBudget: enforces 4-tier watermarks and 250k ceiling', () => {
  const ok = evaluateTokenBudget(120000);
  assert.equal(ok.action, 'OK');
  assert.equal(ok.remainingToHardStop, 80000);

  const boundaryOk = evaluateTokenBudget(150000);
  assert.equal(boundaryOk.action, 'OK');

  const warn = evaluateTokenBudget(160000);
  assert.equal(warn.action, 'WARN');
  assert.equal(warn.remainingToHardStop, 40000);

  const handover = evaluateTokenBudget(180000);
  assert.equal(handover.action, 'HANDOVER');
  assert.equal(handover.remainingToHardStop, 20000);

  const hardStop = evaluateTokenBudget(210000);
  assert.equal(hardStop.action, 'HARD_STOP');
  assert.equal(hardStop.remainingToHardStop, 0);

  const ceilingExceeded = evaluateTokenBudget(255000);
  assert.equal(ceilingExceeded.action, 'CEILING_EXCEEDED');
  assert.equal(ceilingExceeded.remainingToHardStop, 0);

  assert.throws(() => evaluateTokenBudget(-1), TypeError);
});

test('validateRoleScope: enforces per-role write guardrails', () => {
  // Reviewer: read-only except assigned .work/ report
  const reviewerOk = validateRoleScope({
    role: 'reviewer',
    modifiedFiles: ['.work/task-1/review.md'],
    assignedOutput: '.work/task-1/review.md',
  });
  assert.equal(reviewerOk.valid, true);

  const reviewerEditCode = validateRoleScope({
    role: 'reviewer',
    modifiedFiles: ['lib/validators.js', '.work/task-1/review.md'],
    assignedOutput: '.work/task-1/review.md',
  });
  assert.equal(reviewerEditCode.valid, false);
  assert.ok(
    reviewerEditCode.violations.some((v) => v.includes('lib/validators.js'))
  );

  // Researcher: read-only except assigned .work/ output
  const researcherBad = validateRoleScope({
    role: 'researcher',
    modifiedFiles: ['README.md'],
    assignedOutput: '.work/research.md',
  });
  assert.equal(researcherBad.valid, false);

  // Planner: only .work/ planning/coverage artifacts
  const plannerOk = validateRoleScope({
    role: 'planner',
    modifiedFiles: ['.work/feat/plan.md', '.work/feat/coverage.md'],
  });
  assert.equal(plannerOk.valid, true);

  const plannerTouchSource = validateRoleScope({
    role: 'planner',
    modifiedFiles: ['.work/feat/plan.md', 'index.js'],
  });
  assert.equal(plannerTouchSource.valid, false);
  assert.ok(plannerTouchSource.violations.some((v) => v.includes('index.js')));

  // Implementor & Fixer: only allowedFiles + assignedOutput
  const implOk = validateRoleScope({
    role: 'implementor',
    modifiedFiles: ['lib/validators.js', 'tests/validators.test.mjs', '.work/t3/report.md'],
    allowedFiles: ['lib/validators.js', 'tests/*.test.mjs'],
    assignedOutput: '.work/t3/report.md',
  });
  assert.equal(implOk.valid, true);

  const fixerOutOfScope = validateRoleScope({
    role: 'fixer',
    modifiedFiles: ['lib/validators.js', 'rules/sub-agent-driven.md'],
    allowedFiles: ['lib/validators.js'],
    assignedOutput: '.work/t3/fix-report.md',
  });
  assert.equal(fixerOutOfScope.valid, false);
  assert.ok(
    fixerOutOfScope.violations.some((v) => v.includes('rules/sub-agent-driven.md'))
  );
});

test('validateStateFile and validateHandoverDoc: verify session lifecycle schemas', () => {
  const validState = [
    '# State',
    'Goal: Implement Baton workflow improvements',
    '',
    '| Task | Role | Status | Output | Review cycles |',
    '|------|------|--------|--------|---------------|',
    '| Task 1 | implementor | DONE | .work/t1/report.md | 1 |',
  ].join('\n');

  assert.equal(validateStateFile(validState).valid, true);

  const badState = '# State\n| Task | Status |\n|---|---|\n| T1 | DONE |';
  const badStateRes = validateStateFile(badState);
  assert.equal(badStateRes.valid, false);
  assert.equal(badStateRes.errors.length, 2);

  const validHandover = [
    '# Handover',
    '## Goal',
    'Complete the 9 Baton workflow and validator improvements.',
    '## Task Status',
    '- Task 1: DONE (.work/t1/report.md)',
    '- Task 2: IN_PROGRESS (.work/t2/report.md)',
    '## Decisions Made',
    '- Keep zero runtime dependencies in package.json.',
    '## Open Issues',
    '- None blocking.',
    '## Next Step',
    '- Dispatch reviewer for Task 2 using .work/t2/report.md.',
  ].join('\n');

  assert.equal(validateHandoverDoc(validHandover).valid, true);

  const incompleteHandover = '# Handover\nGoal: Ship feature.\n';
  const badHandoverRes = validateHandoverDoc(incompleteHandover);
  assert.equal(badHandoverRes.valid, false);
  assert.ok(badHandoverRes.errors.length >= 4);
});

test('checkParallelConflicts: detects shared files, interface dependencies, and module overlaps', () => {
  const disjointTasks = [
    {
      id: 'Task 1',
      files: ['rules/sub-agent-driven.md'],
      modules: ['rules'],
      produces: ['RoleGuardrailsSpec'],
      consumes: [],
    },
    {
      id: 'Task 2',
      files: ['skills/session-lifecycle/SKILL.md'],
      modules: ['skills/session-lifecycle'],
      produces: ['SessionLifecycleSkill'],
      consumes: [],
    },
    {
      id: 'Task 3',
      files: ['lib/validators.js'],
      modules: ['lib'],
      produces: ['ValidatorsAPI'],
      consumes: [],
    },
  ];

  const disjointRes = checkParallelConflicts(disjointTasks);
  assert.equal(disjointRes.disjoint, true);
  assert.deepEqual(disjointRes.conflicts, []);

  const conflictingTasks = [
    {
      id: 'Task A',
      files: ['lib/validators.js'],
      modules: ['lib'],
      produces: ['validateCoverageLedger'],
    },
    {
      id: 'Task B',
      files: ['lib/validators.js', 'index.js'],
      modules: ['lib'],
      consumes: ['validateCoverageLedger'],
    },
    {
      id: 'Task C',
      files: ['lib/helpers.js'],
      modules: ['lib'],
    },
  ];

  const conflictRes = checkParallelConflicts(conflictingTasks);
  assert.equal(conflictRes.disjoint, false);
  assert.ok(
    conflictRes.conflicts.some(
      (c) =>
        c.taskA === 'Task A' &&
        c.taskB === 'Task B' &&
        c.reason === 'Shared target files' &&
        c.ruling === 'SERIALIZE'
    )
  );
  assert.ok(
    conflictRes.conflicts.some(
      (c) =>
        c.taskA === 'Task A' &&
        c.taskB === 'Task B' &&
        c.reason === 'Producer/consumer interface dependency' &&
        c.ruling === 'SERIALIZE'
    )
  );
  assert.ok(
    conflictRes.conflicts.some(
      (c) =>
        c.taskA === 'Task A' &&
        c.taskB === 'Task C' &&
        c.reason === 'Overlapping module directory' &&
        c.ruling === 'WORKTREE'
    )
  );
});

test('validateCoverageLedger: verifies AC-* rows, executed evidence vs planned, and unmapped tasks', () => {
  const validLedger = [
    '# Coverage Ledger',
    '| ID | Criterion | Task(s) | Planned Verification | Status | Executed Evidence |',
    '|---|---|---|---|---|---|',
    '| `AC-1` | Contract validator | Task 1, Task 3 | `node --test tests/validators.test.mjs` | PASS | `.work/t3/report.md` (8/8 tests pass) |',
    '| `AC-2` | Token budget watchdog | Task 2 | `node --test tests/skills-routing.test.mjs` | PLANNED | Pending implementation |',
  ].join('\n');

  const validRes = validateCoverageLedger(validLedger, {
    knownTasks: ['Task 1', 'Task 2', 'Task 3'],
  });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.rows.length, 2);
  assert.deepEqual(validRes.unmappedTasks, []);

  const invalidLedger = [
    '# Coverage Ledger',
    '| ID | Criterion | Task(s) | Planned Verification | Status | Executed Evidence |',
    '|---|---|---|---|---|---|',
    '| `AC-1` | Contract validator | Task 1 | `node --test tests/validators.test.mjs` | PASS | `node --test tests/validators.test.mjs` |',
    '| `AC-2` | Uncovered item | none | `node --test` | PLANNED | Pending |',
    '| `AC-3` | Missing evidence on DONE | Task 2 | `node --test` | DONE | Pending implementation |',
  ].join('\n');

  const invalidRes = validateCoverageLedger(invalidLedger, {
    knownTasks: ['Task 1', 'Task 2', 'Task 99'],
  });
  assert.equal(invalidRes.valid, false);
  assert.deepEqual(invalidRes.unmappedTasks, ['Task 99']);
  assert.ok(
    invalidRes.errors.some((e) => e.includes('not repeat Planned Verification'))
  );
  assert.ok(
    invalidRes.errors.some((e) => e.includes('AC-2') && e.includes('uncovered'))
  );
  assert.ok(
    invalidRes.errors.some((e) => e.includes('AC-3') && e.includes('placeholder'))
  );
  assert.ok(
    invalidRes.errors.some((e) => e.includes('Task 99'))
  );
});

test('validateAbSnapshot: verifies anonymized A/B directories, forbidden terms, and provenance isolation', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baton-ab-snapshot-'));
  try {
    const dirA = path.join(tmpDir, 'A');
    const dirB = path.join(tmpDir, 'B');
    const provenancePath = path.join(tmpDir, 'provenance.json');

    fs.mkdirSync(dirA, { recursive: true });
    fs.mkdirSync(dirB, { recursive: true });
    fs.writeFileSync(path.join(dirA, 'solution.js'), 'export const x = 1;\n', 'utf8');
    fs.writeFileSync(path.join(dirB, 'solution.js'), 'export const x = 2;\n', 'utf8');
    fs.writeFileSync(
      provenancePath,
      JSON.stringify({ A: 'branch-alpha', B: 'branch-beta', randomized: true }),
      'utf8'
    );

    const cleanRes = validateAbSnapshot({
      dirA,
      dirB,
      provenancePath,
      reviewerInputs: [dirA, dirB, path.join(tmpDir, 'criteria.md')],
      forbiddenTerms: ['claude-3-opus', 'gpt-4o', 'author:'],
    });
    assert.equal(cleanRes.valid, true);
    assert.deepEqual(cleanRes.errors, []);

    // Leak provenance into reviewerInputs and add forbidden model identity into B
    fs.writeFileSync(
      path.join(dirB, 'notes.md'),
      'Generated by claude-3-opus — this candidate is clearly superior.\n',
      'utf8'
    );

    const leakedRes = validateAbSnapshot({
      dirA,
      dirB,
      provenancePath,
      reviewerInputs: [dirA, dirB, provenancePath],
      forbiddenTerms: ['claude-3-opus', 'clearly superior'],
    });
    assert.equal(leakedRes.valid, false);
    assert.ok(
      leakedRes.errors.some((e) => e.includes('excluded from reviewerInputs'))
    );
    assert.ok(
      leakedRes.errors.some((e) => e.includes('claude-3-opus'))
    );
    assert.ok(
      leakedRes.errors.some((e) => e.includes('clearly superior'))
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
