// The Cloud account session (it holds the long-lived refresh token) as one encrypted entry in the secret store
// (secrets.js). supabase-js reads and writes through `storage`: reads come from an in-memory copy, writes update that
// copy and go to the store in the background, one after another. Earlier builds kept the session in a plain auth.json
// next to settings.json; load() copies that file into the store and deletes it, so a signed-in person stays signed in.
// When the store cannot encrypt (no safeStorage, as in a plain Node script), the session stays in that file.
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// the latest expires_at of any session in a storage copy, so two copies can be told apart by which is newer
const expiry = (data) => Math.max(0, ...Object.values(data ?? {}).map((v) => { try { const s = typeof v === 'string' ? JSON.parse(v) : v; return Number(s?.expires_at) || 0; } catch { return 0; } }));
const parse = (text) => { try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };

export function createSessionStore({ secrets, service, file, log = () => {} }) {
  let cache = {};
  let fileMode = false;
  let loaded = false;
  let pending = Promise.resolve();

  const readFile = () => { try { return parse(readFileSync(file, 'utf8')); } catch { return null; } };
  const writeFile = (data) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data), { mode: 0o600 }); try { chmodSync(file, 0o600); } catch {} };
  const removeFile = () => { try { rmSync(file, { force: true }); } catch {} };

  async function persist() {
    const data = { ...cache };
    if (!fileMode) {
      const ok = Object.keys(data).length ? await secrets.set(service, JSON.stringify(data)) : (await secrets.remove(service), true);
      if (ok) return;
      // the store refused the write (encryption went away, or the disk is full); keep the session on disk rather than
      // lose it, and drop the older copy in the store so the next launch cannot read its spent refresh token
      log('account', 'the session could not be encrypted; keeping it in the data folder');
      fileMode = true;
      if (Object.keys(data).length) writeFile(data); else removeFile();
      await secrets.remove(service);
      return;
    }
    if (Object.keys(data).length) writeFile(data); else removeFile();
  }

  async function doLoad() {
    const stored = await secrets.get(service);
    const fromStore = typeof stored === 'string' ? parse(stored) : null;
    const legacy = readFile();
    if (fromStore && !(legacy && expiry(legacy) > expiry(fromStore))) {
      cache = fromStore;
      if (legacy) removeFile();
    } else if (legacy) {
      // no store copy, or the file is newer (an earlier launch could not encrypt): the file wins and moves in
      cache = legacy;
      if (await secrets.set(service, JSON.stringify(legacy))) { removeFile(); log('account', 'moved the session into the encrypted store'); }
      else fileMode = true;
    }
    loaded = true;
  }
  const ready = doLoad().catch((err) => { log('account', `could not read the session: ${err?.message ?? err}`); loaded = true; });

  const write = () => { pending = pending.then(persist).catch((err) => log('account', `could not save the session: ${err?.message ?? err}`)); };
  const set = (k, v) => { cache = { ...cache, [k]: v }; write(); };
  const remove = (k) => { if (!(k in cache)) return; const next = { ...cache }; delete next[k]; cache = next; write(); };

  // Once loaded every call answers at once from memory. supabase-js awaits each storage call, so a call made before
  // the load finishes waits for it instead of reading an empty session.
  return {
    ready,
    // resolves once every write so far has reached the store
    flush: () => ready.then(() => pending),
    snapshot: () => ({ ...cache }),
    storage: {
      getItem: (k) => (loaded ? cache[k] ?? null : ready.then(() => cache[k] ?? null)),
      setItem: (k, v) => (loaded ? set(k, v) : ready.then(() => set(k, v))),
      removeItem: (k) => (loaded ? remove(k) : ready.then(() => remove(k))),
    },
  };
}
