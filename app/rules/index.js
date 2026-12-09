// The Memory health review rules and the engine that runs them. Each rule is a plain module with an id, a version, a
// readable label and run(ctx) -> findings. A finding can carry a fix the batch planner runs once a person approves it;
// autoFix marks the fixes Apply memory fixes on its own may run without a review.
//
// ctx: { notes, resolve, tags, now }
//   notes   [{ rel, text, note: { title, props, headings }, mtime, size, inbound, outbound }] from the vault index
//   resolve (target, fromRel) -> rel | null, the index's link resolver
//   tags    [{ rel, value }] the confidential value of every note in the vault, including notes the index leaves out
//   folders { [folder rel]: value } the folders a person marked confidential (kept in Quorum's settings)
//   contradictions { provider, bar } the agent's claims and verdicts and the rule's measured bar (rules/contradictions.js)
//   hygiene { litter, git, history } the folder walk, git status and size history of a full sweep (vaultHygiene.js)
//   owner   the name of the person the vault belongs to (main.js USER_NAME)
//   graph   the memory graph as the rules read it (rules/entities.js ruleGraph), or null while it is not built; its
//           proposals() are the model pass's readings that wait for a person (rules/modelEdges.js)
//   optIn   { entityNotes, placement }: the suggestions a person turned on that the vault's own layout does not show
//           (Settings > Memory; rules/missingEntity.js, rules/unplaced.js)
//   instructions  the text of the vault's instruction files outside the index (.claude/skills/*/SKILL.md, CLAUDE.md
//           at the brain root), lowercased by the rules that read them
//   learned the keeper's facts file, vault-relative (rules/keeperLines.js)
import * as orphans from './orphans.js';
import * as duplicates from './duplicates.js';
import * as nearDuplicates from './nearDuplicates.js';
import * as frontmatter from './frontmatter.js';
import * as oversized from './oversized.js';
import * as confidential from './confidential.js';
import * as secrets from './secrets.js';
import * as stale from './stale.js';
import * as contradictions from './contradictions.js';
import * as hygiene from './hygiene.js';
import * as missingEntity from './missingEntity.js';
import * as entityAliases from './entityAliases.js';
import * as meetingLinks from './meetingLinks.js';
import * as entityType from './entityType.js';
import * as unplaced from './unplaced.js';
import * as summaries from './summaries.js';
import * as topicSummaries from './topicSummaries.js';
import * as instructions from './instructions.js';
import * as keeperLines from './keeperLines.js';
import * as learnedGuard from './learnedGuard.js';
import * as modelEdges from './modelEdges.js';
import * as meetingCopies from './meetingCopies.js';

export const RULES = [stale, duplicates, nearDuplicates, contradictions, frontmatter, confidential, secrets, oversized, orphans, hygiene, missingEntity, entityAliases, meetingLinks, entityType, unplaced, summaries, topicSummaries, instructions, keeperLines, learnedGuard, modelEdges, meetingCopies];
// the rules whose findings are the gaps the Memory setup scan lists (memorySetup.js)
export const SETUP_RULES = [missingEntity, entityAliases, meetingLinks, entityType, unplaced, summaries, topicSummaries, instructions, modelEdges].map((r) => r.rule.id);
export const RULE_LABELS = Object.fromEntries(RULES.map((r) => [r.rule.id, r.rule.label]));

// runs every rule over the vault. only: the notes that changed; findings that touch none of them are left out, so the
// caller can merge them into what it already holds (mergeFindings). A rule whose wide(ctx) says the change reaches
// other notes runs over the whole vault and keeps all its findings; whole lists those rules. Answers the findings, each
// rule's time in ms and whole
export function runRules(ctx, { only = null, rules = RULES } = {}) {
  const findings = [];
  const ms = {};
  const whole = [];
  const want = only ? new Set(only) : null;
  for (const r of rules) {
    const t0 = performance.now();
    let all;
    try { all = !!want && !!r.wide?.(ctx); } catch { all = false; }
    if (all) whole.push(r.rule.id);
    let found;
    try { found = r.run({ now: Date.now(), ...ctx, only: all ? null : only }); } catch { found = []; }
    ms[r.rule.id] = Math.round((performance.now() - t0) * 10) / 10;
    for (const f of found) if (all || !want || f.notes.some((rel) => want.has(rel))) findings.push(f);
  }
  return { findings, ms, whole };
}

// the findings after a run on some notes: the earlier findings that touch none of them stay, the new ones join. whole:
// the rules that ran over the whole vault, whose earlier findings all go
export function mergeFindings(prev, next, only, whole = []) {
  if (!only) return next;
  const touched = new Set(only);
  const all = new Set(whole);
  return [...prev.filter((f) => !all.has(f.ruleId) && !f.notes.some((rel) => touched.has(rel))), ...next];
}
