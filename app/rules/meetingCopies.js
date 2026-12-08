// Copies of one meeting: two notes one notetaker filed for the same meeting under two ids (Granola's note id and its
// public not_ id; Zoom's cloud summary and the agent's My Notes import). They carry the same source and title, start
// within two minutes of each other and name the same recorder when both name one (cli/sameMeeting.mjs sameCopy). Two
// meetings of one series start on different days, and two people's notes of one call name different recorders, so
// neither is a copy. The duplicate rules leave meeting notes out (rules/common.js meetingInstance); this rule is the
// one place a meeting note can go to the Trash, and only as an exact copy of another.
// Approve keeps the copy more notes link to, then the longer one; the links to the other point at it, any text only
// the other holds is added to it, and the other goes to the Trash (memorySetup.js dropcopy). When the kept note
// already holds the other's text the fix is safe to run on its own.
import { sameCopy, titleKey } from '../cli/sameMeeting.mjs';
import { bodyOf, finding, plural, quote, skipped } from './common.js';
import { confidentialSet } from './entities.js';
import { contentLines } from '../cli/meetingBody.mjs';

export const rule = { id: 'note.meeting-copy', version: 1, label: 'Duplicate meeting notes' };
// the share of the dropped copy's words the kept note must hold before the fix runs without a review
export const COVERED = 0.9;

const one = (v) => (Array.isArray(v) ? v[0] : v);
const str = (v) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v));
// a note as sameCopy reads it, or null when it is not an imported meeting note
export function copyEntry(props = {}) {
  const source = str(one(props.source)).trim();
  if (!source || source === 'quorum' || source === 'quorum-dev') return null;
  const date = Date.parse(str(one(props.date)));
  const title = titleKey(str(one(props.title)));
  if (Number.isNaN(date) || !title) return null;
  const ids = ['granola_id', 'source_id'].map((k) => str(one(props[k])).trim()).filter(Boolean);
  const people = Array.isArray(props.participants) ? props.participants.map(str) : [];
  const rec = people.find((p) => /\((recorder|creator)\)/.test(p));
  const recorder = rec ? rec.replace(/\s*<[^>]*>/, '').replace(/\s*\((recorder|creator)\)/, '').replace(/^"|"$/g, '').trim().toLowerCase() : null;
  return { source, date, title, ids, recorder };
}

// the words of a body's content lines: headings and a notetaker's stand-in lines say nothing either copy lacks
const wordsOf = (t) => new Set(contentLines(bodyOf(t)).join(' ').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
// the share of drop's words that keep holds: 1 when drop says nothing keep does not
export function covers(keepText, dropText) {
  const d = wordsOf(dropText);
  if (!d.size) return 1;
  const k = wordsOf(keepText);
  let both = 0;
  for (const w of d) if (k.has(w)) both++;
  return both / d.size;
}

export function run(ctx) {
  const { notes, graph = null } = ctx;
  const secret = confidentialSet(ctx);
  const live = notes.map((n) => ({ n, e: skipped(n) ? null : copyEntry(n.note?.props ?? {}) })).filter((x) => x.e);
  const buckets = new Map();
  for (const x of live) { const k = `${x.e.source}\n${x.e.title}`; (buckets.get(k) ?? buckets.set(k, []).get(k)).push(x); }
  const inbound = (r) => (graph ? graph.inbound(r).length : notes.find((n) => n.rel === r)?.inbound ?? 0);
  const out = [];
  for (const group of buckets.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.e.date - b.e.date || a.n.rel.localeCompare(b.n.rel));
    const used = new Set();
    for (let i = 0; i < group.length; i++) {
      if (used.has(i)) continue;
      const set = [group[i]];
      for (let j = i + 1; j < group.length; j++) if (!used.has(j) && set.every((s) => sameCopy(s.e, group[j].e))) { set.push(group[j]); used.add(j); }
      if (set.length < 2) continue;
      // copies on both sides of a confidential line are left for a person
      if (new Set(set.map((s) => secret(s.n))).size > 1) continue;
      const kept = [...set].sort((a, b) => inbound(b.n.rel) - inbound(a.n.rel) || b.n.text.length - a.n.text.length || a.n.rel.localeCompare(b.n.rel))[0];
      const drops = set.filter((s) => s !== kept);
      const safe = drops.every((d) => covers(kept.n.text, d.n.text) >= COVERED);
      const list = set.map((s) => s.n.rel).sort();
      const title = kept.n.note?.title ?? kept.n.rel;
      out.push(finding(rule, {
        key: list.join('\n'), target: kept.n.rel, notes: [kept.n.rel, ...drops.map((d) => d.n.rel)],
        title: `${plural(set.length, 'copy', 'copies')} of the meeting ${quote(title)}`,
        problem: `${kept.e.source[0].toUpperCase()}${kept.e.source.slice(1)} filed this meeting more than once under different ids, so it shows twice in your meetings and the agent reads it twice.`,
        proposal: `Keep ${quote(kept.n.rel)}${safe ? '' : ', add the text only the other copy holds to it'}, point the links to the other ${drops.length === 1 ? 'copy' : 'copies'} at it, and move ${drops.length === 1 ? 'that copy' : 'them'} to the Trash.`,
        evidence: [...list.map((r) => `Copy: ${r}`), `Same source, title and start time${kept.e.recorder ? `, recorded by ${kept.e.recorder}` : ''}`],
        meta: [['Copies', String(set.length)], ['Keep', kept.n.rel]],
        fix: { kind: 'ops', group: 'meeting-copies', ops: drops.map((d) => ({ op: 'dropcopy', rel: kept.n.rel, drop: d.n.rel })) },
        autoFix: safe,
      }));
    }
  }
  return out;
}
