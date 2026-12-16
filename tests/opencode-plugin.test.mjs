import test from 'node:test';
import assert from 'node:assert/strict';
import plugin, {
  BatonPlugin,
  BOOTSTRAP_MARKER,
  getBootstrapContent,
  loadSkills,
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
} from '../index.js';
import * as pluginDirect from '../.opencode/plugins/baton.js';

const EXPECTED_SKILLS = [
  'acceptance-coverage-ledger',
  'blind-ab-review',
  'decision-propagation',
  'iterative-context-retrieval',
  'parallel-conflict-check',
  'regression-triage',
  'session-lifecycle',
];

test('getBootstrapContent bundles all 3 rule files with BOOTSTRAP_MARKER', () => {
  const content = getBootstrapContent();
  assert.ok(content.startsWith(BOOTSTRAP_MARKER));
  assert.match(content, /# Subagent Orchestrator/);
  assert.match(content, /# Conditional Workflow Quality/);
  assert.match(content, /# Progressive Routing for New Workflow Additions/);
});

test('index.js and .opencode/plugins/baton.js re-export all mechanical validators and constants', () => {
  const exportedFns = [
    validateTaskBrief,
    validateSubagentReturn,
    evaluateTokenBudget,
    validateRoleScope,
    validateStateFile,
    validateHandoverDoc,
    checkParallelConflicts,
    validateCoverageLedger,
    validateAbSnapshot,
  ];
  for (const fn of exportedFns) {
    assert.equal(typeof fn, 'function');
  }
  assert.deepEqual(VALID_ROLES, ['planner', 'implementor', 'reviewer', 'fixer', 'researcher']);
  assert.deepEqual(VALID_STATUSES, ['DONE', 'PARTIAL', 'BLOCKED', 'FAILED']);
  assert.equal(pluginDirect.validateTaskBrief, validateTaskBrief);
  assert.equal(pluginDirect.evaluateTokenBudget, evaluateTokenBudget);
  assert.equal(pluginDirect.validateCoverageLedger, validateCoverageLedger);
  assert.equal(typeof loadSkills, 'function');
  assert.deepEqual(
    loadSkills().map((s) => s.id),
    EXPECTED_SKILLS,
  );
});

test('V2 setup registers all 7 skills and isolates per-skill errors', async () => {
  const added = [];
  const hooks = {};
  const ctx = {
    skill: {
      transform: async (fn) => {
        fn({
          add: (s) => {
            if (s.id === 'throw-test') throw new Error('bad skill');
            added.push(s);
          },
        });
      },
    },
    session: {
      get: async ({ sessionID }) => ({ id: sessionID }),
      hook: async (name, fn) => {
        hooks[name] = fn;
      },
    },
  };

  await plugin.setup(ctx);
  assert.deepEqual(
    added.map((s) => s.id).sort(),
    EXPECTED_SKILLS,
  );
  for (const skill of added) {
    assert.ok(skill.description && skill.description.startsWith('Use when'));
    assert.ok(skill.content && skill.content.length > 100);
  }
  assert.ok(hooks.context && hooks.compaction && hooks.generate);

  // Top-level session gets bootstrap once, not duplicated on second call
  const event = { sessionID: 'ses_top', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] };
  await hooks.context(event);
  assert.equal(event.messages[0].content.length, 2);
  assert.ok(event.messages[0].content[0].text.startsWith(BOOTSTRAP_MARKER));
  await hooks.context(event);
  assert.equal(event.messages[0].content.length, 2);
});

test('V2 setup skips bootstrap injection for child subagent sessions (parentID set) and fails open on lookup error', async () => {
  const hooks = {};
  const ctx = {
    skill: { transform: async () => {} },
    session: {
      get: async ({ sessionID }) => {
        if (sessionID === 'ses_child') return { id: 'ses_child', parentID: 'ses_top' };
        if (sessionID === 'ses_err') throw new Error('db busy');
        return { id: sessionID };
      },
      hook: async (name, fn) => {
        hooks[name] = fn;
      },
    },
  };
  await plugin.setup(ctx);

  const childEvent = { sessionID: 'ses_child', messages: [{ role: 'user', content: [{ type: 'text', text: 'worker task' }] }] };
  await hooks.context(childEvent);
  assert.equal(childEvent.messages[0].content.length, 1);

  const errEvent = { sessionID: 'ses_err', messages: [{ role: 'user', content: [{ type: 'text', text: 'top task' }] }] };
  await hooks.context(errEvent);
  assert.equal(errEvent.messages[0].content.length, 2);
});

test('V1 BatonPlugin registers skills path and injects bootstrap only into top-level sessions', async () => {
  const v1 = await BatonPlugin({
    client: {
      session: {
        get: async ({ path }) => {
          if (path.id === 'ses_child') return { data: { id: 'ses_child', parentID: 'ses_top' } };
          return { data: { id: path.id } };
        },
      },
    },
  });

  const config = {};
  await v1.config(config);
  assert.ok(Array.isArray(config.skills?.paths));
  assert.equal(config.skills.paths.length, 1);

  const topOutput = {
    messages: [
      {
        info: { role: 'user', sessionID: 'ses_top', agent: 'build', model: 'm' },
        parts: [{ type: 'text', text: 'hello' }],
      },
    ],
  };
  await v1['experimental.chat.messages.transform']({}, topOutput);
  assert.equal(topOutput.messages[0].parts.length, 2);
  assert.ok(topOutput.messages[0].parts[0].text.startsWith(BOOTSTRAP_MARKER));

  // Idempotent on second call
  await v1['experimental.chat.messages.transform']({}, topOutput);
  assert.equal(topOutput.messages[0].parts.length, 2);

  // Skips child session
  const childOutput = {
    messages: [
      {
        info: { role: 'user', sessionID: 'ses_child', agent: 'build', model: 'm' },
        parts: [{ type: 'text', text: 'subagent task' }],
      },
    ],
  };
  await v1['experimental.chat.messages.transform']({}, childOutput);
  assert.equal(childOutput.messages[0].parts.length, 1);
});
