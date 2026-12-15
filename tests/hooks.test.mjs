import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('plugin manifests are valid JSON and point to ./skills/', () => {
  for (const rel of ['.claude-plugin/plugin.json', '.cursor-plugin/plugin.json', '.codex-plugin/plugin.json']) {
    const data = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
    assert.equal(data.name, 'baton');
    assert.equal(data.version, '1.0.0');
    assert.equal(data.author.name, 'maziar karimi');
    assert.equal(data.author.email, 'maziiiarkrm@gmail.com');
  }

  const cursorManifest = JSON.parse(fs.readFileSync(path.join(root, '.cursor-plugin/plugin.json'), 'utf8'));
  assert.equal(cursorManifest.displayName, 'Baton');
  assert.equal(cursorManifest.skills, './skills/');
  assert.equal(cursorManifest.hooks, './hooks/hooks-cursor.json');

  const codexManifest = JSON.parse(fs.readFileSync(path.join(root, '.codex-plugin/plugin.json'), 'utf8'));
  assert.equal(codexManifest.skills, './skills/');
  assert.deepEqual(codexManifest.hooks, {});
  assert.equal(codexManifest.interface.displayName, 'Baton');
});

test('hook configuration manifests are valid JSON', () => {
  const claudeHooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks/hooks.json'), 'utf8'));
  assert.ok(Array.isArray(claudeHooks.hooks.SessionStart));

  const cursorHooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks/hooks-cursor.json'), 'utf8'));
  assert.ok(Array.isArray(cursorHooks.hooks.sessionStart));
});

test('hooks/session-start emits valid JSON for Claude Code, Cursor, and fallback', () => {
  const hookPath = path.join(root, 'hooks', 'session-start');

  const claudeOut = execFileSync('bash', [hookPath], {
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: root, CURSOR_PLUGIN_ROOT: '', COPILOT_CLI: '' },
    encoding: 'utf8',
  });
  const claudeJson = JSON.parse(claudeOut);
  assert.equal(claudeJson.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /<BATON_ORCHESTRATOR>/);
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /Subagent Orchestrator/);
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /Conditional Workflow Quality/);
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /Progressive Routing for New Workflow Additions/);
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /<\/BATON_ORCHESTRATOR>/);

  const cursorOut = execFileSync('bash', [hookPath], {
    env: { ...process.env, CURSOR_PLUGIN_ROOT: root, CLAUDE_PLUGIN_ROOT: '' },
    encoding: 'utf8',
  });
  const cursorJson = JSON.parse(cursorOut);
  assert.match(cursorJson.additional_context, /<BATON_ORCHESTRATOR>/);
  assert.match(cursorJson.additional_context, /Subagent Orchestrator/);

  const fallbackOut = execFileSync('bash', [hookPath], {
    env: { ...process.env, CURSOR_PLUGIN_ROOT: '', CLAUDE_PLUGIN_ROOT: '' },
    encoding: 'utf8',
  });
  const fallbackJson = JSON.parse(fallbackOut);
  assert.match(fallbackJson.additionalContext, /<BATON_ORCHESTRATOR>/);
  assert.match(fallbackJson.additionalContext, /Subagent Orchestrator/);
});

test('hooks/run-hook.cmd delegates to session-start cleanly', () => {
  const cmdPath = path.join(root, 'hooks', 'run-hook.cmd');
  const out = execFileSync('sh', [cmdPath, 'session-start'], {
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: root, CURSOR_PLUGIN_ROOT: '', COPILOT_CLI: '' },
    encoding: 'utf8',
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(parsed.hookSpecificOutput.additionalContext, /Subagent Orchestrator/);
});
