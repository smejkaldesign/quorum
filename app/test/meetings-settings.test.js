import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createJobs } from '../sources/jobs.js';
import { movedFolder, withMark } from '../keeper.js';
import { FACTS_NAME } from '../cli/learned.mjs';

describe('source job cancel', () => {
  it('ends a running job as cancelled, stops its progress, and ignores its late result', async () => {
    const seen = [];
    const jobs = createJobs({ emit: (j) => seen.push(j.status) });
    let release;
    let aborted = false;
    const p = jobs.run('zoom', 'Importing', async (progress, signal) => {
      signal.addEventListener('abort', () => { aborted = true; });
      await new Promise((r) => { release = r; });
      progress({ done: 1 });
      return { imported: 1 };
    });
    await Promise.resolve();
    expect(jobs.cancel('zoom')).toBe(true);
    expect(aborted).toBe(true);
    release();
    await p.catch(() => {});
    expect(jobs.snapshot('zoom').status).toBe('cancelled');
    expect(seen.at(-1)).toBe('cancelled');
    expect(jobs.cancel('zoom')).toBe(false);
  });
});

describe('quorum folder', () => {
  it('finds a folder renamed outside Quorum by its marked facts file', () => {
    const vault = mkdtempSync(path.join(tmpdir(), 'qf-'));
    mkdirSync(path.join(vault, 'Notes'));
    writeFileSync(path.join(vault, 'Notes', FACTS_NAME), '# not ours\n');
    expect(movedFolder(vault)).toBeNull();
    mkdirSync(path.join(vault, 'My Quorum'));
    writeFileSync(path.join(vault, 'My Quorum', FACTS_NAME), withMark('# Learned facts\n'));
    expect(movedFolder(vault)).toBe('My Quorum');
  });
});
