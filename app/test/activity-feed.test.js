import { describe, expect, it } from 'vitest';
import { FEED_KINDS, FEED_SORTS, clearStaleFindingMarks, feedPage, feedRows, labelOf, needsReview } from '../activityFeed.js';
import { detailsOf } from '../notificationSummary.js';

const T = (m) => new Date(Date.UTC(2026, 10, 1, 9, m)).toISOString();
const ms = (m) => new Date(T(m)).getTime();

// a vault seen before and after Notifications began keeping marks (at minute 10)
const note = {
  abs: '/v/Meetings/2026-11-01-standup-f55bd1f8.md', rel: 'Meetings/2026-11-01-standup-f55bd1f8.md', title: 'Weekly standup',
  seenAt: T(5), reviewedAt: null, rejectedAt: null, agentWritten: true, writtenAt: T(1), writtenFrom: 'recording',
  events: [
    { at: T(1), kind: 'saved', text: 'Agent wrote the summary and saved the recording' },
    { at: T(4), kind: 'edited', text: 'You saved edits' },
    { at: T(19), kind: 'referenced', text: 'Agent referenced it to answer "who owns the launch"' },
  ],
  runs: [{ at: T(8), files: [{ rel: 'People/ana.md', abs: '/v/People/ana.md', label: 'Ana', title: 'Ana' }] }, { at: T(12), files: [] }],
};
const imported = { abs: '/v/Granola/kickoff.md', rel: 'Granola/kickoff.md', title: 'Kickoff', events: [], runs: [], imported: { at: ms(3), source: 'granola', sourceName: 'Granola', date: '2026-10-30' }, seenAt: null };
const memory = {
  abs: '/v/People/ana.md', rel: 'People/ana.md', title: 'Ana', seenAt: null,
  versions: [
    { id: 'a', at: ms(2), who: 'keeper', reason: 'Filed a meeting', created: true, removed: false },
    { id: 'b', at: ms(6), who: 'you', reason: '', created: false, removed: false },
    { id: 'c', at: ms(15), who: 'import', reason: 'From Granola', created: false, removed: false },
    { id: 'd', at: ms(17), who: 'keeper', reason: 'Filed the standup', created: false, removed: false },
  ],
  updates: [{ id: 'a', at: ms(2), approved: true, auto: true, changes: 1 }, { id: 'd', at: ms(17), approved: false, changes: 2, reason: 'Filed the standup' }],
};
const denials = [{ id: 'g1', t: T(16), path: '/x/private/bank.md', tool: 'Read', surface: 'agent', reason: 'Inside a private folder', guard: 'privateDirs', guardLabel: 'Private folders' }];
const state = { since: T(10), read: {}, unread: {} };
const rows = feedRows({ notes: [note, imported], memories: [memory], denials, state, guardFile: '/data/guard-denials.jsonl' });
const byId = (id) => rows.find((r) => r.id === id);

describe('feedRows', () => {
  it('reads file names the way the person named them', () => {
    expect(labelOf('Meetings/2026-11-15-kjhkjhkjh-f55bd1f8.md')).toBe('Kjhkjhkjh');
    expect(labelOf('Daily/2026-11-01.md')).toBe('Daily note 2026-11-01');
  });

  it('gives every row a kind from the Type list and a summary', () => {
    const known = FEED_KINDS.map(([k]) => k);
    for (const r of rows) { expect(known).toContain(r.kind); expect(r.summary.line).toBeTruthy(); }
  });

  it('marks rows from before Notifications began as history that starts out read', () => {
    const history = rows.filter((r) => r.backfill).map((r) => r.id).sort();
    expect(history).toEqual([`i:${imported.abs}`, `m:People/ana.md:a`, `m:People/ana.md:b`, `n:${note.abs}:${ms(1)}:saved`, `n:${note.abs}:${ms(4)}:edited`, `t:${note.rel}:${ms(8)}`].sort());
    expect(rows.filter((r) => r.backfill).every((r) => !r.unread)).toBe(true);
  });

  it('marks agent rows since then unread, the person\'s own never, and a mark on a row wins', () => {
    expect(rows.filter((r) => r.unread).map((r) => r.id).sort()).toEqual(['g:g1', `m:People/ana.md:c`, `m:People/ana.md:d`, `n:${note.abs}:${ms(19)}:referenced`, 'r:memory:People/ana.md', `t:${note.rel}:${ms(12)}`].sort());
    const marked = feedRows({ notes: [note], memories: [memory], denials, state: { since: T(10), read: { 'g:g1': T(20) }, unread: { [`t:${note.rel}:${ms(8)}`]: T(20) } } });
    expect(marked.find((r) => r.id === 'g:g1').unread).toBe(false);
    expect(marked.find((r) => r.id === `t:${note.rel}:${ms(8)}`).unread).toBe(true);
  });

  it('keeps review items out of history and joins a version to its update', () => {
    expect(byId(`r:note:${note.abs}`)).toMatchObject({ backfill: false, review: { kind: 'note' } });
    expect(byId('r:memory:People/ana.md')).toMatchObject({ review: { kind: 'memory', count: 1 }, detail: { changes: 2 } });
    expect(byId('m:People/ana.md:a').detail).toMatchObject({ changes: 1, approved: true, auto: true });
  });

  it('drops a note review once it is reviewed or rejected', () => {
    expect(feedRows({ notes: [{ ...note, reviewedAt: T(30) }] }).some((r) => r.review)).toBe(false);
    expect(feedRows({ notes: [{ ...note, rejectedAt: T(30) }] }).some((r) => r.review)).toBe(false);
  });
});

describe('feedPage', () => {
  it('drops an item a running batch already fixed from Needs review, and keeps the ones still queued or failed', () => {
    const item = (id) => ({ id, at: 1, kind: 'memory-health', event: 'review', who: 'agent', target: { kind: 'note', abs: `/v/${id}.md`, rel: `${id}.md`, title: id }, files: [], unread: true, backfill: false, review: { kind: 'link', key: id } });
    const batch = (status) => ({ id: 'b', at: 2, kind: 'memory-health', event: 'fix', who: 'agent', target: { kind: 'note', abs: '/v', rel: '', title: 'batch' }, files: [], unread: false, backfill: false, run: { id: 'b', key: 'b', kind: 'batch', status, items: [{ id: 'r1', status: 'success' }, { id: 'r2', status: 'queued' }, { id: 'r3', status: 'error' }] } });
    const rows = [item('r1'), item('r2'), item('r3')];
    const running = feedPage([...rows, batch('running')], { review: true });
    expect(running.items.map((r) => r.id).filter((id) => id.startsWith('r'))).toEqual(expect.arrayContaining(['r2', 'r3']));
    expect(running.items.some((r) => r.id === 'r1')).toBe(false);
    expect(running.counts.review).toBe(2);
    // it stays in All, and it is not on the Archived shelf until markDone archives it
    expect(feedPage([...rows, batch('running')]).items.some((r) => r.id === 'r1')).toBe(true);
    expect(feedPage([...rows, batch('running')], { tab: 'archived' }).items.some((r) => r.id === 'r1')).toBe(false);
    // once the batch ended, its items follow markDone and the issue scan, so a finished batch drops nothing here
    expect(feedPage([...rows, batch('success')], { review: true }).counts.review).toBe(3);
  });
  it('moves an item whose latest fix failed from Needs review to Blocked, and back when a later fix of it succeeds', () => {
    const item = (id) => ({ id, at: 1, kind: 'memory-health', event: 'review', who: 'agent', target: { kind: 'note', abs: `/v/${id}.md`, rel: `${id}.md`, title: id }, files: [], unread: true, backfill: false, review: { kind: 'finding', key: id } });
    const batch = (id, at, status) => ({ id, at, kind: 'memory-health', event: 'fix', who: 'agent', target: { kind: 'note', abs: '/v', rel: '', title: id }, files: [], unread: false, backfill: false, run: { id, key: id, kind: 'batch', status: 'success', queuedAt: at, endedAt: at, items: [{ id: 'f1', status, error: status === 'error' ? 'The agent could not run' : null }] } });
    const failed = feedPage([item('f1'), item('f2'), batch('b1', 10, 'error')], { review: true });
    expect(failed.items.map((r) => r.id)).toEqual(['f2']);
    expect(failed.counts.review).toBe(1);
    expect(failed.counts.blocked).toBe(1);
    const shelf = feedPage([item('f1'), item('f2'), batch('b1', 10, 'error')], { blocked: true });
    expect(shelf.items.map((r) => [r.id, r.blocked])).toEqual([['f1', 'The agent could not run']]);
    expect(feedPage([item('f1'), batch('b1', 10, 'error'), batch('b2', 20, 'success')]).counts.blocked).toBe(0);
    // an item put back because another item failed goes back to review
    const putBack = { ...batch('b3', 10, 'error'), run: { ...batch('b3', 10, 'error').run, items: [{ id: 'f1', status: 'error', error: 'Put back', rolledBack: true }] } };
    expect(feedPage([item('f1'), putBack], { review: true }).counts).toMatchObject({ review: 1, blocked: 0 });
  });
  it('keeps Memory health items waiting for a decision out of the list with health false, and counts them', () => {
    const h = { id: 'r:link:x', at: 1, kind: 'memory-health', event: 'review', who: 'agent', target: { kind: 'note', abs: '/v/x.md', rel: 'x.md', title: 'x' }, files: [], unread: true, backfill: false, review: { kind: 'link', key: 'x' } };
    const on = feedPage([...rows, h]);
    const off = feedPage([...rows, h], { health: false });
    expect(on.items.some((r) => r.id === h.id)).toBe(true);
    expect(off.items.some((r) => r.id === h.id)).toBe(false);
    expect(off.counts.health).toBe(1);
    expect(off.counts.all).toBe(on.counts.all - 1);
  });
  it('counts All, Unread and Needs review, and shows the dot', () => {
    const p = feedPage(rows);
    expect(p.counts).toEqual({ all: rows.length, unread: 6, review: 2, blocked: 0, health: 0, archived: 0, held: 0 });
    expect(p.dot).toBe(true);
  });

  it('narrows to review items with the Needs review filter, on either tab', () => {
    expect(feedPage(rows, { review: true }).items.map((r) => r.id).sort()).toEqual([`r:note:${note.abs}`, 'r:memory:People/ana.md'].sort());
    expect(feedPage(rows, { tab: 'unread', review: true }).items.map((r) => r.id)).toEqual(['r:memory:People/ana.md']);
  });

  it('sorts unread first, by time, or by title', () => {
    expect(FEED_SORTS).toEqual(['unread', 'recent', 'az']);
    const u = feedPage(rows, { sort: 'unread', limit: 100 }).items;
    const firstRead = u.findIndex((r) => !r.unread);
    expect(u.slice(firstRead).every((r) => !r.unread)).toBe(true);
    const recent = feedPage(rows, { sort: 'recent', limit: 100 }).items.map((r) => r.at);
    expect(recent).toEqual([...recent].sort((a, b) => b - a));
    const az = feedPage(rows, { sort: 'az', limit: 100 }).items.map((r) => r.target.title);
    expect(az[0]).toBe('Ana');
    expect(az[az.length - 1]).toBe('Weekly standup');
  });

  it('filters by type and by words in the summary or file', () => {
    expect(feedPage(rows, { kinds: ['guardrail', 'referenced'] }).items.map((r) => r.kind).sort()).toEqual(['guardrail', 'referenced']);
    expect(feedPage(rows, { q: 'launch' }).total).toBe(1);
    expect(feedPage(rows, { q: 'bank.md' }).items[0].kind).toBe('guardrail');
  });

  it('adds the details to each row on the page and pages the list', () => {
    const a = feedPage(rows, { sort: 'recent', offset: 0, limit: 4 });
    expect(a.items[0].details[0]).toEqual(['What', expect.any(String)]);
    expect(a.more).toBe(true);
    expect(feedPage(rows, { limit: 0 }).items).toEqual([]);
  });

  it('follows the Settings > Notifications switches and keeps reviews in Needs review', () => {
    const off = { noteUpdates: false, memoryChanges: false, reviews: false, guardrails: false };
    expect(feedPage(rows, { prefs: off }).total).toBe(0);
    expect(feedPage(rows, { prefs: off }).dot).toBe(false);
    expect(feedPage(rows, { prefs: off, review: true }).total).toBe(2);
    expect(feedPage(rows, { prefs: { guardrails: false }, kinds: ['guardrail'] }).total).toBe(0);
  });
});

// a fixture with the history a vault has before the list kept its own log: what the backfill brings back
describe('backfill fixture', () => {
  const versions = Array.from({ length: 6 }, (_, i) => ({ id: `v${i}`, at: ms(i), who: i % 3 === 2 ? 'you' : 'keeper', reason: 'Filed a meeting', created: i === 0, removed: false }));
  const notes = [
    { abs: '/v/Granola/a.md', rel: 'Granola/a.md', title: 'Design review', events: [], runs: [{ at: T(1), files: [] }], imported: { at: ms(0), source: 'granola', sourceName: 'Granola' } },
    { abs: '/v/Granola/b.md', rel: 'Granola/b.md', title: 'Pricing call', events: [], runs: [{ at: T(2), files: [{ rel: 'P/x.md', abs: '/v/P/x.md', title: 'X' }] }], imported: { at: ms(1), source: 'granola', sourceName: 'Granola' } },
    { abs: '/v/Q/c.md', rel: 'Q/c.md', title: 'Standup', events: [{ at: T(3), kind: 'saved', text: 'You saved the note' }], runs: [{ at: T(4), files: [] }] },
  ];
  const r = feedRows({ notes, memories: [{ abs: '/v/P/x.md', rel: 'P/x.md', title: 'X', versions, updates: [] }], state: { since: T(30) } });

  it('lists 12 past events, all read, with no bell dot', () => {
    expect(r.length).toBe(12);
    expect(r.every((x) => x.backfill && !x.unread)).toBe(true);
    expect(feedPage(r).dot).toBe(false);
    expect(feedPage(r, { tab: 'unread' }).total).toBe(0);
  });
});

describe('junk notes', () => {
  const junk = [{ abs: '/v/Meetings/2026-11-15-kjhkjhkjh-q1.md', rel: 'Meetings/2026-11-15-kjhkjhkjh-q1.md', title: 'kjhkjhkjh', reason: 'It has no recording, and “kjhkjhkjh twesrtykjhlkij” does not read as words.', at: T(20) }];
  it('lists each one as a review item that asks to remove it', () => {
    const rows = feedRows({ junk, state: { since: T(10) } });
    expect(rows).toHaveLength(1);
    const [r] = rows;
    expect(r.review).toEqual({ kind: 'junk-note' });
    expect(r.unread).toBe(true);
    expect(r.summary.line).toBe('Remove “kjhkjhkjh”?');
    expect(r.summary.ask.suggest).toBe('approve');
    const page = feedPage(rows, { review: true });
    expect(page.total).toBe(1);
    expect(page.counts.review).toBe(1);
    expect(page.dot).toBe(true);
  });
});

describe('archive', () => {
  it('moves archived rows out of every tab and the dot, and lists them under Archived', () => {
    const rows = [
      { id: 'a', kind: 'imported', at: 3, unread: true, review: null, target: { title: 'A' } },
      { id: 'b', kind: 'imported', at: 2, unread: true, review: null, target: { title: 'B' } },
    ];
    const p = feedPage(rows, { archived: ['a'] });
    expect(p.items.map((r) => r.id)).toEqual(['b']);
    expect(p.counts).toMatchObject({ all: 1, unread: 1, archived: 1 });
    const shelf = feedPage(rows, { tab: 'archived', archived: ['a'] });
    expect(shelf.items.map((r) => [r.id, r.archived])).toEqual([['a', true]]);
    expect(feedPage(rows, { archived: ['a', 'b'] }).dot).toBe(false);
  });
});

describe('memory health issues', () => {
  it('lists each open issue as a review with its problem, fix and recommendation, read when older than the log', () => {
    const since = new Date(1000).toISOString();
    const rows = feedRows({ links: [{ target: 'Roadmap', sources: ['p/a.md', 'p/b.md'], count: 2, candidates: [], lastAt: 500, abs: '/v/p/a.md' }], state: { since } });
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r).toMatchObject({ id: 'r:link:roadmap', kind: 'memory-health', review: { kind: 'link', key: 'roadmap' }, unread: false, target: { kind: 'link', rel: 'p/a.md', title: 'Roadmap' } });
    expect(r.summary.line).toBe('2 notes link to “Roadmap”, a note that does not exist');
    expect(r.summary).toMatchObject({ recommendation: 'Make a note named “Roadmap” in p from what the 2 linking notes say about it.' });
    expect(r.summary.solution).toMatch(/^Quorum writes a note named “Roadmap”/);
    expect(feedPage(rows, { review: true }).items[0].details.map(([k]) => k)).toEqual(expect.arrayContaining(['Missing note', 'First linked from', 'Links', 'Most from']));
    const p = feedPage(rows, { review: true });
    expect(p.counts.review).toBe(1);
    expect(feedPage(rows, { kinds: ['memory-health'] }).items).toHaveLength(1);
  });
});

describe('fix runs', () => {
  const issue = { target: 'Roadmap', sources: ['p/a.md', 'p/b.md'], count: 2, candidates: [], lastAt: 5, abs: '/v/p/a.md' };
  const run = (status, extra = {}) => ({ id: 'fix:roadmap:1', key: 'roadmap', target: 'Roadmap', rel: 'p/a.md', status, queuedAt: Date.now() - 1000, startedAt: Date.now() - 900, endedAt: status === 'running' ? null : Date.now() - 100, steps: [], outcome: 'Wrote the note p/Roadmap.md', error: null, dismissedAt: null, ...extra });
  it('keeps the issue row in place while it is fixed, with the run attached, out of the count', () => {
    const p = feedPage(feedRows({ links: [issue], runs: [run('running')] }), { review: true });
    expect(p.counts.review).toBe(0);
    expect(p.items.map((r) => [r.review?.key, r.fixRun?.status])).toEqual([['roadmap', 'running']]);
    expect(feedPage(feedRows({ links: [issue], runs: [run('running')] })).items.filter((r) => r.event === 'fix')).toEqual([]);
  });
  it('lists a finished fix under All and leaves it out of Needs review', () => {
    const done = feedRows({ runs: [run('success')] });
    expect(feedPage(done, { review: true }).items).toEqual([]);
    expect(feedPage(done).items.map((r) => r.summary.line)).toEqual(['Fixed “Roadmap”']);
    expect(feedPage(feedRows({ runs: [run('success', { dismissedAt: Date.now() })] })).items[0].run.showBanner).toBe(false);
  });
  it('archives a fix a few seconds after it ends, and an issue set aside without fixing it', () => {
    const old = feedRows({ runs: [run('success', { endedAt: Date.now() - 60000 })], links: [{ ...issue, target: 'Other', left: true }] });
    expect(feedPage(old).items).toEqual([]);
    expect(feedPage(old, { tab: 'archived' }).items.map((r) => r.event)).toEqual(expect.arrayContaining(['fix', 'review']));
    expect(feedPage(old, { kept: ['f:fix:roadmap:1'] }).items.map((r) => r.event)).toEqual(['fix']);
  });

  it('returns only the id and unread mark of each item with idsOnly, for the same items and counts', () => {
    const full = feedPage(rows, { limit: 100 });
    const marks = feedPage(rows, { limit: 100, idsOnly: true });
    expect(marks.items).toEqual(full.items.map((r) => ({ id: r.id, unread: r.unread })));
    expect(marks.counts).toEqual(full.counts);
    expect(marks.dot).toBe(full.dot);
  });
});

describe('past fixes to check', () => {
  const run = { id: 'fix:lantern:1', key: 'lantern', target: 'Lantern', status: 'success', endedAt: ms(20), outcome: 'Wrote the note n/Lantern.md from what the linking notes say' };
  const res = { flagged: true, action: 'create', main: 'n/Lantern.md', reasons: [{ id: 'few-sources', text: 'Only one note a person wrote links to it. Writing a note now needs at least two.' }], evidence: [['Note it wrote', 'n/Lantern.md']] };
  const row = (plan) => feedRows({ pastFixes: [{ run, res, plan, abs: '/v/n/Lantern.md' }] })[0];
  it('lists a flagged fix in Needs review as its corrective fix when it can be undone', () => {
    const r = row({ ok: true, kind: 'trash', why: 'Quorum moves “n/Lantern.md” to the Trash, where you can put it back.' });
    expect(r.review).toEqual({ kind: 'past-fix', key: run.id, undo: true });
    expect(r.summary.line).toBe('Correct the fix on “Lantern”?');
    expect(r.summary.solution).toMatch(/to the Trash, where you can put it back\. Then the link goes back to Needs review/);
    expect(r.summary.problem).toMatch(/The current rules would not make this fix\. Only one note/);
    expect(r.summary.recommendation).toBe('Approve the corrective fix.');
    expect(detailsOf(r)).toContainEqual(['What', 'Past fix to check']);
    expect(detailsOf(r)).toContainEqual(['Note it wrote', 'n/Lantern.md']);
    expect(feedPage([r], { review: true }).items.map((x) => x.id)).toEqual([`r:pastfix:${run.id}`]);
  });
  it('keeps an item the quality gate holds back out of every tab, and counts it', () => {
    const r = feedRows({ pastFixes: [{ run, res, plan: { ok: true, kind: 'trash', why: 'x' }, abs: '/v/n/Lantern.md' }], held: new Map([[`r:pastfix:${run.id}`, { bucket: 'quiet', why: 'Quorum is still checking it.' }]]) })[0];
    expect(r.held).toEqual({ bucket: 'quiet', why: 'Quorum is still checking it.' });
    const p = feedPage([r], { review: true });
    expect(p.items).toEqual([]);
    expect(p.counts).toMatchObject({ review: 0, held: 1 });
    expect(p.dot).toBe(false);
  });
  it('titles a past fix the agent can improve as a Retroactive improvement', () => {
    const approve = { kind: 'keep', why: 'Quorum cannot undo it exactly. Turn on Let the agent draft fixes in Settings > Memory and the agent drafts an improvement for it. Approve keeps the fix as it is and marks the item done.', ops: [{ op: 'keep' }], retro: { action: 'create', made: 'n/Lantern.md' } };
    const r = row({ ok: false, kind: 'trash', why: 'x', approve });
    expect(r.summary.line).toBe('Retroactive improvement: the fix on “Lantern” can be improved');
    expect(r.summary.solution).toMatch(/Turn on Let the agent draft fixes/);
    expect(detailsOf(r)).toContainEqual(['What', 'Retroactive improvement']);
    const drafted = row({ ok: false, kind: 'trash', why: 'x', approve: { ...approve, kind: 'draft', why: 'The agent drafted an improvement: Rewrite “n/Lantern.md” from its linking notes, as the agent drafted it.' } });
    expect(drafted.summary.line).toBe('Retroactive improvement: improve the fix on “Lantern”?');
    expect(drafted.summary.recommendation).toBe('Run the improvement the agent drafted.');
  });
  it('shows a batch run with its item count, and marks one Quorum applied on its own', () => {
    const batch = { id: 'batch:1', key: 'batch:1', kind: 'batch', auto: true, target: '2 memory fixes', status: 'success', queuedAt: ms(30), endedAt: ms(20), steps: [], items: [{}, {}], outcome: 'Applied the plan: Tag 2 notes confidential' };
    const r = feedRows({ runs: [batch] })[0];
    expect(r.summary.line).toBe('Quorum applied 2 memory fixes on its own');
    expect(r.summary.sub).toBe('Applied the plan: Tag 2 notes confidential.');
  });
  it('explains why Undo is not possible and recommends opening the note', () => {
    const r = row({ ok: false, kind: 'trash', why: '“n/Lantern.md” changed after the fix, so Quorum leaves it as it is.' });
    expect(r.review.undo).toBe(false);
    expect(r.summary.line).toBe('Check the fix on “Lantern”');
    expect(r.summary.solution).toMatch(/^Quorum cannot undo it here\. “n\/Lantern\.md” changed after the fix/);
    expect(r.summary.recommendation).toBe('Open the note and check it.');
  });
  it('says what Approve does when Quorum cannot undo it exactly: restore, remove or keep', () => {
    const refused = { ok: false, kind: 'trash', why: '“n/Lantern.md” changed after the fix, so Quorum leaves it as it is.' };
    const git = row({ ...refused, approve: { kind: 'git', why: 'Quorum puts back “a.md” as it reads in git history before the fix.', ops: [] } });
    expect(git.review).toEqual({ kind: 'past-fix', key: run.id, undo: true, approve: 'git' });
    expect(git.summary.recommendation).toBe('Restore the note from git history.');
    expect(git.summary.solution).toMatch(/^Quorum puts back “a\.md” as it reads in git history before the fix\. Then the link goes back/);
    expect(row({ ...refused, approve: { kind: 'remove', why: 'Quorum moves it to the Trash.', ops: [] } }).summary.recommendation).toBe('Remove what the fix left.');
    const keep = row({ ...refused, approve: { kind: 'keep', why: `${refused.why} Approve keeps the fix as it is and marks the item done.`, ops: [] } });
    expect(keep.summary.line).toBe('Keep the fix on “Lantern”?');
    expect(keep.summary.recommendation).toBe('Keep as is.');
    expect(keep.summary.solution).toMatch(/Approve keeps the fix as it is and marks the item done\.$/);
  });
  it('recommends removing the dead link when the agent found the wrong note', () => {
    const link = { target: 'Orbit', sources: ['notes/a.md'], count: 1, candidates: [] };
    const fix = 'The agent found the note Quorum picked is the wrong one. Approve removes the dead link and keeps its words.';
    const r = feedRows({ links: [link], drafts: { 'r:link:orbit': { kind: 'point', confidence: 'high', quotes: [], verified: true, wrong: true, line: fix } } })[0];
    expect(r.summary.recommendation).toBe(fix);
    expect(JSON.stringify(r.summary)).not.toMatch(/by hand/);
  });
  it('lists an item an Approve finished under Archived as done', () => {
    const r = row({ ok: false, why: 'x', approve: { kind: 'keep', why: 'x', ops: [] } });
    const page = feedPage([r], { tab: 'archived', archived: [r.id], done: [r.id] });
    expect(page.items[0]).toMatchObject({ archived: true, done: true });
    expect(feedPage([r], { review: true, archived: [r.id], done: [r.id] }).items).toEqual([]);
  });
});

describe('a fixed finding flagged again', () => {
  const finding = (key, archived) => ({ key, at: '2026-12-09T18:36:00.000Z', rel: `notes/${key}.md`, title: key, problem: 'p', proposal: 'q', rule: 'note.meeting-links', archived });
  it('loses the marks a batch left, so Needs review counts it the same as the list', () => {
    const findings = [finding('a', false), finding('b', true), finding('c', false)];
    const at = '2026-12-09T18:35:00.000Z';
    // a batch fixed a and b; c was never fixed
    const state = { archived: { 'r:find:a': at, 'r:find:b': at }, done: { 'r:find:a': at, 'r:find:b': at }, read: { 'r:find:a': at, 'r:find:b': at }, unread: {} };
    const rows = feedRows({ findings });
    const marks = () => ({ archived: Object.keys(state.archived), done: Object.keys(state.done) });
    expect(needsReview(rows, marks()).total).toBe(1);
    expect(clearStaleFindingMarks(state, findings)).toBe(1);
    expect(state.archived).toEqual({ 'r:find:b': at });
    expect(state.read['r:find:a']).toBeUndefined();
    expect(needsReview(rows, marks()).items.map((r) => r.id).sort()).toEqual(['r:find:a', 'r:find:c']);
    expect(clearStaleFindingMarks(state, findings)).toBe(0);
  });
});
