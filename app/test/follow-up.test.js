// The follow-up pass of a bulk Approve (followUp.js): which new items count, the chain's summary, and the throttle a
// run's progress goes through to the window
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chainSummary, freshItems, roundItems, throttled } from '../followUp.js';

const notesOf = (i) => (i.ops ?? []).flatMap((o) => [o.rel, o.to].filter(Boolean));

describe('freshItems', () => {
  const start = new Set(['old']);
  const ran = new Set(['tried']);
  const touched = new Set(['people/Ana Ruiz.md']);
  it('keeps a new item that touches a note the chain wrote', () => {
    const items = [{ id: 'm1', ops: [{ op: 'mention', rel: 'meetings/a.md', to: 'people/Ana Ruiz.md' }] }];
    expect(freshItems(items, { start, ran, touched, notesOf }).map((i) => i.id)).toEqual(['m1']);
  });
  it('leaves out an item that was there before, one a round already tried, and one about notes the chain never wrote', () => {
    const items = [
      { id: 'old', ops: [{ rel: 'people/Ana Ruiz.md' }] },
      { id: 'tried', ops: [{ rel: 'people/Ana Ruiz.md' }] },
      { id: 'elsewhere', ops: [{ op: 'mention', rel: 'meetings/b.md', to: 'people/Ben Ode.md' }] },
    ];
    expect(freshItems(items, { start, ran, touched, notesOf })).toEqual([]);
  });
  it('counts the notes a finding hashes, not only its ops', () => {
    const items = [{ id: 'f', ops: [], hashes: { 'people/Ana Ruiz.md': 'h' } }];
    expect(freshItems(items, { start, ran, touched, notesOf }).map((i) => i.id)).toEqual(['f']);
  });
});

describe('chainSummary', () => {
  it('adds up the chain, counts the follow-ups and groups the reasons', () => {
    const chain = [
      { round: 0, items: [{ status: 'success' }, { status: 'success' }, { status: 'error', error: 'The line changed. More' }] },
      { round: 1, items: [{ status: 'success' }, { status: 'error', error: 'The line changed. Other' }, { status: 'error', error: 'No note fits', rolledBack: true }] },
    ];
    expect(chainSummary(chain, { fresh: 2, left: 5, at: 1 })).toEqual({
      at: 1, fixed: 3, followed: 1, failed: 3, blocked: 2, fresh: 2, left: 5,
      reasons: [{ text: 'The line changed', n: 2 }, { text: 'No note fits', n: 1 }], waiting: 0, waitReasons: [],
    });
  });
  it('counts the approved items no batch could run, by the reason the planner gave', () => {
    const waiting = [{ reason: 'Quorum has no automatic fix for it.' }, { reason: 'Quorum has no automatic fix for it.' }, { reason: 'The note changed. Plan again' }];
    const s = chainSummary([{ round: 0, items: [{ status: 'success' }] }], { fresh: 0, left: 3, waiting, at: 1 });
    expect(s.waiting).toBe(3);
    expect(s.waitReasons).toEqual([{ text: 'Quorum has no automatic fix for it.', n: 2 }, { text: 'The note changed', n: 1 }]);
  });
});

describe('throttled', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const live = (v) => v.status === 'running';
  it('sends a live key at most once per window, with the latest value', () => {
    const sent = [];
    const emit = throttled((v) => sent.push(v.n), live, 100);
    emit('a', { status: 'running', n: 1 });
    emit('a', { status: 'running', n: 2 });
    emit('a', { status: 'running', n: 3 });
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([3]);
  });
  it('sends the end at once and drops the update waiting', () => {
    const sent = [];
    const emit = throttled((v) => sent.push(v.n), live, 100);
    emit('a', { status: 'running', n: 1 });
    emit('a', { status: 'success', n: 2 });
    vi.advanceTimersByTime(500);
    expect(sent).toEqual([2]);
  });
  it('keeps keys apart', () => {
    const sent = [];
    const emit = throttled((v) => sent.push(v.n), live, 100);
    emit('a', { status: 'running', n: 1 });
    emit('b', { status: 'success', n: 2 });
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([2, 1]);
  });
});

describe('roundItems', () => {
  const it2 = (id) => ({ id });
  it('runs again the approved items a batch held back, never one this chain already ran, as the person\'s', () => {
    const r = roundItems({ waiting: [it2('a'), it2('b'), it2('done'), it2('x')], safe: [it2('n')], approved: new Set(['a', 'b', 'done']), ran: new Set(['a', 'done']) });
    expect(r).toEqual({ items: [it2('b')], auto: false });
  });
  it('runs the new safe items as Quorum\'s own once no approved item waits', () => {
    const r = roundItems({ waiting: [it2('a')], safe: [it2('a'), it2('n')], approved: new Set(['a']), ran: new Set(['a']) });
    expect(r).toEqual({ items: [it2('n')], auto: true });
  });
});
