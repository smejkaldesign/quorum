// npm run dev:watch (and dev:watch:cloud): the development copy with a live renderer and main process. Vite rebuilds
// dist/ on every save and the app, started with QUORUM_RELOAD_ON_BUILD=1, reloads its windows when the build lands
// (main.js). The page is still dist/index.html, so the IPC origin check (APP_PAGE in main.js) is unchanged. A saved edit
// to the main process, preload or anything else the app loads outside src/ and ee/src/ restarts the app. Quitting the
// app ends the watch. QUORUM_EDITION and QUORUM_USE_PRODUCTION pass through.
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vite = spawn(path.join(app, 'node_modules/.bin/vite'), ['build', '--watch'], { cwd: app, env: process.env, stdio: ['ignore', 'pipe', 'inherit'] });
let electron = null;
let restarting = false;
const stop = (code = 0) => { try { vite.kill('SIGTERM'); } catch {} try { electron?.kill('SIGTERM'); } catch {} setTimeout(() => process.exit(code), 500).unref(); };

const start = () => {
  electron = spawn(process.execPath, [path.join(app, 'dev-app.cjs')], { cwd: app, env: { ...process.env, QUORUM_RELOAD_ON_BUILD: '1' }, stdio: 'inherit' });
  // an exit the watcher asked for starts the app again; any other exit (Quit, a crash) ends the watch
  electron.on('exit', (code) => { if (restarting) { restarting = false; start(); } else stop(code ?? 0); });
};

vite.stdout.on('data', (chunk) => {
  const text = String(chunk);
  process.stdout.write(text);
  // the app starts after the first build, so it never opens an empty or half-written dist/
  if (!electron && /built in/.test(text)) start();
});
vite.on('exit', (code) => { if (!electron) process.exit(code ?? 1); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(0));

// the renderer (src/, ee/src/) reloads through the build above; tests, evals, lint rules and build output never run inside
// the app, so edits there leave it alone
const skip = /^(node_modules|dist|\.dev|src|ee\/src|test|eval|lint|site-preview|scripts|build|release|out|coverage)(\/|$)/;
let timer = null;
watch(app, { recursive: true }, (_event, file) => {
  if (!file || !electron || restarting) return;
  const rel = file.split(path.sep).join('/');
  if (skip.test(rel) || !/\.(c|m)?js$|\.json$/.test(rel) || /\.d\.ts$/.test(rel)) return;
  // one restart for a burst of saves (an editor writing several files, a git checkout)
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log(`\n${rel} changed: restarting the app`);
    restarting = true;
    electron.kill('SIGTERM');
  }, 400);
});
