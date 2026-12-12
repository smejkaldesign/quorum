import { chmodSync, mkdirSync, mkdtempSync, statSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTO_LISTEN_REFUSED, cliSettingRefusal, controlAudit, privateDir, startControl } from '../control.js';

describe('control socket', () => {
  it('gives group and others no access from creation, ends 0600 and restores the umask', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'qctl-'));
    const sock = path.join(dir, 'q.sock');
    const before = process.umask();
    const stop = startControl(sock, async (req) => ({ echo: req.cmd }), () => {});
    expect(statSync(sock).mode & 0o077).toBe(0);
    expect(process.umask()).toBe(before);
    const reply = await new Promise((resolve) => {
      const c = net.connect(sock, () => c.write('{"cmd":"ping"}\n'));
      c.on('data', (d) => { resolve(JSON.parse(String(d))); c.end(); });
    });
    expect(reply).toEqual({ ok: true, result: { echo: 'ping' } });
    expect(statSync(sock).mode & 0o777).toBe(0o600);
    stop();
  });

  it('privateDir creates the data folder as 0700 and tightens an existing one', () => {
    const base = mkdtempSync(path.join(tmpdir(), 'qdata-'));
    const fresh = path.join(base, 'Quorum');
    privateDir(fresh);
    expect(statSync(fresh).mode & 0o777).toBe(0o700);
    const loose = path.join(base, 'Quorum Dev');
    mkdirSync(loose);
    chmodSync(loose, 0o755);
    privateDir(loose);
    expect(statSync(loose).mode & 0o777).toBe(0o700);
  });

  it('lets a caller turn automatic listening off, never on, and leaves other settings alone', () => {
    expect(cliSettingRefusal('autoListen', true)).toBe(AUTO_LISTEN_REFUSED);
    expect(AUTO_LISTEN_REFUSED).toMatch(/in Quorum/);
    expect(cliSettingRefusal('autoListen', false)).toBeNull();
    expect(cliSettingRefusal('model', 'opus')).toBeNull();
    expect(cliSettingRefusal('suggestions', true)).toBeNull();
  });

  it('audits writes by note or known setting, and never writes a value the command does not know', () => {
    const writes = new Set(['start', 'note-new', 'note-append', 'settings-set']);
    const cli = { model: ['opus', 'sonnet', 'haiku'], autoListen: [true, false] };
    expect(controlAudit('ping', {}, writes, cli)).toBeNull();
    expect(controlAudit('memory-catchup', { action: 'status' }, writes, cli)).toBeNull();
    expect(controlAudit('memory-catchup', { action: 'start' }, writes, cli)).toEqual({ action: 'memory-catchup start', target: '' });
    expect(controlAudit('start', {}, writes, cli)).toEqual({ action: 'start', target: '' });
    expect(controlAudit('note-append', { rel: '00-inbox/Plan.md', text: 'private words' }, writes, cli)).toEqual({ action: 'note-append', target: '00-inbox/Plan.md' });
    expect(controlAudit('note-new', { title: 'T', text: 'x' }, writes, cli)).toEqual({ action: 'note-new', target: '00-inbox' });
    expect(controlAudit('settings-set', { key: 'autoListen', value: 'off' }, writes, cli)).toEqual({ action: 'settings-set', target: 'autoListen=false' });
    expect(controlAudit('settings-set', { key: 'model', value: 'sk-pasted-secret-123' }, writes, cli)).toEqual({ action: 'settings-set', target: 'model' });
    expect(controlAudit('settings-set', { key: 'apiKey', value: 'sk-pasted-secret-123' }, writes, cli)).toEqual({ action: 'settings-set', target: 'unknown setting' });
    expect(controlAudit('settings-set', { key: '__proto__', value: 'x' }, writes, cli)).toEqual({ action: 'settings-set', target: 'unknown setting' });
  });
});
