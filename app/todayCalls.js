// Home's Today: the calls on today's calendar that have ended with no note filed yet. Each one says which connected
// tool should deliver its notes (Granola for any call, Zoom My Notes for a Zoom call), so Home can show the call and
// say it is waiting for that tool, instead of leaving the day empty while the notes are still being made.

// a note filed within this long of a call's start belongs to that call
export const SAME_CALL_MS = 15 * 60000;
// notes this long after a call ends are late: the tool may not have recorded it
export const WAIT_MS = 2 * 3600000;

// events: today's calendar events [{ id, title, start, end, ... }]; filed: the meeting notes [{ date }]; sources: the
// sources' saved states by id ({ granola: { connected }, zoom: { connected } }); platformOf(e): 'zoom' | 'meet' |
// 'teams' | null. Returns the ended, unfiled calls, earliest first: { id, title, start, end, platform, waitingOn,
// state }. state: 'waiting' (a tool should file it soon), 'late' (past WAIT_MS with nothing from it) or 'none' (no
// connected tool files this call)
export function waitingCalls({ events = [], filed = [], sources = {}, platformOf = () => null, joinOf = () => null, isSelf = (a) => !!a.self, now = Date.now() }) {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const notes = filed.map((n) => Date.parse(n.date ?? '')).filter((t) => !Number.isNaN(t));
  const out = [];
  for (const e of events) {
    const start = Date.parse(e.start), end = Date.parse(e.end);
    if (Number.isNaN(start) || Number.isNaN(end) || start < midnight.getTime() || end > now) continue;
    // a note from 15 minutes before the call to its end is the call's: a recording started late still counts
    if (notes.some((t) => t >= start - SAME_CALL_MS && t <= end)) continue;
    const platform = platformOf(e) ?? null;
    // a meeting has a call link or someone else invited; a block such as Lunch or Focus time has neither and gets no notes
    if (!platform && !(e.attendees ?? []).some((a) => !isSelf(a))) continue;
    const waitingOn = [];
    const from = [];
    if (sources.granola?.connected) { waitingOn.push('Granola'); from.push('granola'); }
    if (platform === 'zoom' && sources.zoom?.connected) { waitingOn.push('Zoom My Notes'); from.push('zoom'); }
    const state = !waitingOn.length ? 'none' : now - end < WAIT_MS ? 'waiting' : 'late';
    const id = e.id ?? `${e.start}|${e.title ?? ''}`;
    const title = e.title || 'Untitled meeting';
    // the calendar event as Home opens one: its meeting page, the same as an upcoming call's
    const event = { id, title, start: e.start, end: e.end, item: e.item ?? null, link: e.link ?? null, recurring: !!e.recurring, platform, join: joinOf(e) ?? null, calendar: e.source ?? e.calendar ?? null };
    out.push({ id, title, start: e.start, end: e.end, platform, waitingOn, sources: from, state, event });
  }
  return out.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

// the line Home shows under the call. names: ['Granola'] or ['Granola', 'Zoom']
export function waitingLine({ state, waitingOn }) {
  const names = waitingOn.length > 1 ? `${waitingOn.slice(0, -1).join(', ')} or ${waitingOn.at(-1)}` : waitingOn[0];
  if (state === 'waiting') return `Waiting for your notes. They show up here once ${names} finishes them.`;
  if (state === 'late') return `No notes from ${names} yet. If ${names} did not record this call, none will come.`;
  return 'No notes for this call.';
}

// what a call's own page says while its notes are not filed: a heading and a line under it
export function callNotesText({ state, waitingOn }) {
  const names = waitingOn.length > 1 ? `${waitingOn.slice(0, -1).join(', ')} or ${waitingOn.at(-1)}` : waitingOn[0];
  if (state === 'waiting') return { title: `Notes from ${names} are on their way`, line: `${names} finishes its notes a few minutes after a call ends. They show here as soon as Quorum has them.` };
  if (state === 'late') return { title: `No notes from ${names} yet`, line: `If ${names} did not record this call, none will come. Check now asks again.` };
  return { title: 'No notes for this call', line: `${NONE_TIP} None of them is set up to file this call.` };
}

// a note filed from SAME_CALL_MS before a call's start to its end is the call's (the same test waitingCalls uses):
// filed [{ file, date }]. When several match, the one nearest the call's start: a note filed just before the end may be
// the next call's, back to back
export function callNoteFile(filed = [], { start, end } = {}) {
  const s = Date.parse(start ?? ''), e = Date.parse(end ?? '');
  if (Number.isNaN(s) || Number.isNaN(e)) return null;
  const hits = filed.map((n) => ({ file: n.file, t: Date.parse(n.date ?? '') })).filter((n) => n.file && n.t >= s - SAME_CALL_MS && n.t <= e);
  return hits.sort((a, b) => Math.abs(a.t - s) - Math.abs(b.t - s))[0]?.file ?? null;
}

// the tip on a call no connected tool files: where notes can come from
export const NONE_TIP = 'Quorum files notes from its own recording, Granola or Zoom My Notes.';
