import { describe, expect, it } from 'vitest';
import { WAIT_MS, callNoteFile, callNotesText, waitingCalls, waitingLine } from '../todayCalls.js';

const now = new Date(2026, 11, 4, 15, 0).getTime();
const at = (h, m = 0) => new Date(2026, 11, 4, h, m).toISOString();
const zoom = (e) => (/zoom/.test(e.url ?? '') ? 'zoom' : null);
const people = [{ name: 'Maya', email: 'maya@example.com' }];
const ev = (title, h, end, extra = {}) => ({ id: title, title, start: at(h), end: at(...end), attendees: people, ...extra });

describe('Today: calls that ended with no note yet', () => {
  it('lists today\'s ended calls without a note, earliest first, and leaves out a filed one', () => {
    const events = [ev('Retro', 13, [13, 30]), ev('Standup', 9, [9, 15]), ev('Later', 16, [16, 30]), { ...ev('Yesterday', 10, [10, 30]), start: new Date(2026, 11, 3, 10).toISOString(), end: new Date(2026, 11, 3, 10, 30).toISOString() }];
    const filed = [{ date: new Date(2026, 11, 4, 9, 2).toISOString() }];
    const r = waitingCalls({ events, filed, now });
    expect(r.map((c) => c.title)).toEqual(['Retro']);
  });

  it('waits on Granola for any call and on Zoom for a Zoom call, then reads late after two hours', () => {
    const sources = { granola: { connected: true }, zoom: { connected: true } };
    const events = [ev('Design review', 14, [14, 45], { url: 'https://zoom.us/j/1' }), ev('1:1', 11, [11, 30])];
    const [late, waiting] = waitingCalls({ events, sources, platformOf: zoom, now });
    expect(waiting).toMatchObject({ title: 'Design review', platform: 'zoom', waitingOn: ['Granola', 'Zoom My Notes'], sources: ['granola', 'zoom'], state: 'waiting' });
    expect(waiting.event).toMatchObject({ title: 'Design review', platform: 'zoom', start: at(14) });
    expect(late).toMatchObject({ title: '1:1', platform: null, waitingOn: ['Granola'], state: 'late' });
    expect(now - Date.parse(late.end)).toBeGreaterThan(WAIT_MS);
  });

  it('leaves out a block with no call link and nobody else invited', () => {
    const events = [ev('Lunch', 12, [12, 45], { attendees: [] }), ev('Focus', 13, [13, 30], { attendees: [{ email: 'me@example.com', self: true }] }), ev('Zoom solo', 14, [14, 15], { attendees: [], url: 'https://zoom.us/j/2' })];
    expect(waitingCalls({ events, platformOf: zoom, now }).map((c) => c.title)).toEqual(['Zoom solo']);
  });

  it('says no connected tool files a call when none is connected', () => {
    const [c] = waitingCalls({ events: [ev('Sync', 14, [14, 30])], sources: { granola: { connected: false } }, now });
    expect(c.state).toBe('none');
  });

  it('tells the person what each state means', () => {
    expect(waitingLine({ state: 'waiting', waitingOn: ['Granola', 'Zoom My Notes'] })).toBe('Waiting for your notes. They show up here once Granola or Zoom My Notes finishes them.');
    expect(waitingLine({ state: 'late', waitingOn: ['Granola'] })).toBe('No notes from Granola yet. If Granola did not record this call, none will come.');
    expect(waitingLine({ state: 'none', waitingOn: [] })).toBe('No notes for this call.');
  });

  it('counts a note from a recording started late, and leaves out a note with no usable date', () => {
    const events = [ev('Planning', 10, [11, 0]), ev('Review', 13, [13, 30])];
    const filed = [{ date: new Date(2026, 11, 4, 10, 20).toISOString() }, { date: '2026-12-04' }, { date: null }, {}];
    expect(waitingCalls({ events, filed, now }).map((c) => c.title)).toEqual(['Review']);
  });

  it('treats the person\'s own address as themselves on an invite with no self mark', () => {
    const events = [ev('Hold', 14, [14, 30], { attendees: [{ email: 'Me@Example.com' }] })];
    expect(waitingCalls({ events, now })).toHaveLength(1);
    expect(waitingCalls({ events, now, isSelf: (a) => String(a.email).toLowerCase() === 'me@example.com' })).toHaveLength(0);
  });

  it('gives each call the calendar event Home opens', () => {
    const [c] = waitingCalls({ events: [ev('Design review', 14, [14, 45], { url: 'https://zoom.us/j/1', source: 'google-calendar', item: 'x' })], platformOf: zoom, joinOf: () => 'https://zoom.us/j/1', now });
    expect(c.event).toEqual({ id: 'Design review', title: 'Design review', start: at(14), end: at(14, 45), item: 'x', link: null, recurring: false, platform: 'zoom', join: 'https://zoom.us/j/1', calendar: 'google-calendar' });
  });
});

describe('a call\'s own page while its notes are not filed', () => {
  it('says which tool files them and whether they are on the way, late or not coming', () => {
    expect(callNotesText({ state: 'waiting', waitingOn: ['Zoom My Notes'] })).toEqual({ title: 'Notes from Zoom My Notes are on their way', line: expect.stringContaining('a few minutes after a call ends') });
    expect(callNotesText({ state: 'late', waitingOn: ['Granola', 'Zoom My Notes'] }).title).toBe('No notes from Granola or Zoom My Notes yet');
    expect(callNotesText({ state: 'none', waitingOn: [] }).title).toBe('No notes for this call');
  });

  it('finds the note filed for the call: from 15 minutes before its start to its end, the nearest its start', () => {
    const call = { start: at(9), end: at(10) };
    const filed = [{ file: '/v/early.md', date: at(8, 30) }, { file: '/v/a.md', date: at(8, 50) }, { file: '/v/b.md', date: at(9, 2) }, { file: '/v/after.md', date: at(10, 5) }];
    expect(callNoteFile(filed, call)).toBe('/v/b.md');
    // back to back: the next call's note, filed at 9:50, is not this call's while this call has its own
    expect(callNoteFile([...filed, { file: '/v/next.md', date: at(9, 50) }], call)).toBe('/v/b.md');
    expect(callNoteFile(filed.slice(3), call)).toBeNull();
    expect(callNoteFile(filed, { start: 'soon', end: at(10) })).toBeNull();
  });
});
