import { describe, expect, it } from 'vitest';
import { bulkParts, healthEntries, runAt, runItemIds, runsShown } from '../memoryHealth.js';
import { linkItem, findingItem, pastFixItem } from '../reviewItems.js';

// Memory health lists every kind in one list: link issues, fix runs, rule findings and the feed rows waiting in Needs
// review, with one sort, one selection and one unread count
const issue = (key, lastAt, links = 1) => ({ key, target: key, lastAt, links });
const finding = (key, at, title = key) => ({ key, at, title });
const other = (id, at, line = id, kind = 'past-fix') => ({ id, at, summary: { line }, review: { kind } });
const fix = (key, o = {}) => ({ id: `fix:${key}`, key, target: key, status: 'success', queuedAt: 500, endedAt: 900, ...o });
const batch = (id, items, o = {}) => ({ id, key: id, kind: 'batch', target: `${items.length} memory fixes`, status: 'success', queuedAt: 500, endedAt: 900, items, ...o });

describe('one Memory health list', () => {
  it('merges every kind and sorts them by their own time, newest first, by default', () => {
    const list = healthEntries({
      issues: [issue('old link', 100), issue('new link', 400)],
      findings: [finding('stale', 300)],
      others: [other('r:pastfix:1', 200)],
      runs: [fix('fixed', { itemAt: 50 })],
    });
    expect(list.map((e) => e.id)).toEqual(['r:link:new link', 'r:find:stale', 'r:pastfix:1', 'r:link:old link', 'f:fix:fixed']);
    expect(list.map((e) => e.kind)).toEqual(['issue', 'finding', 'other', 'issue', 'run']);
  });

  it('keeps Most links and A to Z working across the kinds', () => {
    const parts = { issues: [issue('b', 100, 2), issue('a', 50, 7)], findings: [finding('f', 300, 'Charlie')], others: [other('r:ignore:1', 200, 'Alpha rule', 'ignore')] };
    // the issues by their links, then the rest newest first
    expect(healthEntries({ ...parts, sort: 'links' }).map((e) => e.id)).toEqual(['r:link:a', 'r:link:b', 'r:find:f', 'r:ignore:1']);
    expect(healthEntries({ ...parts, sort: 'az' }).map((e) => e.name)).toEqual(['a', 'Alpha rule', 'b', 'Charlie']);
  });

  it('gives a run the time of the item it fixed', () => {
    expect(runAt(fix('x', { itemAt: 123 }))).toBe(123);
    // a batch of several items takes its newest item's time
    expect(runAt(batch('batch:1', [{ id: 'r:find:a', itemAt: 10 }, { id: 'r:link:b', itemAt: 30 }]))).toBe(30);
    // a run saved before runs kept the time sorts by when it ended, or when it was queued
    expect(runAt(fix('x'))).toBe(900);
    expect(runAt(fix('x', { status: 'running', endedAt: null }))).toBe(500);
  });

  it('lists a fixed item where it was: the run takes its place', () => {
    const around = { issues: [issue('top', 400)], findings: [finding('bottom', 100)] };
    const before = healthEntries({ ...around, issues: [...around.issues, issue('middle', 250)] });
    expect(before.map((e) => e.id)).toEqual(['r:link:top', 'r:link:middle', 'r:find:bottom']);
    // its fix ended: the issue is gone and its run lists at the same place, though it ended last
    const after = healthEntries({ ...around, runs: [fix('middle', { itemAt: 250, endedAt: 10_000 })] });
    expect(after.map((e) => e.id)).toEqual(['r:link:top', 'f:fix:middle', 'r:find:bottom']);
    // a finding fixed through a batch does the same
    const f0 = healthEntries({ issues: [issue('top', 400), issue('low', 50)], findings: [finding('stale', 300)] });
    expect(f0.map((e) => e.id)).toEqual(['r:link:top', 'r:find:stale', 'r:link:low']);
    const f1 = healthEntries({ issues: [issue('top', 400), issue('low', 50)], runs: [batch('batch:7', [{ id: 'r:find:stale', itemAt: 300 }], { endedAt: 99_999 })] });
    expect(f1.map((e) => e.id)).toEqual(['r:link:top', 'f:batch:7', 'r:link:low']);
  });

  it('shows a working or failed run through the items it holds', () => {
    const present = new Set(['r:link:a', 'r:find:s']);
    const runs = [
      fix('a', { id: 'live', status: 'running', endedAt: null }),
      fix('a', { id: 'failed', status: 'error' }),
      batch('batch:live', [{ id: 'r:find:s' }], { status: 'queued', endedAt: null }),
      batch('batch:gone', [{ id: 'r:find:t' }], { status: 'running', endedAt: null }),
      fix('done', { id: 'done' }),
      fix('undone', { id: 'undone', undoneAt: 1000 }),
      fix('lost', { id: 'lost', status: 'error' }),
    ];
    expect(runsShown(runs, present).map((r) => r.id)).toEqual(['batch:gone', 'done', 'lost']);
  });

  it('reads the row ids a run holds', () => {
    expect(runItemIds(fix('ada'))).toEqual(['r:link:ada']);
    expect(runItemIds(batch('batch:1', [{ id: 'r:find:a' }, { id: 'r:pastfix:9' }]))).toEqual(['r:find:a', 'r:pastfix:9']);
  });

  it('keeps each item time on the review items a run is built from', () => {
    expect(linkItem({ key: 'k', target: 'K', sources: [], action: 'leave', lastAt: 77 }).itemAt).toBe(77);
    expect(findingItem({ key: 'f', notes: [], at: 88 }).itemAt).toBe(88);
    expect(pastFixItem({ run: { id: 'r1', target: 'T', key: 'k', endedAt: 99, queuedAt: 5 }, res: {}, plan: null }).itemAt).toBe(99);
  });
});

describe('bulk actions over every kind', () => {
  const entries = healthEntries({
    issues: [issue('a', 600), issue('busy', 500)],
    findings: [finding('f', 400)],
    others: [other('r:pastfix:1', 300), other('r:ignore:2', 200, 'rule', 'ignore')],
    runs: [fix('done', { id: 'done', itemAt: 100 }), fix('live', { id: 'live', status: 'running', endedAt: null, itemAt: 90 })],
  });
  const all = new Set(entries.map((e) => e.id));

  it('Select all picks every kind', () => {
    const p = bulkParts(entries, all);
    expect(p.picked).toBe(7);
    expect(p.issues.map((e) => e.id)).toEqual(['r:link:a', 'r:link:busy']);
    expect(p.findings.map((e) => e.id)).toEqual(['r:find:f']);
    expect(p.others.map((e) => e.id)).toEqual(['r:pastfix:1', 'r:ignore:2']);
    expect(p.runs.map((e) => e.id)).toEqual(['f:done', 'f:live']);
  });

  it('Archive takes every kind and counts what it leaves out while it is being fixed', () => {
    const p = bulkParts(entries, all, { live: new Set(['r:link:busy']) });
    expect(p.archive.map((e) => e.id)).toEqual(['r:link:a', 'r:find:f', 'r:pastfix:1', 'r:ignore:2', 'f:done']);
    expect(p.archiveSkipped).toBe(2);
  });

  it('Approve takes the items waiting for a decision and counts the runs it leaves out', () => {
    const p = bulkParts(entries, all, { live: new Set(['r:link:busy']) });
    expect(p.approve.map((e) => e.id)).toEqual(['r:link:a', 'r:find:f', 'r:pastfix:1', 'r:ignore:2']);
    expect(p.approveSkipped).toBe(3);
    // the bulk plan sheet runs the link issues, findings and past fixes; the ignore rule is approved on its own
    expect(p.planned.map((e) => e.id)).toEqual(['r:link:a', 'r:find:f', 'r:pastfix:1']);
  });

  it('Archived offers only Move back, on every kind picked', () => {
    const p = bulkParts(entries, new Set(['r:link:a', 'r:find:f', 'f:done']), { archived: true });
    expect(p.back.map((e) => e.id)).toEqual(['r:link:a', 'r:find:f', 'f:done']);
    expect(p.archive).toEqual([]);
    expect(p.approve).toEqual([]);
    expect(p.archiveSkipped).toBe(0);
  });

  it('acts on nothing that was not picked', () => {
    const p = bulkParts(entries, new Set(['r:find:f']));
    expect(p.picked).toBe(1);
    expect(p.archive.map((e) => e.id)).toEqual(['r:find:f']);
    expect(p.approveSkipped).toBe(0);
  });
});
