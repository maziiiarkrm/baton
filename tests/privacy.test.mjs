import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('README documents OpenCode plugin, Claude Code, Cursor, Codex, and optional Superpowers', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /baton@git\+https:\/\/github\.com\/maziiiarkrm\/baton\.git/);
  assert.match(readme, /Claude Code/i);
  assert.match(readme, /Cursor/i);
  assert.match(readme, /Codex/i);
  assert.match(readme, /Superpowers/i);
});

test('repository files outside .git/ and .work/ contain no personal or work identifiers', () => {
  const forbidden = [
    new RegExp('I76' + '7672', 'i'),
    new RegExp('sap' + '\\.com', 'i'),
    new RegExp('lean' + 'ix', 'i'),
    new RegExp('/Users' + '/'),
  ];

  const ignoredDirs = new Set(['.git', '.work', 'node_modules']);

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (ignoredDirs.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const relPath = path.relative(root, fullPath);
        const rawText = fs.readFileSync(fullPath, 'utf8');
        // Exclude the meta-constraint line in the implementation plan that lists forbidden tokens
        const text = rawText
          .split('\n')
          .filter((line) => !line.includes('Never include personal/company identifiers'))
          .join('\n');
        for (const pattern of forbidden) {
          assert.doesNotMatch(
            text,
            pattern,
            `Forbidden identifier matched ${pattern} in ${relPath}`
          );
        }
      }
    }
  }

  walk(root);
});
