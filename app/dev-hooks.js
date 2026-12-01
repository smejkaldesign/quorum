// Development-only hooks. main.js imports this module only when app.isPackaged is false, so a release build never
// reads these variables and never runs code taken from the environment.
//   QUORUM_EVAL=<js>                    run a snippet in the panel after load, e.g. to open a view for a screenshot
//   QUORUM_DEMO_BLOCKED=1               show the off-for-this-call top bar without a real call
//   QUORUM_DEMO_END=<transcript.json>   run the real end-of-call path on a sample transcript, no Zoom needed
//   QUORUM_SHOT=a.png:4000,b.png:9000   screenshot only Quorum's own window (never the rest of the screen) after each delay in ms
//   QUORUM_SELFTEST=1                   press Start after load and log transcript DOM counts every 4s
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// The demo vault's calendar (npm run dev:demo): while the development copy runs on the demo vault, the made-up
// meetings of scripts/demoVault.mjs join the calendar for the next `days`. scripts/ is left out of the package, and the
// path is built at run time so the package check (scripts/check-package.mjs) does not look for it in app.asar
const DEMO_MODULE = new URL('./scripts/demoVault.mjs', import.meta.url).href;
// the demo module when `vault` is the demo vault (its setup file names it), else null
async function demoOf(vault) {
  let name;
  try { name = JSON.parse(readFileSync(path.join(vault, '.quorum', 'setup.json'), 'utf8')).name; } catch { return null; }
  const demo = await import(DEMO_MODULE);
  return name === demo.DEMO_NAME ? demo : null;
}
export async function demoCalendar(vault, days = 1, now = Date.now()) {
  const demo = await demoOf(vault);
  if (!demo) return [];
  return demo.demoCalendar(now).filter((e) => new Date(e.end).getTime() > now && new Date(e.start).getTime() < now + days * 86400000);
}
// The demo's prep notes show only with the meeting-prep flag, which the relay keeps off. A development copy that starts
// on the demo vault turns it on through QUORUM_FLAGS (flags.js reads it on every check), unless QUORUM_FLAGS already
// sets meeting-prep either way
export async function demoFlags(vault, env = process.env) {
  if (/(^|,)\s*meeting-prep\s*(=|,|$)/i.test(env.QUORUM_FLAGS ?? '') || !(await demoOf(vault))) return false;
  env.QUORUM_FLAGS = [env.QUORUM_FLAGS, 'meeting-prep'].filter(Boolean).join(',');
  return true;
}

export function install({ win, meeting, toUI, log, endMeeting, sessionsDir, userName }) {
  const env = process.env;
  const afterLoad = (ms, fn) => win.webContents.once('did-finish-load', () => setTimeout(fn, ms));
  if (env.QUORUM_EVAL) afterLoad(2500, () => win.webContents.executeJavaScript(env.QUORUM_EVAL));
  if (env.QUORUM_DEMO_BLOCKED) afterLoad(2000, () => toUI('state', { phase: 'blocked' }));
  if (env.QUORUM_DEMO_END) {
    afterLoad(2000, () => {
      Object.assign(meeting, {
        armed: true, capturing: false, id: `demo-${Date.now()}`, title: `${userName}'s Zoom Meeting`, participants: 3,
        startedAt: new Date(Date.now() - 23 * 60000), dir: path.join(sessionsDir, 'demo'),
        transcript: JSON.parse(readFileSync(env.QUORUM_DEMO_END, 'utf8')),
      });
      mkdirSync(meeting.dir, { recursive: true });
      endMeeting();
    });
  }
  if (env.QUORUM_SHOT) {
    for (const pair of env.QUORUM_SHOT.split(',')) {
      const [file, delay] = pair.split(':');
      setTimeout(() => win.webContents.capturePage().then((img) => writeFileSync(file, img.toPNG())), Number(delay) || 5000);
    }
  }
  if (env.QUORUM_SELFTEST) {
    afterLoad(1500, () => win.webContents.executeJavaScript(`document.querySelector('.start button').click()`));
    setInterval(() => win.webContents.executeJavaScript(`[document.querySelectorAll('.transcript p:not(.empty)').length, document.querySelector('.pill')?.textContent]`).then((r) => log('selftest dom', JSON.stringify(r))), 4000);
  }
}
