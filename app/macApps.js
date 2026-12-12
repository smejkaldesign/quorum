// What the Sources and Connectors sheets show about the Mac's meeting apps: each app's icon as a PNG data URL and its
// version. Both shell out (sips, defaults), so both run asynchronously and keep their answers: an icon converted once
// stays as a PNG in iconDir and converts again only when the app's icon file is newer (an update), and a version is
// read again only when the app's Info.plist changed. exec: node's execFile, or a stand-in for tests
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export function createMacApps({ iconDir, exec = execFile }) {
  const run = (bin, args) => new Promise((resolve, reject) => exec(bin, args, { encoding: 'utf8' }, (err, out) => (err ? reject(err) : resolve(String(out ?? '')))));
  const icon = async (key, appPath) => {
    try {
      const plist = readFileSync(path.join(appPath, 'Contents/Info.plist'), 'utf8');
      const name = (plist.match(/<key>CFBundleIconFile<\/key>\s*<string>([^<]+)<\/string>/) ?? [])[1] ?? 'icon';
      const icns = path.join(appPath, 'Contents/Resources', name.endsWith('.icns') ? name : `${name}.icns`);
      const out = path.join(iconDir, `app-${key}.png`);
      let fresh = false;
      try { fresh = statSync(out).mtimeMs >= statSync(icns).mtimeMs; } catch { /* not converted yet */ }
      if (!fresh) {
        mkdirSync(iconDir, { recursive: true });
        await run('/usr/bin/sips', ['-s', 'format', 'png', '-Z', '64', icns, '--out', out]);
      }
      return `data:image/png;base64,${readFileSync(out).toString('base64')}`;
    } catch { return null; }
  };
  // apps: { key: '/Applications/X.app' }. One load runs at a time and its answer is kept for the session, as before
  let icons = null;
  const versions = new Map();
  return {
    icons: (apps) => (icons ??= Promise.all(Object.entries(apps).map(async ([k, appPath]) => [k, await icon(k, appPath)])).then(Object.fromEntries)),
    version: async (appPath) => {
      let at = 0;
      try { at = statSync(path.join(appPath, 'Contents/Info.plist')).mtimeMs; } catch { return null; }
      const hit = versions.get(appPath);
      if (hit?.at === at) return hit.version;
      let version = null;
      try { version = (await run('/usr/bin/defaults', ['read', `${appPath}/Contents/Info`, 'CFBundleShortVersionString'])).trim() || null; } catch { /* no version */ }
      versions.set(appPath, { at, version });
      return version;
    },
  };
}
