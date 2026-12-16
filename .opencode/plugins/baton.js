import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const skillsDir = path.join(repoRoot, 'skills');
const rulesDir = path.join(repoRoot, 'rules');

export const BOOTSTRAP_MARKER = '<BATON_ORCHESTRATOR>';
const MAX_CACHE_SIZE = 500;

const parseFrontmatter = (raw) => {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw.trim() };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line
      .slice(idx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key) data[key] = val;
  }
  return { data, body: match[2].trim() };
};

let cachedBootstrap = null;
export const getBootstrapContent = () => {
  if (cachedBootstrap !== null) return cachedBootstrap;
  const files = ['sub-agent-driven.md', 'workflow-quality.md', 'workflow-routing.md'];
  const parts = [];
  for (const file of files) {
    const fullPath = path.join(rulesDir, file);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath, 'utf8');
    const { body } = parseFrontmatter(raw);
    if (body) parts.push(body);
  }
  if (parts.length === 0) return null;
  cachedBootstrap = `${BOOTSTRAP_MARKER}
You are operating with Baton orchestration and workflow quality rules.

${parts.join('\n\n---\n\n')}
</BATON_ORCHESTRATOR>`;
  return cachedBootstrap;
};

export const loadSkills = () => {
  const skills = [];
  let entries;
  try {
    entries = fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error(`[baton] Failed to read skills directory at ${skillsDir}:`, err);
    return skills;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(skillsDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillPath)) continue;

    let raw;
    try {
      raw = fs.readFileSync(skillPath, 'utf8');
    } catch (err) {
      console.error(`[baton] Failed to read skill file at ${skillPath}:`, err);
      continue;
    }

    const { data, body } = parseFrontmatter(raw);
    const id = entry.name;
    const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : id;
    const description =
      typeof data.description === 'string' && data.description.trim()
        ? data.description.trim()
        : undefined;

    skills.push({
      id,
      name,
      ...(description ? { description } : {}),
      path: skillPath,
      content: body,
    });
  }

  return skills;
};

const setCachedChildStatus = (cache, sessionID, isChild) => {
  if (cache.size >= MAX_CACHE_SIZE && !cache.has(sessionID)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(sessionID, isChild);
};

// OpenCode V1 server plugin implementation
export const BatonPlugin = async ({ client } = {}) => {
  const childSessionCache = new Map();

  const isChildSession = async (sessionID) => {
    if (!sessionID || !client?.session?.get) return false;
    if (childSessionCache.has(sessionID)) {
      return childSessionCache.get(sessionID);
    }
    try {
      const response = await client.session.get({ path: { id: sessionID } });
      const isChild = Boolean(response?.data?.parentID);
      setCachedChildStatus(childSessionCache, sessionID, isChild);
      return isChild;
    } catch {
      return false;
    }
  };

  return {
    config: async (config) => {
      if (Array.isArray(config.skills)) return;
      config.skills = config.skills || {};
      config.skills.paths = config.skills.paths || [];
      if (!config.skills.paths.includes(skillsDir)) {
        config.skills.paths.push(skillsDir);
      }
    },

    'experimental.chat.messages.transform': async (_input, output) => {
      const bootstrap = getBootstrapContent();
      if (!bootstrap || !output?.messages?.length) return;
      const firstUser = output.messages.find((m) => m.info?.role === 'user');
      if (!firstUser || !firstUser.parts) return;
      if (
        firstUser.parts.some(
          (p) => p.type === 'text' && typeof p.text === 'string' && p.text.startsWith(BOOTSTRAP_MARKER),
        )
      ) {
        return;
      }
      if (await isChildSession(firstUser.info?.sessionID)) {
        return;
      }

      const refPart = firstUser.parts[0];
      firstUser.parts.unshift({
        id: refPart?.id ? `${refPart.id}-baton-bootstrap` : 'baton-bootstrap',
        sessionID: refPart?.sessionID || firstUser.info.sessionID,
        messageID: refPart?.messageID || firstUser.info.id,
        type: 'text',
        text: bootstrap,
        synthetic: true,
      });
    },
  };
};

// OpenCode V2 plugin setup implementation
const setup = async (ctx) => {
  if (
    !ctx ||
    !ctx.skill ||
    typeof ctx.skill.transform !== 'function' ||
    !ctx.session ||
    typeof ctx.session.hook !== 'function'
  ) {
    return;
  }

  const skills = loadSkills();
  await ctx.skill.transform((draft) => {
    for (const skill of skills) {
      try {
        draft.add(skill);
      } catch (err) {
        console.error(`[baton] Failed to register skill "${skill.id}":`, err);
      }
    }
  });

  const childSessionCache = new Map();
  const isChildSession = async (sessionID) => {
    if (!sessionID || typeof ctx.session?.get !== 'function') return false;
    if (childSessionCache.has(sessionID)) {
      return childSessionCache.get(sessionID);
    }
    try {
      const session = await ctx.session.get({ sessionID });
      const isChild = session?.parentID !== undefined;
      setCachedChildStatus(childSessionCache, sessionID, isChild);
      return isChild;
    } catch {
      return false;
    }
  };

  const injectBootstrap = async (event) => {
    const bootstrap = getBootstrapContent();
    if (!bootstrap || !event?.messages?.length) return;
    const firstUser = event.messages.find((m) => m.role === 'user');
    if (!firstUser || !Array.isArray(firstUser.content)) return;
    if (
      firstUser.content.some(
        (part) => part.type === 'text' && typeof part.text === 'string' && part.text.startsWith(BOOTSTRAP_MARKER),
      )
    ) {
      return;
    }
    if (await isChildSession(event.sessionID)) {
      return;
    }

    firstUser.content.unshift({
      type: 'text',
      text: bootstrap,
    });
  };

  for (const hookName of ['context', 'compaction', 'generate']) {
    await ctx.session.hook(hookName, injectBootstrap);
  }
};

export {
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
} from '../../lib/validators.js';

export default {
  id: 'baton',
  server: BatonPlugin,
  setup,
};
