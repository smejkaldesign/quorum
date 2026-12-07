// The follow-up pass of a bulk Approve (main.js followUp): which new review items a batch's own writes made, and the
// summary of the whole chain once its last batch ended. Pure, so the choices are tested on their own.

// the notes an item reads or writes: its ops and the notes its hashes cover (a finding's notes)
const relsOf = (item, notesOf) => new Set([...notesOf(item), ...Object.keys(item.hashes ?? {})]);

// the items the chain made: not there when the person approved (start), not run by an earlier round (ran), and touching
// a note one of the chain's batches wrote (touched). A note saved or a meeting recorded meanwhile does not count
export function freshItems(items, { start, ran, touched, notesOf }) {
  return items.filter((i) => !start.has(i.id) && !ran.has(i.id) && [...relsOf(i, notesOf)].some((r) => touched.has(r)));
}

// what the chain did: items fixed (and by the follow-ups), the items that failed with their top reasons, the new items
// left for the person (fresh, never counting one a follow-up already tried) and Needs review now (left)
export function chainSummary(chain, { fresh, left, at = Date.now() }) {
  const items = chain.flatMap((r) => r.items ?? []);
  const failed = items.filter((i) => i.status === 'error');
  const why = new Map();
  for (const i of failed) { const w = String(i.error ?? 'It could not be fixed').split('. ')[0]; why.set(w, (why.get(w) ?? 0) + 1); }
  return {
    at,
    fixed: items.filter((i) => i.status === 'success').length,
    followed: chain.filter((r) => r.round > 0).flatMap((r) => r.items ?? []).filter((i) => i.status === 'success').length,
    failed: failed.length,
    // the items that failed on their own (Blocked); one put back with another goes back to review
    blocked: failed.filter((i) => !i.rolledBack && !i.interrupted).length,
    reasons: [...why].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([text, n]) => ({ text, n })),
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
