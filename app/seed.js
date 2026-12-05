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

// the summary between the markers, or null when the meetings and graph hold nothing about the note
export function seedSection(note, { meetings, notes, decisions = [], now = Date.now() }) {
  const mine = meetingsFor(note, meetings).filter((m) => m.date).sort((a, b) => b.date.localeCompare(a.date));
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
        const k = meetingsFor(pn, meetings).filter((m) => bases.has(m.base)).length;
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

// the section replaced between its markers, or put before `## Meetings` (else at the end) the first time
export function applySeed(text, section) {
  const a = text.indexOf(SEED_OPEN);
  const b = text.indexOf(SEED_CLOSE);
  if (a >= 0 && b > a) return text.slice(0, a) + section + text.slice(b + SEED_CLOSE.length);
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim().toLowerCase() === '## meetings');
  if (at < 0) return text.replace(/\s*$/, '') + '\n\n' + section + '\n';
  return [...lines.slice(0, at), section, '', ...lines.slice(at)].join('\n');
}

// past meetings added under `## Meetings` when the note does not link them yet. A section of dated lines only is kept in
// date order; one the person wrote other lines into gets the new lines at its end
export function backfillMeetings(text, mine) {
  // the summary links the last meeting too; only a link outside it counts as listed
  const a = text.indexOf(SEED_OPEN);
  const b = text.indexOf(SEED_CLOSE);
  const outside = a >= 0 && b > a ? text.slice(0, a) + text.slice(b + SEED_CLOSE.length) : text;
  const add = mine.filter((m) => m.date && !outside.includes(`[[${m.base}]]`)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, BACKFILL)
    .map((m) => `- ${m.date} [[${m.base}]] ${m.title}`);
  if (!add.length) return text;
  const lines = text.replace(/\s+$/, '').split('\n');
  let at = lines.findIndex((l) => l.trim().toLowerCase() === '## meetings');
  if (at < 0) { lines.push('', '## Meetings', ''); at = lines.length - 2; }
  let next = lines.length;
  for (let i = at + 1; i < lines.length; i++) if (/^#{1,6}\s/.test(lines[i])) { next = i; break; }
  const body = lines.slice(at + 1, next).filter((l) => l.trim());
  const merged = body.every((l) => DATE_LINE.test(l)) ? [...body, ...add].sort((x, y) => x.match(DATE_LINE)[1].localeCompare(y.match(DATE_LINE)[1])) : [...body, ...add];
  const rest = lines.slice(next);
  return [...lines.slice(0, at + 1), '', ...merged, ...(rest.length ? ['', ...rest] : [])].join('\n') + '\n';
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

// one pass over the folder: notes for people met often (when autoPeople), then every person and project note seeded.
// meetings: [{ base, title, date, people, body }]; decisionsFor(name) returns [{ name, date }] from the graph
export function seedVault(dir, { organize = 'areas', meetings = [], decisionsFor = () => [], autoPeople = false, autoMade = [], maxNew = 15, now = Date.now() } = {}) {
  const peopleDir = path.join(dir, folderName('people', organize));
  const projectsDir = path.join(dir, folderName('projects', organize));
  const made = [];
  if (autoPeople && existsSync(path.join(dir, 'index.md'))) {
    const have = new Set([...notesIn(peopleDir, 'person').flatMap((n) => [n.slug, slug(n.name)]), ...autoMade]);
    const lines = [];
    for (const { name } of frequentPeople(meetings, { now })) {
      if (made.length >= maxNew) break;
      const s = slug(name);
      if (have.has(s)) continue;
      have.add(s);
      mkdirSync(peopleDir, { recursive: true });
      writeFileSync(path.join(peopleDir, `${s}.md`), personStub(name));
      made.push(s);
      lines.push(`- [[${s}]] - person: ${name}`);
    }
    if (lines.length) {
      const indexFile = path.join(dir, 'index.md');
      writeFileSync(indexFile, (readOr(indexFile) ?? '# Index\n\n').replace(/\s*$/, '') + '\n' + lines.join('\n') + '\n');
    }
  }
  const notes = [...notesIn(peopleDir, 'person'), ...notesIn(projectsDir, 'project')];
  let changed = 0;
  for (const note of notes) {
    let decisions = [];
    try { decisions = decisionsFor(note.name) ?? []; } catch {}
    const section = seedSection(note, { meetings, notes, decisions, now });
    let next = section ? applySeed(note.text, section) : note.text;
    next = backfillMeetings(next, meetingsFor(note, meetings));
    if (next !== note.text) { writeFileSync(note.file, next); changed++; }
  }
  return { notes: changed, made, seen: notes.length };
}
