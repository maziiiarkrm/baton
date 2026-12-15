import test from 'node:test';
import assert from 'node:assert/strict';
import plugin, { BatonPlugin, BOOTSTRAP_MARKER, getBootstrapContent } from '../index.js';

test('getBootstrapContent bundles all 3 rule files with BOOTSTRAP_MARKER', () => {
  const content = getBootstrapContent();
  assert.ok(content.startsWith(BOOTSTRAP_MARKER));
  assert.match(content, /# Subagent Orchestrator/);
  assert.match(content, /# Conditional Workflow Quality/);
  assert.match(content, /# Progressive Routing for New Workflow Additions/);
});

test('V2 setup registers blind-ab-review and iterative-context-retrieval and isolates per-skill errors', async () => {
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
  assert.deepEqual(added.map((s) => s.id).sort(), ['blind-ab-review', 'iterative-context-retrieval']);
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
