// vault.js insideAny: the scope check behind Show in Finder (main.js openNote). A path counts only when it is one of
// the roots or inside one; a sibling folder with the same prefix or a .. path out of a root does not.
import { describe, expect, it } from 'vitest';
import { insideAny } from '../vault.js';

describe('insideAny', () => {
  const roots = ['/tmp/q/vault', '/tmp/q/meetings', '/tmp/q/index.md', null];
  it('accepts a root, a file inside one at any depth and any extension, and a root that is a file', () => {
    expect(insideAny('/tmp/q/vault', roots)).toBe(true);
    expect(insideAny('/tmp/q/vault/a/b/report.pdf', roots)).toBe(true);
    expect(insideAny('/tmp/q/meetings/2026-12-01 Sync.md', roots)).toBe(true);
    expect(insideAny('/tmp/q/index.md', roots)).toBe(true);
  });
  it('refuses paths outside every root', () => {
    for (const p of ['/tmp/q/vault-other/x.md', '/tmp/q/vault/../secrets.txt', '/etc/hosts', '/tmp/q/index.md.bak', '']) expect(insideAny(p, roots)).toBe(false);
  });
});
