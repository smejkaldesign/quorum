import { describe, expect, it } from 'vitest';
import { attendeeNames, eventForCall, noteTitle } from '../callEvent.js';

const at = (h, m = 0) => Date.parse(`2026-12-04T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
const ev = (id, sh, eh, extra = {}) => ({ id, title: id, start: new Date(at(sh)).toISOString(), end: new Date(at(eh)).toISOString(), attendees: [{ name: 'Ada Lovelace', email: 'ada@example.com' }], ...extra });

describe('eventForCall', () => {
  it('picks the event the call ran in, preferring its platform', () => {
    const list = [ev('standup', 9, 10), ev('zoom sync', 9, 10, { platform: 'zoom' }), ev('later', 11, 12)];
    expect(eventForCall(list, { startedAt: at(9, 5), platform: 'zoom' }).id).toBe('zoom sync');
    expect(eventForCall(list, { startedAt: at(8, 50), platform: 'meet' }).id).toBe('standup');
    expect(eventForCall(list, { startedAt: at(10, 30) })).toBeNull();
  });
  it('leaves out all-day entries and focus blocks with nobody invited and no call link', () => {
    const list = [ev('all day', 0, 23), ev('focus', 9, 11, { attendees: [] })];
    expect(eventForCall(list, { startedAt: at(9, 30) })).toBeNull();
  });
});

describe('attendeeNames', () => {
  it('adds invitees, skips the recorder and names the call app already showed', () => {
    const e = { attendees: [{ name: 'Ada Lovelace' }, { name: '', email: 'grace.hopper@example.com' }, { name: 'Me', self: true }, { name: 'Linus Torvalds' }, { name: 'Sam Rivera', email: 'sam@example.com' }] };
    expect(attendeeNames(e, { known: ['Ada Lovelace', 'Linus'], isSelf: (a) => a.email === 'sam@example.com' })).toEqual(['grace hopper']);
  });
});

describe('noteTitle', () => {
  const generic = (t) => /^(zoom meeting|untitled)/i.test(t);
  it('follows the chosen source and falls back in order', () => {
    const event = { title: 'Design review' };
    expect(noteTitle({ from: 'calendar', event, topic: 'Zoom Meeting', generated: 'Pricing call' })).toBe('Design review');
    expect(noteTitle({ from: 'topic', event, topic: 'Zoom Meeting', generated: 'Pricing call', generic })).toBe('Design review');
    expect(noteTitle({ from: 'generated', event, topic: 'Q4 sync', generated: 'Pricing call' })).toBe('Pricing call');
    expect(noteTitle({ from: 'calendar', event: null, topic: 'Zoom Meeting', generated: '', generic, fallback: 'Untitled meeting' })).toBe('Untitled meeting');
  });
});
