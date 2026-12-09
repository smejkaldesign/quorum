// One calendar event, one note. Two sources that both recorded a meeting (Granola and Zoom My Notes, say) give it
// different ids, so the source_id dedupe cannot see that they are the same meeting. A note from another source counts
// as the same meeting when it starts within WINDOW of this one and the titles agree once normalized, or when one
// title is Zoom's default ("Alex's Zoom Meeting") and says nothing either way. A meeting with no title yet matches
// nothing: a time alone cannot tell back-to-back meetings apart. First save wins, as with source ids, and every
// source checks (Zoom, Granola, import_meeting).
// Within one source the test is stricter (sameCopy): one source can give a meeting two ids (Granola's note id and its
// public not_ id; Zoom's cloud summary and the agent's My Notes import), so a note from the same source is the same
// meeting only when its title is the same, it starts within COPY_MS and the recorder agrees when both name one (two people's notes of one call stay two notes). A note under the same id
// is the meeting itself, never a copy of it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { notesPending } from './meetingBody.mjs';

export const WINDOW_MS = 10 * 60 * 1000;
export const COPY_MS = 2 * 60 * 1000;
const field = (head, key) => { const m = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(head); if (!m) return null; const v = m[1].trim(); try { return String(JSON.parse(v)); } catch { return v.replace(/^"|"$/g, ''); } };
export const titleKey = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// titles that name no meeting: Zoom's defaults and a notetaker's untitled note
const generic = (t) => /zoom meeting$/.test(t) || /personal meeting room/.test(t) || /^(untitled|new)( (meeting|note|call))?( \d+)?$/.test(t) || /^(meeting|note|call)$/.test(t);
// the frontmatter keys that hold a meeting's id in its source; copy_ids holds the ids of copies merged into the note
// (rules/meetingCopies.js), space-separated
export const ID_FIELDS = ['granola_id', 'source_id', 'zoom_note_id'];
const unq = (v) => String(v ?? '').trim().replace(/^"|"$/g, '');
// the ids a note's frontmatter gives its meeting, from its raw head or from parsed props
export function idsOf(head) {
  const t = String(head ?? '');
  const ids = ID_FIELDS.flatMap((k) => [...t.matchAll(new RegExp(`^${k}:\\s*(.+)$`, 'gm'))].map((m) => unq(m[1])));
  const merged = /^copy_ids:\s*(.+)$/m.exec(t);
  return [...ids, ...(merged ? unq(merged[1]).split(/\s+/) : [])].filter(Boolean);
}
export function idsOfProps(props = {}) {
  const one = (v) => (Array.isArray(v) ? v : [v]).map(unq).filter(Boolean);
  return [...ID_FIELDS.flatMap((k) => one(props[k])), ...one(props.copy_ids).flatMap((v) => v.split(/\s+/))];
}
// the person who recorded a meeting (the participant marked recorder)
export const recorderOf = (head) => { const m = /^\s*-\s*"?(.+?)\s*\((?:recorder|creator)\)"?\s*$/m.exec(String(head ?? '')); return m ? m[1].replace(/^"|"$/g, '').trim().toLowerCase() : null; };

// two notes from one source that are copies of one meeting: { source, date (ms), title (titleKey), ids, recorder }
export function sameCopy(a, b) {
  if (!a || !b || a.source !== b.source || !a.title || a.title !== b.title || generic(a.title)) return false;
  if (Number.isNaN(a.date) || Number.isNaN(b.date) || Math.abs(a.date - b.date) > COPY_MS) return false;
  if (a.recorder && b.recorder && a.recorder !== b.recorder) return false;
  return !(a.ids ?? []).some((i) => (b.ids ?? []).includes(i));
}

const bodyAfter = (t) => { const close = t.startsWith('---') ? t.indexOf('\n---', 3) : -1; return close < 0 ? t : t.slice(t.indexOf('\n', close + 1) + 1); };
// every meeting note under the meetings folder: { file, source, date (ms), title, ids, recorder, pending }; transcripts
// are skipped. pending: another app's notetaker filed the meeting before its notes (meetingBody.mjs), so the note
// stands for nothing yet and a note with the notes in it is never left out for it. Quorum's own note of a call in
// progress is empty too, and still stands for the meeting
export function meetingIndex(root) {
  const out = [];
  if (!root || !existsSync(root)) return out;
  const walk = (dir, depth) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3 && !e.name.startsWith('.') && e.name !== 'transcripts') walk(p, depth + 1); continue; }
      if (!e.name.endsWith('.md')) continue;
      let text;
      try { text = readFileSync(p, 'utf8'); } catch { continue; }
      const head = text.slice(0, 2000);
      if (!head.startsWith('---') || /^type:\s*transcript\s*$/m.test(head)) continue;
      const when = Date.parse(field(head, 'date') ?? '');
      if (Number.isNaN(when)) continue;
      const source = field(head, 'source') ?? 'quorum';
      out.push({ file: p, source, date: when, title: titleKey(field(head, 'title')), ids: idsOf(head), recorder: recorderOf(head), pending: !/^quorum(-dev)?$/.test(source) && notesPending(bodyAfter(text)) });
    }
  };
  walk(root, 0);
  return out;
}

// the note another source already filed for this meeting, or a copy the same source filed under another id, or null.
// id and recorder are the incoming meeting's, when the source knows them
export function sameMeeting(index, { date, title, source, id = null, recorder = null }) {
  const when = Date.parse(date ?? '');
  if (Number.isNaN(when)) return null;
  const t = titleKey(title);
  if (!t) return null;
  const me = { source, date: when, title: t, ids: id ? [String(id)] : [], recorder: recorder ? String(recorder).toLowerCase() : null };
  const filed = index.filter((n) => !n.pending);
  return filed.find((n) => sameCopy(n, me)) ?? filed.find((n) => n.source !== source && n.title && Math.abs(n.date - when) <= WINDOW_MS && (n.title === t || generic(n.title) || generic(t) || (t.length > 5 && n.title.length > 5 && (n.title.includes(t) || t.includes(n.title))))) ?? null;
}

// a list of meeting rows with one row per meeting: of the copies one source filed under two ids, the row better(a, b)
// prefers stays (a row needs source, date, title, ids, recorder). Rows from different sources are left alone here.
// The row that stays lists the rows it stands for in copies
export function dropCopies(rows, better = () => false) {
  const out = [];
  for (const r of rows) {
    const me = { ...r, date: Date.parse(r.date ?? ''), title: titleKey(r.title) };
    const i = out.findIndex((o) => sameCopy(o.key, me));
    if (i < 0) { out.push({ row: r, key: me, copies: [] }); continue; }
    if (better(r, out[i].row)) out[i] = { row: r, key: me, copies: [...out[i].copies, out[i].row] };
    else out[i].copies.push(r);
  }
  return out.map((o) => (o.copies.length ? { ...o.row, copies: o.copies } : o.row));
}
