// The follow-up pass of a bulk Approve (main.js followUp): which new review items a batch's own writes made, and the
// summary of the whole chain once its last batch ended. Pure, so the choices are tested on their own.

// the notes an item reads or writes: its ops and the notes its hashes cover (a finding's notes)
const relsOf = (item, notesOf) => new Set([...notesOf(item), ...Object.keys(item.hashes ?? {})]);

// the items the chain made: not there when the person approved (start), not run by an earlier round (ran), and touching
// a note one of the chain's batches wrote (touched). A note saved or a meeting recorded meanwhile does not count
export function freshItems(items, { start, ran, touched, notesOf }) {
  return items.filter((i) => !start.has(i.id) && !ran.has(i.id) && [...relsOf(i, notesOf)].some((r) => touched.has(r)));
}

// the next follow-up round's items: the approved items still in review (waiting, read by id, so archived ones come
// too) that no batch of this chain has run yet (ran: fixed or failed), and the round runs as the person's. With none
// of those left, the new safe items Quorum picked, as its own (auto); they wait a round rather than run under the
// person's name
export function roundItems({ waiting = [], safe = [], approved = new Set(), ran = new Set() }) {
  const held = waiting.filter((i) => approved.has(i.id) && !ran.has(i.id));
  if (held.length) return { items: held, auto: false };
  return { items: safe.filter((i) => !approved.has(i.id)), auto: true };
}

// what the chain did: items fixed (and by the follow-ups), the items that failed with their top reasons, the new items
// left for the person (fresh, never counting one a follow-up already tried) and Needs review now (left)
// waiting: the approved items the chain could not run, each { reason } from the planner (held or skipped)
export function chainSummary(chain, { fresh, left, waiting = [], at = Date.now() }) {
  const items = chain.flatMap((r) => r.items ?? []);
  const failed = items.filter((i) => i.status === 'error');
  const why = new Map();
  for (const i of failed) { const w = String(i.error ?? 'It could not be fixed').split('. ')[0]; why.set(w, (why.get(w) ?? 0) + 1); }
  const waits = new Map();
  for (const w of waiting) { const t = String(w.reason ?? 'It needs your decision').split('. ')[0]; waits.set(t, (waits.get(t) ?? 0) + 1); }
  return {
    at,
    fixed: items.filter((i) => i.status === 'success').length,
    followed: chain.filter((r) => r.round > 0).flatMap((r) => r.items ?? []).filter((i) => i.status === 'success').length,
    failed: failed.length,
    // the items that failed on their own (Blocked); one put back with another goes back to review
    blocked: failed.filter((i) => !i.rolledBack && !i.interrupted).length,
    reasons: [...why].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([text, n]) => ({ text, n })),
    // the approved items no batch could run, with the top reasons: these need the person
    waiting: waiting.length,
    waitReasons: [...waits].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([text, n]) => ({ text, n })),
    fresh,
    left,
  };
}

// one key's messages at most every ms while live, with the latest value; a message that is not live goes at once and
// drops the one waiting. send(value); live(value) says whether it may wait
export function throttled(send, live, ms) {
  const timers = new Map();
  const latest = new Map();
  return (key, value) => {
    latest.set(key, value);
    if (live(value)) {
      if (timers.has(key)) return;
      timers.set(key, setTimeout(() => { timers.delete(key); send(latest.get(key)); latest.delete(key); }, ms));
      return;
    }
    const t = timers.get(key);
    if (t) { clearTimeout(t); timers.delete(key); }
    latest.delete(key);
    send(value);
  };
}
