# Baton Multi-Harness Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restructure Baton into a harness-neutral, zero-dependency plugin for OpenCode (V1/V2), Claude Code, Cursor, and Codex with optional Superpowers integration.

**Architecture:** Keep `rules/*.md` and `skills/*/SKILL.md` as the single source of truth at the repository root. Add an OpenCode V1/V2 plugin entrypoint (`.opencode/plugins/baton.js` re-exported by `index.js` and `package.json`) that registers `skills/*` and injects `rules/*.md` into top-level sessions only, plus `.claude-plugin/`, `.cursor-plugin/`, `.codex-plugin/` manifests and `hooks/session-start` for Claude Code, Cursor, and Copilot/Codex.

**Tech Stack:** Node.js Built-in ESM (`fs`, `path`, `url`), Bash (`hooks/session-start`), node:test (`tests/plugin.test.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-15-multi-harness-plugin-design.md`

## Global Constraints

- Pure ESM JavaScript (`"type": "module"`) with zero external dependencies.
- Author metadata must use `maziar karimi <maziiiarkrm@gmail.com>` and `https://github.com/maziiiarkrm/baton`.
- Never include personal/company identifiers (`sap`, `leanix`, local `/Users/` paths, API keys).

## Review Focus

1. **Child subagent session in OpenCode V2 (`session.parentID` set):** `setup(ctx)` must skip `<BATON_ORCHESTRATOR>` bootstrap injection when `ctx.session.get` returns a session with `parentID`, while still registering skills.
2. **Duplicate bootstrap injection across turns:** Calling the `context` / `compaction` / `generate` hook twice on the same message array must not prepend `<BATON_ORCHESTRATOR>` a second time.
3. **Malformed or throwing `draft.add` for one skill:** One failing skill in `ctx.skill.transform` must be caught per-skill without aborting registration of remaining skills or session hooks.
4. **Hook output format by environment variable (`CURSOR_PLUGIN_ROOT` vs `CLAUDE_PLUGIN_ROOT`):** `hooks/session-start` must emit valid JSON with `additional_context` for Cursor and `hookSpecificOutput.additionalContext` for Claude Code.
5. **Lookup failure on `ctx.session.get`:** If `ctx.session.get` rejects or returns an invalid record, `isChildSession` must fail open (treat as top-level, do not cache failure) without throwing out of the session hook.

---

### Task 1: Harness-Neutral Rules & Optional Superpowers Wording

**Files:**
- Modify: `rules/sub-agent-driven.md:1-15`
- Modify: `rules/workflow-routing.md:1-12`
- Create: `tests/rules.test.mjs`

**Interfaces:**
- Consumes: `rules/sub-agent-driven.md`, `rules/workflow-routing.md`
- Produces: Harness-neutral rule markdown files verified by `tests/rules.test.mjs`

- [ ] **Step 1: Write the failing test in `tests/rules.test.mjs`**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/rules.test.mjs`
Expected: FAIL on `assert.doesNotMatch`

- [ ] **Step 3: Update `rules/sub-agent-driven.md` and `rules/workflow-routing.md`**

In `rules/sub-agent-driven.md`:
- Update frontmatter `description` to remove `(created with superpowers)` and state that subagents are dispatched via the host's native subagent/Task tool or complementary `superpowers` skills when installed.
- Update Core rule 1 so that if `superpowers` skills (`superpowers:subagent-driven-development`, `superpowers:dispatching-parallel-agents`) are available, invoke them; otherwise dispatch subagents directly using the host's native subagent tool (`subagent` or `Task`).

In `rules/workflow-routing.md`:
- Replace `OpenCode discovers global skills...` with `The host agent discovers available skills and advertises their IDs/descriptions without their full bodies. When the conditions below match, load the exact ID using the native \`skill\` (or \`Skill\`) tool before applying the technique. Do not preload every skill.`

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/rules.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add rules/sub-agent-driven.md rules/workflow-routing.md tests/rules.test.mjs .gitignore
git commit -m "feat(rules): make rules harness-neutral with optional superpowers integration"
```

---

### Task 2: OpenCode V1/V2 Plugin Entrypoint (`package.json`, `index.js`, `.opencode/plugins/baton.js`)

**Files:**
- Create: `package.json`
- Create: `index.js`
- Create: `.opencode/plugins/baton.js`
- Create: `tests/opencode-plugin.test.mjs`

**Interfaces:**
- Consumes: `rules/sub-agent-driven.md`, `rules/workflow-quality.md`, `rules/workflow-routing.md`, `skills/*/SKILL.md`
- Produces:
  - `export const BOOTSTRAP_MARKER = '<BATON_ORCHESTRATOR>'`
  - `export const getBootstrapContent: () => string | null`
  - `export const BatonPlugin: ({ client, directory }) => Promise<object>`
  - `export default { id: 'baton', server: BatonPlugin, setup: (ctx: object) => Promise<void> }`

- [ ] **Step 1: Write the failing test in `tests/opencode-plugin.test.mjs`**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/opencode-plugin.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../index.js`

- [ ] **Step 3: Implement `package.json`, `index.js`, and `.opencode/plugins/baton.js`**

- `package.json`: `"name": "baton"`, `"version": "1.0.0"`, `"type": "module"`, `"main": ".opencode/plugins/baton.js"`, `"exports": { ".": "./index.js" }`, `"pi": { "skills": ["./skills"] }`.
- `index.js`: re-export `default`, `BatonPlugin`, `BOOTSTRAP_MARKER`, and `getBootstrapContent` from `./.opencode/plugins/baton.js`.
- `.opencode/plugins/baton.js`:
  - Read `rules/sub-agent-driven.md`, `rules/workflow-quality.md`, `rules/workflow-routing.md` (stripping YAML frontmatter) into a cached `<BATON_ORCHESTRATOR>...</BATON_ORCHESTRATOR>` string.
  - Register `skills/*/SKILL.md` in V2 `setup(ctx)` via `ctx.skill.transform` and in V1 `BatonPlugin` via `config.skills.paths`.
  - Inject bootstrap into top-level sessions only (`isChildSession` checks `session.parentID !== undefined`, failing open on error) across `context`, `compaction`, and `generate` hooks.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/opencode-plugin.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json index.js .opencode/plugins/baton.js tests/opencode-plugin.test.mjs
git commit -m "feat(opencode): add OpenCode V1/V2 plugin entrypoint and tests"
```

---

### Task 3: Claude Code, Cursor, and Codex Plugin Manifests & SessionStart Hook

**Files:**
- Create: `.claude-plugin/plugin.json`
- Create: `.cursor-plugin/plugin.json`
- Create: `.codex-plugin/plugin.json`
- Create: `hooks/hooks.json`
- Create: `hooks/hooks-cursor.json`
- Create: `hooks/run-hook.cmd`
- Create: `hooks/session-start`
- Create: `tests/hooks.test.mjs`

**Interfaces:**
- Consumes: `rules/*.md`, `skills/*/SKILL.md`
- Produces: Executable `hooks/session-start` and valid JSON manifests in `.claude-plugin/`, `.cursor-plugin/`, and `.codex-plugin/`

- [ ] **Step 1: Write the failing test in `tests/hooks.test.mjs`**

```js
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
  }
});

test('hooks/session-start emits valid JSON for Claude Code and Cursor', () => {
  const hookPath = path.join(root, 'hooks', 'session-start');

  const claudeOut = execFileSync('bash', [hookPath], {
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: root, CURSOR_PLUGIN_ROOT: '' },
    encoding: 'utf8',
  });
  const claudeJson = JSON.parse(claudeOut);
  assert.equal(claudeJson.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /Subagent Orchestrator/);
  assert.match(claudeJson.hookSpecificOutput.additionalContext, /Conditional Workflow Quality/);

  const cursorOut = execFileSync('bash', [hookPath], {
    env: { ...process.env, CURSOR_PLUGIN_ROOT: root },
    encoding: 'utf8',
  });
  const cursorJson = JSON.parse(cursorOut);
  assert.match(cursorJson.additional_context, /Subagent Orchestrator/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/hooks.test.mjs`
Expected: FAIL with `ENOENT` for `.claude-plugin/plugin.json`

- [ ] **Step 3: Implement `.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, `.codex-plugin/plugin.json`, and `hooks/*`**

- Create `.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and `.codex-plugin/plugin.json` with `"name": "baton"`, `"version": "1.0.0"`, author `maziar karimi <maziiiarkrm@gmail.com>`, repo `https://github.com/maziiiarkrm/baton`, and `"skills": "./skills/"`.
- Create `hooks/hooks.json`, `hooks/hooks-cursor.json`, `hooks/run-hook.cmd`, and `hooks/session-start` (reads `rules/sub-agent-driven.md`, `rules/workflow-quality.md`, `rules/workflow-routing.md`, escapes JSON safely, and outputs platform-specific JSON). `chmod +x hooks/session-start hooks/run-hook.cmd`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/hooks.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add .claude-plugin .cursor-plugin .codex-plugin hooks tests/hooks.test.mjs
git commit -m "feat(plugins): add Claude Code, Cursor, and Codex plugin manifests and hooks"
```

---

### Task 4: Multi-Harness Documentation (`README.md`) & Privacy/Repository Audit

**Files:**
- Modify: `README.md`
- Create: `tests/privacy.test.mjs`

**Interfaces:**
- Consumes: All repository files
- Produces: Multi-harness `README.md` and automated privacy/completeness test suite

- [ ] **Step 1: Write the failing test in `tests/privacy.test.mjs`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('README documents OpenCode plugin, Claude Code, Cursor, Codex, and optional Superpowers', () => {
  const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /baton@git\+https:\/\/github\.com\/maziiiarkrm\/baton\.git/);
  assert.match(readme, /Claude Code/i);
  assert.match(readme, /Cursor/i);
  assert.match(readme, /Codex/i);
  assert.match(readme, /Superpowers/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/privacy.test.mjs`
Expected: FAIL on `baton@git+https://github.com/maziiiarkrm/baton.git`

- [ ] **Step 3: Update `README.md` with multi-harness plugin installation & architecture**

Update `README.md` to cover:
- Overview of **Baton** across coding agents (OpenCode, Claude Code, Cursor, Codex)
- How Baton works standalone or alongside **Superpowers**
- One-line plugin installation for OpenCode (`"baton@git+https://github.com/maziiiarkrm/baton.git"`), Claude Code, Cursor, Codex, and manual symlink fallback
- Updated repository structure tree

- [ ] **Step 4: Run full test suite to verify everything passes**

Run: `node --test tests/*.test.mjs`
Expected: PASS (all 4 test files pass)

- [ ] **Step 5: Commit**

```bash
git add README.md tests/privacy.test.mjs docs/superpowers/specs/2026-12-15-multi-harness-plugin-design.md docs/superpowers/plans/2026-12-15-multi-harness-plugin.md
git commit -m "docs(readme): document multi-harness plugin installation and architecture"
```
