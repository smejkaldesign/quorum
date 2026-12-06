import { DraftEvidence } from './MemoryDraft';
import { useEffect, useRef, useState } from 'react';
import type { PlanView } from './quorum';
import { IconCheck, IconChevron, IconClose } from './icons';
import { Modal, ModalActions } from './controls';
import { toast } from './Toasts';

// the ticks the person changed, as the ids main leaves out and the check-first ids it adds back
const ticks = (picks: Map<string, boolean>) => ({ exclude: [...picks].filter(([, on]) => !on).map(([id]) => id), include: [...picks].filter(([, on]) => on).map(([id]) => id) });

// what the filter above the plan shows: every group, the ones that start ticked, or the ones marked Needs review
type PlanFilter = 'all' | 'recommended' | 'review';
const FILTERS: [PlanFilter, string][] = [['all', 'All'], ['recommended', 'Recommended'], ['review', 'Review']];

// The bulk plan sheet (batchPlan.js): Approve on several items opens it at once with the loader, then shows what the
// batch will do as one list of groups, each with a one-line description and a count, folding open to its items, and
// what was merged, skipped or held back and why. Fixes a person should read first (batchPlan.js checkFirst) carry a
// Review badge, sort first and start ticked like the rest; on hover each is kept (the badge goes) or left out; the filter narrows the list to either kind, and Select all ticks
// or unticks every group the filter shows. Unticking plans again without it. Apply runs the plan as one batch with the
// progress banner; Cancel changes nothing. ids: the row ids picked. It also offers to save the plan as a note
export function BulkPlan({ ids, onClose, onApplied }: { ids: string[]; onClose: () => void; onApplied: () => void }) {
  const [view, setView] = useState<PlanView | null>(null);
  // the ticks the person changed: id -> on. Main leaves out every check-first item that is not ticked here
  const [picks, setPicks] = useState<Map<string, boolean>>(new Map());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [show, setShow] = useState<PlanFilter>('all');
  // Review groups the person checked (the badge goes, the group stays ticked) and the ones they left out of this batch
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  const [showOut, setShowOut] = useState(false);
  const [saveNote, setSaveNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef(0);
  // the first plan ticks every Needs review item, then plans again before the sheet shows it
  const seeded = useRef(false);
  useEffect(() => {
    const n = ++asked.current;
    const { exclude, include } = ticks(picks);
    window.quorum.fixPlan(ids, exclude, include).then((v) => {
      if (n !== asked.current) return;
      if (!seeded.current) {
        seeded.current = true;
        const review = v.groups.filter((g) => g.check).flatMap((g) => g.items.map((i) => i.id));
        if (review.length) { setPicks(new Map(review.map((id) => [id, true]))); return; }
      }
      setView(v); setError('');
    }).catch((e) => setError(String(e).replace(/^.*Error:\s*/, '')));
  }, [ids, picks]);
  const flip = (list: string[], on: boolean) => setPicks((s) => { const n = new Map(s); for (const id of list) n.set(id, on); return n; });
  const fold = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const apply = async () => {
    setBusy(true);
    try {
      const { exclude, include } = ticks(picks);
      const r = await window.quorum.fixPlanApply(ids, exclude, { saveNote }, include);
      toast(r.run ? `Applying ${r.run.items?.length ?? 0} ${r.run.items?.length === 1 ? 'fix' : 'fixes'} as one batch.${r.note ? ` Saved the plan as ${r.note}.` : ''}` : r.note ? `Saved the plan as ${r.note}. Nothing was applied.` : 'Nothing in the plan can run.');
      onApplied();
      onClose();
    } catch (e) { setError(String(e).replace(/^.*Error:\s*/, '')); setBusy(false); }
  };
  const notes = view ? [['Merged', view.merged], ['Skipped', view.skipped], ['Held back', view.held]] as const : [];
  const mixed = !!view && view.groups.some((g) => g.check && !checked.has(g.id)) && view.groups.some((g) => !g.check || checked.has(g.id));
  // Review groups first, then the rest in plan order; a group left out hides until Show left out
  const review = (g: { id: string; check?: boolean }) => !!g.check && !checked.has(g.id);
  const shown = !view ? [] : [...view.groups.filter(review), ...view.groups.filter((g) => !review(g))]
    .filter((g) => (show === 'all' || (show === 'review') === review(g)) && (showOut || !leftOut.has(g.id)));
  const outN = view ? view.groups.filter((g) => leftOut.has(g.id)).length : 0;
  // focus moves to the group's checkbox after Keep, and to the next row's after Leave out, so the keyboard stays in the list
  const focusBox = (id: string | undefined) => window.requestAnimationFrame(() => { if (id) document.getElementById(`bp-box-${id}`)?.focus(); });
  const keep = (g: { id: string }) => { setChecked((s) => new Set(s).add(g.id)); focusBox(g.id); };
  const leave = (g: { id: string; items: { id: string }[] }) => { const at = shown.findIndex((x) => x.id === g.id); flip(g.items.map((i) => i.id), false); setLeftOut((s) => new Set(s).add(g.id)); focusBox((shown[at + 1] ?? shown[at - 1])?.id); };
  // ticking a group, an item of it or Select all brings a left-out group back into the batch
  const tick = (ids: string[], on: boolean) => {
    flip(ids, on);
    if (on && view) setLeftOut((s) => { const n = new Set(s); for (const g of view.groups) if (g.items.some((i) => ids.includes(i.id))) n.delete(g.id); return n; });
  };
  const bring = (g: { id: string; items: { id: string }[] }) => { flip(g.items.map((i) => i.id), true); setLeftOut((s) => { const n = new Set(s); n.delete(g.id); return n; }); };
  const all = shown.flatMap((g) => g.items);
  const allOn = all.filter((i) => i.on).length;
  return (
    <Modal titleId="bulk-plan-title" title="Bulk accept plan" className="bulk-plan" onClose={busy ? undefined : onClose} locked={busy}>
      {/* one scrolling column for the whole plan; the title and the buttons stay in place */}
      <div className="bp-body">
      {!view
        ? <p className="bp-loading" role="status"><i className="run-spin" /> <span className="shimmer">Building your bulk accept plan...</span></p>
        : <>
            <p>{view.run ? `Quorum runs ${view.run} of ${view.total} ${view.total === 1 ? 'item' : 'items'} as one batch, in an order where each step can run. Undo on the batch puts every note back.` : view.groups.length ? 'Nothing is ticked. Tick a fix to add it to the batch.' : 'Nothing in this plan can run. The reasons are below.'}</p>
            {view.groups.length > 0 && (
              <div className="bp-bar">
                <label className="bp-all">
                  <input type="checkbox" checked={all.length > 0 && allOn === all.length} disabled={!all.length} ref={(el) => { if (el) el.indeterminate = allOn > 0 && allOn < all.length; }} onChange={(e) => tick(all.map((i) => i.id), e.target.checked)} />
                  Select all<span className="nf-count" aria-label={`${all.length} ${all.length === 1 ? 'item' : 'items'}`}>{all.length}</span>
                </label>
                {mixed && (
                  <select className="set-select" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as PlanFilter)}>
                    {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                )}
              </div>
            )}
            {shown.length > 0 && (
              <div className="bp-list" role="list">
                {shown.map((g) => {
                  const on = g.items.filter((i) => i.on).length;
                  const line = (g.check && g.reason) || g.about;
                  const out = leftOut.has(g.id);
                  return (
                    <div key={g.id} className={`bp-group${out ? ' out' : ''}`} role="listitem">
                      <div className="bp-row">
                        <input type="checkbox" id={`bp-box-${g.id}`} aria-label={g.label} checked={on > 0} ref={(el) => { if (el) el.indeterminate = on > 0 && on < g.items.length; }} onChange={(e) => tick(g.items.map((i) => i.id), e.target.checked)} />
                        <span className="bp-label">{g.label}{line && <span className="bp-about" title={line}>{line}</span>}</span>
                        {/* a Review group: on hover, keep it (the badge goes) or leave it out of this batch */}
                        {out
                          ? <button className="pill bp-bring" onClick={() => bring(g)}>Add back</button>
                          : review(g) && (
                            <span className="bp-acts">
                              <button className="icon-btn mh-icon mh-yes" aria-label={`Keep: ${g.label}`} data-tip="Keep it in the batch" onClick={() => keep(g)}><IconCheck width={14} height={14} /></button>
                              <button className="icon-btn mh-icon mh-no" aria-label={`Leave out: ${g.label}`} data-tip="Leave it out of this batch" onClick={() => leave(g)}><IconClose width={14} height={14} /></button>
                            </span>
                          )}
                        {review(g) && !out && <span className="nf-status review">Review</span>}
                        <span className="nf-count" aria-label={`${g.items.length} ${g.items.length === 1 ? 'item' : 'items'}`}>{g.items.length}</span>
                        <button className={`icon-btn conn-fold${open.has(g.id) ? ' open' : ''}`} aria-expanded={open.has(g.id)} aria-label={open.has(g.id) ? `Hide items: ${g.label}` : `Show items: ${g.label}`} onClick={() => fold(g.id)}><IconChevron width={14} height={14} /></button>
                      </div>
                      {open.has(g.id) && (
                        <ul className="bp-items">
                          {g.items.map((i) => (
                            <li key={i.id}>
                              <label><input type="checkbox" checked={i.on} onChange={(e) => tick([i.id], e.target.checked)} /> <span>{i.line}</span></label>
                              {i.notes.length > 0 && <span className="bp-notes" data-tip={i.notes.join(', ')}>{i.notes.length === 1 ? i.notes[0] : `${i.notes.length} notes`}</span>}
                              {i.draft && <DraftEvidence draft={i.draft} compact />}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {outN > 0 && <button className="text-btn bp-out-toggle" onClick={() => setShowOut((o) => !o)}>{showOut ? 'Hide' : 'Show'} {outN} left out</button>}
            {notes.map(([label, xs]) => xs.length > 0 && (
              <details key={label} className="bp-why">
                <summary>{label} <span className="nf-count">{xs.length}</span></summary>
                <ul>{xs.map((x) => <li key={`${label}${x.id}`}><strong>{x.title}</strong> {x.reason}</li>)}</ul>
              </details>
            ))}
            <label className="bp-save"><input type="checkbox" checked={saveNote} onChange={(e) => setSaveNote(e.target.checked)} /> Save as a note in the Quorum folder</label>
          </>}
      {error && <p className="set-error" role="alert">{error}</p>}
      </div>
      <ModalActions>
        <button className="pill" autoFocus disabled={busy} onClick={onClose}>Cancel</button>
        <button className="pill primary" disabled={busy || !view || (!view.run && !saveNote)} onClick={apply}>{busy ? 'Starting...' : 'Apply'}</button>
      </ModalActions>
    </Modal>
  );
}

// Mark confidential on a note or a folder: one of the values the vault already uses, or a new one
export function ConfidentialMark({ rel, dir, onClose, onDone }: { rel: string; dir: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [values, setValues] = useState<string[] | null>(null);
  const [pick, setPick] = useState('');
  const [fresh, setFresh] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { window.quorum.confidentialMarks().then((m) => { setValues(m.values); setPick(m.values[0] ?? ''); }).catch(() => setValues([])); }, []);
  const value = (pick === '' ? fresh : pick).trim();
  const save = async () => {
    setBusy(true);
    try { onDone(await window.quorum.confidentialMark(rel, dir, value)); onClose(); } catch (e) { setError(String(e).replace(/^.*Error:\s*/, '')); setBusy(false); }
  };
  const name = rel.split('/').pop()!.replace(/\.md$/i, '');
  return (
    <Modal titleId="conf-mark-title" title={`Mark ${dir ? 'folder' : 'note'} confidential`} onClose={onClose} locked={busy}>
      <p>{dir ? `Every note in ${name} counts as confidential: the agent never reads it, and sync and sharing leave it out. Quorum keeps this mark in its settings and writes nothing into the vault.` : `Quorum adds confidential: to the frontmatter of ${name}. The agent never reads it, and sync and sharing leave it out.`}</p>
      <div className="conf-values" role="radiogroup" aria-label="Value">
        {(values ?? []).map((v) => <label key={v}><input type="radio" name="conf-value" checked={pick === v} onChange={() => setPick(v)} /> {v}</label>)}
        <label><input type="radio" name="conf-value" checked={pick === ''} onChange={() => setPick('')} /> New value</label>
        {pick === '' && <input className="set-field" autoFocus value={fresh} placeholder="For example: personal" maxLength={40} onChange={(e) => setFresh(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && value) save(); }} />}
      </div>
      {error && <p className="set-error" role="alert">{error}</p>}
      <ModalActions>
        <button className="pill" autoFocus disabled={busy} onClick={onClose}>Cancel</button>
        <button className="pill primary" disabled={busy || !value || values === null} onClick={save}>Mark confidential</button>
      </ModalActions>
    </Modal>
  );
}
