// the calendar event a recorded call belongs to, and what the note takes from it: the invite's title when notes are
// named after the event, and everyone invited when attendees are added. Pure, so main.js passes in the events it read
const EARLY = 15 * 60000;

// the event the call ran in: one that had started by 15 minutes after the call began and had not ended when it began.
// An event on the call's own platform wins, then the one whose start is closest to the call's. All-day entries and
// events with nobody else invited and no call link (a focus block) are left out
export function eventForCall(events, { startedAt, platform = null, platformOf = (e) => e.platform ?? null }) {
  const t = typeof startedAt === 'number' ? startedAt : Date.parse(startedAt);
  const fits = (events ?? []).filter((e) => {
    const s = Date.parse(e.start);
    const end = Date.parse(e.end);
    if (!Number.isFinite(s) || !Number.isFinite(end) || end - s >= 20 * 3600000) return false;
    if (!platformOf(e) && !(e.attendees ?? []).some((a) => a && !a.self)) return false;
    return s - EARLY <= t && end > t;
  });
  const score = (e) => (platform && platformOf(e) === platform ? 0 : 1) * 1e13 + Math.abs(Date.parse(e.start) - t);
  return fits.sort((a, b) => score(a) - score(b))[0] ?? null;
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// the people invited, as names, without the person recording and without anyone already in the list: the same name, or
// the first name the call app showed for them. An invite with an address and no name gives the part before the @
export function attendeeNames(event, { known = [], isSelf = () => false } = {}) {
  const have = new Set(known.map(norm));
  const out = [];
  for (const a of event?.attendees ?? []) {
    if (!a || a.self || isSelf(a)) continue;
    const name = String(a.name || '').trim() || String(a.email || '').split('@')[0].replace(/[._]+/g, ' ').trim();
    if (!name) continue;
    const n = norm(name);
    if (have.has(n) || known.some((k) => norm(k) === n.split(' ')[0])) continue;
    have.add(n);
    out.push(name);
  }
  return out;
}

export const TITLE_FROM = ['calendar', 'topic', 'generated'];

// the note's title: the source the person picked, then the others in order when it has nothing usable. calendar: the
// invite's title; topic: the call app's meeting topic; generated: the title the notes model wrote from what was said
export function noteTitle({ from = 'calendar', event = null, topic = '', generated = '', generic = () => false, fallback = 'Untitled meeting' }) {
  const options = { calendar: event?.title ?? '', topic, generated };
  const order = from === 'generated' ? ['generated', 'calendar', 'topic'] : from === 'topic' ? ['topic', 'calendar', 'generated'] : ['calendar', 'topic', 'generated'];
  for (const k of order) {
    const t = String(options[k] ?? '').trim();
    if (t && !generic(t)) return t;
  }
  return fallback;
}
