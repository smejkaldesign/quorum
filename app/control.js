// how the quorum command reaches the running app: a Unix socket in Quorum's own folder that only this user can open, no network port
import net from 'node:net';
import { chmodSync, mkdirSync, rmSync } from 'node:fs';

// the data folder holds secrets, settings, sessions and the control socket, so it stays 0700 for this user only
export function privateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}

// Any program running as this user can reach the socket, an AI tool with a shell included. Such a caller may turn
// automatic listening off but never on: that choice records later calls, so the person makes it in the app
export const AUTO_LISTEN_REFUSED = 'Turn on Listen automatically in Quorum, under Settings > Listening. The quorum command can only turn it off.';
export function cliSettingRefusal(key, value) {
  return key === 'autoListen' && value === true ? AUTO_LISTEN_REFUSED : null;
}

// The audit entry for a control-socket request, or null when it changes nothing. The target names the note, or the
// setting and its value when both are ones the quorum command may set; anything else a caller typed (an unknown key,
// a value that could be a pasted secret) is never written.
export function controlAudit(cmd, args = {}, writes = new Set(), cliSettings = {}) {
  if (cmd === 'memory-catchup') return ['start', 'cancel'].includes(args.action) ? { action: `memory-catchup ${args.action}`, target: '' } : null;
  if (!writes.has(cmd)) return null;
  if (cmd === 'settings-set') {
    const key = String(args.key ?? '');
    if (!Object.hasOwn(cliSettings, key)) return { action: cmd, target: 'unknown setting' };
    const value = args.value === 'true' || args.value === 'on' ? true : args.value === 'false' || args.value === 'off' ? false : args.value;
    return { action: cmd, target: cliSettings[key].includes(value) ? `${key}=${value}` : key };
  }
  if (cmd === 'note-new') return { action: cmd, target: String(args.folder || '00-inbox') };
  if (cmd.startsWith('note-')) return { action: cmd, target: String(args.rel ?? '') };
  return { action: cmd, target: '' };
}

export function startControl(sockPath, handle, log) {
  rmSync(sockPath, { force: true });
  const server = net.createServer((conn) => {
    let buf = '';
    conn.setEncoding('utf8');
    conn.on('data', (d) => {
      buf += d;
      if (buf.length > 1 << 20) { conn.destroy(); return; }
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let req;
        try { req = JSON.parse(line); } catch { conn.write(`${JSON.stringify({ error: 'bad request' })}\n`); continue; }
        Promise.resolve()
          .then(() => handle(req))
          .then((result) => conn.write(`${JSON.stringify({ ok: true, result: result ?? null })}\n`))
          .catch((e) => conn.write(`${JSON.stringify({ error: String(e?.message ?? e) })}\n`));
      }
    });
    conn.on('error', () => {});
  });
  server.on('error', (e) => log('control socket', e.message));
  // the umask keeps group and others out of the socket from the moment it exists; listen creates it synchronously
  const umask = process.umask(0o077);
  try { server.listen(sockPath, () => chmodSync(sockPath, 0o600)); } finally { process.umask(umask); }
  return () => { server.close(); rmSync(sockPath, { force: true }); };
}
