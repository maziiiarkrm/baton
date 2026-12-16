import fs from 'node:fs';
import path from 'node:path';

export const VALID_ROLES = Object.freeze([
  'planner',
  'implementor',
  'reviewer',
  'fixer',
  'researcher',
]);

export const VALID_STATUSES = Object.freeze([
  'DONE',
  'PARTIAL',
  'BLOCKED',
  'FAILED',
]);

const BRIEF_SECTIONS = Object.freeze([
  'ROLE',
  'GOAL',
  'INPUTS',
  'CONSTRAINTS',
  'DONE WHEN',
  'OUTPUT',
]);

const RETURN_SECTIONS = Object.freeze([
  'STATUS',
  'SUMMARY',
  'OUTPUT FILES',
  'OPEN ISSUES',
  'NEXT',
]);

const PLANNER_ALLOWED_BASENAMES = new Set([
  'plan.md',
  'coverage.md',
  'research.md',
  'state.md',
  'handover.md',
]);

const EVIDENCE_PLACEHOLDERS = new Set([
  '',
  '-',
  'n/a',
  'na',
  'none',
  'null',
  'tbd',
  'todo',
  'pending',
  'pending implementation',
  'planned',
]);

function normalizeRelPath(filePath) {
  if (typeof filePath !== 'string') return '';
  return filePath
    .trim()
    .replace(/^`|`$/g, '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+/g, '/');
}

function isInsideWorkDir(filePath) {
  const norm = normalizeRelPath(filePath);
  return norm === '.work' || norm.startsWith('.work/');
}

function globToRegExp(pattern) {
  const norm = normalizeRelPath(pattern);
  let regexStr = '^';
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          regexStr += '(?:.+/)?';
          i += 2;
        } else {
          regexStr += '.*';
          i += 1;
        }
      } else {
        regexStr += '[^/]*';
      }
    } else if ('+?^${}()|[]\\'.includes(ch)) {
      regexStr += `\\${ch}`;
    } else {
      regexStr += ch;
    }
  }
  regexStr += '$';
  return new RegExp(regexStr);
}

function matchesAllowedPattern(filePath, pattern) {
  const normFile = normalizeRelPath(filePath);
  const normPattern = normalizeRelPath(pattern);
  if (!normFile || !normPattern) return false;
  if (normFile === normPattern) return true;
  if (normPattern.includes('*')) {
    return globToRegExp(normPattern).test(normFile);
  }
  if (normPattern.endsWith('/')) {
    return normFile.startsWith(normPattern);
  }
  return false;
}

function extractLabeledSections(text, knownHeaders) {
  const lines = String(text ?? '').split(/\r?\n/);
  const headerPattern = new RegExp(
    `^\\s*(?:[-*]\\s*)?(${knownHeaders.map((h) => h.replace(/\s+/g, '\\s+')).join('|')})\\s*:\\s*(.*)$`,
    'i'
  );

  const sections = {};
  let currentKey = null;

  for (const line of lines) {
    const match = line.match(headerPattern);
    if (match) {
      const matchedHeader = match[1].toUpperCase().replace(/\s+/g, ' ');
      currentKey = matchedHeader;
      sections[currentKey] = match[2] ? [match[2].trim()] : [];
    } else if (currentKey) {
      sections[currentKey].push(line);
    }
  }

  const normalized = {};
  for (const [key, valueLines] of Object.entries(sections)) {
    normalized[key] = valueLines.join('\n').trim();
  }
  return normalized;
}

function countWords(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function parseOutputFilesList(rawOutputFiles) {
  if (!rawOutputFiles || typeof rawOutputFiles !== 'string') return [];
  const items = [];
  const lines = rawOutputFiles.split(/\r?\n/);

  for (const rawLine of lines) {
    const cleanedLine = rawLine.trim().replace(/^[-*•]\s*/, '').trim();
    if (!cleanedLine) continue;

    const parts = cleanedLine.includes(',')
      ? cleanedLine.split(',')
      : cleanedLine.split(/\s+/);

    for (const part of parts) {
      const token = part.trim().replace(/^`|`$/g, '');
      if (!token) continue;
      if (/^(none|n\/a|na|-)$/i.test(token)) continue;
      items.push(token);
    }
  }

  return [...new Set(items)];
}

/**
 * 1. Validate a subagent task brief against the Baton task contract.
 */
export function validateTaskBrief(text) {
  const errors = [];
  if (typeof text !== 'string' || !text.trim()) {
    return {
      valid: false,
      errors: ['Task brief must be a non-empty string.'],
      parsed: {},
    };
  }

  const sections = extractLabeledSections(text, BRIEF_SECTIONS);

  for (const required of BRIEF_SECTIONS) {
    if (!(required in sections)) {
      errors.push(`Missing required section "${required}:".`);
    } else if (!sections[required]) {
      errors.push(`Section "${required}:" must not be empty.`);
    }
  }

  const rawRole = sections.ROLE ? sections.ROLE.split(/\r?\n/)[0].trim().toLowerCase() : '';
  if (rawRole && !VALID_ROLES.includes(rawRole)) {
    errors.push(
      `Invalid ROLE "${sections.ROLE}". Expected one of: ${VALID_ROLES.join(' | ')}.`
    );
  }

  const parsed = {
    role: rawRole || null,
    goal: sections.GOAL || '',
    inputs: sections.INPUTS || '',
    constraints: sections.CONSTRAINTS || '',
    doneWhen: sections['DONE WHEN'] || '',
    output: sections.OUTPUT || '',
  };

  return {
    valid: errors.length === 0,
    errors,
    parsed,
  };
}

/**
 * 2. Validate a subagent return message against the Baton return contract.
 */
export function validateSubagentReturn(
  text,
  { baseDir = process.cwd(), checkFilesExist = false, maxWords = 300 } = {}
) {
  const errors = [];
  if (typeof text !== 'string' || !text.trim()) {
    return {
      valid: false,
      errors: ['Subagent return must be a non-empty string.'],
      wordCount: 0,
      status: null,
      outputFiles: [],
    };
  }

  const wordCount = countWords(text);
  if (wordCount > maxWords) {
    errors.push(
      `Subagent return exceeds word limit (${wordCount} words > max ${maxWords} words).`
    );
  }

  const sections = extractLabeledSections(text, RETURN_SECTIONS);
  const requiredBase = ['STATUS', 'SUMMARY', 'OUTPUT FILES', 'OPEN ISSUES'];

  for (const req of requiredBase) {
    if (!(req in sections)) {
      errors.push(`Missing required field "${req}:".`);
    } else if (!sections[req]) {
      errors.push(`Field "${req}:" must not be empty.`);
    }
  }

  const rawStatus = sections.STATUS
    ? sections.STATUS.split(/\r?\n/)[0].trim().toUpperCase()
    : null;

  const status = rawStatus && VALID_STATUSES.includes(rawStatus) ? rawStatus : null;
  if (rawStatus && !status) {
    errors.push(
      `Invalid STATUS "${rawStatus}". Expected one of: ${VALID_STATUSES.join(' | ')}.`
    );
  }

  if (status === 'PARTIAL' || status === 'BLOCKED') {
    if (!('NEXT' in sections) || !sections.NEXT || /^(none|n\/a|-)$/i.test(sections.NEXT.trim())) {
      errors.push(`Field "NEXT:" is required and must be non-empty when STATUS is ${status}.`);
    }
  }

  const outputFiles = parseOutputFilesList(sections['OUTPUT FILES']);
  if ('OUTPUT FILES' in sections && sections['OUTPUT FILES'] && outputFiles.length === 0) {
    errors.push('Field "OUTPUT FILES:" must list at least one output file path.');
  }

  if (checkFilesExist && outputFiles.length > 0) {
    for (const relFile of outputFiles) {
      const resolved = path.resolve(baseDir, relFile);
      if (!fs.existsSync(resolved)) {
        errors.push(`Listed output file does not exist on disk: ${relFile}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    wordCount,
    status,
    outputFiles,
  };
}

/**
 * 3. Evaluate token usage against the 4-tier Baton token budget watermarks.
 */
export function evaluateTokenBudget(
  tokens,
  {
    warnAt = 150000,
    handoverAt = 175000,
    hardStopAt = 200000,
    ceiling = 250000,
  } = {}
) {
  if (typeof tokens !== 'number' || Number.isNaN(tokens) || tokens < 0) {
    throw new TypeError('tokens must be a non-negative number.');
  }

  const remainingToHardStop = Math.max(0, hardStopAt - tokens);

  if (tokens > ceiling) {
    return {
      action: 'CEILING_EXCEEDED',
      tokens,
      remainingToHardStop: 0,
      message: `Token count (${tokens}) exceeds the ${ceiling} hard ceiling. Abort immediately and recover from .work/state.md.`,
    };
  }

  if (tokens > hardStopAt) {
    return {
      action: 'HARD_STOP',
      tokens,
      remainingToHardStop: 0,
      message: `Token count (${tokens}) exceeded hard stop (${hardStopAt}). Stop dispatching work and write .work/handover.md immediately.`,
    };
  }

  if (tokens > handoverAt) {
    return {
      action: 'HANDOVER',
      tokens,
      remainingToHardStop,
      message: `Token count (${tokens}) is in the handover zone (${handoverAt}–${hardStopAt}). Complete current wave and trigger session handover.`,
    };
  }

  if (tokens > warnAt) {
    return {
      action: 'WARN',
      tokens,
      remainingToHardStop,
      message: `Token count (${tokens}) exceeded target watermark (${warnAt}). Prepare for handover or return PARTIAL if inside a subagent.`,
    };
  }

  return {
    action: 'OK',
    tokens,
    remainingToHardStop,
    message: `Token count (${tokens}) is within the target budget (<=${warnAt}).`,
  };
}

/**
 * 4. Enforce role-based file scope and write guardrails.
 */
export function validateRoleScope({
  role,
  modifiedFiles = [],
  allowedFiles = [],
  assignedOutput = null,
} = {}) {
  const violations = [];
  const normRole = typeof role === 'string' ? role.trim().toLowerCase() : '';

  if (!VALID_ROLES.includes(normRole)) {
    return {
      valid: false,
      violations: [
        `Unknown or invalid role "${role}". Expected one of: ${VALID_ROLES.join(', ')}.`,
      ],
    };
  }

  const normAssigned = assignedOutput ? normalizeRelPath(assignedOutput) : null;

  if (
    (normRole === 'reviewer' || normRole === 'researcher' || normRole === 'planner') &&
    normAssigned &&
    !isInsideWorkDir(normAssigned)
  ) {
    violations.push(
      `Role "${normRole}" assignedOutput "${assignedOutput}" must be inside .work/.`
    );
  }

  for (const rawFile of modifiedFiles) {
    const file = normalizeRelPath(rawFile);
    if (!file) continue;

    if (normRole === 'reviewer' || normRole === 'researcher') {
      if (!isInsideWorkDir(file)) {
        violations.push(
          `Role "${normRole}" is strictly read-only outside .work/ and cannot modify "${rawFile}".`
        );
      } else if (normAssigned && file !== normAssigned) {
        violations.push(
          `Role "${normRole}" may only write its assigned output "${assignedOutput}", not "${rawFile}".`
        );
      }
      continue;
    }

    if (normRole === 'planner') {
      if (!isInsideWorkDir(file)) {
        violations.push(
          `Role "planner" cannot modify product or repository file "${rawFile}" outside .work/.`
        );
        continue;
      }
      const base = path.posix.basename(file);
      const matchesAssigned = normAssigned && file === normAssigned;
      const matchesAllowed = allowedFiles.some(
        (pattern) =>
          isInsideWorkDir(pattern) && matchesAllowedPattern(file, pattern)
      );
      if (!PLANNER_ALLOWED_BASENAMES.has(base) && !matchesAssigned && !matchesAllowed) {
        violations.push(
          `Role "planner" may only write .work/ planning/coverage artifacts, not "${rawFile}".`
        );
      }
      continue;
    }

    // implementor or fixer
    const matchesAssigned = normAssigned && file === normAssigned;
    const matchesAllowed = allowedFiles.some((pattern) =>
      matchesAllowedPattern(file, pattern)
    );

    if (!matchesAssigned && !matchesAllowed) {
      violations.push(
        `Role "${normRole}" modified "${rawFile}" which is outside allowed CONSTRAINTS.`
      );
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

function parseMarkdownTable(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const tables = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.startsWith('|') && line.endsWith('|') && i + 1 < lines.length) {
      const sepLine = lines[i + 1].trim();
      if (/^\|[\s:|-]+\|$/.test(sepLine)) {
        const headers = line
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim());
        const rows = [];
        i += 2;
        while (i < lines.length) {
          const rowLine = lines[i].trim();
          if (!rowLine.startsWith('|') || !rowLine.endsWith('|')) break;
          const cells = rowLine
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim());
          rows.push(cells);
          i += 1;
        }
        tables.push({ headers, rows });
        continue;
      }
    }
    i += 1;
  }

  return tables;
}

/**
 * 5a. Validate .work/state.md structure.
 */
export function validateStateFile(markdown) {
  const errors = [];
  if (typeof markdown !== 'string' || !markdown.trim()) {
    return {
      valid: false,
      errors: ['State file content must be a non-empty markdown string.'],
    };
  }

  if (!/^\s*Goal\s*:\s*\S+/im.test(markdown)) {
    errors.push('State file is missing a non-empty "Goal:" line.');
  }

  const requiredColumns = ['task', 'role', 'status', 'output', 'review cycles'];
  const tables = parseMarkdownTable(markdown);
  const matchingTable = tables.find((t) => {
    const lowerHeaders = t.headers.map((h) => h.toLowerCase());
    return requiredColumns.every((col) => lowerHeaders.includes(col));
  });

  if (!matchingTable) {
    errors.push(
      'State file must contain a markdown table with columns: Task | Role | Status | Output | Review cycles.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 5b. Validate .work/handover.md completeness.
 */
export function validateHandoverDoc(markdown) {
  const errors = [];
  if (typeof markdown !== 'string' || !markdown.trim()) {
    return {
      valid: false,
      errors: ['Handover document must be a non-empty markdown string.'],
    };
  }

  const requiredChecks = [
    {
      name: 'goal',
      regex: /(?:^|\n)\s*(?:#+\s*.*goal|goal\s*:)/i,
      message: 'Handover document is missing the original goal section or field.',
    },
    {
      name: 'taskStatus',
      regex: /(?:^|\n)\s*(?:#+\s*.*(?:status|progress|tasks?)|task\s+status\s*:|\|\s*task\s*\|)/i,
      message: 'Handover document is missing the per-task status summary.',
    },
    {
      name: 'outputPaths',
      regex: /(?:(?:^|\n)\s*(?:#+\s*.*(?:output|artifact|files?)|output\s*(?:files|paths)?\s*:)|\.work\/)/i,
      message: 'Handover document is missing relevant output file paths.',
    },
    {
      name: 'decisions',
      regex: /(?:^|\n)\s*(?:#+\s*.*decisions?|decisions?\s*:)/i,
      message: 'Handover document is missing the decisions made section.',
    },
    {
      name: 'openIssues',
      regex: /(?:^|\n)\s*(?:#+\s*.*(?:open\s+issues?|known\s+issues?|open\s+questions?|issues?)|(?:open|known)\s+(?:issues?|questions?)\s*:)/i,
      message: 'Handover document is missing known issues / open questions.',
    },
    {
      name: 'nextStep',
      regex: /(?:^|\n)\s*(?:#+\s*.*next\s+steps?|next\s+steps?\s*:|next\s*:)/i,
      message: 'Handover document is missing the exact next step and role to dispatch.',
    },
  ];

  for (const check of requiredChecks) {
    if (!check.regex.test(markdown)) {
      errors.push(check.message);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function pathsOverlap(pathA, pathB) {
  const a = normalizeRelPath(pathA).replace(/\/$/, '');
  const b = normalizeRelPath(pathB).replace(/\/$/, '');
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes('*') || b.includes('*')) {
    return matchesAllowedPattern(a, b) || matchesAllowedPattern(b, a);
  }
  return a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/**
 * 6. Pre-dispatch parallel conflict detector across task pairs.
 */
export function checkParallelConflicts(tasks = []) {
  if (!Array.isArray(tasks)) {
    throw new TypeError('tasks must be an array.');
  }

  const conflicts = [];

  for (let i = 0; i < tasks.length; i += 1) {
    for (let j = i + 1; j < tasks.length; j += 1) {
      const taskA = tasks[i];
      const taskB = tasks[j];
      const idA = taskA?.id || `Task-${i + 1}`;
      const idB = taskB?.id || `Task-${j + 1}`;

      const filesA = (taskA?.files || []).map(normalizeRelPath).filter(Boolean);
      const filesB = (taskB?.files || []).map(normalizeRelPath).filter(Boolean);

      const sharedFiles = [];
      for (const fA of filesA) {
        for (const fB of filesB) {
          if (pathsOverlap(fA, fB)) {
            sharedFiles.push(fA === fB ? fA : `${fA} <-> ${fB}`);
          }
        }
      }

      if (sharedFiles.length > 0) {
        conflicts.push({
          taskA: idA,
          taskB: idB,
          reason: 'Shared target files',
          overlap: [...new Set(sharedFiles)],
          ruling: 'SERIALIZE',
        });
      }

      const producesA = (taskA?.produces || []).map((s) => s.trim()).filter(Boolean);
      const consumesA = (taskA?.consumes || []).map((s) => s.trim()).filter(Boolean);
      const producesB = (taskB?.produces || []).map((s) => s.trim()).filter(Boolean);
      const consumesB = (taskB?.consumes || []).map((s) => s.trim()).filter(Boolean);

      const interfaceOverlap = [
        ...producesA.filter((item) => consumesB.includes(item) || producesB.includes(item)),
        ...producesB.filter((item) => consumesA.includes(item)),
      ];

      if (interfaceOverlap.length > 0) {
        conflicts.push({
          taskA: idA,
          taskB: idB,
          reason: 'Producer/consumer interface dependency',
          overlap: [...new Set(interfaceOverlap)],
          ruling: 'SERIALIZE',
        });
      }

      const modulesA = (taskA?.modules || []).map(normalizeRelPath).filter(Boolean);
      const modulesB = (taskB?.modules || []).map(normalizeRelPath).filter(Boolean);

      const sharedModules = [];
      for (const mA of modulesA) {
        for (const mB of modulesB) {
          if (pathsOverlap(mA, mB)) {
            sharedModules.push(mA === mB ? mA : `${mA} <-> ${mB}`);
          }
        }
      }

      if (sharedModules.length > 0) {
        conflicts.push({
          taskA: idA,
          taskB: idB,
          reason: 'Overlapping module directory',
          overlap: [...new Set(sharedModules)],
          ruling: 'WORKTREE',
        });
      }
    }
  }

  return {
    disjoint: conflicts.length === 0,
    conflicts,
  };
}

function stripCellFormatting(cell) {
  return String(cell ?? '')
    .trim()
    .replace(/^`+|`+$/g, '')
    .replace(/^\*\*|\*\*$/g, '')
    .trim();
}

function parseTasksCell(rawTasks) {
  const cleaned = stripCellFormatting(rawTasks);
  if (!cleaned || /^(none|n\/a|na|-|tbd|unassigned|uncovered)$/i.test(cleaned)) {
    return [];
  }
  return cleaned
    .split(/[,;/]/)
    .map((t) => stripCellFormatting(t))
    .filter(Boolean);
}

/**
 * 7. Validate an acceptance coverage ledger (.work/<task-id>/coverage.md).
 */
export function validateCoverageLedger(
  markdown,
  { knownTasks = [], requireExecutedEvidenceForPass = true } = {}
) {
  const errors = [];
  const parsedRows = [];

  if (typeof markdown !== 'string' || !markdown.trim()) {
    return {
      valid: false,
      errors: ['Coverage ledger must be a non-empty markdown string.'],
      rows: [],
      unmappedTasks: [...knownTasks],
    };
  }

  const tables = parseMarkdownTable(markdown);
  const coverageTable = tables.find((t) => {
    const h = t.headers.map((col) => col.toLowerCase());
    return (
      h.includes('id') &&
      h.some((c) => c.includes('criterion') || c.includes('requirement')) &&
      h.some((c) => c.startsWith('task')) &&
      h.includes('planned verification') &&
      h.includes('status') &&
      h.includes('executed evidence')
    );
  });

  if (!coverageTable) {
    return {
      valid: false,
      errors: [
        'Coverage ledger must contain a markdown table with columns: ID | Criterion | Task(s) | Planned Verification | Status | Executed Evidence.',
      ],
      rows: [],
      unmappedTasks: [...knownTasks],
    };
  }

  const headerMap = {};
  coverageTable.headers.forEach((h, idx) => {
    const lower = h.toLowerCase();
    if (lower === 'id' || lower === 'criterion id') headerMap.id = idx;
    else if (lower.includes('criterion') || lower.includes('requirement')) headerMap.criterion = idx;
    else if (lower.startsWith('task')) headerMap.tasks = idx;
    else if (lower === 'planned verification') headerMap.planned = idx;
    else if (lower === 'status') headerMap.status = idx;
    else if (lower === 'executed evidence') headerMap.evidence = idx;
  });

  if (coverageTable.rows.length === 0) {
    errors.push('Coverage ledger table has no AC-* rows.');
  }

  for (const cells of coverageTable.rows) {
    const id = stripCellFormatting(cells[headerMap.id] ?? '');
    const criterion = stripCellFormatting(cells[headerMap.criterion] ?? '');
    const rawTasks = stripCellFormatting(cells[headerMap.tasks] ?? '');
    const plannedVerification = stripCellFormatting(cells[headerMap.planned] ?? '');
    const status = stripCellFormatting(cells[headerMap.status] ?? '').toUpperCase();
    const executedEvidence = stripCellFormatting(cells[headerMap.evidence] ?? '');
    const tasks = parseTasksCell(rawTasks);

    const rowObj = {
      id,
      criterion,
      tasks,
      rawTasks,
      plannedVerification,
      status,
      executedEvidence,
    };
    parsedRows.push(rowObj);

    if (!/^AC-\d+[A-Za-z0-9_-]*$/.test(id)) {
      errors.push(`Row has invalid or missing Criterion ID "${id}" (expected AC-*).`);
    }
    if (!criterion) {
      errors.push(`${id || 'Row'}: missing Criterion description.`);
    }
    if (tasks.length === 0 || status === 'UNCOVERED') {
      errors.push(`${id || 'Row'}: criterion is uncovered (no assigned Task(s)).`);
    }
    if (!plannedVerification || EVIDENCE_PLACEHOLDERS.has(plannedVerification.toLowerCase())) {
      errors.push(`${id || 'Row'}: missing Planned Verification.`);
    }
    if (!status) {
      errors.push(`${id || 'Row'}: missing Status.`);
    }

    const isCompletedStatus =
      status === 'PASS' || status === 'PASSED' || status === 'DONE' || status === 'VERIFIED';

    if (requireExecutedEvidenceForPass && isCompletedStatus) {
      const lowerEvidence = executedEvidence.toLowerCase();
      if (!executedEvidence || EVIDENCE_PLACEHOLDERS.has(lowerEvidence)) {
        errors.push(
          `${id}: status is ${status} but Executed Evidence is missing or a placeholder ("${executedEvidence}").`
        );
      } else if (
        plannedVerification &&
        lowerEvidence === plannedVerification.toLowerCase()
      ) {
        errors.push(
          `${id}: Executed Evidence must record actual verification output/paths, not repeat Planned Verification verbatim.`
        );
      }
    }
  }

  const allMappedTasksLower = new Set(
    parsedRows.flatMap((r) => r.tasks.map((t) => t.toLowerCase()))
  );

  const unmappedTasks = [];
  for (const knownTask of knownTasks) {
    const normKnown = String(knownTask).trim();
    if (!normKnown) continue;
    const isMapped =
      allMappedTasksLower.has(normKnown.toLowerCase()) ||
      parsedRows.some((r) =>
        r.tasks.some((t) => t.toLowerCase().includes(normKnown.toLowerCase()))
      );
    if (!isMapped) {
      unmappedTasks.push(normKnown);
      errors.push(
        `Unmapped task "${normKnown}" is not linked to any AC-* criterion (potential scope creep).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    rows: parsedRows,
    unmappedTasks,
  };
}

function listFilesRecursive(dirPath) {
  const results = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * 8. Validate a blind A/B snapshot staging directory and reviewer inputs.
 */
export function validateAbSnapshot({
  dirA,
  dirB,
  provenancePath,
  reviewerInputs = [],
  forbiddenTerms = [],
  checkFilesystem = true,
} = {}) {
  const errors = [];

  if (!dirA || typeof dirA !== 'string') {
    errors.push('dirA must be a non-empty path string.');
  }
  if (!dirB || typeof dirB !== 'string') {
    errors.push('dirB must be a non-empty path string.');
  }
  if (!provenancePath || typeof provenancePath !== 'string') {
    errors.push('provenancePath must be a non-empty path string.');
  }

  if (provenancePath && Array.isArray(reviewerInputs)) {
    const normProv = normalizeRelPath(provenancePath);
    const resolvedProv = path.resolve(provenancePath);
    const leaked = reviewerInputs.some((input) => {
      if (typeof input !== 'string') return false;
      const normInput = normalizeRelPath(input);
      const resolvedInput = path.resolve(input);
      return (
        normInput === normProv ||
        resolvedInput === resolvedProv ||
        path.posix.basename(normInput) === 'provenance.json'
      );
    });

    if (leaked) {
      errors.push(
        `Provenance file "${provenancePath}" must be excluded from reviewerInputs to preserve blind evaluation.`
      );
    }
  }

  if (checkFilesystem && dirA && dirB && provenancePath) {
    if (!fs.existsSync(dirA) || !fs.statSync(dirA).isDirectory()) {
      errors.push(`Snapshot directory A does not exist: ${dirA}`);
    }
    if (!fs.existsSync(dirB) || !fs.statSync(dirB).isDirectory()) {
      errors.push(`Snapshot directory B does not exist: ${dirB}`);
    }
    if (!fs.existsSync(provenancePath) || !fs.statSync(provenancePath).isFile()) {
      errors.push(`Provenance mapping file does not exist: ${provenancePath}`);
    }

    const activeTerms = forbiddenTerms
      .filter((t) => typeof t === 'string' && t.trim())
      .map((t) => t.trim());

    for (const [label, dirPath] of [
      ['A', dirA],
      ['B', dirB],
    ]) {
      if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) continue;
      const files = listFilesRecursive(dirPath);
      if (files.length === 0) {
        errors.push(`Snapshot directory ${label} is empty: ${dirPath}`);
      }
      for (const filePath of files) {
        if (path.basename(filePath) === 'provenance.json') {
          errors.push(
            `Snapshot directory ${label} must not contain provenance.json (${filePath}).`
          );
        }
        if (activeTerms.length > 0) {
          const content = fs.readFileSync(filePath, 'utf8');
          for (const term of activeTerms) {
            if (content.toLowerCase().includes(term.toLowerCase())) {
              errors.push(
                `Snapshot ${label} file "${path.relative(dirPath, filePath)}" contains forbidden identity/advocacy term "${term}".`
              );
            }
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
