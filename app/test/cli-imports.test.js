// The quorum command and the MCP servers run from Resources/cli, outside app.asar. after-pack.cjs copies only
// cli/*.mjs there, so a CLI file may import node: built-ins and .mjs files in its own folder, and nothing else.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cli');
const specifiers = (src) => [...src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm)].map((m) => m[1]);

describe('CLI imports', () => {
  const files = readdirSync(cli).filter((f) => f.endsWith('.mjs'));

  it('finds the CLI files', () => {
    expect(files).toContain('quorum.mjs');
  });

  it.each(files)('%s imports only node: built-ins and .mjs files in cli/', (f) => {
    const bad = specifiers(readFileSync(path.join(cli, f), 'utf8')).filter((s) => {
      if (s.startsWith('node:')) return false;
      if (!/^\.\/[^/]+\.mjs$/.test(s)) return true;
      return !existsSync(path.join(cli, s));
    });
    expect(bad).toEqual([]);
  });
});
