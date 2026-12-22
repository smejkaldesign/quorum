// Fails when the app's full dependency tree has a high or critical advisory, except the build-tool packages listed
// below. The app ships packages from devDependencies (electron, react, tiptap), so a production-only audit would miss
// them. The accepted packages run only on the build machine inside electron-builder 26 and have no fixed release on
// that line; each is entry V1 in docs/security/vulnerability-management.md. Remove a name once its fix is installed.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// audits app/ wherever the script is started from
const APP = fileURLToPath(new URL('..', import.meta.url));

const ACCEPTED = new Set(['tar', 'glob', 'minimatch', 'rimraf', 'temp', '@electron/asar', '@electron/universal',
  'app-builder-lib', 'dmg-builder', 'electron-builder', 'electron-builder-squirrel-windows', 'electron-winstaller',
  'plist', '@electron/osx-sign']);
const BLOCKING = new Set(['high', 'critical']);

let out;
try {
  out = execFileSync('npm', ['audit', '--json'], { cwd: APP, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
} catch (err) {
  // npm audit exits non-zero when it finds anything; the report is still on stdout
  out = err.stdout;
  if (!out) throw err;
}
const report = JSON.parse(out);
if (report.error) throw new Error(`npm audit failed: ${report.error.summary ?? JSON.stringify(report.error)}`);
const found = Object.values(report.vulnerabilities ?? {}).filter((v) => BLOCKING.has(v.severity));
const blocking = found.filter((v) => !ACCEPTED.has(v.name));
for (const v of found) console.log(`${ACCEPTED.has(v.name) ? 'accepted' : 'BLOCKING'} ${v.severity} ${v.name} ${v.range}`);
if (blocking.length) {
  console.error(`${blocking.length} high or critical advisories outside the accepted build tools`);
  process.exit(1);
}
console.log('no blocking advisories');
