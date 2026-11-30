// One time, before the development copy moves to the demo vault: carries what it learned about the real vault over to
// the installed Quorum, so nothing is lost when the installed app takes the real vault back.
//
//   node scripts/move-dev-memory.mjs              lists what would move, and changes nothing
//   node scripts/move-dev-memory.mjs --apply      copies it
//   ... --apply --meetings                        also moves the meeting notes the development copy recorded
//                                                 (<meetings>/quorum-dev) into the installed app's folder (<meetings>/quorum)
//
// What moves: the update history of that vault, Memory health findings and decisions, fix runs and their undo files,
// drafts, the memory check's state, notifications and read marks, meeting prep, the downloaded local models, and the
// memory and guardrail settings. What stays: sign-ins, connected accounts and their tokens (each app keeps its own
// Keychain key, so they are connected again in the installed app), caches and the search index, which the installed
// app builds again. A file or folder the installed app already has is kept beside the new one as <name>.before-dev-move.
// It runs once: a finished run leaves dev-move-done.json in the installed app's folder, and every target is checked
// before the first write. Both apps must be closed.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';

export const FILES = [
  'finding-decisions', 'fix-journal', 'fix-undo', 'fix-runs.json', 'fix-recheck.json', 'links-left.json',
  'memory-findings.json', 'memory-drafts.json', 'memory-contradictions.json', 'memory-gate.json', 'memory-gate-log.jsonl',
  'memory-hygiene.json', 'memory-setup.json', 'memory-catchup-last.json', 'memory-saves-waiting.json',
  'note-activity.json', 'note-seen.json', 'notifications-state.json', 'meeting-briefs.json', 'models',
];
export const DONE_FILE = 'dev-move-done.json';
export const SETTINGS_KEYS = ['guardrails', 'memory', 'memoryDrafts', 'memoryIgnore', 'memoryIgnoreDismissed', 'memoryCatchupParallel', 'confidentialFolders', 'keeper', 'profile'];

const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const historyKey = (vault) => createHash('sha1').update(path.resolve(vault)).digest('hex').slice(0, 16);

// what would move from the development copy's data folder to the installed app's, as a list of steps
export function planMove({ home = homedir(), meetings = false } = {}) {
  const support = path.join(home, 'Library/Application Support');
  const dev = path.join(support, 'Quorum Dev'), prod = path.join(support, 'Quorum');
  // the development copy's real vault: from before the demo, when the demo already took its place
  const devSettings = readJson(path.join(dev, 'settings.before-demo.json')) ?? readJson(path.join(dev, 'settings.json')) ?? {};
  const prodSettings = readJson(path.join(prod, 'settings.json')) ?? {};
  const done = readJson(path.join(prod, DONE_FILE));
  if (done) throw new Error(`This already ran on ${done.at}. The installed app's earlier files are the ones named .before-dev-move`);
  const vault = devSettings.vaultPath ?? devSettings.brainRoot ?? null;
  if (!vault) throw new Error('The development copy has no real vault saved, so there is nothing to carry over');
  const theirs = prodSettings.vaultPath ?? prodSettings.brainRoot ?? null;
  if (theirs && path.resolve(theirs) !== path.resolve(vault)) throw new Error(`The installed Quorum uses ${theirs} and the development copy used ${vault}; their histories do not match, so nothing moves`);
  const steps = [];
  const copy = (rel) => { const from = path.join(dev, rel); if (existsSync(from)) steps.push({ kind: 'copy', from, to: path.join(prod, rel), keeps: existsSync(path.join(prod, rel)) }); };
  for (const rel of FILES) copy(rel);
  copy(path.join('memory-versions', historyKey(vault)));
  const keys = SETTINGS_KEYS.filter((k) => devSettings[k] !== undefined);
  steps.push({ kind: 'settings', file: path.join(prod, 'settings.json'), keys, values: Object.fromEntries(keys.map((k) => [k, devSettings[k]])), vault: theirs ? null : { brainRoot: devSettings.brainRoot ?? vault, vaultPath: vault } });
  if (meetings) {
    const root = devSettings.meetingsDir ?? readdirSync(vault).map((n) => path.join(vault, n)).find((p) => /meetings?$/i.test(path.basename(p).replace(/^\d+[-_ ]*/, '')));
    const from = root && path.join(root, 'quorum-dev');
    if (from && existsSync(from)) for (const n of readdirSync(from).filter((x) => x.endsWith('.md'))) steps.push({ kind: 'note', from: path.join(from, n), to: path.join(root, 'quorum', n), keeps: existsSync(path.join(root, 'quorum', n)) });
  }
  // a backup from an earlier, unfinished run is never written over
  const taken = steps.map((s) => (s.kind === 'copy' ? s.to : s.kind === 'settings' ? s.file : null)).find((t) => t && existsSync(`${t}.before-dev-move`));
  if (taken) throw new Error(`${taken}.before-dev-move is there from an earlier run. Move it away first, so nothing of the installed app's is lost`);
  return { dev, prod, vault, steps };
}

export function applyMove(p) {
  for (const s of p.steps) {
    if (s.kind === 'copy') {
      if (existsSync(s.to)) renameSync(s.to, `${s.to}.before-dev-move`);
      mkdirSync(path.dirname(s.to), { recursive: true });
      cpSync(s.from, s.to, { recursive: true });
    } else if (s.kind === 'settings') {
      const cur = readJson(s.file) ?? {};
      if (existsSync(s.file)) renameSync(s.file, `${s.file}.before-dev-move`);
      mkdirSync(path.dirname(s.file), { recursive: true });
      writeFileSync(s.file, JSON.stringify({ ...cur, ...s.values, ...(s.vault ?? {}) }, null, 2));
    } else if (s.kind === 'note' && !s.keeps) {
      // a note the installed app already has under that name stays where it is, in quorum-dev
      mkdirSync(path.dirname(s.to), { recursive: true });
      renameSync(s.from, s.to);
    }
  }
  writeFileSync(path.join(p.prod, DONE_FILE), JSON.stringify({ at: new Date().toISOString(), from: p.dev, vault: p.vault, steps: p.steps.length }, null, 2));
}

const running = (pattern) => { try { return execFileSync('pgrep', ['-f', pattern], { encoding: 'utf8' }).trim().length > 0; } catch { return false; } };

if (import.meta.url === `file://${process.argv[1]}`) {
  if (running('Quorum.app/Contents/MacOS/Quorum') || running('Quorum Dev.app/Contents/MacOS/Electron')) { console.error('Quit Quorum and Quorum Dev first, then run this again.'); process.exit(1); }
  let p;
  try { p = planMove({ meetings: process.argv.includes('--meetings') }); } catch (e) { console.error(e.message); process.exit(1); }
  const home = (x) => x.replace(homedir(), '~');
  console.log(`Vault: ${home(p.vault)}`);
  for (const s of p.steps) {
    if (s.kind === 'copy') console.log(`copy  ${path.relative(p.dev, s.from)}${s.keeps ? ' (the installed app has one; kept as .before-dev-move)' : ''}`);
    if (s.kind === 'settings') console.log(`settings  ${s.keys.join(', ') || 'none'}${s.vault ? `; connects ${home(s.vault.vaultPath)}` : ''}`);
    if (s.kind === 'note') console.log(`note  ${path.basename(s.from)}${s.keeps ? ' (already in quorum/, left in quorum-dev)' : ''}`);
  }
  if (!process.argv.includes('--apply')) { console.log('\nNothing changed. Run again with --apply to carry this over.'); process.exit(0); }
  applyMove(p);
  console.log('\nDone. Open the installed Quorum; it builds its search index again on the first start.');
}
