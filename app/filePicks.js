// The files the person chose in the Attach dialog, kept in the main process by resolved path. stage-file copies only
// a file on this list, and each pick is used once, so the page cannot name any other file on the Mac to attach.
import { realpathSync } from 'node:fs';

const real = (p) => { try { return realpathSync(String(p)); } catch { return null; } };

export function createFilePicks() {
  const picked = new Set();
  return {
    add: (paths) => { for (const p of paths) { const r = real(p); if (r) picked.add(r); } },
    // the resolved path when it was picked and not used yet, else null
    take: (p) => { const r = real(p); return r && picked.delete(r) ? r : null; },
  };
}
