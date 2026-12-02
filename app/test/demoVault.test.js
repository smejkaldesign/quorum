// The demo vault (scripts/demoVault.mjs) reads like a real, mature memory: its size and shape, its upcoming meetings and
// their prep notes, and how dev:demo moves those meetings to the current day. The demo calendar reaches only the
// development copy (dev-hooks.js). Every home folder here is a temp folder.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { clusterAssign } from '../clusters.js';
import { louvain } from '../graph/communities.js';
import { createResolver, parseNote } from '../linkparse.js';
import { walk } from '../vault.js';
import { inviteStamp, inviteesOf, safeJoin } from '../meetingPrep.js';
import { createPrepCache, createPrepRunner, prepHash } from '../meetingPrepRun.js';
import { demoCalendar as devCalendar, demoFlags } from '../dev-hooks.js';
import { buildDemo, demoPaths } from '../scripts/dev-demo.mjs';
import { demoCalendar, demoFiles, demoPreps, writeDemoVault } from '../scripts/demoVault.mjs';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'qdemo-'));
const NOW = new Date(2026, 11, 1, 8, 0).getTime(); // a Tuesday morning, local time
const HOUR = 3600000;

function graph(files) {
  const rels = Object.keys(files).filter((r) => r.endsWith('.md'));
  const notes = Object.fromEntries(rels.map((r) => [r, parseNote(r, files[r])]));
  const resolve = createResolver(rels, (r) => notes[r].aliases);
  const into = {};
  let links = 0, broken = 0;
  for (const r of rels) for (const l of notes[r].links) { links += 1; const t = resolve(l.target, r); if (t) into[t] = (into[t] ?? 0) + 1; else broken += 1; }
  return { rels, notes, resolve, into, links, broken };
}

describe('the demo vault', () => {
  const { files } = demoFiles(NOW);
  const g = graph(files);

  // the targets come from a real vault of about 1,300 notes, measured once: 39% projects and decisions, 30% knowledge,
  // 13% meetings, 12% daily notes, 5% inbox; 56% with frontmatter, 51% with a Related section, 0.8 open tasks per note;
  // 5.2 links per note with a median of 2, 39% of notes linking nowhere and 3% isolated
  it('has the size and shape of a mature vault', () => {
    expect(g.rels.length).toBeGreaterThanOrEqual(900);
    expect(g.rels.length).toBeLessThanOrEqual(1150);
    const share = (test) => g.rels.filter(test).length / g.rels.length;
    const inFolder = (...folders) => (r) => folders.some((x) => r.startsWith(`${x}/`));
    expect(share(inFolder('03-projects', 'decisions'))).toBeGreaterThan(0.32);
    expect(share(inFolder('03-projects', 'decisions'))).toBeLessThan(0.45);
    expect(share(inFolder('05-knowledge'))).toBeGreaterThan(0.25);
    expect(share(inFolder('05-knowledge'))).toBeLessThan(0.35);
    expect(share(inFolder('08-meetings'))).toBeGreaterThan(0.1);
    expect(share(inFolder('08-meetings'))).toBeLessThan(0.16);
    expect(share(inFolder('01-daily'))).toBeGreaterThan(0.09);
    expect(share(inFolder('01-daily'))).toBeLessThan(0.15);
    expect(share(inFolder('00-inbox'))).toBeGreaterThan(0.03);
    expect(share(inFolder('00-inbox'))).toBeLessThan(0.07);
    const withFm = share((r) => files[r].startsWith('---\n'));
    expect(withFm).toBeGreaterThan(0.5);
    expect(withFm).toBeLessThan(0.62);
    expect(g.links / g.rels.length).toBeGreaterThan(4.5);
    expect(g.links / g.rels.length).toBeLessThan(6);
    const out = (r) => g.notes[r].links.length;
    const outs = g.rels.map(out).sort((a, b) => a - b);
    expect(outs[Math.floor(outs.length / 2)]).toBeGreaterThanOrEqual(1);
    expect(outs[Math.floor(outs.length / 2)]).toBeLessThanOrEqual(3);
    // many notes link nowhere themselves, yet almost every note is linked to from somewhere
    expect(share((r) => !out(r))).toBeGreaterThan(0.33);
    expect(share((r) => !out(r))).toBeLessThan(0.45);
    expect(share((r) => !out(r) && !g.into[r])).toBeGreaterThan(0.01);
    expect(share((r) => !out(r) && !g.into[r])).toBeLessThan(0.05);
    const words = g.rels.map((r) => files[r].split(/\s+/).length).sort((a, b) => a - b);
    expect(words[Math.floor(words.length / 2)]).toBeGreaterThanOrEqual(150);
    const tasks = g.rels.reduce((n, r) => n + (files[r].match(/^\s*- \[ \] /gm) ?? []).length, 0);
    expect(tasks / g.rels.length).toBeGreaterThan(0.65);
    expect(tasks / g.rels.length).toBeLessThan(1);
    const related = share((r) => /\n## Related\n/.test(files[r]));
    expect(related).toBeGreaterThan(0.45);
    expect(related).toBeLessThan(0.58);
    for (const folder of ['01-daily', '02-people', '03-projects', '05-knowledge', '06-customers', '08-meetings/quorum', '08-meetings/granola', 'decisions', 'archive', '00-inbox']) {
      expect(g.rels.filter((r) => r.startsWith(`${folder}/`)).length, folder).toBeGreaterThanOrEqual(4);
    }
  });

  it('has a few hub notes that carry most incoming links, and a small share of broken links', () => {
    const top = Object.entries(g.into).sort((a, b) => b[1] - a[1]);
    expect(top[0][0]).toBe('03-projects/atlas-launch.md');
    expect(top[0][1]).toBeGreaterThanOrEqual(70);
    expect(top[0][1]).toBeLessThanOrEqual(110);
    expect(top.slice(0, 4).map(([r]) => r)).toEqual(expect.arrayContaining(['02-people/ada-park.md', '03-projects/pricing-v2.md']));
    expect(top.filter(([, n]) => n >= 12).map(([r]) => r)).toEqual(expect.arrayContaining(['06-customers/globex.md']));
    // a dense core and a long tail: only a handful of notes have 40 or more links in
    expect(top.filter(([, n]) => n >= 40).length).toBeLessThanOrEqual(8);
    expect(top[1][1]).toBeLessThan(top[0][1]);
    expect(g.broken / g.links).toBeGreaterThan(0.04);
    expect(g.broken / g.links).toBeLessThan(0.08);
  });

  it('never repeats a note, and no sentence shows up in more than a handful of notes', () => {
    const bodies = g.rels.map((r) => files[r].replace(/^---\n[\s\S]*?\n---\n/, ''));
    expect(new Set(bodies).size).toBe(bodies.length);
    const seen = new Map();
    for (const body of bodies) {
      const sentences = new Set(body.split(/(?<=[.!?])\s+|\n/).map((s) => s.replace(/^[-#*\s[\]x]+/, '').trim()).filter((s) => s.length > 40 && !s.includes('[[')));
      for (const s of sentences) seen.set(s, (seen.get(s) ?? 0) + 1);
    }
    expect([...seen].filter(([, n]) => n > 5)).toEqual([]);
  });

  // the graph view colors notes by label propagation over the links, numbering notes in the order the vault walk lists
  // them (vindex.js graph); a vault with neighborhoods shows many colors, one tangle shows one
  it('has neighborhoods: the graph view colors many clusters, and Louvain finds strong communities', () => {
    const vault = path.join(tmp(), 'Demo memory');
    writeDemoVault(vault, NOW);
    const rels = walk(vault, '', () => false, []);
    const notes = Object.fromEntries(rels.map((r) => [r, parseNote(r, readFileSync(path.join(vault, r), 'utf8'))]));
    const resolve = createResolver(rels, (r) => notes[r].aliases);
    const at = new Map(rels.map((r, i) => [r, i]));
    const ghosts = new Map();
    const pairs = new Set();
    const add = (a, b) => { if (a !== b) pairs.add(a < b ? `${a}:${b}` : `${b}:${a}`); };
    for (const r of rels) for (const l of notes[r].links) {
      const t = resolve(l.target, r);
      const key = l.target.toLowerCase();
      if (t) add(at.get(r), at.get(t));
      else { if (!ghosts.has(key)) ghosts.set(key, rels.length + ghosts.size); add(at.get(r), ghosts.get(key)); }
    }
    const links = [...pairs].map((k) => k.split(':').map(Number));
    const { cluster } = clusterAssign([...rels, ...[...ghosts.keys()].map((x) => `?${x}`)], links, (i) => i >= rels.length);
    const sizes = new Map();
    for (const c of cluster.slice(0, rels.length)) if (c >= 0) sizes.set(c, (sizes.get(c) ?? 0) + 1);
    const colored = [...sizes.values()].reduce((s, n) => s + n, 0);
    expect([...sizes.values()].filter((n) => n >= 15).length).toBeGreaterThanOrEqual(8);
    expect(Math.max(...sizes.values()) / colored).toBeLessThanOrEqual(0.25);
    // Louvain over the links between notes; index.md links every note, so the first check leaves it out
    const between = (skip) => links.filter(([a, b]) => b < rels.length && !skip(rels[a]) && !skip(rels[b])).map(([a, b]) => [a, b, 1]);
    expect(louvain(rels.length, between((r) => r === 'index.md')).modularity).toBeGreaterThanOrEqual(0.7);
    expect(louvain(rels.length, between(() => false)).modularity).toBeGreaterThanOrEqual(0.6);
  });

  it('keeps the planted broken links among the generated notes', () => {
    const into = (target) => g.rels.filter((r) => g.notes[r].links.some((l) => l.target === target));
    for (const target of ['Atlas Roadmap', 'Design Rubric']) {
      expect(into(target).length, target).toBeGreaterThan(0);
      expect(g.resolve(target, into(target)[0]), target).toBeNull();
    }
  });

  it('links decisions back to the meeting they came from, and meetings to people and projects', () => {
    const decisions = g.rels.filter((r) => r.startsWith('decisions/') && !r.endsWith('README.md') && !r.endsWith('2026-atlas-database.md'));
    expect(decisions.length).toBeGreaterThanOrEqual(6);
    const fromMeeting = decisions.filter((r) => g.notes[r].links.some((l) => g.resolve(l.target, r)?.startsWith('08-meetings/')));
    expect(fromMeeting.length).toBeGreaterThanOrEqual(5);
    const meetings = g.rels.filter((r) => r.startsWith('08-meetings/') && !r.endsWith('README.md'));
    for (const r of meetings) expect(g.notes[r].props.participants?.length, r).toBeGreaterThanOrEqual(2);
    expect(meetings.filter((r) => g.notes[r].links.some((l) => g.resolve(l.target, r)?.startsWith('02-people/'))).length / meetings.length).toBeGreaterThan(0.7);
    // earlier occurrences of the recurring meetings fill History and Last met
    expect(meetings.filter((r) => /Ada 1-1\.md$/.test(r)).length).toBeGreaterThanOrEqual(5);
    expect(meetings.filter((r) => /Globex weekly check-in\.md$/.test(r)).length).toBeGreaterThanOrEqual(3);
  });

  it('keeps every email address at example.com, in the notes, the calendar and the prep notes', () => {
    const text = [...Object.values(files), JSON.stringify(demoCalendar(NOW)), ...demoPreps(NOW).map((p) => p.text)].join('\n');
    const emails = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
    expect(emails.length).toBeGreaterThan(10);
    expect(emails.filter((e) => !e.endsWith('@example.com'))).toEqual([]);
  });

  it('is the same vault for the same day', () => {
    expect(demoFiles(NOW).files).toEqual(files);
  });
});

// the n-th day after `now` that is a weekday, as a local date string
const localDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function workDays(now, n) {
  const out = [];
  for (let d = new Date(now); out.length < n;) { d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12); if (d.getDay() % 6 !== 0) out.push(localDay(d.getTime())); }
  return out;
}

describe('the demo calendar', () => {
  const cases = {
    'a weekday morning': NOW,
    'a weekday at 6pm': new Date(2026, 11, 1, 18, 0).getTime(),
    'a Friday at 11pm': new Date(2026, 11, 4, 23, 0).getTime(),
    'a Sunday at noon': new Date(2026, 11, 6, 12, 0).getTime(),
  };
  for (const [label, now] of Object.entries(cases)) {
    it(`puts two meetings later today and the rest in the next five work days, on ${label}`, () => {
      const events = demoCalendar(now);
      const midnight = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate() + 1).getTime();
      const today = events.filter((e) => localDay(Date.parse(e.start)) === localDay(now));
      expect(today.length).toBeGreaterThanOrEqual(2);
      for (const e of today) { expect(Date.parse(e.start)).toBeGreaterThan(now); expect(Date.parse(e.end)).toBeLessThanOrEqual(midnight); }
      const next = workDays(now, 5);
      for (const e of events.filter((x) => !today.includes(x))) expect(next).toContain(localDay(Date.parse(e.start)));
      expect(events.length).toBeGreaterThanOrEqual(6);
      expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    });
  }
  it('keeps the ids for the same day and has the meetings prep needs', () => {
    const a = demoCalendar(NOW), b = demoCalendar(NOW + 10 * 60000);
    expect(b.map((e) => e.id)).toEqual(a.map((e) => e.id));
    expect(demoCalendar(NOW + 24 * HOUR).map((e) => e.id)).not.toEqual(a.map((e) => e.id));
    for (const e of a) {
      expect(e).toMatchObject({ source: 'demo-calendar', title: expect.any(String), start: expect.any(String), end: expect.any(String) });
      // the app looks calendar up as a provider key (CALENDAR_APP in src/AppChip.tsx)
      expect(['apple-calendar', 'google-calendar']).toContain(e.calendar);
      expect(e.attendees.filter((x) => x.self)).toHaveLength(1);
      if (e.url) expect(safeJoin(e.url)?.platform).toBe('zoom');
    }
    const titles = a.map((e) => e.title);
    expect(titles).toEqual(expect.arrayContaining(['Ada 1:1', 'Globex weekly check-in', 'Investor update: seed extension', 'Atlas launch planning', 'Intro call with Iris Kade']));
    expect(a.find((e) => e.title === 'Ada 1:1').recurring).toBe(true);
  });
});

describe('the demo prep notes', () => {
  const { files } = demoFiles(NOW);
  const preps = demoPreps(NOW);

  it('cover the meetings today and the next ones, with every link resolving to a demo note', () => {
    expect(preps.length).toBeGreaterThanOrEqual(4);
    const rels = [...Object.keys(files), ...preps.map((p) => p.rel)];
    const resolve = createResolver(rels, () => []);
    for (const p of preps) {
      expect(p.rel).toMatch(/^01-daily\/prep\/\d{4}-\d{2}-\d{2} /);
      const links = parseNote(p.rel, p.text).links;
      if (!p.event.title.startsWith('Intro call')) expect(links.length, p.event.title).toBeGreaterThan(4);
      for (const l of links) expect(resolve(l.target, p.rel), l.target).toBeTruthy();
    }
  });
  it('says Nothing found for the person with no history', () => {
    const iris = preps.find((p) => p.event.title === 'Intro call with Iris Kade');
    expect(iris.text).toContain('- **Iris Kade**: Nothing found.');
    const ada = preps.find((p) => p.event.title === 'Ada 1:1');
    expect(ada.text).toMatch(/Last met: \[\[08-meetings\//);
    expect(ada.text).toContain('## History');
  });
});

// a prep runner over the built demo with no model: only the cache can answer
function runner(p, now) {
  const vault = p.vault;
  return createPrepRunner({
    on: () => true, conf: () => ({ minInvitees: 3, orNew: true, ahead: 'today' }), brain: () => ({ vault }),
    snapshot: () => [], search: () => [], meetings: () => [], isMe: (a) => a.self === true,
    mentionsOptOut: () => false, onNeverList: () => false, isExcluded: () => false, redact: (t) => t,
    modelReady: () => true, runModel: () => { throw new Error('the demo prep notes need no model'); },
    events: async () => ({ events: [] }), listed: () => true, folders: () => ({ daily: '01-daily' }), write: writeFileSync,
    cache: createPrepCache(p.preps), now: () => now,
  });
}

describe('dev:demo and the calendar', () => {
  it('writes the prep notes and the cache entries that show them as ready without a model call', async () => {
    const home = tmp();
    const p = buildDemo({ home, now: NOW, log: () => {} });
    expect(JSON.parse(readFileSync(p.settings, 'utf8')).meetingPrep.enabled).toBe(true);
    const cache = JSON.parse(readFileSync(p.preps, 'utf8'));
    const preps = demoPreps(NOW);
    expect(Object.keys(cache).sort()).toEqual(preps.map((x) => x.event.id).sort());
    const run = runner(p, NOW);
    for (const { event: e, rel } of preps) {
      const invitees = e.attendees.filter((a) => !a.self).map((a) => ({ name: a.name, email: a.email }));
      expect(cache[e.id]).toMatchObject({ rel, start: e.start, title: e.title, stamp: inviteStamp(e, invitees) });
      expect(cache[e.id].hash).toBe(prepHash(readFileSync(path.join(p.vault, rel), 'utf8')));
      const r = await run.prepFor(e, { generate: true });
      expect(r.status, e.title).toBe('ready');
      expect(Object.keys(r.links).length > 0 || e.title.startsWith('Intro call')).toBe(true);
    }
    expect(run.calls()).toBe(0);
  });

  it('moves the meetings and their prep notes to the current day when run again, and leaves the rest alone', async () => {
    const home = tmp();
    const p = buildDemo({ home, now: NOW, log: () => {} });
    const first = demoPreps(NOW);
    writeFileSync(path.join(p.vault, 'scratch.md'), 'mine');
    const edited = first.find((x) => x.event.title === 'Atlas launch planning');
    writeFileSync(path.join(p.vault, edited.rel), `${readFileSync(path.join(p.vault, edited.rel), 'utf8')}\nMy own line.\n`);
    const later = NOW + 2 * 24 * HOUR;
    buildDemo({ home, now: later, log: () => {} });
    const second = demoPreps(later);
    const cache = JSON.parse(readFileSync(p.preps, 'utf8'));
    expect(Object.keys(cache).sort()).toEqual(second.map((x) => x.event.id).sort());
    for (const x of second) expect(existsSync(path.join(p.vault, x.rel))).toBe(true);
    for (const x of first.filter((y) => y !== edited && !second.some((z) => z.rel === y.rel))) expect(existsSync(path.join(p.vault, x.rel)), x.rel).toBe(false);
    // a prep note someone edited stays, and so does everything else in the vault
    expect(readFileSync(path.join(p.vault, edited.rel), 'utf8')).toContain('My own line.');
    expect(readFileSync(path.join(p.vault, 'scratch.md'), 'utf8')).toBe('mine');
    const run = runner(p, later);
    for (const x of second) expect((await run.prepFor(x.event, {})).status).toBe('ready');
  });

  it('reaches the development copy only on the demo vault', async () => {
    const vault = path.join(tmp(), 'Demo memory');
    writeDemoVault(vault, NOW);
    const events = await devCalendar(vault, 1, NOW);
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events.every((e) => e.source === 'demo-calendar' && Date.parse(e.start) < NOW + 24 * HOUR)).toBe(true);
    expect((await devCalendar(vault, 8, NOW)).length).toBeGreaterThan(events.length);
    const other = tmp();
    mkdirSync(path.join(other, '.quorum'), { recursive: true });
    writeFileSync(path.join(other, '.quorum', 'setup.json'), JSON.stringify({ name: 'My memory' }));
    expect(await devCalendar(other, 8, NOW)).toEqual([]);
    expect(await devCalendar(undefined, 8, NOW)).toEqual([]);
  });

  it('turns the meeting-prep flag on for the demo vault only, unless QUORUM_FLAGS already sets it', async () => {
    const vault = path.join(tmp(), 'Demo memory');
    writeDemoVault(vault, NOW);
    const env = {};
    expect(await demoFlags(vault, env)).toBe(true);
    expect(env.QUORUM_FLAGS).toBe('meeting-prep');
    const mixed = { QUORUM_FLAGS: 'live-assist=1,meeting-prep-anyway=0' };
    await demoFlags(vault, mixed);
    expect(mixed.QUORUM_FLAGS).toBe('live-assist=1,meeting-prep-anyway=0,meeting-prep');
    const off = { QUORUM_FLAGS: 'meeting-prep=0' };
    expect(await demoFlags(vault, off)).toBe(false);
    expect(off.QUORUM_FLAGS).toBe('meeting-prep=0');
    const other = {};
    expect(await demoFlags(tmp(), other)).toBe(false);
    expect(other).toEqual({});
  });

  it('never reaches a release build', () => {
    const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const main = readFileSync(path.join(app, 'main.js'), 'utf8');
    expect(main).toContain("const devHooks = app.isPackaged ? null : await import('./dev-hooks.js');");
    expect(main.match(/demoCalendar/g)).toEqual(['demoCalendar']);
    expect(main).toContain('devHooks?.demoCalendar(');
    expect(main.match(/demoFlags/g)).toEqual(['demoFlags']);
    expect(main).toContain('await devHooks?.demoFlags(brain()?.vault);');
    // the package check follows literal relative imports; dev-hooks.js reaches scripts/ by a path built at run time
    const hooks = readFileSync(path.join(app, 'dev-hooks.js'), 'utf8');
    const literal = [...hooks.matchAll(/(?:import\s[^'"]*?from\s*|import\(|require\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => m[1]);
    expect(literal.filter((x) => x.includes('scripts'))).toEqual([]);
    const files = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8')).build.files;
    expect(files.filter((x) => /scripts|\*\*\/\*|\*\.mjs/.test(x))).toEqual([]);
    expect(existsSync(path.join(app, 'scripts', 'demoVault.mjs'))).toBe(true);
    expect(demoPaths('/h').preps).toBe('/h/Library/Application Support/Quorum Dev/meeting-preps.json');
  });
});
