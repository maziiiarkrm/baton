# Progressive Routing for New Workflow Additions

These additions supplement existing rules; they do not migrate, replace, or unload
existing instructions or skills. Apply existing orchestration triggers unchanged.

The host agent discovers available skills and advertises their IDs/descriptions without
their full bodies. When the conditions below match, load the exact ID using the
native `skill` (or `Skill`) tool before applying the technique. Do not preload every skill.

- Load `blind-ab-review` for explicit comparison or consequential selection with
  TWO existing meaningful alternatives and agreed criteria. One alternative,
  trivial differences, factual questions, and small edits use ordinary review.
  Do not create duplicate implementations without user authorization for cost/scope.
- Load `iterative-context-retrieval` when a worker lacks pivotal evidence or broad
  searches are unproductive; not for every task or a routine lookup. In orchestrated
  work, workers return gap/evidence paths, the coordinator dispatches research,
  and researchers inspect sources. Direct research does not itself force workers.
- "Explain A/B review" is an explanation, not comparison execution; use existing
  explanation guidance without spawning workers. A typo-only edit stays direct.

Each worker loads its own relevant skills; do not assume parent-loaded context
transfers. Include exact relevant skill IDs, concise goal/constraints, and file-based
brief/evidence/output paths in existing worker contracts, not pasted source/logs.
The coordinator only routes short returns and paths under the existing orchestrator.

If a skill or required worker tool is unavailable, disclose the precise limitation
and any permitted fallback; do not pretend delegation happened or bypass permissions.
Routing is model-applied guidance, not automated enforcement or guaranteed behavior.
Detailed bodies remain in native skill files, not the config instructions array.
Static source links are references, not a requirement to fetch upstream on each use.
