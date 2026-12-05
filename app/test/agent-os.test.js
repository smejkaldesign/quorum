import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ADDONS, PACKS, TEMPLATES, packFiles, packsOf, routinePath } from '../agentPacks.js';
import { SETUP_FILE, hashOf, plan, readSetup, rerunSetup, syncPacks, writeStarter } from '../starter.js';
import { SEED_CLOSE, SEED_OPEN, applySeed, backfillMeetings, frequentPeople, seedSection, seedVault } from '../seed.js';
import { createAgentOs } from '../agentOs.js';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'agentos-'));
const read = (dir, rel) => readFileSync(path.join(dir, rel), 'utf8');
const build = (answers = {}, name = 'Studio') => { const dir = tmp(); writeStarter(dir, plan({ name, answers })); return dir; };

describe('packs', () => {
  it('every add-on is listed by a template or the form, and every routine renders under both folder namings', () => {
    for (const t of Object.values(TEMPLATES)) for (const p of t.packs) expect(ADDONS).toContain(p);
    for (const organize of ['areas', 'plain']) {
      const f = (k) => (organize === 'plain' ? k : `x-${k}`);
      const files = packFiles(packsOf(ADDONS), f, { name: 'N' });
      for (const id of Object.keys(PACKS)) for (const r of PACKS[id].routines) {
        const body = files[routinePath(r)].body;
        expect(body.startsWith(`---\nname: ${r}\ndescription: `)).toBe(true);
        expect(body).not.toMatch(/undefined|—/);
      }
    }
  });
  it('a fresh folder has core routines, AGENTS.md and the template add-ons, all listed in CLAUDE.md', () => {
    const dir = build({ template: 'founder' });
    for (const r of PACKS.core.routines) expect(existsSync(path.join(dir, routinePath(r)))).toBe(true);
    expect(existsSync(path.join(dir, routinePath('log-decision')))).toBe(true);
    expect(existsSync(path.join(dir, '04-company', 'plan.md'))).toBe(true);
    expect(read(dir, 'AGENTS.md')).toContain('`.claude/skills/save-session/SKILL.md`');
    const claude = read(dir, 'CLAUDE.md');
    expect(claude).toContain('## Routines');
    expect(claude).toContain('**log-decision**');
    expect(claude).toContain('## How to work in here');
    expect(read(dir, 'index.md')).toContain('[[AGENTS]]');
    expect(readSetup(dir).packs).toEqual(['core', 'decisions', 'weekly-review', 'company', 'customers']);
  });
  it('routines name the folders the person chose', () => {
    const dir = build({ organize: 'plain', packs: [] });
    expect(read(dir, routinePath('start-day'))).toContain('`daily/YYYY-MM-DD.md`');
    expect(read(dir, routinePath('save-session'))).not.toContain('log-decision');
    const withDecisions = build({ packs: ['decisions'] });
    expect(read(withDecisions, routinePath('save-session'))).toContain('log-decision');
  });
  it('the setup record claims only the managed files it wrote', () => {
    const dir = tmp();
    mkdirSync(path.join(dir, '.claude', 'skills', 'recall'), { recursive: true });
    writeFileSync(path.join(dir, routinePath('recall')), 'mine\n');
    writeStarter(dir, plan({ answers: {} }));
    const { managed } = readSetup(dir);
    expect(managed[routinePath('recall')]).toBeUndefined();
    expect(managed[routinePath('start-day')].pack).toBe('core');
    expect(read(dir, routinePath('recall'))).toBe('mine\n');
  });
});

describe('managing packs', () => {
  it('turning an add-on off removes its unedited files and empty folders and keeps an edited one', () => {
    const dir = build({ packs: ['job-search', 'decisions'] });
    writeFileSync(path.join(dir, routinePath('interview-prep')), 'my own steps\n');
    const r = rerunSetup(dir, { name: 'Studio', answers: { packs: ['decisions'] } });
    expect(r.removed).toContain(routinePath('track-application'));
    expect(existsSync(path.join(dir, '.claude', 'skills', 'track-application'))).toBe(false);
    expect(r.kept).toContain(routinePath('interview-prep'));
    expect(read(dir, routinePath('interview-prep'))).toBe('my own steps\n');
    // the starter notes are the person's: they stay
    expect(existsSync(path.join(dir, '09-career', 'applications.md'))).toBe(true);
    expect(read(dir, 'CLAUDE.md')).not.toContain('**track-application**');
  });
  it('turning an add-on on adds its files, and a re-run never brings back a managed file the person deleted', () => {
    const dir = build({ packs: [] });
    unlinkSync(path.join(dir, routinePath('sort-inbox')));
    const r = rerunSetup(dir, { name: 'Studio', answers: { packs: ['learning'] } });
    expect(r.written).toContain(routinePath('capture-source'));
    expect(existsSync(path.join(dir, routinePath('sort-inbox')))).toBe(false);
    expect(read(dir, 'index.md').match(/\[\[AGENTS\]\]/g)).toHaveLength(1);
  });
  it('a sync updates an unedited file whose pack changed, keeps an edited one, and leaves an unchanged folder alone', () => {
    const dir = build({ packs: [] });
    const setupFile = path.join(dir, SETUP_FILE);
    const rec = JSON.parse(readFileSync(setupFile, 'utf8'));
    // an older version of two routines: one untouched since, one the person edited after
    for (const r of ['recall', 'prep-meeting']) { writeFileSync(path.join(dir, routinePath(r)), 'old text\n'); rec.managed[routinePath(r)].hash = hashOf('old text\n'); }
    writeFileSync(path.join(dir, routinePath('prep-meeting')), 'old text\nplus mine\n');
    writeFileSync(setupFile, JSON.stringify(rec));
    const r = syncPacks(dir);
    expect(r.updated).toEqual([routinePath('recall')]);
    expect(r.kept).toEqual([routinePath('prep-meeting')]);
    expect(read(dir, routinePath('recall'))).toContain('# Recall');
    expect(read(dir, routinePath('prep-meeting'))).toBe('old text\nplus mine\n');
    const claude = statSync(path.join(dir, 'CLAUDE.md')).mtimeMs;
    const again = syncPacks(dir);
    expect(again.updated).toEqual([]);
    expect(again.section).toBe(false);
    expect(statSync(path.join(dir, 'CLAUDE.md')).mtimeMs).toBe(claude);
  });
  it('a folder set up before packs is not synced until it is set up again', () => {
    const dir = tmp();
    mkdirSync(path.join(dir, '.quorum'), { recursive: true });
    writeFileSync(path.join(dir, SETUP_FILE), JSON.stringify({ version: 1, name: 'Old', answers: { template: 'founder' } }));
    expect(syncPacks(dir)).toBeNull();
    expect(readSetup(dir).packs).toBeNull();
    rerunSetup(dir, { name: 'Old', answers: readSetup(dir).answers });
    expect(existsSync(path.join(dir, routinePath('start-day')))).toBe(true);
    expect(readSetup(dir).packs).toContain('company');
  });
});

const NOW = Date.parse('2026-12-04T12:00:00Z');
const meetings = [
  { base: '2026-12-01-ada-sync', title: 'Weekly sync', date: '2026-12-01', people: ['Ada Lovelace', 'Grace Hopper'], body: 'We talked about Quorum pricing.' },
  { base: '2026-11-20-ada-review', title: 'Design review', date: '2026-11-20', people: ['Ada Lovelace'], body: 'quorum onboarding' },
  { base: '2026-11-10-grace', title: 'Planning', date: '2026-11-10', people: ['Grace Hopper', 'Ada Lovelace'], body: 'Benefind roadmap' },
  { base: '2026-11-02-linus', title: 'Intro', date: '2026-11-02', people: ['Linus', 'ops@acme.com'], body: '' },
  { base: '2025-01-01-old', title: 'Old', date: '2025-01-01', people: ['Linus'], body: '' },
];

describe('seed', () => {
  it('finds people met often and skips addresses', () => {
    expect(frequentPeople(meetings, { now: NOW })).toEqual([{ name: 'Ada Lovelace', count: 3 }]);
    expect(frequentPeople(meetings, { now: NOW, min: 1 }).map((p) => p.name)).not.toContain('ops@acme.com');
  });
  it('writes a summary for a person and a project, and nothing for a note with no meetings', () => {
    const notes = [
      { kind: 'person', slug: 'ada-lovelace', name: 'Ada Lovelace' },
      { kind: 'person', slug: 'grace-hopper', name: 'Grace Hopper' },
      { kind: 'project', slug: 'quorum', name: 'Quorum' },
    ];
    const ada = seedSection(notes[0], { meetings, notes, now: NOW, decisions: [{ name: 'Ship in January', date: '2026-11-20' }] });
    expect(ada).toContain('Last met: 2026-12-01 in [[2026-12-01-ada-sync]]');
    expect(ada).toContain('Meetings: 3 in the last 90 days, 3 in all');
    expect(ada).toContain('Often with: [[grace-hopper|Grace Hopper]]');
    expect(ada).toContain('Projects: [[quorum|Quorum]]');
    expect(ada).toContain('Decisions: Ship in January (2026-11-20)');
    const q = seedSection(notes[2], { meetings, notes, now: NOW });
    expect(q).toContain('Last discussed: 2026-12-01');
    expect(q).toContain('Meetings: 2 in the last 90 days');
    expect(seedSection({ kind: 'project', slug: 'x', name: 'Nothing here' }, { meetings, notes, now: NOW })).toBeNull();
  });
  it('replaces only the marked part and puts it above Meetings the first time', () => {
    const note = '# Ada\n\n## Who\n\nmine\n\n## Meetings\n\n';
    const once = applySeed(note, `${SEED_OPEN}\nA\n${SEED_CLOSE}`);
    expect(once.indexOf(SEED_OPEN)).toBeLessThan(once.indexOf('## Meetings'));
    const twice = applySeed(once, `${SEED_OPEN}\nB\n${SEED_CLOSE}`);
    expect(twice).toContain('\nB\n');
    expect(twice).not.toContain('\nA\n');
    expect(twice).toContain('mine');
  });
  it('backfills meetings in date order under the keeper\'s lines and adds none twice', () => {
    const note = '# Ada\n\n## Meetings\n\n- 2026-11-20 [[2026-11-20-ada-review]] Design review\n\n## Related\n';
    const out = backfillMeetings(note, meetings.slice(0, 3));
    expect(out).toContain('## Meetings\n\n- 2026-11-10 [[2026-11-10-grace]] Planning\n- 2026-11-20 [[2026-11-20-ada-review]] Design review\n- 2026-12-01 [[2026-12-01-ada-sync]] Weekly sync\n\n## Related');
    expect(backfillMeetings(out, meetings.slice(0, 3))).toBe(out);
  });
  it('a seed pass makes notes for people met often once, fills every note, and changes nothing on a second pass', () => {
    const dir = build({ people: ['Grace Hopper'], projects: ['Quorum'], packs: [] });
    const first = seedVault(dir, { meetings, autoPeople: true, now: NOW });
    expect(first.made).toEqual(['ada-lovelace']);
    expect(read(dir, 'index.md')).toContain('[[ada-lovelace]] - person: Ada Lovelace');
    expect(read(dir, '02-people/grace-hopper.md')).toContain('Often with: [[ada-lovelace|Ada Lovelace]]');
    expect(read(dir, '03-projects/quorum.md')).toContain('- 2026-12-01 [[2026-12-01-ada-sync]] Weekly sync');
    const second = seedVault(dir, { meetings, autoPeople: true, now: NOW, autoMade: first.made });
    expect(second).toMatchObject({ notes: 0, made: [] });
    unlinkSync(path.join(dir, '02-people', 'ada-lovelace.md'));
    expect(seedVault(dir, { meetings, autoPeople: true, now: NOW, autoMade: first.made }).made).toEqual([]);
  });
});

describe('agent os controller', () => {
  it('works only on a folder Quorum built, and records what it seeded', () => {
    const dir = build({ people: ['Grace Hopper'], packs: [] });
    const settings = { brainMade: 'quorum', brainRoot: dir };
    const index = meetings.map((m) => ({ ...m, file: path.join(dir, `${m.base}.md`) }));
    const os = createAgentOs({ settings, saveSettings: () => {}, meetings: () => index, clock: () => NOW });
    const r = os.seed();
    expect(r.made).toContain('ada-lovelace');
    expect(readSetup(dir).autoMade).toContain('ada-lovelace');
    expect(os.status()).toMatchObject({ built: true, legacy: false, autoPeople: true, made: r.made.length });
    settings.brainMade = 'connected';
    expect(os.status()).toEqual({ built: false });
    expect(os.seed()).toBeNull();
  });
});

describe('review fixes', () => {
  it('a damaged marker pair never swallows the person\'s text', () => {
    const note = `# Ada\n\n${SEED_OPEN}\nmy own text\n\n## Meetings\n`;
    const once = applySeed(note, `${SEED_OPEN}\nA\n${SEED_CLOSE}`);
    const twice = applySeed(once, `${SEED_OPEN}\nB\n${SEED_CLOSE}`);
    expect(twice).toContain('my own text');
    expect(twice.match(new RegExp(SEED_OPEN, 'g'))).toHaveLength(1);
  });
  it('a newest-first list keeps its order and gets new lines in place', () => {
    const note = '# P\n\n## Meetings\n\n- 2026-12-01 [[2026-12-01-ada-sync]] Weekly sync\n- 2026-11-10 [[2026-11-10-grace]] Planning\n';
    const out = backfillMeetings(note, meetings.slice(0, 3));
    expect(out).toContain('- 2026-12-01 [[2026-12-01-ada-sync]] Weekly sync\n- 2026-11-20 [[2026-11-20-ada-review]] Design review\n- 2026-11-10 [[2026-11-10-grace]] Planning\n');
  });
  it('a note for a frequent person never replaces a note whose name differs only in case', () => {
    const dir = build({ packs: [] });
    writeFileSync(path.join(dir, '02-people', 'Ada-Lovelace.md'), '# Ada L.\n\nmine\n');
    const r = seedVault(dir, { meetings, autoPeople: true, now: NOW });
    expect(r.made).toEqual([]);
    expect(read(dir, '02-people/Ada-Lovelace.md')).toBe('# Ada L.\n\nmine\n');
  });
  it('seeds only notes Quorum made or that carry the markers, and never confidential ones', () => {
    const dir = build({ people: ['Grace Hopper'], packs: [] });
    const own = (rel) => rel === '02-people/grace-hopper.md';
    writeFileSync(path.join(dir, '02-people', 'ada-lovelace.md'), '# Ada Lovelace\n\nmine\n');
    writeFileSync(path.join(dir, '02-people', 'linus.md'), `# Linus\n\n${SEED_OPEN}${SEED_CLOSE}\n`);
    seedVault(dir, { meetings, owns: own, now: NOW });
    expect(read(dir, '02-people/ada-lovelace.md')).toBe('# Ada Lovelace\n\nmine\n');
    expect(read(dir, '02-people/linus.md')).toContain('Last met: 2026-11-02');
    expect(read(dir, '02-people/grace-hopper.md')).toContain('Last met');
    writeFileSync(path.join(dir, '02-people', 'grace-hopper.md'), '---\nconfidential: people\n---\n# Grace Hopper\n');
    seedVault(dir, { meetings, owns: own, now: NOW });
    expect(read(dir, '02-people/grace-hopper.md')).not.toContain(SEED_OPEN);
  });
  it('a deleted or edited managed file stays that way across syncs', () => {
    const dir = build({ packs: [] });
    unlinkSync(path.join(dir, routinePath('sort-inbox')));
    writeFileSync(path.join(dir, routinePath('recall')), 'mine\n');
    for (let i = 0; i < 3; i++) syncPacks(dir);
    expect(existsSync(path.join(dir, routinePath('sort-inbox')))).toBe(false);
    expect(read(dir, routinePath('recall'))).toBe('mine\n');
    expect(syncPacks(dir).kept).toEqual([routinePath('recall')]);
  });
  it('a record naming a path outside the folder removes nothing there', () => {
    const outer = tmp();
    const dir = path.join(outer, 'vault');
    mkdirSync(dir);
    writeStarter(dir, plan({ answers: { packs: [] } }));
    writeFileSync(path.join(outer, 'victim.md'), 'x');
    const setupFile = path.join(dir, SETUP_FILE);
    const rec = JSON.parse(readFileSync(setupFile, 'utf8'));
    rec.managed['../victim.md'] = { pack: 'learning', hash: hashOf('x') };
    writeFileSync(setupFile, JSON.stringify(rec));
    rerunSetup(dir, { name: 'S', answers: { packs: [] } });
    expect(existsSync(path.join(outer, 'victim.md'))).toBe(true);
  });
  it('a folder from before packs does not report its untouched files as edited', () => {
    const dir = tmp();
    mkdirSync(path.join(dir, '.quorum'), { recursive: true });
    mkdirSync(path.join(dir, 'decisions'), { recursive: true });
    writeFileSync(path.join(dir, 'decisions', 'README.md'), '# Decisions\n\nOne entry per decision: Context, Options, Choice, Outcome.\n\n## Entry format\n\n```\n# <decision>\n\n**Context**\n**Options**\n**Choice**\n**Outcome** (filled in later)\n```\n');
    writeFileSync(path.join(dir, SETUP_FILE), JSON.stringify({ version: 1, name: 'Old', answers: { template: 'founder' } }));
    const r = rerunSetup(dir, { name: 'Old', answers: readSetup(dir).answers });
    expect(r.kept).toEqual([]);
    expect(r.updated).toContain('decisions/README.md');
  });
  it('a later ask never pushes a pending seed back', async () => {
    const dir = build({ packs: [] });
    let t = 0;
    let runs = 0;
    const os = createAgentOs({ settings: { brainMade: 'quorum', brainRoot: dir }, saveSettings: () => {}, meetings: () => { runs++; return []; }, clock: () => t });
    os.seedSoon(30);
    t = 20;
    os.seedSoon(30);
    await new Promise((r) => setTimeout(r, 45));
    expect(runs).toBe(1);
  });
});
