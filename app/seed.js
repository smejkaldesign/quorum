// fills a Quorum-built Agent OS from the person's meetings, so a new folder is useful on day one and stays current.
// Each person and project note gets a short summary between seed markers (last met, how often, who else, projects,
// decisions) and its past meetings under `## Meetings`, in the line format the keeper uses for new ones
// (`- YYYY-MM-DD [[note]] Title`). People met often get a note of their own when the person allowed it; a note Quorum
// made once is never made again, so deleting one sticks. Only text between the markers and missing meeting lines change
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { folderName } from './agentPacks.js';
import { personStub, slug } from './starter.js';

export const SEED_OPEN = '<!-- quorum:seed -->';
export const SEED_CLOSE = '<!-- /quorum:seed -->';
const DAY = 86400000;
const BACKFILL = 30;
const DATE_LINE = /^- (\d{4}-\d{2}-\d{2}) /;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const titleOf = (text, fallback) => (text.match(/^#\s+(.+)$/m)?.[1] ?? fallback).trim();
const ago = (date, now) => (now - Date.parse(date)) / DAY;
// a name worth a note: a real name, not an address or a room
const usableName = (n) => n.length >= 3 && !/[@/\\]|\d{3}/.test(n) && /[a-z]/i.test(n);

// the people met at least `min` times in the last `days`, most met first
export function frequentPeople(meetings, { now = Date.now(), days = 60, min = 3 } = {}) {
  const count = new Map();
  for (const m of meetings) {
    if (!m.date || ago(m.date, now) > days) continue;
    for (const p of new Set(m.people)) if (usableName(p)) count.set(p, (count.get(p) ?? 0) + 1);
  }
  return [...count].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, c]) => ({ name, count: c }));
}

// the meetings a note is about: a person by name or note name among the participants, a project by its title in the
// meeting's title or text (the keeper's rule)
export function meetingsFor(note, meetings) {
  if (note.kind === 'person') {
    const names = new Set([note.name.toLowerCase(), note.slug]);
    return meetings.filter((m) => m.people.some((p) => names.has(p.toLowerCase()) || names.has(slug(p))));
  }
  if (note.name.length < 3) return [];
  const re = new RegExp(`(^|[^a-z0-9])${esc(note.name.toLowerCase())}([^a-z0-9]|$)`, 'i');
  return meetings.filter((m) => re.test(m.title) || re.test(m.body ?? ''));
}

const top = (counts, n) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);

// the meetings of each note, worked out once per pass: the project match reads every meeting's text
const cached = (meetings, memo) => (note) => {
  const k = `${note.kind}:${note.slug}`;
  if (!memo.has(k)) memo.set(k, meetingsFor(note, meetings));
  return memo.get(k);
};

// the summary between the markers, or null when the meetings and graph hold nothing about the note
export function seedSection(note, { meetings, notes, decisions = [], now = Date.now(), memo = new Map() }) {
  const of = cached(meetings, memo);
  const mine = of(note).filter((m) => m.date).sort((a, b) => b.date.localeCompare(a.date));
  if (!mine.length && !decisions.length) return null;
  const link = (n) => (n.slug === n.name ? `[[${n.slug}]]` : `[[${n.slug}|${n.name}]]`);
  const people = new Map(notes.filter((n) => n.kind === 'person').map((n) => [n.name.toLowerCase(), n]));
  const lines = [SEED_OPEN, '**From your meetings** (Quorum keeps this part up to date)', ''];
  if (mine.length) {
    const recent = mine.filter((m) => ago(m.date, now) <= 90).length;
    lines.push(`- ${note.kind === 'person' ? 'Last met' : 'Last discussed'}: ${mine[0].date} in [[${mine[0].base}]]`);
    lines.push(`- Meetings: ${recent} in the last 90 days, ${mine.length} in all`);
    const withCount = new Map();
    for (const m of mine) for (const p of new Set(m.people)) if (usableName(p) && p.toLowerCase() !== note.name.toLowerCase() && slug(p) !== note.slug) withCount.set(p, (withCount.get(p) ?? 0) + 1);
    const who = top(withCount, note.kind === 'person' ? 5 : 6).map((p) => (people.get(p.toLowerCase()) ? link(people.get(p.toLowerCase())) : p));
    if (who.length) lines.push(`- ${note.kind === 'person' ? 'Often with' : 'People'}: ${who.join(', ')}`);
    if (note.kind === 'person') {
      const bases = new Set(mine.map((m) => m.base));
      const overlap = new Map();
      for (const pn of notes.filter((n) => n.kind === 'project')) {
        const k = of(pn).filter((m) => bases.has(m.base)).length;
        if (k) overlap.set(pn.slug, k);
      }
      const projects = top(overlap, 3).map((s) => link(notes.find((n) => n.kind === 'project' && n.slug === s)));
      if (projects.length) lines.push(`- Projects: ${projects.join(', ')}`);
    }
  }
  if (decisions.length) lines.push(`- Decisions: ${decisions.slice(0, 3).map((d) => `${d.name}${d.date ? ` (${String(d.date).slice(0, 10)})` : ''}`).join('; ')}`);
  lines.push(SEED_CLOSE);
  return lines.join('\n');
}

// the section replaced between its markers, or put before `## Meetings` (else at the end) the first time. A damaged
// pair (one marker gone, or out of order) loses only its stray marker lines first, so no text of the person's sits
// between markers that do not belong together
export function applySeed(text, section) {
  const a = text.indexOf(SEED_OPEN);
  const b = text.indexOf(SEED_CLOSE);
  if (a >= 0 && b > a && text.indexOf(SEED_OPEN, a + 1) < 0) return text.slice(0, a) + section + text.slice(b + SEED_CLOSE.length);
  const lines = text.split('\n').filter((l) => l.trim() !== SEED_OPEN && l.trim() !== SEED_CLOSE);
  const at = lines.findIndex((l) => l.trim().toLowerCase() === '## meetings');
  if (at < 0) return lines.join('\n').replace(/\s*$/, '') + '\n\n' + section + '\n';
  return [...lines.slice(0, at), section, '', ...lines.slice(at)].join('\n');
}

// past meetings added under `## Meetings` when the note does not link them yet. Only lines are added: in a list of
// dated lines kept oldest or newest first each new line goes to its place in that order, otherwise new lines go at the
// end of the section. Nothing already there moves
export function backfillMeetings(text, mine) {
  // the summary links the last meeting too; only a link outside it counts as listed
  const a = text.indexOf(SEED_OPEN);
  const b = text.indexOf(SEED_CLOSE);
  const outside = a >= 0 && b > a ? text.slice(0, a) + text.slice(b + SEED_CLOSE.length) : text;
  const add = mine.filter((m) => m.date && !outside.includes(`[[${m.base}]]`)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, BACKFILL)
    .map((m) => `- ${m.date} [[${m.base}]] ${m.title}`);
  if (!add.length) return text;
  const lines = text.replace(/\s+$/, '').split('\n');
  let at = lines.findIndex((l) => l.trim().toLowerCase() === '## meetings');
  if (at < 0) { lines.push('', '## Meetings'); at = lines.length - 1; }
  let next = lines.length;
  for (let i = at + 1; i < lines.length; i++) if (/^#{1,6}\s/.test(lines[i])) { next = i; break; }
  let end = next;
  while (end > at + 1 && lines[end - 1].trim() === '') end--;
  const items = lines.slice(at + 1, end);
  const filled = items.filter((l) => l.trim());
  const dates = filled.every((l) => DATE_LINE.test(l)) ? filled.map((l) => l.match(DATE_LINE)[1]) : null;
  const asc = dates && dates.every((d, i) => i === 0 || dates[i - 1] <= d);
  const desc = dates && !asc && dates.every((d, i) => i === 0 || dates[i - 1] >= d);
  let body;
  if (!filled.length) body = ['', ...add.slice().reverse()];
  else if (asc || desc) {
    body = items.slice();
    for (const l of add) {
      const d = l.match(DATE_LINE)[1];
      let i = body.findIndex((x) => DATE_LINE.test(x) && (asc ? x.match(DATE_LINE)[1] > d : x.match(DATE_LINE)[1] < d));
      if (i < 0) i = body.length;
      body.splice(i, 0, l);
    }
  } else body = [...items, ...add.slice().reverse()];
  const rest = lines.slice(end);
  return [...lines.slice(0, at + 1), ...body, ...(rest.length ? rest : [])].join('\n').replace(/\s*$/, '') + '\n';
}

const readOr = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
const notesIn = (dir, kind) => {
  let names = [];
  try { names = readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'README.md' && !n.startsWith('.')); } catch {}
  return names.map((n) => {
    const file = path.join(dir, n);
    const text = readOr(file) ?? '';
    const base = path.basename(n, '.md');
    return { file, kind, slug: base, name: titleOf(text, base), text };
  });
};
const CONFIDENTIAL = /^---\n[\s\S]*?^confidential:\s*\S/m;

// one pass over the folder: notes for people met often (when autoPeople), then the person and project notes seeded.
// A note is seeded when Quorum made it (owns, folder-relative path) or the person put the seed markers in it; a note
// marked confidential never is. meetings: [{ base, title, date, people, body }]; decisionsFor(name) returns
// [{ name, date }] from the graph
export function seedVault(dir, { organize = 'areas', meetings = [], decisionsFor = () => [], autoPeople = false, autoMade = [], owns = () => true, maxNew = 15, now = Date.now() } = {}) {
  const peopleDir = path.join(dir, folderName('people', organize));
  const projectsDir = path.join(dir, folderName('projects', organize));
  const made = [];
  if (autoPeople && existsSync(path.join(dir, 'index.md'))) {
    // macOS names files without regard to case, so the check is too
    const have = new Set([...notesIn(peopleDir, 'person').flatMap((n) => [n.slug, slug(n.name)]), ...autoMade].map((x) => x.toLowerCase()));
    const lines = [];
    for (const { name } of frequentPeople(meetings, { now })) {
      if (made.length >= maxNew) break;
      const s = slug(name);
      const file = path.join(peopleDir, `${s}.md`);
      if (have.has(s) || existsSync(file)) continue;
      have.add(s);
      mkdirSync(peopleDir, { recursive: true });
      try { writeFileSync(file, personStub(name), { flag: 'wx' }); } catch { continue; }
      made.push(s);
      lines.push(`- [[${s}]] - person: ${name}`);
    }
    if (lines.length) {
      const indexFile = path.join(dir, 'index.md');
      writeFileSync(indexFile, (readOr(indexFile) ?? '# Index\n\n').replace(/\s*$/, '') + '\n' + lines.join('\n') + '\n');
    }
  }
  const notes = [...notesIn(peopleDir, 'person'), ...notesIn(projectsDir, 'project')];
  const madeNow = new Set(made.map((s) => path.join(peopleDir, `${s}.md`)));
  const memo = new Map();
  let changed = 0;
  for (const note of notes) {
    if (CONFIDENTIAL.test(note.text)) continue;
    const rel = path.relative(dir, note.file).split(path.sep).join('/');
    if (!madeNow.has(note.file) && !owns(rel) && !note.text.includes(SEED_OPEN)) continue;
    let decisions = [];
    try { decisions = decisionsFor(note.name) ?? []; } catch {}
    const section = seedSection(note, { meetings, notes, decisions, now, memo });
    let next = section ? applySeed(note.text, section) : note.text;
    next = backfillMeetings(next, cached(meetings, memo)(note));
    if (next !== note.text) { writeFileSync(note.file, next); changed++; }
  }
  return { notes: changed, made, seen: notes.length };
}
