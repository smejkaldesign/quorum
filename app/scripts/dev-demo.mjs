// npm run dev:demo: points the development copy (Quorum Dev) at the demo vault, building it the first time.
// npm run dev:demo:reset: deletes the demo vault and its update history, then builds them again from scratch.
//
// The demo vault lives in the development copy's data folder (Quorum Dev/Demo memory), never in the installed app's.
// Pointing the development copy at it also pauses the meeting-note imports it has connected, so nothing real is written
// into the demo. The settings from before are kept as settings.before-demo.json. Quorum Dev must be closed.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createVersionStore } from '../memoryVersions.js';
import { DEMO_NAME, writeDemoVault } from './demoVault.mjs';

export function demoPaths(home = homedir()) {
  const data = path.join(home, 'Library/Application Support/Quorum Dev');
  return { data, vault: path.join(data, DEMO_NAME), settings: path.join(data, 'settings.json'), versions: path.join(data, 'memory-versions') };
}

// the settings the development copy runs the demo with: the demo vault, no meeting folders of its own, and imports paused
export function demoSettings(s, vault) {
  const sources = Object.fromEntries(Object.entries(s.sources ?? {}).map(([k, v]) => [k, v && typeof v === 'object' ? { ...v, connected: false } : v]));
  return { ...s, brainRoot: vault, vaultPath: vault, brainMade: null, meetingsDir: null, meetingSources: [], meetingHidden: [], sources };
}

// the update history of one vault, as memoryVersions.js files it
const historyDir = (versions, vault) => path.join(versions, createHash('sha1').update(path.resolve(vault)).digest('hex').slice(0, 16));

export function buildDemo({ home = homedir(), now = Date.now(), reset = false, log = console.log } = {}) {
  const p = demoPaths(home);
  if (reset) {
    // only ever the demo vault itself, which the setup file names
    const setup = path.join(p.vault, '.quorum', 'setup.json');
    if (existsSync(p.vault) && !(existsSync(setup) && JSON.parse(readFileSync(setup, 'utf8')).name === DEMO_NAME)) throw new Error(`${p.vault} is not the demo vault, so it was left alone`);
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
