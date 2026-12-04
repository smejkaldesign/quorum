import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { WAIT_MS, waitingCalls, waitingLine } from '../todayCalls.js';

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
    expect(waiting).toMatchObject({ title: 'Design review', platform: 'zoom', waitingOn: ['Granola', 'Zoom'], state: 'waiting' });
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
    expect(waitingLine({ state: 'waiting', waitingOn: ['Granola', 'Zoom'] })).toBe('Waiting for your notes. They show up here once Granola or Zoom finishes them.');
    expect(waitingLine({ state: 'late', waitingOn: ['Granola'] })).toBe('No notes from Granola yet. If Granola did not record this call, none will come.');
    expect(waitingLine({ state: 'none', waitingOn: [] })).toMatch(/^No notes for this call\./);
  });

  it('Home shows the waiting calls in Today, newest first with its notes', () => {
    const tsx = readFileSync(new URL('../src/HistoryView.tsx', import.meta.url), 'utf8');
    expect(tsx).toMatch(/window\.quorum\.calendarTodayCalls\(\)/);
    expect(tsx).toMatch(/todayItems\.length \? todayItems\.map/);
    expect(readFileSync(new URL('../main.js', import.meta.url), 'utf8')).toMatch(/ipcMain\.handle\('calendar-today-calls'/);
  });
});
