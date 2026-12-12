// The files the person chose in the Attach dialog, kept in the main process by resolved path. stage-file copies only
// a file on this list, and each pick is used once, so the page cannot name any other file on the Mac to attach. The
// same file picked twice (two Attach dialogs before the first copy finished) counts twice.
import { realpathSync } from 'node:fs';

const real = (p) => { try { return realpathSync(String(p)); } catch { return null; } };

export function createFilePicks() {
  const picked = new Map();
  return {
    add: (paths) => { for (const p of paths) { const r = real(p); if (r) picked.set(r, (picked.get(r) ?? 0) + 1); } },
    // the resolved path when a pick of it is left, else null
    take: (p) => {
      const r = real(p);
      const n = r ? picked.get(r) ?? 0 : 0;
      if (!n) return null;
      if (n === 1) picked.delete(r); else picked.set(r, n - 1);
      return r;
    },
  };
}
