import { useEffect, useRef, useState } from 'react';
import type { CalendarEvent, TodayCall } from './quorum';
import { callNotesText } from '../todayCalls.js';
import { settle } from './settle';

const EVERY_MS = 30000;
// a burst of vault writes (a sync pull, the keeper filing notes) reads once, this long after the last one
const SETTLE_MS = 500;

// The notes of a call that has ended, on the call's own page, while no note is filed for it: which tool files them and
// whether they are still on the way (todayCalls.js), with Check now, which asks those tools again. The page reads
// again every 30 seconds and after vault changes settle; once the call's note is filed it opens in place of the page
export function CallNotes({ event, onNote }: { event: CalendarEvent; onNote: (file: string) => void }) {
  const [call, setCall] = useState<TodayCall | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const opened = useRef(onNote);
  useEffect(() => { opened.current = onNote; });
  const read = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let live = true;
    read.current = async () => {
      const file = await window.quorum.callNote({ start: event.start, end: event.end }).catch(() => null);
      if (!live) return;
      if (file) { live = false; opened.current(file); return; }
      const calls = await window.quorum.calendarTodayCalls().catch(() => [] as TodayCall[]);
      if (live) setCall(calls.find((c) => c.id === event.id) ?? null);
    };
    read.current();
    const t = window.setInterval(() => read.current(), EVERY_MS);
    const later = settle(() => read.current(), SETTLE_MS);
    const off = window.quorum.onVaultChanged(later.poke);
    return () => { live = false; window.clearInterval(t); later.cancel(); off(); };
  }, [event.id, event.start, event.end]);
  if (!call) return null;
  const text = callNotesText(call);
  const check = async () => {
    setChecking(true); setError('');
    const rs = await Promise.all(call.sources.map((id) => window.quorum.sourceSync(id).catch((e): { error?: string } => ({ error: String(e) }))));
    // an import already running is checking now, which is what was asked
    const failed = rs.find((r) => r?.error && !/already running/i.test(r.error));
    if (failed?.error) setError(failed.error);
    await read.current();
    setChecking(false);
  };
  return (
    <section className="mp-section call-notes" role="status" aria-busy={checking}>
      <h2 className={call.state === 'waiting' ? 'shimmer' : undefined}>{text.title}</h2>
      <p className="muted">{text.line}</p>
      {call.sources.length > 0 && <p className="mp-prep-foot"><button className="up-all" disabled={checking} onClick={check}>{checking ? 'Checking…' : 'Check now'}</button></p>}
      {error && <p className="set-error" role="alert">{error}</p>}
    </section>
  );
}
