import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('sub-agent-driven.md treats superpowers as optional and supports native subagent tools', () => {
  const text = fs.readFileSync(new URL('../rules/sub-agent-driven.md', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /created with superpowers\)/);
  assert.match(text, /when superpowers is installed|if superpowers is available/i);
  assert.match(text, /native subagent|Task tool/i);
});

test('workflow-routing.md is harness-neutral and does not hardcode OpenCode as the only host', () => {
  const text = fs.readFileSync(new URL('../rules/workflow-routing.md', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /^OpenCode discovers global skills/m);
  assert.match(text, /native `skill` \(or `Skill`\) tool/i);
});
