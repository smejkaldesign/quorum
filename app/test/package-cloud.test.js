// scripts/package-cloud.mjs refuses an update feed that is not https before it builds anything. PATH is emptied so a
// regression could not start electron-builder from the test.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../scripts/package-cloud.mjs', import.meta.url));
const run = (updates) => spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { PATH: '', QUORUM_SUPABASE_URL: 'https://project.example.com', QUORUM_SUPABASE_ANON_KEY: 'anon', QUORUM_CLOUD_UPDATES_URL: updates } });

describe('package-cloud update feed', () => {
  it('refuses an http, file or bare feed address', () => {
    for (const updates of ['http://updates.example.com/quorum', 'file:///tmp/feed', 'updates.example.com']) {
      const r = run(updates);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/must be an https:\/\/ address/);
    }
  });
});
