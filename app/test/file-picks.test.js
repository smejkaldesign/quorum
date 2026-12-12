// filePicks.js: stage-file copies only a file the person picked in the Attach dialog, once, matched by resolved path.
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFilePicks } from '../filePicks.js';

const dir = () => mkdtempSync(path.join(tmpdir(), 'quorum-picks-'));

describe('file picks', () => {
  it('lets a picked file through once and refuses any file that was not picked', () => {
    const d = dir();
    const report = path.join(d, 'report.pdf'), other = path.join(d, 'id_ed25519');
    writeFileSync(report, 'pdf');
    writeFileSync(other, 'key');
    const picks = createFilePicks();
    picks.add([report]);
    expect(picks.take(other)).toBeNull();
    expect(picks.take(report)).not.toBeNull();
    expect(picks.take(report)).toBeNull();
  });

  it('matches by resolved path, so a symlink or a .. path to a picked file counts and one to another file does not', () => {
    const d = dir();
    const report = path.join(d, 'report.pdf'), other = path.join(d, 'secret.txt');
    writeFileSync(report, 'pdf');
    writeFileSync(other, 'x');
    const link = path.join(d, 'link-to-secret');
    symlinkSync(other, link);
    const picks = createFilePicks();
    picks.add([report]);
    expect(picks.take(link)).toBeNull();
    expect(picks.take(path.join(d, 'sub', '..', 'report.pdf'))).not.toBeNull();
  });

  it('stages a file picked twice two times, then refuses a third', async () => {
    const d = dir();
    const report = path.join(d, 'report.pdf');
    writeFileSync(report, 'pdf');
    const picks = createFilePicks();
    picks.add([report]);
    picks.add([report]);
    const [a, b] = await Promise.all([Promise.resolve().then(() => picks.take(report)), Promise.resolve().then(() => picks.take(report))]);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(picks.take(report)).toBeNull();
  });

  it('ignores a missing file', () => {
    const picks = createFilePicks();
    picks.add(['/tmp/quorum-picks-missing/none.txt']);
    expect(picks.take('/tmp/quorum-picks-missing/none.txt')).toBeNull();
  });
});
