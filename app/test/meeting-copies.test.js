import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentLines, notesPending } from '../cli/meetingBody.mjs';
import { dropCopies, meetingIndex, sameCopy, sameMeeting } from '../cli/sameMeeting.mjs';
import { parseNote } from '../linkparse.js';
import * as meetingCopies from '../rules/meetingCopies.js';
import { findingItem, itemLine } from '../reviewItems.js';
import { buildPlan, checkFirst } from '../batchPlan.js';
import { runSetupOp } from '../memorySetup.js';
import { createVaultIndex } from '../vindex.js';
import { parseSummary } from '../sources/agent-import.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cli', 'quorum.mjs');
const meeting = ({ id, title = 'Design review', date = '2026-12-07T17:00:00Z', source = 'granola', recorder = 'Ana Ruiz', body = '## Summary\n\n- Ship the header on Friday.\n- Bo owns the copy.\n' }) =>
  `---\ngranola_id: ${id}\ntitle: "${title}"\ndate: ${date}\nparticipants:\n${recorder ? `  - ${recorder} (recorder)\n` : ''}  - Bo Chen\nsource: ${source}\n---\n# ${title}\n\n${body}`;

let dir;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'quorum-copies-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const put = (rel, t) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), t); };
const read = (rel) => readFileSync(path.join(dir, rel), 'utf8');
const notes = (rels) => rels.map((rel) => { const t = read(rel); return { rel, text: t, note: parseNote(rel, t), inbound: 0 }; });

describe('meeting bodies a notetaker has not written yet', () => {
  it('counts headings, blank lines and stand-in lines as no notes', () => {
    expect(notesPending('')).toBe(true);
    expect(notesPending('## Private notes\n\nNone\n\n## Summary\n\nNo AI summary has been generated for this meeting, but it has a transcript.')).toBe(true);
    expect(notesPending('## Summary\n\n- Bo owns the copy.')).toBe(false);
    expect(contentLines('# T\n\n- None\n- Real line')).toEqual(['Real line']);
  });
});

describe('copies one source filed under two ids', () => {
  it('match by source, title, start and recorder, never by the same id', () => {
    const a = { source: 'granola', title: 'design review', date: 0, ids: ['uuid-1'], recorder: 'ana ruiz' };
    expect(sameCopy(a, { ...a, ids: ['not_1'] })).toBe(true);
    expect(sameCopy(a, { ...a, ids: ['not_1'], recorder: null })).toBe(true);
    expect(sameCopy(a, { ...a, ids: ['uuid-1'] })).toBe(false);
    expect(sameCopy(a, { ...a, ids: ['not_1'], recorder: 'bo chen' })).toBe(false);
    expect(sameCopy(a, { ...a, ids: ['not_1'], date: 3 * 60 * 1000 })).toBe(false);
    expect(sameCopy(a, { ...a, ids: ['not_1'], source: 'zoom' })).toBe(false);
  });

  it('leaves a note filed before its notes out, so the real notes are filed', () => {
    put('granola/a.md', meeting({ id: 'uuid-1', body: '## Summary\n\nNo AI summary has been generated for this meeting.\n' }));
    put('quorum/q.md', '---\nquorum_id: q1\ntitle: "Standup"\ndate: 2026-12-07T18:00:00Z\nsource: quorum\n---\n');
    const index = meetingIndex(dir);
    expect(index.find((n) => n.file.endsWith('a.md')).pending).toBe(true);
    expect(sameMeeting(index, { date: '2026-12-07T17:00:00Z', title: 'Design review', source: 'granola', id: 'not_1' })).toBeNull();
    // Quorum's own note of a call in progress is empty and still stands for the meeting
    expect(sameMeeting(index, { date: '2026-12-07T18:00:00Z', title: 'Standup', source: 'zoom', id: 'z1' })?.source).toBe('quorum');
  });

  it('shows one row for the copies on Home, the one with a link, else the longer', () => {
    const row = (over) => ({ source: 'zoom', title: 'Design review', date: '2026-12-07T17:00:00Z', ids: [], recorder: null, url: null, size: 100, ...over });
    const rows = [row({ ids: ['a'] }), row({ ids: ['b'], url: 'https://zoom.us/x' }), row({ ids: ['c'], date: '2026-12-08T17:00:00Z' }), row({ ids: ['d'], source: 'granola' })];
    const kept = dropCopies(rows, (a, b) => (!!a.url !== !!b.url ? !!a.url : a.size > b.size));
    expect(kept.map((r) => r.ids[0])).toEqual(['b', 'c', 'd']);
  });
});

describe('Duplicate meeting notes rule', () => {
  it('finds the copies, keeps the longer, and runs on its own when the kept note holds the other text', () => {
    put('granola/2026-12-07-design-review.md', meeting({ id: 'uuid-1', body: '## Private notes\n\nNone\n\n## Summary\n\n- Ship the header on Friday.\n- Bo owns the copy.\n' }));
    put('granola/2026-12-07-design-review-not_1.md', meeting({ id: 'not_1', body: '## Summary\n\n### Decisions\n\n- Ship the header on Friday.\n- Bo owns the copy.\n- Ana checks the contrast.\n' }));
    const [f] = meetingCopies.run({ notes: notes(['granola/2026-12-07-design-review.md', 'granola/2026-12-07-design-review-not_1.md']) });
    expect(f.ruleId).toBe('note.meeting-copy');
    expect(f.fix.ops).toEqual([{ op: 'dropcopy', rel: 'granola/2026-12-07-design-review-not_1.md', drop: 'granola/2026-12-07-design-review.md' }]);
    expect(f.autoFix).toBe(true);
    const item = findingItem(f);
    expect(checkFirst(item)).toBeNull();
    expect(itemLine?.(item) ?? '').not.toMatch(/undefined/);
  });

  it('asks first when the copy holds text the kept note lacks', () => {
    put('granola/a.md', meeting({ id: 'uuid-1', body: '## Summary\n\n- Ship the header on Friday.\n- Bo owns the copy and the hero image and the footer.\n' }));
    put('granola/b.md', meeting({ id: 'not_1', body: '## Summary\n\n- Pricing moves to March.\n' }));
    const [f] = meetingCopies.run({ notes: notes(['granola/a.md', 'granola/b.md']) });
    expect(f.autoFix).toBe(false);
    expect(checkFirst(findingItem(f))).toMatch(/adds that text/);
  });

  it('leaves a series, two recorders and Quorum\'s own notes alone', () => {
    put('granola/a.md', meeting({ id: 'g1' }));
    put('granola/b.md', meeting({ id: 'g2', date: '2026-12-14T17:00:00Z' }));
    put('granola/c.md', meeting({ id: 'g3', recorder: 'Bo Chen' }));
    put('quorum/d.md', meeting({ id: 'q1', source: 'quorum' }));
    put('quorum/e.md', meeting({ id: 'q2', source: 'quorum' }));
    expect(meetingCopies.run({ notes: notes(['granola/a.md', 'granola/b.md', 'granola/c.md', 'quorum/d.md', 'quorum/e.md']) })).toEqual([]);
  });

  it('the step points links at the kept note, adds the text only the copy holds, and trashes the copy', async () => {
    put('granola/keep.md', meeting({ id: 'uuid-1', body: '## Summary\n\n- Ship the header on Friday.\n- Bo owns the copy and the hero image and the footer.\n' }));
    put('granola/drop.md', meeting({ id: 'not_1', body: '## Summary\n\n- Pricing moves to March.\n' }));
    put('people/Bo.md', '# Bo\n\nSee [[drop]].\n');
    const idx = createVaultIndex({ vault: dir, isExcludedPath: () => false, isExcludedText: () => false, redact: (t) => t, onChange: () => {} });
    idx.sync();
    const trashed = [];
    const o = { op: 'dropcopy', rel: 'granola/keep.md', drop: 'granola/drop.md' };
    await runSetupOp({}, o, { step: async () => {}, keep: () => {}, vault: dir }, { vindex: idx, trash: async (abs) => { trashed.push(abs); rmSync(abs); } });
    expect(trashed).toEqual([path.join(dir, 'granola/drop.md')]);
    expect(read('granola/keep.md')).toMatch(/## From the other copy\n\n## Summary\n\n- Pricing moves to March\./);
    expect(read('people/Bo.md')).toContain('[[keep]]');
  });

  it('the step refuses a note that is no longer a copy', async () => {
    put('granola/keep.md', meeting({ id: 'uuid-1' }));
    put('granola/drop.md', meeting({ id: 'not_1', date: '2026-12-14T17:00:00Z' }));
    const idx = createVaultIndex({ vault: dir, isExcludedPath: () => false, isExcludedText: () => false, redact: (t) => t, onChange: () => {} });
    idx.sync();
    const o = { op: 'dropcopy', rel: 'granola/keep.md', drop: 'granola/drop.md' };
    await expect(runSetupOp({}, o, { step: async () => {}, keep: () => {}, vault: dir }, { vindex: idx, trash: async () => {} })).rejects.toThrow(/no longer a copy/);
    expect(existsSync(path.join(dir, 'granola/drop.md'))).toBe(true);
  });

  it('plans the step with the other merges', () => {
    const item = { id: 'f1', kind: 'finding', ops: [{ op: 'dropcopy', rel: 'granola/keep.md', drop: 'granola/drop.md' }], group: 'meeting-copies', autoFix: true, notes: ['granola/keep.md', 'granola/drop.md'] };
    const plan = buildPlan([item]);
    expect(plan.steps.map((s) => s.op.op)).toEqual(['dropcopy']);
  });
});

describe('a meeting filed before its notes', () => {
  it('import_meeting fills in the note when the notes arrive, and skips it after', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'quorum-home-'));
    try {
      const meetings = path.join(home, 'vault', '08-meetings');
      const support = path.join(home, 'Library', 'Application Support', 'Quorum');
      mkdirSync(support, { recursive: true });
      mkdirSync(meetings, { recursive: true });
      writeFileSync(path.join(support, 'settings.json'), JSON.stringify({ meetingsDir: meetings }));
      const call = (body) => {
        const req = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'import_meeting', arguments: { source: 'zoom', id: 'z1', title: 'Roadmap', date: '2026-12-07T17:00:00Z', body } } };
        const r = spawnSync(process.execPath, [CLI, 'mcp'], { input: `${JSON.stringify(req)}\n`, env: { ...process.env, HOME: home, QUORUM_ENV: '' }, encoding: 'utf8', timeout: 15000 });
        expect(r.status).toBe(0);
        return JSON.parse(JSON.parse(r.stdout.trim().split('\n').pop()).result.content[0].text);
      };
      expect(call('')).toMatchObject({ skipped: false });
      expect(call('- Ship it in March.')).toMatchObject({ updated: true });
      const file = path.join(meetings, 'zoom', '2026-12-07-roadmap.md');
      expect(readFileSync(file, 'utf8')).toMatch(/^---\nsource_id: "?z1"?[\s\S]*\n---\n\n# Roadmap\n\n- Ship it in March\.\n$/);
      expect(call('- Something else.')).toMatchObject({ skipped: true });
    } finally { rmSync(home, { recursive: true, force: true }); }
  });

  it('the agent\'s answer counts a filled-in note as imported', () => {
    expect(parseSummary('Imported 2, updated 1, skipped 4')).toEqual({ imported: 3, skipped: 4 });
    expect(parseSummary('Imported 2, skipped 4')).toEqual({ imported: 2, skipped: 4 });
  });
});
