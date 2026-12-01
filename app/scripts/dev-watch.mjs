// npm run dev:watch (and dev:watch:cloud): the development copy with a live renderer. Vite rebuilds dist/ on every save
// and the app, started with QUORUM_RELOAD_ON_BUILD=1, reloads its windows when the build lands (main.js). The page is
// still dist/index.html, so the IPC origin check (APP_PAGE in main.js) is unchanged. Edits to the main process, preload
// or anything outside src/ and ee/src/ still need a restart. QUORUM_EDITION and QUORUM_USE_PRODUCTION pass through.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vite = spawn(path.join(app, 'node_modules/.bin/vite'), ['build', '--watch'], { cwd: app, env: process.env, stdio: ['ignore', 'pipe', 'inherit'] });
let electron = null;
const stop = (code = 0) => { try { vite.kill('SIGTERM'); } catch {} try { electron?.kill('SIGTERM'); } catch {} setTimeout(() => process.exit(code), 500).unref(); };

vite.stdout.on('data', (chunk) => {
  const text = String(chunk);
  process.stdout.write(text);
  // the app starts after the first build, so it never opens an empty or half-written dist/
  if (!electron && /built in/.test(text)) {
    electron = spawn(process.execPath, [path.join(app, 'dev-app.cjs')], { cwd: app, env: { ...process.env, QUORUM_RELOAD_ON_BUILD: '1' }, stdio: 'inherit' });
    electron.on('exit', (code) => stop(code ?? 0));
  }
});
vite.on('exit', (code) => { if (!electron) process.exit(code ?? 1); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(0));
