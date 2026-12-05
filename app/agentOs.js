// the Agent OS Quorum built for the person, kept current: its packs synced on launch (starter.js syncPacks), its person
// and project notes seeded from meetings after setup and whenever notes land (seed.js), and a status for Settings.
// Only a folder Quorum built and that carries a setup record is touched; a folder the person connected never is
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PACKS } from './agentPacks.js';
import { seedVault } from './seed.js';
import { SETUP_FILE, readSetup, rememberAutoMade, syncPacks } from './starter.js';

const YEAR = 365 * 86400000;

// meetings: () => the meeting index (main.js meetingIndex); decisionsFor(name) => [{ name, date }] from the graph or []
export function createAgentOs({ settings, saveSettings, meetings, decisionsFor = () => [], log = () => {}, onChanged = () => {}, delay = 90000, clock = () => Date.now() }) {
  const root = () => {
    const r = settings.brainMade === 'quorum' ? settings.brainRoot : null;
    return r && existsSync(path.join(r, SETUP_FILE)) ? r : null;
  };
  const state = () => (settings.agentOs && typeof settings.agentOs === 'object' ? settings.agentOs : {});
  const remember = (patch) => { settings.agentOs = { ...state(), ...patch }; saveSettings(); };

  // the index entries as the seed reads them; the text of each meeting from the last year, for the project match
  const meetingRows = () => {
    const now = clock();
    return (meetings() ?? []).map((m) => {
      const date = String(m.date ?? '').slice(0, 10);
      const recent = /^\d{4}-\d{2}-\d{2}$/.test(date) && now - Date.parse(date) < YEAR;
      let body = '';
      if (recent) { try { body = readFileSync(m.file, 'utf8'); } catch {} }
      return { base: path.basename(m.file, '.md'), title: String(m.title ?? ''), date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null, people: Array.isArray(m.people) ? m.people : [], body };
    });
  };

  function seed() {
    const dir = root();
    if (!dir) return null;
    const setup = readSetup(dir);
    if (!setup) return null;
    try {
      const r = seedVault(dir, { organize: setup.answers.organize, meetings: meetingRows(), decisionsFor, autoPeople: setup.answers.autoPeople, autoMade: setup.autoMade ?? [], now: clock() });
      if (r.made.length) rememberAutoMade(dir, r.made);
      remember({ seededAt: new Date().toISOString(), seeded: r.notes, made: (state().made ?? 0) + r.made.length, notes: r.seen + r.made.length });
      if (r.notes || r.made.length) { log('agent os seeded', r.notes, 'notes,', r.made.length, 'new people'); onChanged(); }
      return r;
    } catch (e) { log('agent os seed failed', e?.message || e); return null; }
  }

  let timer = null;
  const seedSoon = (ms = delay) => {
    if (!root()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; seed(); }, ms);
    timer.unref?.();
  };

  // after an app update: unedited routines and READMEs follow their packs, then a seed a little later
  function sync() {
    const dir = root();
    if (!dir) return null;
    try {
      const r = syncPacks(dir);
      if (r && (r.written.length || r.updated.length || r.section)) { log('agent os synced', r.written.length, 'added,', r.updated.length, 'updated'); onChanged(); }
      if (r) remember({ kept: r.kept });
      seedSoon(30000);
      return r;
    } catch (e) { log('agent os sync failed', e?.message || e); return null; }
  }

  // after creation or Set up again: what the setup kept, and a seed right away so the notes fill in
  function afterSetup(result) {
    if (result?.kept) remember({ kept: result.kept });
    onChanged();
    seedSoon(1500);
  }

  function status() {
    const dir = root();
    if (!dir) return { built: false };
    const setup = readSetup(dir);
    const s = state();
    return {
      built: true,
      legacy: !setup?.packs,
      packs: (setup?.packs ?? []).map((id) => ({ id, name: PACKS[id]?.name ?? id })),
      autoPeople: !!setup?.answers?.autoPeople,
      kept: Array.isArray(s.kept) ? s.kept : [],
      seededAt: s.seededAt ?? null,
      notes: s.notes ?? 0,
      made: s.made ?? 0,
    };
  }

  return { seed, seedSoon, sync, afterSetup, status, root };
}
