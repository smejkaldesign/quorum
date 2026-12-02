// Memory health: the missing links in the vault (vindex.js linkHealth), sorted by the fix Quorum recommends and written
// up as issues a person can act on. Shared by Memory health, the note review, Notifications and the tests.
//
// The fix follows an order, best first, because an agent reading the vault gets the most from a link that opens the
// note it means, then from a note that gathers what the vault says about a topic, and gets nothing from a link to an
// empty note:
//   1. alias: a note goes by that exact name: add the name as its alias
//   2. relink: a note is clearly the one meant (it shares most of the name's words, or shares some and is already
//               linked with the linking notes or sits in their folder): point the link at it
//   3. relink: a weaker match: a note that exists beats a new note that only quotes the links
//   4. create: two or more notes link to it: write it from what they say
//   5. unlink: nothing matches and nothing says enough: keep the words and take the dead link out
// A link whose name is a folder, script, skill, file or a note on another branch (linkElsewhere.js) is left as it is,
// or pointed at the folder's index note. Writing a note and a weaker match are review-only: Approve on a selection of
// several issues skips them, so a person reads each one first (see linkRules.js createPlan for when Quorum may write
// a note at all)
// Decline moves to the next fix in the order; Ignore leaves the link as it is.

import { createPlan } from './linkRules.js';

// the Type filter, one entry per recommended fix
export const CATEGORIES = [
  { id: 'alias', label: 'Likely matches' },
  { id: 'similar', label: 'Closer notes' },
  { id: 'missing', label: 'Notes to write' },
  { id: 'unlink', label: 'Dead links' },
  { id: 'outside', label: 'Outside the vault' },
  { id: 'elsewhere', label: 'Not a note' },
];
export const LEFT_LABEL = 'Dismissed';
// the Type filter in Memory health: the link categories, then one entry per review rule that has findings, as
// rule:<rule id>. Findings list in one flat list, and this filter is the only way to narrow them by rule
export const RULE_TYPE = 'rule:';
// archived: the tab's side (true under Archived, false elsewhere), so a rule whose findings are all on the other side
// is not offered
export function typeOptions(findings = [], { archived = null } = {}) {
  const rules = new Map();
  for (const f of findings) if (f?.ruleId && (archived == null || !!f.archived === archived) && !rules.has(f.ruleId)) rules.set(f.ruleId, f.rule || f.ruleId);
  const byRule = [...rules].sort((a, b) => a[1].localeCompare(b[1])).map(([id, label]) => [`${RULE_TYPE}${id}`, label]);
  return [...CATEGORIES.map((c) => [c.id, c.label]), ...byRule];
}
// the picked types as link categories and rule ids. With nothing picked every row shows; with only rules picked no
// link issue does, and with only link categories picked no finding does
export function pickedTypes(picked = []) {
  const links = picked.filter((t) => !t.startsWith(RULE_TYPE));
  const rules = picked.filter((t) => t.startsWith(RULE_TYPE)).map((t) => t.slice(RULE_TYPE.length));
  const any = picked.length > 0;
  return { any, links, rules, issues: !any || links.length > 0, finding: (f) => !any || rules.includes(f.ruleId) };
}
// the picks still on offer: a rule whose last finding was approved or archived leaves the Type filter, and its pick goes
// with it, so no chip names a rule with nothing to show
export function keepPicked(picked = [], options = []) {
  const ids = new Set(options.map(([id]) => id));
  const kept = picked.filter((p) => ids.has(p));
  return kept.length === picked.length ? picked : kept;
}
// the findings a tab lists: its side (archived or not), the picked types and the search words
export function shownFindings(findings = [], { archived = false, q = '', picked = [] } = {}) {
  const t = pickedTypes(picked);
  const words = String(q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return findings.filter((f) => !!f.archived === archived && t.finding(f) && words.every((w) => `${f.title} ${f.rule} ${(f.notes ?? []).join(' ')}`.toLowerCase().includes(w)));
}
// what Archive all N shown sets aside in Needs review: every item the filters show, on every page. issues: the open
// link issues as listed; findings: shownFindings for the open side; others: the past fixes and proposed rules shown
export function archiveAllPlan({ issues = [], findings = [], others = [] } = {}) {
  return { issues, findings, others, count: issues.length + findings.length + others.length };
}

const OUTSIDE_RE = /^(\.\.\/|\/)|(^|\/)\.claude\//;
const CATEGORY_OF = { alias: 'alias', relink: 'similar', create: 'missing', unlink: 'unlink', leave: 'outside' };

// a match strong enough to recommend first
// a match strong enough to recommend first: no clash in the kind of document, the shared words cover most of the link's
// topic, and either they cover all of it or the note already sits near the linking notes (linked with them, or in
// their folder). A weaker match without a clash is offered later; a clash is never offered
const strong = (c) => !!c && !c.exact && !c.kindClash && (c.shared?.length ?? 0) >= 2 && (c.cover ?? 0) >= 1 && (c.neighbor || c.sameFolder || (c.shared?.length ?? 0) >= 3);
const usable = (c) => !!c && !c.exact && !c.kindClash && (c.shared?.length ?? 0) >= 2 && (c.cover ?? 0) >= 0.5;
// the words the linking notes say around the link, apart from the link's own name
export function contextWords(m) {
  const own = new Set(String(m.target).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  let n = 0;
  for (const c of m.contexts ?? []) n += (String(c.text).toLowerCase().match(/[a-z][a-z'’]{2,}/g) ?? []).filter((w) => !own.has(w)).length;
  return n;
}
// what the link names outside this checkout's notes (linkElsewhere.js), unless a note goes by that exact name
const foundOf = (m) => (m.found && !m.candidates?.[0]?.exact ? m.found : null);
// a folder's index note, as the candidate for a link to the folder
const folderCandidate = (f) => ({ rel: f.rel, title: f.rel.split('/').pop().replace(/\.md$/i, ''), name: null, exact: false, score: 1, cover: 1, kindClash: false, shared: [], neighbor: false, sameFolder: false, folder: true });

// the fixes for a missing link, best first (see the order above)
export function optionsOf(m) {
  if (m.group) return ['unlink'];
  if (OUTSIDE_RE.test(m.target)) return ['leave'];
  const found = foundOf(m);
  if (found) return found.rel ? ['relink', 'leave'] : ['leave'];
  const c = m.candidates?.[0];
  const out = [];
  if (c?.exact) out.push('alias');
  else if (strong(c)) out.push('relink');
  else if (usable(c)) out.push('relink');
  if (createPlan(m).ok) out.push('create');
  out.push('unlink');
  return out;
}

// which category a missing link falls in: the fix recommended now, after the ones the person declined
export function categoryOf(m) {
  const action = pending(m)[0] ?? 'leave';
  return action === 'leave' && foundOf(m) ? 'elsewhere' : CATEGORY_OF[action];
}
const pending = (m) => { const no = new Set(m.declined ?? []); return optionsOf(m).filter((o) => !no.has(o)); };

// One line that links several notes that do not exist (a callout that lists fifteen missing notes) is one issue with
// one fix, instead of one issue per name. A missing link joins its line's group when every link to it sits on that line
// and its own fix, after the fixes a person declined, would be to remove it (no note matches it and nothing says
// enough to write one); a link with another fix keeps its own issue. left: the keys a person dismissed, which stay on
// their own; declined: { key: [actions] } (main.js linksDeclined). The group goes by LINE_KEY, the note and a hash of
// its names, so an edit above the line keeps its key (and a dismissed group stays dismissed); group.line is where it
// is now
export const LINE_KEY = 'line:';
export const MIN_LINE = 2;
const hashOf = (t) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
export const lineKey = (rel, targets) => `${LINE_KEY}${rel}#${hashOf([...targets].map((t) => t.toLowerCase()).sort().join('\n'))}`;
export function groupByLine(items, { left = new Set(), declined = {} } = {}) {
  const lines = new Map();
  for (const m of items) {
    const at = m.at ?? [];
    if (m.group || !at.length || left.has(m.target.toLowerCase())) continue;
    if (!at.every((a) => a.rel === at[0].rel && a.line === at[0].line)) continue;
    if (pending({ ...m, declined: m.declined ?? declined[m.target.toLowerCase()] ?? [] })[0] !== 'unlink') continue;
    const k = `${at[0].rel}\n${at[0].line}`;
    (lines.get(k) ?? lines.set(k, []).get(k)).push(m);
  }
  const grouped = new Set();
  const out = [];
  for (const list of lines.values()) {
    if (list.length < MIN_LINE) continue;
    for (const m of list) grouped.add(m);
    list.sort((a, b) => a.target.localeCompare(b.target, undefined, { sensitivity: 'base' }));
    const { rel, line } = list[0].at[0];
    out.push({
      target: lineKey(rel, list.map((m) => m.target)), group: { rel, line, targets: list.map((m) => m.target) },
      sources: [rel], count: 1, links: list.reduce((n, m) => n + (m.links ?? 1), 0), lastAt: Math.max(0, ...list.map((m) => m.lastAt ?? 0)) || null,
      candidates: [], contexts: (list[0].contexts ?? []).slice(0, 1), confidential: list[0].confidential ?? [], at: list.flatMap((m) => m.at),
    });
  }
  return [...items.filter((m) => !grouped.has(m)), ...out];
}
// the issue for a group of dead links on one line (groupByLine)
function lineIssueOf(m) {
  const { rel, line, targets } = m.group;
  const action = pending(m)[0] ?? 'leave';
  const n = targets.length;
  const names = list(targets.slice(0, 6).map(quote)) + (n > 6 ? ` and ${n - 6} more` : '');
  const where = `line ${line + 1} of ${quote(rel)}`;
  const title = `${where[0].toUpperCase()}${where.slice(1)} links to ${n} notes that do not exist`;
  const recommend = action === 'unlink' ? `Remove the ${n} dead links on that line and keep their words.` : 'Leave the links as they are.';
  return {
    key: m.target.toLowerCase(), target: m.target, group: m.group, category: CATEGORY_OF[action], title, fix: recommend,
    problem: `The links to ${names} open nothing. No note has a close name, and the note says too little about them to write one. The agent follows ${n} links to nothing.`,
    effect: action === 'unlink' ? `The words stay on the line and the ${n} dead links go. The agent stops following them, and the graph drops the empty nodes.` : 'Nothing in your memory changes. The issue stops showing here.',
    recommend, solution: action === 'unlink' ? `Quorum removes the ${n} dead links on ${where} and keeps their words.` : 'Nothing changes.',
    value: action === 'unlink' ? 'The agent stops following them to nothing, and the graph drops the empty nodes.' : 'The issue stops showing here.',
    decline: 'The links stay as they are, and the issue moves to Left as is.', action, next: null, candidate: null, sources: [rel],
    reviewOnly: false, found: null, confidential: null, contexts: m.contexts ?? [], createIn: '', path: rel, links: m.links, notes: 1, folder: topFolder([rel]), lastAt: m.lastAt ?? null,
  };
}

// the folder most of the links come from, and how many of the linking notes are in it
export function topFolder(sources) {
  const n = new Map();
  for (const s of sources) { const d = s.includes('/') ? s.slice(0, s.lastIndexOf('/')) : ''; n.set(d, (n.get(d) ?? 0) + 1); }
  let best = null;
  for (const [folder, count] of n) if (!best || count > best.count || (count === best.count && folder < best.folder)) best = { folder, count };
  return best;
}

const notes = (n) => (n === 1 ? 'One note links' : `${n} notes link`);
const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '');
const quote = (t) => `“${t}”`;

// one missing link as an issue: the title, the problem it causes, what fixing it does, what Approve does (the
// recommended fix) and what Decline does (the next fix, or leaving it)
export function issueOf(m) {
  if (m.group) return lineIssueOf(m);
  const options = pending(m);
  const action = options[0] ?? 'leave';
  const next = options[1] ?? null;
  const found = foundOf(m);
  const category = action === 'leave' && found ? 'elsewhere' : CATEGORY_OF[action];
  const c = found ? (found.rel ? folderCandidate(found) : null) : (m.candidates?.[0] ?? null);
  const plan = createPlan(m);
  const name = quote(m.target);
  const match = c ? quote(c.name ?? c.title) : '';
  const one = (m.links ?? m.count) === 1;
  const Links = one ? 'The link opens' : 'The links open';
  const linkWord = one ? 'link' : 'links';
  const them = one ? 'it' : 'them';
  const top = topFolder(m.sources ?? []);
  // a new note goes where most of its linking notes live (linkRules.js createPlan), so what it quotes stays in the
  // same area of the vault
  const createIn = plan.ok ? plan.folder : '';
  // writing a note and a weak match need a person to read the issue first; a bulk Approve skips them
  const reviewOnly = action === 'create' || (action === 'relink' && !c?.folder && !strong(c));
  const kindWord = found ? { folder: 'a folder', script: 'a script', skill: 'a skill', file: 'a file outside this vault', branch: `a note on the branch ${found.branch}` }[found.kind] ?? 'a file' : '';
  const where = found ? quote(found.where) : '';
  const linking = m.count === 1 ? 'the linking note' : `the ${m.count} linking notes`;
  const why = c ? [
    c.shared?.length ? `shares the words ${list(c.shared.slice(0, 4).map(quote))}` : null,
    c.neighbor ? `is already linked with ${m.count === 1 ? 'the linking note' : 'these notes'}` : null,
    c.sameFolder ? 'sits in the same folder' : null,
    c.folder ? 'is the index note of the folder with that name' : null,
  ].filter(Boolean) : [];

  const title = {
    alias: `${notes(m.count)} to ${name}, which is almost certainly ${match}`,
    relink: `${notes(m.count)} to ${name}, and the closest note is ${match}`,
    create: `${notes(m.count)} to ${name}, a note that does not exist`,
    unlink: `${notes(m.count)} to ${name}, a note that does not exist`,
    leave: found ? `${notes(m.count)} to ${name}, which is ${kindWord}` : `${notes(m.count)} to ${name}, which is outside this vault`,
  }[action];
  const problem = {
    alias: `${Links} nothing, because the note is named ${match}. The agent treats ${name} as a separate topic with no note.`,
    relink: `${Links} nothing. ${match} ${list(why) || 'has a close name'}, so it is most likely the note meant.`,
    create: `${Links} nothing. ${m.count > 1 ? `${m.count} notes refer to ${name}` : `The linking note describes ${name}`}, so it reads as a topic of its own with no note for the agent to read.`,
    unlink: `${Links} nothing. No note has a close name. ${plan.ok ? `${linking[0].toUpperCase()}${linking.slice(1)} ${m.count === 1 ? 'says' : 'say'} too little about ${name} to write one.` : plan.reason} The agent follows ${one ? 'a link' : 'links'} to nothing.`,
    leave: found?.kind === 'branch'
      ? `${Links} nothing on this branch. A note with that name is at ${where} on the branch ${found.branch}, so the link works once that branch merges. A second note here would clash with it.`
      : found ? `${name} is ${kindWord} at ${where}. A note link cannot open it, and a new note with that name would split the topic, so Quorum leaves the link for you to decide.`
        : 'The link points at a file outside this vault. Quorum and the agent only follow links inside the vault.',
  }[action];
  const effect = {
    alias: `${one ? 'The link opens' : 'Every link opens'} ${match}, and the agent counts ${them} as links to that note. No note text changes.`,
    relink: `${Links} ${match}, and the agent can follow ${them} to the note ${one ? 'it most likely means' : 'they most likely mean'}.`,
    create: `A note named ${name} holds what ${linking} ${m.count === 1 ? 'says' : 'say'} about it, with a link back to each. The agent reads the topic in one place, and the graph connects ${m.count === 1 ? 'the note' : `the ${m.count} notes`} through it.`,
    unlink: `The words stay in the text and the dead ${linkWord} ${one ? 'goes' : 'go'}. The agent stops following ${them}, and the graph drops the empty node.`,
    leave: 'Nothing in your memory changes. The issue stops showing here.',
  }[action];
  const recommend = {
    alias: `Add ${name} as an alias of ${match}.`,
    relink: `Point the ${linkWord} at ${match}.`,
    create: `Make a note named ${name}${createIn ? ` in ${createIn}` : ''} from what ${linking} ${m.count === 1 ? 'says' : 'say'} about it.`,
    unlink: `Remove the ${linkWord} and keep ${name} as plain text.`,
    leave: 'Leave the link as it is.',
  }[action];
  // the solution (what Quorum does on Approve) and the value (what it does for the memory and the agent)
  const solution = {
    alias: `Quorum adds ${name} to the aliases of ${match}. No note text changes.`,
    relink: `Quorum rewrites the ${linkWord} in ${linking} to point at ${match}.`,
    create: `Quorum writes a note named ${name}${createIn ? ` in ${createIn}` : ''} that quotes what ${linking} ${m.count === 1 ? 'says' : 'say'} about it, with a link back to each.`,
    unlink: `Quorum removes the ${linkWord} and keeps ${name} as plain text.`,
    leave: 'Nothing changes.',
  }[action];
  const value = {
    alias: `${one ? 'The link opens' : 'Every link opens'} ${match}, and the agent counts ${them} as links to that note.`,
    relink: `The agent can follow ${them} to the note ${one ? 'it most likely means' : 'they most likely mean'}.`,
    create: `The agent reads the topic in one place, and the graph connects ${m.count === 1 ? 'the note' : `the ${m.count} notes`} through it.`,
    unlink: `The agent stops following ${them} to nothing, and the graph drops the empty node.`,
    leave: 'The issue stops showing here.',
  }[action];
  const nextText = {
    alias: `add ${name} as an alias of ${match}`,
    relink: `point the ${linkWord} at ${match}`,
    create: `make a note named ${name} from what ${linking} ${m.count === 1 ? 'says' : 'say'}`,
    unlink: `remove the ${linkWord} and keep the words`,
    leave: 'leave the link as it is',
  };
  const decline = next ? `Quorum suggests the next fix instead: ${nextText[next]}.` : 'The links stay as they are, and the issue moves to Left as is.';
  // what Approve does when the agent does the work, or its fallback after the agent could not (main.js agentNeed)
  const says = m.approve?.says ?? null;
  return {
    key: m.target.toLowerCase(), target: m.target, category, title, fix: says ?? recommend, problem, effect, recommend: says ?? recommend, solution: says ?? solution, value, decline, action, next, candidate: c, sources: m.sources ?? [],
    reviewOnly, found: found ?? null, confidential: plan.ok ? plan.confidential : null,
    contexts: m.contexts ?? [], createIn, path: m.sources?.[0] ?? '', links: m.links ?? m.count, notes: m.count, folder: top, lastAt: m.lastAt ?? null,
  };
}

// the categories with their counts, in a fixed order and without the empty ones; links left as is are counted
// apart, at the end
export function categoryCounts(items, left = new Set()) {
  const n = new Map();
  let kept = 0;
  for (const m of items) {
    if (left.has(m.target.toLowerCase())) { kept++; continue; }
    const c = categoryOf(m);
    n.set(c, (n.get(c) ?? 0) + 1);
  }
  const out = CATEGORIES.filter((c) => n.get(c.id)).map((c) => ({ id: c.id, label: c.label, count: n.get(c.id) }));
  if (kept) out.push({ id: 'left', label: LEFT_LABEL, count: kept });
  return out;
}

// the subtitle line: each category and its count
export const countsLine = (counts) => counts.map((c) => `${c.label} ${c.count}`).join(' · ');

// the footer facts of a card, in order: links, the folder most of them come from, the last change
export function footerFacts(issue, { date = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } = {}) {
  const out = [`${issue.links} ${issue.links === 1 ? 'link' : 'links'}`];
  if (issue.folder && issue.notes > 1) out.push(`${issue.folder.count} of ${issue.notes} from ${issue.folder.folder || 'the vault root'}`);
  else if (issue.folder) out.push(`From ${issue.folder.folder || 'the vault root'}`);
  if (issue.lastAt) out.push(`Changed ${date(issue.lastAt)}`);
  return out;
}

// the missing links in one open note, as review items in line order, joined to their issue. Links left as is and
// links with no issue are left out
export function fileIssues(lines, items, left = new Set()) {
  const by = new Map(items.map((m) => [m.target.toLowerCase(), m]));
  // a dead link that is part of a line's group goes to the group's issue
  for (const m of items) for (const t of m.group?.targets ?? []) by.set(t.toLowerCase(), m);
  return lines
    .filter((l) => by.has(l.target.toLowerCase()) && !left.has(by.get(l.target.toLowerCase()).target.toLowerCase()))
    .sort((a, b) => a.line - b.line)
    .filter((l, i, all) => { const m = by.get(l.target.toLowerCase()); return !m.group || all.findIndex((x) => by.get(x.target.toLowerCase()) === m) === i; })
    .map((l) => ({ line: l.line, issue: issueOf(by.get(l.target.toLowerCase())) }));
}

// the marks the Memory tree shows for open issues: each note with the number of open issues it links to, and each
// folder with the number of open issues that have a linking note anywhere inside it (an issue counts once per folder)
export function healthMarks(items, left = new Set()) {
  const files = {};
  const folders = {};
  for (const m of items) {
    if (left.has(m.target.toLowerCase())) continue;
    const inside = new Set();
    for (const s of new Set(m.sources ?? [])) {
      files[s] = (files[s] ?? 0) + 1;
      const parts = s.split('/');
      for (let k = 1; k < parts.length; k++) inside.add(parts.slice(0, k).join('/'));
    }
    for (const f of inside) folders[f] = (folders[f] ?? 0) + 1;
  }
  return { files, folders };
}

// the sorts Memory health offers, the same pattern as Notifications
export const HEALTH_SORTS = [['links', 'Most links'], ['recent', 'Recent'], ['az', 'A to Z']];
const BY = {
  links: (a, b) => b.links - a.links || a.target.localeCompare(b.target),
  recent: (a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0) || b.links - a.links,
  az: (a, b) => a.target.localeCompare(b.target, undefined, { sensitivity: 'base' }),
};
// one tab of Memory health as issues: open or left as is, narrowed to categories and to the issues whose words match
export function healthList(items, { tab = 'open', categories = [], q = '', sort = 'links', left = new Set() } = {}) {
  const cats = new Set(categories);
  const words = String(q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((m) => left.has(m.target.toLowerCase()) === (tab === 'left'))
    .map(issueOf)
    .filter((i) => !cats.size || cats.has(i.category))
    .filter((i) => { const hay = `${i.target} ${i.group?.targets.join(' ') ?? ''} ${i.title} ${i.sources.join(' ')} ${i.candidate?.name ?? i.candidate?.title ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)); })
    .sort(BY[sort] ?? BY.links);
}

// Memory health as one list: the link issues, the fix runs, the review rules' findings and the feed rows that wait in
// Needs review (past fixes and proposed ignore rules), each as an entry with one row id, one time and one name, so one
// sort, one page, one selection and one unread count cover every kind. The row ids are the ones Notifications keeps
// its read and archive marks under
export const ENTRY_ID = { issue: 'r:link:', finding: 'r:find:', run: 'f:' };
const isLive = (r) => r.status === 'queued' || r.status === 'running';
// the row ids a fix run holds: a batch holds each of its items, a fix holds its one link
export const runItemIds = (r) => (r.kind === 'batch' ? (r.items ?? []).map((i) => i.id) : [`${ENTRY_ID.issue}${r.key}`]);
// the time a run sorts by: the time of the item it fixed (itemAt, kept on the run when it was queued), so the run lists
// where its item did and a fixed item changes state in place. A batch of several items takes its newest item's time.
// A run queued before runs kept that time sorts by when it ended, or when it was queued
export function runAt(r) {
  const own = (r.kind === 'batch' ? (r.items ?? []).map((i) => i.itemAt) : [r.itemAt]).filter((t) => Number.isFinite(t) && t > 0);
  return own.length ? Math.max(...own) : r.endedAt ?? r.queuedAt ?? 0;
}
// the runs that list as rows of their own. An undone run lists nothing: its items are back in review. A run whose items
// all still list (present: their row ids) shows through them: working while it runs, and with its error after it failed.
// A fix that worked lists as its own row, at its item's time (runAt)
export function runsShown(runs = [], present = new Set()) {
  return runs.filter((r) => {
    if (r.undoneAt) return false;
    const ids = runItemIds(r);
    const held = ids.length > 0 && ids.every((id) => present.has(id));
    if (isLive(r)) return !held;
    return !(r.status === 'error' && held);
  });
}
const ENTRY_BY = {
  recent: (a, b) => b.at - a.at || b.links - a.links || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  links: (a, b) => b.links - a.links || b.at - a.at || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  az: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || b.at - a.at,
};
// the entries of one list, sorted. Every kind sorts by its own time: an issue by its last change, a run by its item's
// time, a finding by when it was found, a feed row by its time. Most links puts the link issues first by their links
// and the rest after them, newest first; A to Z goes by the name the row shows
export function healthEntries({ issues = [], runs = [], findings = [], others = [], sort = 'recent' } = {}) {
  const n = (t) => (Number.isFinite(t) ? t : 0);
  return [
    ...issues.map((issue) => ({ kind: 'issue', id: `${ENTRY_ID.issue}${issue.key}`, at: n(issue.lastAt), name: issue.target, links: issue.links ?? 0, issue })),
    ...runs.map((run) => ({ kind: 'run', id: `${ENTRY_ID.run}${run.id}`, at: n(runAt(run)), name: run.target ?? '', links: 0, run })),
    ...findings.map((finding) => ({ kind: 'finding', id: `${ENTRY_ID.finding}${finding.key}`, at: n(finding.at), name: finding.title ?? '', links: 0, finding })),
    ...others.map((row) => ({ kind: 'other', id: row.id, at: n(row.at), name: row.summary?.line ?? '', links: 0, row })),
  ].sort(ENTRY_BY[sort] ?? ENTRY_BY.recent);
}
// the picked entries by kind, for the bulk actions. live: the row ids a queued or running fix holds (runItemIds); an
// item in it is being fixed and a running fix is not finished, so neither can be archived or approved until it ends.
// archived: the Archived tab, where only Move back applies. Each action answers what it acts on and how many picked
// entries it leaves out, so the bar can say so
export function bulkParts(entries = [], picked = new Set(), { live = new Set(), archived = false } = {}) {
  const on = entries.filter((e) => picked.has(e.id));
  const of = (k) => on.filter((e) => e.kind === k);
  const busy = (e) => (e.kind === 'run' ? isLive(e.run) : live.has(e.id));
  const archive = archived ? [] : on.filter((e) => !busy(e));
  const approve = archived ? [] : on.filter((e) => e.kind !== 'run' && !busy(e));
  const back = archived ? on : [];
  return {
    picked: on.length, issues: of('issue'), runs: of('run'), findings: of('finding'), others: of('other'),
    archive, archiveSkipped: archived ? 0 : on.length - archive.length,
    approve, approveSkipped: archived ? 0 : on.length - approve.length,
    // several items that run through the batch planner open the bulk plan sheet; a proposed ignore rule is approved
    // on its own
    planned: approve.filter((e) => e.kind === 'issue' || e.kind === 'finding' || e.row?.review?.kind === 'past-fix'),
    back,
  };
}

// the facts of an issue, the same list in Memory health, the note's drawer and Notifications
export function issueMeta(issue, { date = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } = {}) {
  const out = [['Missing note', issue.target], ['First linked from', issue.path], ['Links', String(issue.links)]];
  if (issue.folder) out.push(['Most from', issue.folder.folder || 'The vault root']);
  if (issue.lastAt) out.push(['Changed', date(issue.lastAt)]);
  return out;
}
