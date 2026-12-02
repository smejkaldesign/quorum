// The development copy keeps out of the installed app's folders. Whatever the installed Quorum has connected (its
// memory folder, notes folder and meetings folder, from its own settings.json) the development copy neither opens nor
// writes, so tests run on demo data (npm run dev:demo) and never touch real notes. QUORUM_DEV_REAL_VAULT=1 lifts it for
// the rare check that needs a real folder.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

// a path as the file system sees it: symlinks resolved (a symlinked home folder, /tmp on macOS), repeated and trailing
// slashes dropped. A path that does not exist yet resolves through its nearest existing parent
export function realPath(p) {
  if (!p) return '';
  const abs = path.resolve(String(p));
  const rest = [];
  for (let d = abs; ; d = path.dirname(d)) {
    try { return path.join(realpathSync(d), ...rest.reverse()); } catch {}
    if (path.dirname(d) === d) return abs;
    rest.push(path.basename(d));
  }
}

export const installedSettingsFile = (home = homedir()) => path.join(home, 'Library/Application Support/Quorum/settings.json');

// the folders the installed app uses; none when it was never set up
export function installedFolders({ home = homedir() } = {}) {
  let s;
  try { s = JSON.parse(readFileSync(installedSettingsFile(home), 'utf8')); } catch { return []; }
  return [s?.brainRoot, s?.vaultPath, s?.meetingsDir, ...(Array.isArray(s?.meetingSources) ? s.meetingSources : [])].filter((p) => typeof p === 'string' && p);
}

// one folder inside the other, or the same folder
export function overlaps(a, b) {
  const x = realPath(a), y = realPath(b);
  return x === y || x.startsWith(y + path.sep) || y.startsWith(x + path.sep);
}

// the installed app's folder that rules out this one, or null. Only the development copy is ever limited
export function devBlocked(folder, { development, env = process.env, home = homedir() } = {}) {
  if (!development || !folder || env.QUORUM_DEV_REAL_VAULT === '1') return null;
  return installedFolders({ home }).find((t) => overlaps(folder, t)) ?? null;
}

// devBlocked for a caller that asks often (the app asks on every read of its memory folder): each folder's answer is
// kept until the installed app's settings.json changes, so a check costs one stat instead of a read and a walk up
// every folder in it
export function devGuard({ development, env = process.env, home = homedir() } = {}) {
  const file = installedSettingsFile(home);
  const known = new Map();
  let stamp = null;
  return (folder) => {
    if (!development || !folder || env.QUORUM_DEV_REAL_VAULT === '1') return null;
    const st = statSync(file, { throwIfNoEntry: false });
    const now = st ? `${st.mtimeMs}:${st.size}` : '';
    if (now !== stamp) { known.clear(); stamp = now; }
    if (!known.has(folder)) known.set(folder, devBlocked(folder, { development, env, home }));
    return known.get(folder);
  };
}

export const devBlockedText = (taken) => `The installed Quorum uses ${taken}, so the development copy leaves it alone. Use the demo vault (npm run dev:demo) or another folder.`;
