// npm run dev:demo: points the development copy (Quorum Dev) at the demo vault, building it the first time.
// npm run dev:demo:reset: deletes the demo vault and its update history, then builds them again from scratch.
//
// The demo calendar (demoVault.mjs demoCalendar) has meetings today and on the next work days, and the first ones
// come with prep notes already written. Running dev:demo again moves those meetings to the current day: it rewrites
// the prep notes and their entries in meeting-preps.json for the new dates and removes the ones it wrote before,
// leaving the rest of the demo vault as it is. The development copy turns on the meeting-prep flag by itself when it
// starts on the demo vault (dev-hooks.js demoFlags).
//
// The demo vault lives in the development copy's data folder (Quorum Dev/Demo memory), never in the installed app's.
// Pointing the development copy at it also pauses the meeting-note imports it has connected, so nothing real is written
// into the demo. The settings from before are kept as settings.before-demo.json. Quorum Dev must be closed.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createVersionStore } from '../memoryVersions.js';
import { inviteStamp, inviteesOf, prepSettings } from '../meetingPrep.js';
import { prepHash } from '../meetingPrepRun.js';
import { DEMO_NAME, DEMO_VERSION, demoPreps, writeDemoVault } from './demoVault.mjs';

export function demoPaths(home = homedir()) {
  const data = path.join(home, 'Library/Application Support/Quorum Dev');
  return { data, vault: path.join(data, DEMO_NAME), settings: path.join(data, 'settings.json'), versions: path.join(data, 'memory-versions'), preps: path.join(data, 'meeting-preps.json') };
}

// the settings the development copy runs the demo with: the demo vault, no meeting folders of its own, imports paused,
// and meeting prep on so the prep notes show
export function demoSettings(s, vault) {
  const sources = Object.fromEntries(Object.entries(s.sources ?? {}).map(([k, v]) => [k, v && typeof v === 'object' ? { ...v, connected: false } : v]));
  return { ...s, brainRoot: vault, vaultPath: vault, brainMade: null, meetingsDir: null, meetingSources: [], meetingHidden: [], sources, meetingPrep: { ...prepSettings(s.meetingPrep), enabled: true } };
}

// The prep notes for the demo calendar as of now, with the cache entries that make the app show them as ready
// (meetingPrepRun.js): the prep notes an earlier run wrote are removed first, unless someone edited them since
const DEMO_EVENT = /^demo:/;
export function writeDemoPreps(p, now = Date.now()) {
  let cache = {};
  try { cache = JSON.parse(readFileSync(p.preps, 'utf8')) ?? {}; } catch {}
  for (const [id, v] of Object.entries(cache)) {
    if (!DEMO_EVENT.test(id)) continue;
    const abs = v?.rel ? path.join(p.vault, v.rel) : null;
    if (abs && existsSync(abs) && prepHash(readFileSync(abs, 'utf8')) === v.hash) rmSync(abs);
    delete cache[id];
  }
  const preps = demoPreps(now);
  for (const { event: e, rel, text } of preps) {
    const abs = path.join(p.vault, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, text);
    cache[e.id] = { stamp: inviteStamp(e, inviteesOf(e, { isMe: (a) => a.self })), rel, hash: prepHash(text), start: e.start, title: e.title, at: new Date(now).toISOString() };
  }
  writeFileSync(p.preps, JSON.stringify(cache));
  return preps;
}

// the update history of one vault, as memoryVersions.js files it
const historyDir = (versions, vault) => path.join(versions, createHash('sha1').update(path.resolve(vault)).digest('hex').slice(0, 16));

export function buildDemo({ home = homedir(), now = Date.now(), reset = false, log = console.log } = {}) {
  const p = demoPaths(home);
  const setup = path.join(p.vault, '.quorum', 'setup.json');
  let found = null;
  try { found = JSON.parse(readFileSync(setup, 'utf8')); } catch {}
  // a demo vault an older version of this script wrote is rebuilt, the same as --reset
  if (existsSync(p.vault) && found?.name === DEMO_NAME && found.demoVersion !== DEMO_VERSION) { log('The demo vault is from an older version, so it is built again'); reset = true; }
  if (reset) {
    // only ever the demo vault itself, which the setup file names
    if (existsSync(p.vault) && found?.name !== DEMO_NAME) throw new Error(`${p.vault} is not the demo vault, so it was left alone`);
    rmSync(p.vault, { recursive: true, force: true });
    rmSync(historyDir(p.versions, p.vault), { recursive: true, force: true });
  }
  if (!existsSync(p.vault)) {
    let pending = false;
    const store = createVersionStore({ dir: p.versions, now: () => now, autoApprove: () => !pending });
    const updates = writeDemoVault(p.vault, now);
    for (const u of updates) { pending = u.pending; store.record({ vault: p.vault, rel: u.rel, before: u.before, after: u.after, who: u.who, reason: u.reason }); }
    log(`Built the demo vault with ${updates.length} updates to review: ${p.vault}`);
  } else log(`Using the demo vault: ${p.vault}`);
  log(`Wrote ${writeDemoPreps(p, now).length} prep notes for the demo calendar's meetings from today on`);
  let s = {};
  try { s = JSON.parse(readFileSync(p.settings, 'utf8')); } catch {}
  const backup = path.join(p.data, 'settings.before-demo.json');
  if (existsSync(p.settings) && !existsSync(backup) && s.brainRoot !== p.vault) { copyFileSync(p.settings, backup); log(`Kept the earlier settings in ${backup}`); }
  writeFileSync(p.settings, JSON.stringify(demoSettings(s, p.vault), null, 2));
  const paused = Object.keys(s.sources ?? {});
  log(`Quorum Dev now runs on the demo vault${paused.length ? `; paused imports: ${paused.join(', ')}` : ''}. Start it with npm run dev.`);
  return p;
}

const devRunning = () => { try { return execFileSync('pgrep', ['-f', 'Quorum Dev.app/Contents/MacOS/Electron'], { encoding: 'utf8' }).trim().length > 0; } catch { return false; } };

if (import.meta.url === `file://${process.argv[1]}`) {
  if (devRunning()) { console.error('Quit Quorum Dev first, then run this again.'); process.exit(1); }
  try { buildDemo({ reset: process.argv.includes('--reset') }); } catch (e) { console.error(e.message); process.exit(1); }
}
