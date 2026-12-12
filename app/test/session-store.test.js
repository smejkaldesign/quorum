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
});
