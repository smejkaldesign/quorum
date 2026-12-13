// ee/sessionStore.js: the Cloud session lives encrypted in the secret store, auth.json from earlier builds moves in
// once and is deleted, and the storage adapter answers from memory once loaded.
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSecrets } from '../secrets.js';
import { createSessionStore } from '../ee/sessionStore.js';

const KEY = 'sb-127-auth-token';
const SESSION = JSON.stringify({ access_token: 'access-abc', refresh_token: 'refresh-xyz', user: { id: 'u-1', email: 'person@example.com' } });
const fakeSafe = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from(`enc:${Buffer.from(s).toString('hex')}`),
  decryptString: (b) => Buffer.from(b.toString().slice(4), 'hex').toString(),
});
const noKeychain = async () => null;
function setup({ available = true, legacy } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'quorum-session-'));
  const file = path.join(dir, 'auth.json');
  const secretsFile = path.join(dir, 'secrets.json');
  if (legacy !== undefined) writeFileSync(file, legacy, { mode: 0o600 });
  const secrets = createSecrets({ file: secretsFile, safeStorage: fakeSafe(available), security: noKeychain, log: () => {} });
  const open = () => createSessionStore({ secrets, service: 'quorum-auth', file });
  return { dir, file, secretsFile, secrets, open };
}

describe('session store', () => {
  it('moves an existing auth.json into the encrypted store and deletes the file', async () => {
    const t = setup({ legacy: JSON.stringify({ [KEY]: SESSION }) });
    const s = t.open();
    expect(await s.storage.getItem(KEY)).toBe(SESSION);
    expect(existsSync(t.file)).toBe(false);
    expect(readFileSync(t.secretsFile, 'utf8')).not.toContain('refresh-xyz');
    expect(await t.secrets.get('quorum-auth')).toBe(JSON.stringify({ [KEY]: SESSION }));
  });

  it('keeps the person signed in on the next launch after the move', async () => {
    const t = setup({ legacy: JSON.stringify({ [KEY]: SESSION }) });
    await t.open().ready;
    const again = t.open();
    await again.ready;
    expect(again.storage.getItem(KEY)).toBe(SESSION);
  });

  it('answers at once from memory after loading and writes through to the store', async () => {
    const t = setup();
    const s = t.open();
    await s.ready;
    expect(s.storage.getItem(KEY)).toBeNull();
    s.storage.setItem(KEY, SESSION);
    expect(s.storage.getItem(KEY)).toBe(SESSION);
    await s.flush();
    expect(await t.secrets.get('quorum-auth')).toBe(JSON.stringify({ [KEY]: SESSION }));
    expect(existsSync(t.file)).toBe(false);
    s.storage.removeItem(KEY);
    await s.flush();
    expect(await t.secrets.get('quorum-auth')).toBeNull();
  });

  it('makes a read before the load finishes wait for the stored session', async () => {
    const t = setup();
    await t.secrets.set('quorum-auth', JSON.stringify({ [KEY]: SESSION }));
    const s = t.open();
    expect(await s.storage.getItem(KEY)).toBe(SESSION);
  });

  it('keeps the session in a 0600 file when the store cannot encrypt', async () => {
    const t = setup({ available: false, legacy: JSON.stringify({ [KEY]: SESSION }) });
    const s = t.open();
    expect(await s.storage.getItem(KEY)).toBe(SESSION);
    expect(existsSync(t.file)).toBe(true);
    s.storage.setItem('other', 'v');
    await s.flush();
    expect(JSON.parse(readFileSync(t.file, 'utf8'))).toEqual({ [KEY]: SESSION, other: 'v' });
    expect(statSync(t.file).mode & 0o777).toBe(0o600);
  });

  it('prefers the store and removes a stale auth.json left beside it', async () => {
    const t = setup({ legacy: JSON.stringify({ [KEY]: 'old' }) });
    await t.secrets.set('quorum-auth', JSON.stringify({ [KEY]: SESSION }));
    const s = t.open();
    expect(await s.storage.getItem(KEY)).toBe(SESSION);
    expect(existsSync(t.file)).toBe(false);
  });

  it('ignores an auth.json that is not a JSON object', async () => {
    const t = setup({ legacy: 'not json' });
    const s = t.open();
    expect(await s.storage.getItem(KEY)).toBeNull();
  });

  it('keeps a session saved to the file after a failed encrypted write, and the next launch reads it', async () => {
    const t = setup();
    const old = JSON.stringify({ refresh_token: 'old', expires_at: 100 });
    const fresh = JSON.stringify({ refresh_token: 'new', expires_at: 200 });
    await t.secrets.set('quorum-auth', JSON.stringify({ [KEY]: old }));
    // the store reads, then refuses every write (a full disk, or encryption gone)
    const failing = { get: t.secrets.get, set: async () => false, remove: t.secrets.remove };
    const s = createSessionStore({ secrets: failing, service: 'quorum-auth', file: t.file });
    expect(await s.storage.getItem(KEY)).toBe(old);
    s.storage.setItem(KEY, fresh);
    await s.flush();
    expect(JSON.parse(readFileSync(t.file, 'utf8'))).toEqual({ [KEY]: fresh });
    expect(await t.secrets.get('quorum-auth')).toBeNull();
    const next = t.open();
    expect(await next.storage.getItem(KEY)).toBe(fresh);
    expect(existsSync(t.file)).toBe(false);
  });

  it('prefers a newer auth.json over an older store copy left beside it', async () => {
    const older = JSON.stringify({ refresh_token: 'old', expires_at: 100 });
    const newer = JSON.stringify({ refresh_token: 'new', expires_at: 200 });
    const t = setup({ legacy: JSON.stringify({ [KEY]: newer }) });
    await t.secrets.set('quorum-auth', JSON.stringify({ [KEY]: older }));
    const s = t.open();
    expect(await s.storage.getItem(KEY)).toBe(newer);
    expect(await t.secrets.get('quorum-auth')).toBe(JSON.stringify({ [KEY]: newer }));
    expect(existsSync(t.file)).toBe(false);
  });
});
