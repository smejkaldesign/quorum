import { useCallback, useEffect, useRef, useState } from 'react';
import { batchSummary } from './batchSummary';
import type { MissingLink } from './quorum';
// every Quorum agent row shows the blue mark; review state shows through the badges and counts
import markReview from '../assets/quorum-mark.png';
import { HEALTH_SORTS, archiveAllPlan, bulkParts, categoryCounts, countsLine, healthEntries, healthList, issueMeta, keepPicked, pickedTypes, runItemIds, runsShown, shownFindings, typeOptions, type HealthEntry, type HealthSort, type Issue } from '../memoryHealth.js';
import { IconArchive, IconCheck, IconChevron, IconClose, IconReset, IconStop } from './icons';
import { batchCancelled, lastFailures } from '../fixFailures.js';
import { FixError } from './FixError';
import { openReport } from './issueReport';
import { PickMenu, SearchButton, SearchField } from './FilterBar';
import { BulkPick, DismissButton, IssueParts, ReviewDetails, RowMenu, RunBanner, StatusSwap, UndoMenu, ViewButton, ago, runStatus, type ItemStatus } from './NotificationsView';
import type { FeedRow, FixRun, FixSummary, MemoryDraft, MemoryFinding } from './quorum';
// the last chain summary this Mac showed, so it shows once
const SUMMARY_SEEN = 'quorum.fixSummarySeen';
// where focus was when the summary opened on its own, so it goes back there when the summary closes
let summaryFrom: HTMLElement | null = null;
const rememberFocus = () => { summaryFrom = document.activeElement instanceof HTMLElement ? document.activeElement : null; };
const restoreFocus = () => { const back = summaryFrom; summaryFrom = null; back?.focus(); };
// a chain's summary, once per Mac: shown unless this Mac showed it already
const showSummary = (r: FixRun, show: (s: FixSummary) => void) => {
  if (!r.summary) return;
  const seen = `${r.id}:${r.summary.at}`;
  if (localStorage.getItem(SUMMARY_SEEN) === seen) return;
  localStorage.setItem(SUMMARY_SEEN, seen);
  rememberFocus();
  show(r.summary);
};
import { FindingDetails, findingId, findingSays, openNote } from './MemoryFindings';
import { DraftEvidence } from './MemoryDraft';
import { ConfirmModal } from './ConfirmModal';
import { toast } from './Toasts';
import { toastWhenFixed, waitFix } from './fixToast';
export { toastWhenFixed, waitFix };
import { Modal, ModalActions, Segmented } from './controls';
import { BulkPlan } from './BulkPlan';
import { feedCounts, onFeedChange } from './feedEvents';
import { AgentActivityBanner, WorkBanner } from './WorkBanner';
import { CatchupNudge, CatchupSummary } from './Catchup';
import { NO_SELECTION, bulkView, dropAcross, selectedIds, toggleAcross, toggleOne, togglePage, type BulkSel } from './bulkSelect';
import { settle } from './settle';

// Memory health: one list of everything that waits on the memory, in the same list pattern as Notifications: links
// that point at a note that does not exist (one row per missing note), the review rules' findings, past fixes to check,
// the ignore rules Quorum proposes, and the fixes Quorum ran. Every row has the same parts and the same bulk actions
// (memoryHealth.js healthEntries). Each row states the issue, the problem it causes, what fixing it does and the
// recommended action, with Approve (take the recommendation), Archive (leave it as it is) and View (open the note).
// The same items wait in Notifications under Needs review. Nothing changes without a click.

// declined links used to be kept in this window's storage; they move to Quorum's data folder once, so Notifications
// and the Memory tree leave them out too
const OLD_LEFT_KEY = 'quorum.linksLeft';
export async function migrateLeft() {
  let keys: string[] = [];
  try { keys = JSON.parse(localStorage.getItem(OLD_LEFT_KEY) ?? '[]'); } catch {}
  if (!Array.isArray(keys) || !keys.length) return;
  await window.quorum.vaultLinksLeft(keys.map(String), true);
  try { localStorage.removeItem(OLD_LEFT_KEY); } catch {}
}
// the declined links, from the flags main puts on each missing link
export const leftOf = (items: MissingLink[]) => new Set(items.filter((m) => m.left).map((m) => m.target.toLowerCase()));

// Approve or Decline one issue, shared with the review banner and Notifications; answers with a line saying what changed
// Approve starts the fix as a run (main.js startFixes); the answer says it started. waitFix resolves with the run once
// it has finished (fixToast.ts)
export const acceptIssue = async (issue: Issue) => {
  // nothing starts when the issue is gone: the links were fixed or the note was written since the list loaded
  if (!(await window.quorum.fixStart([issue.key])).length) throw new Error(`“${issue.target}” no longer needs a fix`);
  return `Fixing “${issue.target}”`;
};
// Dismiss: marked reviewed, nothing changes, and the issue moves to Dismissed
// Archive on an issue sets it aside without fixing it; it lists under Archived, read Dismissed, until moved back
export const dismissIssue = async (issue: Issue) => { await window.quorum.activityArchive([{ id: `r:link:${issue.key}` }], true); return 'Archived without fixing it'; };
const CHANGED = 'quorum:activity-changed';

// All (the default), Unread and Archived, the same bar and the same read and archive marks as Notifications; Needs
// review narrows All to the items waiting for a decision. Decided items list under Archived: a fix once it finished
// (Accepted or Failed), an issue archived without fixing it (Dismissed). Every item the quality gate (qualityGate.js)
// lets through lists in Needs review; one that needs the agent says what Approve has the agent do
type Tab = 'all' | 'unread' | 'archived';
const issueId = (key: string) => `r:link:${key}`;
// the gate has no verdicts and no check runs: the person cancelled the first check
const STOPPED = 'The memory check stopped before it finished. Press Check again to run it.';
const runId = (r: FixRun) => `f:${r.id}`;
// the link keys a run holds: a batch holds each of its link items, a fix one link
const runKeys = (r: FixRun) => (r.kind === 'batch' ? (r.items ?? []).filter((i) => i.kind === 'link').map((i) => i.key) : [r.key]);
// the failed fixes whose error the person dismissed on this Mac, as run id and link key
const ERRORS_SEEN = 'quorum.fixErrorsSeen';
const seenKey = (run: string, key: string) => `${run}|${key}`;
// the rows listed at first; Show more adds as many again
const PAGE = 50;

export function LinkHealth({ focus, isLive, onReview, onClose, onChanged }: {
  focus: string | null; isLive: (rel: string) => boolean; onReview: (issue: Issue) => void; onClose: () => void; onChanged: () => void;
}) {
  const [items, setItems] = useState<MissingLink[] | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [review, setReviewOnly] = useState(false);
  // Blocked: the items whose latest fix failed, apart from Needs review. The two filters exclude each other
  const [blockedOnly, setBlockedOnly] = useState(false);
  const setReview = (v: boolean | ((r: boolean) => boolean)) => { setReviewOnly((r) => { const n = typeof v === 'function' ? v(r) : v; if (n) setBlockedOnly(false); return n; }); };
  // the Type filter's picks: link categories and review rules (memoryHealth.js typeOptions)
  const [rawCats, setCats] = useState<string[]>([]);
  // newest first: every kind sorts by its own time, and a fixed item keeps its place (memoryHealth.js healthEntries)
  const [sort, setSort] = useState<HealthSort>('recent');
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [bulk, setBulk] = useState<BulkSel>(NO_SELECTION);
  const [shownN, setShownN] = useState(PAGE);
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [runs, setRuns] = useState<FixRun[]>([]);
  // the runs as they are now, for event handlers that outlive a render
  const runsRef = useRef<FixRun[]>([]);
  useEffect(() => { runsRef.current = runs; }, [runs]);
  // the review rules' findings (rules/index.js), listed with the link issues
  const [findings, setFindings] = useState<MemoryFinding[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MemoryDraft>>({});
  // the notes a person unticked in a grouped finding, by finding key; Approve runs on the ticked ones
  const [unticked, setUnticked] = useState<Record<string, string[]>>({});
  const ticked = (f: MemoryFinding) => f.notes.filter((r) => !(unticked[f.key] ?? []).includes(r));
  const tick = (f: MemoryFinding, rel: string) => setUnticked((u) => { const cur = u[f.key] ?? []; return { ...u, [f.key]: cur.includes(rel) ? cur.filter((r) => r !== rel) : [...cur, rel] }; });
  // the quality gate: whether a vault's first check is still running, or stopped before it finished
  const [gate, setGate] = useState<{ checking: boolean; stopped: boolean }>({ checking: false, stopped: false });
  // the memory engine stopped several times and Quorum waits before it starts it again
  const [engineError, setEngineError] = useState<string | null>(null);
  // the row ids whose Approve was pressed: a spinner in place of the button until their run takes over
  const [approving, setApproving] = useState<Set<string>>(new Set());
  // the runs that failed while this page was open: their error is announced once, the kept ones read as status
  const [endedHere, setEndedHere] = useState<Set<string>>(new Set());
  // the failed fixes whose error was dismissed; the error stays on its item until then
  const [seen, setSeen] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(ERRORS_SEEN) ?? '[]')); } catch { return new Set(); } });
  const dismissError = (run: string, key: string) => setSeen((s) => {
    const n = new Set([...s, seenKey(run, key)]);
    try { localStorage.setItem(ERRORS_SEEN, JSON.stringify([...n].slice(-200))); } catch { /* the error just shows again next time */ }
    return n;
  });
  // the Type filter offers the link categories and the rules with findings on this tab; a pick no longer offered goes
  const typeList = typeOptions(findings, { archived: tab === 'archived' });
  const cats = keepPicked(rawCats, typeList);
  useEffect(() => { if (cats !== rawCats) setCats(cats); }, [cats, rawCats]);
  // Archive all N shown: the confirm sheet is open
  const [confirmAll, setConfirmAll] = useState(false);
  // the read and archive marks Notifications keeps for these items
  const [marks, setMarks] = useState<{ unread: Set<string>; archived: Set<string> }>({ unread: new Set(), archived: new Set() });
  // the latest bulk Approve, read from the runs Quorum keeps, so its progress shows again after leaving and coming back.
  // Dismiss hides it on this Mac
  const [hiddenBatch, setHiddenBatch] = useState<string | null>(() => { try { return localStorage.getItem('quorum.hiddenBatch'); } catch { return null; } });
  // the bulk plan sheet: Approve on several items, by their row ids
  const [plan, setPlan] = useState<{ ids: string[] } | null>(null);
  // Needs review as main counts it (memory-review-count), the same number as the Memory health button and the tree
  // null until the first read, so the healthy state never shows before the count arrives
  const [reviewN, setReviewN] = useState<number | null>(null);
  // when the last check of the vault ran, and whether Apply memory fixes on its own is on, for the healthy state
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [autoOn, setAutoOn] = useState(false);
  // the summary of a bulk Approve and its follow-ups, once the last batch ended (main.js followUp)
  const [summary, setSummary] = useState<FixSummary | null>(null);
  // a bulk Approve whose follow-up pass still runs (a batch of it ended, its summary is not in yet) is not done, so the
  // healthy state waits for it
  const [following, setFollowing] = useState(false);
  // the summary opens on its own when a chain ends, so focus goes back where it was when it closes
  useEffect(() => { if (!summary) restoreFocus(); }, [summary]);
  // the past fixes and the rules Quorum proposes that wait in Needs review, from the activity feed
  const [others, setOthers] = useState<FeedRow[]>([]);
  // focus lands on the heading when the last-run card is dismissed
  const headRef = useRef<HTMLHeadingElement>(null);
  const load = useCallback((fresh = false) => {
    window.quorum.activityFeed({ kinds: ['memory-health'], review: true, tab: 'all', limit: 5000 })
      .then((p) => setOthers(p.items.filter((r) => !r.fixRun && (r.review?.kind === 'past-fix' || r.review?.kind === 'ignore')))).catch(() => {});
    window.quorum.fixRuns().then(setRuns).catch(() => {});
    window.quorum.getSettings().then((s) => setAutoOn(s.memoryAutoApply === true)).catch(() => {});
    window.quorum.memoryFindings().then((r) => { setCheckedAt(Math.max(r.last?.at ?? 0, r.lastFull ?? 0) || null); setFindings(r.findings.filter((f) => !f.held)); setDrafts(r.drafts ?? {}); setEngineError(r.engineError ?? null); }).catch(() => {});
    window.quorum.memoryGate().then((g) => setGate({ checking: g.checking, stopped: !!g.stopped })).catch(() => {});
    const q = { kinds: ['memory-health' as const], limit: 5000, idsOnly: true as const };
    Promise.all([window.quorum.activityFeed({ ...q, tab: 'all' }), window.quorum.activityFeed({ ...q, tab: 'archived' })])
      .then(([a, z]) => setMarks({ unread: new Set(a.items.filter((r) => r.unread).map((r) => r.id)), archived: new Set(z.items.map((r) => r.id)) })).catch(() => {}); return window.quorum.vaultLinkHealth(fresh).then(setItems); }, []);
  useEffect(() => { migrateLeft().finally(() => load()); }, [load]);
  // a chain that ended while Memory health was closed shows its summary the next time it opens
  useEffect(() => { window.quorum.fixRuns().then((rs) => { const last = rs.filter((r) => r.round === 0 && r.summary).sort((x, y) => y.summary!.at - x.summary!.at)[0]; if (last) showSummary(last, setSummary); }).catch(() => {}); }, []);
  // the count reads the same counts as the Memory health button and refreshes on the same changes, so the two agree
  useEffect(() => { const read = () => { feedCounts().then((c) => setReviewN(c.review.total)).catch(() => {}); }; read(); return onFeedChange(read); }, []);
  // a batch writes many notes in a row; while a fix runs the list reloads from vault changes at most every 3 seconds,
  // and otherwise once the changes settle for half a second
  useEffect(() => {
    let timer: number | null = null;
    const later = settle(() => load(), 500);
    let lastAt = 0;
    const off = window.quorum.onVaultChanged(() => {
      const busyNow = runsRef.current.some((r) => r.status === 'queued' || r.status === 'running');
      if (!busyNow) { later.poke(); return; }
      if (timer !== null) return;
      timer = window.setTimeout(() => { timer = null; lastAt = Date.now(); load(); }, Math.max(0, 3000 - (Date.now() - lastAt)));
    });
    return () => { off(); if (timer !== null) clearTimeout(timer); later.cancel(); };
  }, [load]);
  // a run's progress, and the list again once it ends
  // the Approve mark of every item the run holds gives way to the run: a batch reports under its own key, so its items
  // are read from the run, or their spinner would stay after the run ended
  useEffect(() => window.quorum.onFixRun((r) => {
    // a chain's summary shows once, on the Mac where it ran
    if (r.round != null && (r.status === 'success' || r.status === 'error')) setFollowing(!(r.round === 0 && r.summary));
    if (r.round === 0) showSummary(r, setSummary);
    setRuns((xs) => [r, ...xs.filter((x) => x.id !== r.id)]); setApproving((ks) => { const held = runItemIds(r).filter((k) => ks.has(k)); if (!held.length) return ks; const n = new Set(ks); for (const k of held) n.delete(k); return n; }); if (r.status === 'error') setEndedHere((s) => new Set([...s, r.id])); if (r.status === 'success' || r.status === 'error') { load(); window.setTimeout(() => load(), 8300); } }), [load]);
  // an issue answered in Notifications leaves this list too: both read the same issues
  useEffect(() => { const go = () => { load(); }; window.addEventListener(CHANGED, go); return () => window.removeEventListener(CHANGED, go); }, [load]);
  useEffect(() => { if (focus) document.getElementById(`lh-${focus.toLowerCase()}`)?.scrollIntoView({ block: 'center' }); }, [focus, items]);
  // a new tab, filter, sort or search starts again at the first page with nothing picked
  useEffect(() => { setBulk(NO_SELECTION); setShownN(PAGE); }, [tab, review, blockedOnly, cats, q, sort]);

  const all = (items ?? []).filter((m) => !m.held);
  const left = leftOf(all);
  const counts = categoryCounts(all, left);
  // the row ids each queued or running fix holds: an item being fixed keeps its row and place, working, until its run
  // ends; then the run lists at the item's time (memoryHealth.js runAt)
  const liveRuns = new Map(runs.filter((r) => r.status === 'queued' || r.status === 'running').flatMap((r) => runItemIds(r).map((id) => [id, r] as const)));
  const types = pickedTypes(cats);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const issuesOf = (side: 'open' | 'left') => (types.issues ? healthList(all, { tab: side, categories: types.links, q, sort, left }) : []);
  // past fixes, proposed rules and fix runs list when no Type filter is on
  const othersOpen = cats.length ? [] : others.filter((r) => has(r.summary.line));
  // every item that lists, open or archived: a run that holds only these shows through their rows (runsShown)
  const present = new Set([...all.map((m) => issueId(m.target.toLowerCase())), ...findings.map((f) => findingId(f.key)), ...others.map((r) => r.id)]);
  const ran = cats.length ? [] : runsShown(runs, present).filter((r) => has(r.target));
  type Entry = HealthEntry<FixRun, MemoryFinding, FeedRow>;
  // an item whose newest fix failed (a stopped one goes back to review) is Blocked until it is fixed or dismissed
  const failures = lastFailures(runs);
  // only an item that failed on its own; one put back with another, never started or cut off by a quit is back in review
  const isBlocked = (e: Entry) => { const f = e.kind === 'run' ? null : failures.get(e.id); return !!f && f.own && !f.cancelled; };
  const unreadOf = (e: Entry) => marks.unread.has(e.id) || (e.kind === 'other' && e.row.unread);
  // All: every kind in one list, newest first by default. Needs review keeps the items waiting for a decision; Archived
  // lists the fixes set aside and the items archived without fixing them
  const lively = healthEntries({ issues: issuesOf('open'), runs: ran.filter((r) => !marks.archived.has(runId(r))), findings: shownFindings(findings, { archived: false, q, picked: cats }), others: othersOpen, sort });
  const entries: Entry[] = gate.checking ? [] : tab === 'archived'
    ? healthEntries({ issues: issuesOf('left'), runs: ran.filter((r) => marks.archived.has(runId(r))), findings: shownFindings(findings, { archived: true, q, picked: cats }), sort })
    : review ? lively.filter((e) => e.kind !== 'run' && !isBlocked(e) && (tab !== 'unread' || unreadOf(e)))
    : blockedOnly ? lively.filter((e) => isBlocked(e) && (tab !== 'unread' || unreadOf(e)))
      : tab === 'unread' ? lively.filter(unreadOf) : lively;
  const unreadN = lively.filter(unreadOf).length;
  const blockedN = lively.filter(isBlocked).length;
  // the newest bulk Approve's banner: two or more items. One item approved on its own shows its progress in its row
  // an item whose newest fix failed or was cancelled shows why on its row until it is dismissed (fixFailures.js), from
  // failures above
  const listOf = (b: string) => runs.filter((r) => r.batch === b && !r.undoneAt).flatMap((r) => (r.kind === 'batch' ? batchItems(r) : [r]));
  const lastBatch = [...new Set(runs.filter((r) => r.batch).sort((a, b) => b.queuedAt - a.queuedAt).map((r) => r.batch!))].find((b) => listOf(b).length > 1) ?? null;
  const bulkList = lastBatch ? listOf(lastBatch) : [];
  const bulkOne = runs.find((r) => r.batch === lastBatch && r.kind === 'batch');
  const bulkShown = !!lastBatch && lastBatch !== hiddenBatch && bulkList.length > 1;
  // the running planned batch shows here (bulk) or in its row (one item), never in a second banner. Fixes run one at a
  // time, so at most one batch runs
  const planNow = runs.find((r) => r.kind === 'batch' && r.status === 'running');
  const batchLive = !!planNow && ((bulkShown && planNow.batch === lastBatch) || (planNow.items?.length ?? 0) < 2);
  // the Fixing line under the heading: the fix working now, or the next one waiting, when the bulk banner does not show it
  const nowFixing = [...runs].filter((r) => (r.status === 'running' || r.status === 'queued') && !(bulkShown && r.batch === lastBatch)).sort((a, b) => (a.status === 'running' ? 0 : 1) - (b.status === 'running' ? 0 : 1) || a.queuedAt - b.queuedAt)[0] ?? null;
  const fixingName = (r: FixRun) => { const ks = runKeys(r); return ks.length === 1 ? all.find((m) => m.target.toLowerCase() === ks[0])?.target ?? r.items?.[0]?.title ?? r.target : r.items?.length === 1 ? r.items[0].title : r.target; };
  // Stop: the run ends before its next step and puts back every note it changed; an item whose run already ended
  // (or never started) just leaves its working state
  const stopFix = async (r: FixRun | null, ids: string[]) => {
    setApproving((ks) => { const n = new Set(ks); for (const k of [...ids, ...(r ? runItemIds(r) : [])]) n.delete(k); return n; });
    if (r) await window.quorum.fixCancel(r.id).catch(() => 0);
    load();
  };
  // a press on Approve shows the spinner until the call answers; the item's run takes over from there
  const pressing = async (id: string, go: () => Promise<void>) => {
    setApproving((s) => new Set([...s, id]));
    try { await go(); } finally { setApproving((s) => { const n = new Set(s); n.delete(id); return n; }); }
  };
  const decideOther = async (r: FeedRow, v: 'approve' | 'dismiss') => {
    const { failed } = await window.quorum.activityReview([{ kind: r.review!.kind, abs: r.target.abs, key: r.review!.key }], v);
    await after(failed.length ? failed[0].error : r.review!.kind === 'past-fix' ? (v === 'approve' ? 'Approved the corrective fix' : 'Kept the fix') : v === 'approve' ? 'Stopped flagging them' : 'Archived it');
  };
  const archiveOther = async (r: FeedRow, on: boolean) => { await window.quorum.activityArchive([{ id: r.id }], on).catch(() => 0); await after(on ? 'Archived it' : 'Moved back to review'); };
  // Archive all N shown, in Needs review: every item the filters show, on every page (memoryHealth.js archiveAllPlan)
  const allShown = archiveAllPlan(review && tab !== 'archived' && !gate.checking ? {
    issues: entries.flatMap((e) => (e.kind === 'issue' ? [e.issue] : [])),
    findings: entries.flatMap((e) => (e.kind === 'finding' ? [e.finding] : [])),
    others: entries.flatMap((e) => (e.kind === 'other' ? [e.row] : [])),
  } : {});
  const archiveAll = async () => {
    setConfirmAll(false);
    setBusy(true);
    let error = '';
    try {
      const ids = [...allShown.issues.map((i) => ({ id: issueId(i.key) })), ...allShown.others.map((r) => ({ id: r.id }))];
      if (ids.length) await window.quorum.activityArchive(ids, true);
      if (allShown.findings.length) await window.quorum.memoryFindingsArchive(allShown.findings.map((f) => f.key), true);
    } catch (e) { error = String(e).replace(/^.*Error:\s*/, '') || 'That did not work'; }
    setBusy(false);
    toast(error || `Archived ${allShown.count}. They are under Archived when you want them again.`, error ? 'error' : 'ok');
    await after(error || `Archived ${allShown.count}`);
  };
  // a fix writes the linking notes or the matched note, so it waits while a run is writing any of them
  const locked = (i: Issue) => [...i.sources, ...(i.candidate ? [i.candidate.rel] : [])].some(isLive);

  const refresh = async () => { setBusy(true); try { await window.quorum.memorySweepNow().catch(() => null); await load(true); } finally { setBusy(false); } };
  const archiveFindings = async (keys: string[], on: boolean) => {
    await window.quorum.memoryFindingsArchive(keys, on);
    toast(on ? (keys.length === 1 ? 'Archived. It comes back if its evidence changes.' : `Archived ${keys.length}. They come back if their evidence changes.`) : keys.length === 1 ? 'Moved back' : `Moved ${keys.length} back`);
    await after(on ? `Archived ${keys.length === 1 ? 'it' : keys.length}` : 'Moved back to review');
  };
  // Approve on a finding runs through the planner as one batch: its fix, the change its rule allows, or keep as is
  const approveFinding = async (f: MemoryFinding, only?: string[]) => {
    const { failed } = await window.quorum.activityReview([{ kind: 'finding', abs: f.abs, key: f.key, ...(only ? { only } : {}) }], 'approve');
    if (failed.length) { toast(failed[0].error, 'error'); return; }
    toast(f.approve?.kind === 'keep' || (!f.approve && !f.fix) ? `Kept “${f.title}” as it is and marked it done.` : `Approved “${f.title}”. Quorum is applying it now.`);
    await after('Approved');
  };
  const after = async (msg: string) => {
    setDone(msg);
    setBulk(NO_SELECTION);
    await load();
    onChanged();
    window.dispatchEvent(new Event(CHANGED));
  };
  // one or many issues decided; the list, the tree, the button count and Notifications all read again
  const decide = async (issues: Issue[], verdict: 'approve' | 'dismiss') => {
    if (verdict === 'approve') setApproving((s) => new Set([...s, ...issues.map((i) => issueId(i.key))]));
    setBusy(true);
    const lines: string[] = [];
    let firstError = '';
    // several approved at once go through the bulk plan sheet (BulkPlan.tsx), which runs them as one batch
    const heard: Issue[] = [];
    const waits = new Map(verdict === 'approve' ? issues.map((i) => [i.key, waitFix(i.key)] as const) : []);
    for (const i of issues) {
      // a new Approve starts clean: the error of the fix before it goes
      if (verdict === 'approve') { const f = failures.get(issueId(i.key)); if (f) dismissError(f.run, i.key); }
      try { lines.push(verdict === 'approve' ? await acceptIssue(i) : (await window.quorum.activityArchive([{ id: issueId(i.key) }], true), 'Archived without fixing it')); heard.push(i); }
      catch (e) { firstError ||= String(e).replace(/^.*Error:\s*/, ''); setApproving((ks) => { const n = new Set(ks); n.delete(issueId(i.key)); return n; }); }
    }
    setBusy(false);
    for (const [k, w] of waits) if (!heard.some((i) => i.key === k)) w.off();
    toastWhenFixed(heard.flatMap((i) => { const done = waits.get(i.key); return done ? [{ key: i.key, target: i.target, done }] : []; }));
    const failed = issues.length - lines.length;
    const one = issues.length === 1 ? `“${issues[0].target}”` : `${issues.length} issues`;
    if (failed && !lines.length) toast(firstError || 'That did not work', 'error');
    else if (verdict === 'dismiss') toast(`Archived ${one} without fixing ${issues.length === 1 ? 'it' : 'them'}. ${issues.length === 1 ? 'It is' : 'They are'} under Archived when you want ${issues.length === 1 ? 'it' : 'them'} again.`);
    // an Approve that started says nothing here: the Fixing line reads from the run while it works, and goes when it ends
    await after(issues.length === 1 ? (verdict === 'approve' && lines.length ? '' : lines[0] ?? firstError) : `${verdict === 'approve' ? 'Approved' : 'Archived'} ${lines.length} of ${issues.length}${failed ? `. ${firstError}` : ''}`);
  };
  // Move back to review, from Archived: issues and fixes through their marks, findings through their own archive
  const moveBack = async (list: Entry[]) => {
    const ids = list.flatMap((e) => (e.kind === 'finding' ? [] : [{ id: e.id }]));
    const keys = list.flatMap((e) => (e.kind === 'finding' ? [e.finding.key] : []));
    if (ids.length) await window.quorum.activityArchive(ids, false);
    if (keys.length) await window.quorum.memoryFindingsArchive(keys, false);
    toast(list.length === 1 ? 'Moved back' : `Moved ${list.length} back`);
    await after(list.length === 1 ? 'Moved back to review' : `Moved ${list.length} back to review`);
  };

  // the first pages of the list, and far enough to show the issue a link opened here for
  const focusAt = focus ? entries.findIndex((e) => e.kind === 'issue' && e.issue.key === focus.toLowerCase()) : -1;
  const pageEntries = entries.slice(0, Math.max(shownN, focusAt + 1));
  const pageIds = pageEntries.map((e) => e.id);
  const view = bulkView(pageIds, bulk, entries.length);
  // with Select all on, every entry that matches counts as picked, on this page or not
  const picked = new Set(selectedIds(bulk, pageIds, entries.map((e) => e.id)));
  // what each bulk action takes from the picked entries, of every kind, and how many it leaves out (memoryHealth.js
  // bulkParts): an item being fixed and a fix still running wait until the run ends
  const parts = bulkParts(entries, picked, { live: new Set([...liveRuns.keys(), ...approving]), archived: tab === 'archived' });
  const approveIssues = parts.approve.flatMap((e) => (e.kind === 'issue' ? [e.issue] : []));
  const unreadPicked = entries.filter((e) => picked.has(e.id) && unreadOf(e));
  const markRead = async (ids: string[]) => { await window.quorum.activityMark(ids.map((id) => ({ id, abs: '' })), false).catch(() => 0); load(); window.dispatchEvent(new Event(CHANGED)); };
  const toggle = (k: string) => setBulk((s) => toggleOne(k, s, pageIds));
  const clear = () => setBulk(NO_SELECTION);
  const catLabel: Record<string, string> = Object.fromEntries(typeList);
  const archivePicked = async () => {
    const list = parts.archive;
    setBusy(true);
    let error = '';
    try {
      // issues, fixes, past fixes and proposed rules through their archive marks; a fix also leaves the banner; findings
      // through their own archive, so they come back when their evidence changes
      const ids = list.flatMap((e) => (e.kind === 'finding' ? [] : [{ id: e.id }]));
      if (ids.length) await window.quorum.activityArchive(ids, true);
      for (const e of list) if (e.kind === 'run') await window.quorum.fixDismiss([e.run.id]).catch(() => 0);
      const keys = list.flatMap((e) => (e.kind === 'finding' ? [e.finding.key] : []));
      if (keys.length) await window.quorum.memoryFindingsArchive(keys, true);
    } catch (e) { error = String(e).replace(/^.*Error:\s*/, '') || 'That did not work'; }
    setBusy(false);
    const kept = parts.archiveSkipped ? ` ${parts.archiveSkipped} being fixed ${parts.archiveSkipped === 1 ? 'stays' : 'stay'} until ${parts.archiveSkipped === 1 ? 'its fix ends' : 'their fixes end'}.` : '';
    toast(error || `Archived ${list.length}.${kept} They are under Archived when you want them again.`, error ? 'error' : 'ok');
    await after(error || `Archived ${list.length}`);
  };
  // Approve on the picked items: several that run through the planner open the bulk plan sheet as one batch; one runs
  // on its own; a proposed ignore rule is approved on its own either way
  const approvePicked = async () => {
    const rest = parts.approve.filter((e) => !parts.planned.includes(e));
    for (const e of rest) if (e.kind === 'other') await decideOther(e.row, 'approve');
    if (parts.planned.length > 1) { setPlan({ ids: parts.planned.map((e) => e.id) }); return; }
    const one = parts.planned[0];
    if (!one) return;
    if (one.kind === 'issue') await decide([one.issue], 'approve');
    else if (one.kind === 'finding') await approveFinding(one.finding, one.finding.fix?.pick ? ticked(one.finding) : undefined);
    else if (one.kind === 'other') await decideOther(one.row, 'approve');
  };
  // the tip on a bulk action that leaves picked items out: Archive waits on the items being fixed, and Approve also
  // leaves out the fixes, which have nothing to approve
  const leftOut = (n: number, verb: 'Archive' | 'Approve') => (n ? `${n} of the ${parts.picked} picked ${verb === 'Archive' ? (n === 1 ? 'is being fixed' : 'are being fixed') : n === 1 ? 'is a fix or is being fixed' : 'are fixes or are being fixed'}, so ${verb} leaves ${n === 1 ? 'it' : 'them'} out` : undefined);

  // a click on the row or the chevron folds its details open; a fix that ran in the last day starts open, its banner in view
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  const isOpen = (e: Entry) => unfolded.has(e.id) !== (e.kind === 'run' && !!e.run.showBanner);
  // opening a row's details counts as reading it
  const fold = (e: Entry) => {
    if (!isOpen(e) && tab !== 'archived' && unreadOf(e)) markRead([e.id]);
    setUnfolded((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; });
  };
  const viewed = (e: Entry) => { if (unreadOf(e)) markRead([e.id]); };
  const stopButton = (r: FixRun | null, id: string) => {
    const what = r?.kind === 'batch' && (r.items?.length ?? 0) > 1 ? 'Stop the batch' : 'Stop the fix';
    return <button className="icon-btn mh-icon mh-busy mh-stop" aria-label={what} data-tip={`${what}. Quorum puts back any note it changed`} onClick={() => stopFix(r, [id])}><i className="run-spin" /><IconStop className="mh-stop-icon" width={14} height={14} /></button>;
  };
  // a failed or cancelled fix shows why on its item's row until it is dismissed; key: the issue's link key (how the
  // dismissed errors are kept), or the item's row id
  const failBanner = (id: string, key: string, title: string, recommend: string, retry: { off: boolean; tip: string; go: () => void }, byHand?: () => void) => {
    const fail = tab === 'archived' ? null : failures.get(id) ?? null;
    if (!fail || seen.has(seenKey(fail.run, key))) return null;
    return (
      <FixError title={fail.cancelled ? 'Fix cancelled.' : 'Fix failed.'} reason={fail.error} fresh={endedHere.has(fail.run)} onDismiss={() => dismissError(fail.run, key)}
        actions={[
          { label: 'Try again', primary: true, disabled: busy || retry.off, tip: retry.tip, onClick: () => { dismissError(fail.run, key); retry.go(); } },
          ...(byHand ? [{ label: 'Fix by hand', onClick: () => { dismissError(fail.run, key); byHand(); } }] : []),
          { label: 'Report as issue', onClick: () => openReport({ title: `Memory health fix ${fail.cancelled ? 'cancelled' : 'failed'}`, context: { view: 'settings/memory', doing: 'Running the fix on an item in Memory health', error: fail.error, screen: [{ label: 'Item', value: title }, { label: 'Recommendation', value: recommend }, { label: 'Last fix', value: fail.error }], action: 'fix', runId: String(fail.run) } }) },
        ]} />
    );
  };
  const WAIT_TIP = 'Waits until Quorum finishes the change in progress';
  // every row the same: the checkbox, the mark, the title with its unread dot, the time and the kind, then View, the
  // status (its actions slide in over it on hover) and the chevron; the details fold open under it
  const row = (e: Entry) => {
    const archived = tab === 'archived';
    const base = { picked: picked.has(e.id), onPick: () => toggle(e.id), unread: !archived && unreadOf(e), open: isOpen(e), onFold: () => fold(e), at: e.at };
    if (e.kind === 'run') {
      const run = e.run;
      const live = run.status === 'queued' || run.status === 'running';
      const n = run.items?.length ?? 0;
      const what = `${n} memory ${n === 1 ? 'fix' : 'fixes'}`;
      const line = run.kind === 'batch'
        ? run.status === 'queued' ? `Waiting to apply ${what}` : live ? `Applying ${what}` : run.status === 'success' ? (run.auto ? `Quorum applied ${what} on its own` : `Applied ${what}`) : `Could not apply ${what}`
        : run.status === 'queued' ? `Waiting to fix “${run.target}”` : live ? `Fixing “${run.target}”` : run.status === 'success' ? `Fixed “${run.target}”` : `Could not fix “${run.target}”`;
      return (
        <HealthRow key={e.id} {...base} cls={live ? ' running' : ''} title={line} whenTip={`${live ? 'Approved' : 'Ended'} ${new Date(run.endedAt ?? run.queuedAt).toLocaleString()}`}
          label={run.kind === 'batch' ? run.title || 'Memory fixes' : 'Link fix'} extra={run.by ? <> · Approved by {run.by}</> : null}
          status={runStatus(run)} actions={run.status === 'success' && <UndoMenu run={run} />}>
          <RunBanner run={run} />
          <ReviewDetails problem={run.problem} solution={run.solution} value={run.value} meta={run.meta} />
        </HealthRow>
      );
    }
    if (e.kind === 'finding') {
      const f = e.finding;
      const fixRun = liveRuns.get(e.id) ?? null;
      const working = approving.has(e.id) || !!fixRun;
      const waiting = fixRun?.status === 'queued';
      const says = findingSays(f, drafts);
      const tickedN = ticked(f).length;
      const approve = () => pressing(e.id, () => approveFinding(f, f.fix?.pick ? ticked(f) : undefined));
      const open = f.notes.length ? () => { viewed(e); openNote(f.abs); } : undefined;
      return (
        <HealthRow key={e.id} {...base} cls={working ? (waiting ? ' working waiting' : ' running working') : ''} title={f.title} label={f.rule}
          onView={open} status={archived ? 'dismissed' : waiting ? 'waiting' : isBlocked(e) ? 'blocked' : 'review'}
          actions={archived
            ? <RowMenu label="Move back to review" onPick={() => archiveFindings([f.key], false)} />
            : <>
                <DismissButton disabled={busy || working} onDismiss={() => archiveFindings([f.key], true)} />
                {working ? stopButton(fixRun, e.id)
                  : <button className="icon-btn mh-icon mh-yes" disabled={busy || (!!f.fix?.pick && !tickedN)} aria-label="Approve" data-tip={f.fix?.pick ? `Approve: ${says} (${tickedN} of ${f.notes.length} ticked)` : `Approve: ${says}`} onClick={approve}><IconCheck width={16} height={16} /></button>}
              </>}
          banner={working ? null : failBanner(e.id, e.id, f.title, says, { off: !!f.fix?.pick && !tickedN, tip: WAIT_TIP, go: approve }, open)}>
          {fixRun && <RunBanner run={{ ...fixRun, showBanner: true }} />}
          <FindingDetails finding={f} drafts={drafts} archived={archived} ticked={ticked(f)} onTick={(rel) => tick(f, rel)} />
        </HealthRow>
      );
    }
    if (e.kind === 'other') {
      const r = e.row;
      const fixRun = liveRuns.get(e.id) ?? null;
      const working = approving.has(e.id) || !!fixRun;
      const waiting = fixRun?.status === 'queued';
      const approve = () => pressing(e.id, () => decideOther(r, 'approve'));
      const open = r.target.abs ? () => { viewed(e); openNote(r.target.abs); } : undefined;
      const recommend = r.summary.recommendation ?? '';
      return (
        <HealthRow key={e.id} {...base} cls={working ? (waiting ? ' working waiting' : ' running working') : ''} title={r.summary.line}
          label={r.review?.kind === 'ignore' ? 'Proposed ignore rule' : r.details.find(([k]) => k === 'What')?.[1] ?? 'Past fix to check'}
          onView={open} viewOff={!!r.target.gone} status={waiting ? 'waiting' : isBlocked(e) ? 'blocked' : 'review'}
          actions={<>
            <DismissButton disabled={busy || working} onDismiss={() => archiveOther(r, true)} />
            {working ? stopButton(fixRun, e.id)
              : <button className="icon-btn mh-icon mh-yes" disabled={busy} aria-label="Approve" data-tip={`Approve: ${recommend}`} onClick={approve}><IconCheck width={16} height={16} /></button>}
          </>}
          banner={working ? null : failBanner(e.id, e.id, r.summary.line, recommend, { off: false, tip: WAIT_TIP, go: approve }, open)}>
          {fixRun && <RunBanner run={{ ...fixRun, showBanner: true }} />}
          <ReviewDetails recommendation={fixRun ? undefined : r.summary.recommendation} problem={r.summary.problem} solution={r.summary.solution} value={r.summary.value} meta={r.details.filter(([k]) => k !== 'History')} />
          {r.draft && <DraftEvidence draft={r.draft} />}
        </HealthRow>
      );
    }
    const i = e.issue;
    const fixRun = liveRuns.get(e.id) ?? null;
    const working = approving.has(e.id) || !!fixRun;
    const waiting = fixRun ? fixRun.status === 'queued' : false;
    // View opens the note on its issue with the drawer open
    const lockTip = locked(i) ? 'Waits until the run writing these notes finishes' : WAIT_TIP;
    return (
      <HealthRow key={e.id} {...base} domId={`lh-${i.key}`} cls={`${focus?.toLowerCase() === i.key ? ' focus' : ''}${working ? (waiting ? ' working waiting' : ' running working') : ''}`}
        title={i.title} whenTip={i.lastAt ? new Date(i.lastAt).toLocaleString() : undefined} label={catLabel[i.category] ?? i.category}
        onView={() => { viewed(e); onReview(i); }} status={archived ? 'dismissed' : waiting ? 'waiting' : isBlocked(e) ? 'blocked' : 'review'}
        actions={archived
          ? <RowMenu label="Move back to review" onPick={() => moveBack([e])} />
          : <>
              <DismissButton disabled={busy || working} onDismiss={() => decide([i], 'dismiss')} />
              {working ? stopButton(fixRun, e.id)
                : <button className="icon-btn mh-icon mh-yes" disabled={busy || locked(i)} aria-label="Approve" data-tip={locked(i) ? 'Waits until the run writing these notes finishes' : `Approve: ${i.recommend}`} onClick={() => decide([i], 'approve')}><IconCheck width={16} height={16} /></button>}
            </>}
        banner={working ? null : failBanner(e.id, i.key, i.title, i.recommend ?? '', { off: locked(i), tip: lockTip, go: () => decide([i], 'approve') }, () => onReview(i))}>
        {archived
          ? <><IssueParts parts={[['Dismissed', 'Archived without fixing it. The links stay as they are; move it back to review to fix it later.']]} /><ReviewDetails meta={issueMeta(i)} /></>
          : <>{fixRun && <RunBanner run={{ ...fixRun, showBanner: true }} />}<ReviewDetails recommendation={fixRun ? undefined : i.recommend} problem={i.problem} solution={i.solution} value={i.value} meta={issueMeta(i)} /></>}
      </HealthRow>
    );
  };

  const filtered = !!(q || cats.length);
  // healthy: the count read 0, no check or fix runs, and nothing filters the list. Only then does the page say so
  const healthy = items !== null && reviewN === 0 && blockedN === 0 && !gate.checking && !gate.stopped && liveRuns.size === 0 && !following && !filtered && tab !== 'archived' && !engineError;
  const empty = items === null ? 'Checking your notes…'
    : gate.stopped ? STOPPED
      : gate.checking ? 'Checking your memory, this takes a minute. Quorum checks every suggestion several times before it shows it.'
    : filtered ? 'No issues match these filters.'
      : tab === 'archived' ? 'Nothing archived. Fixes list here once they finish, and so do items you archive without fixing.'
        : tab === 'unread' ? 'Nothing unread.'
          : 'Every link points at a note. The Quorum agent keeps watching your memories and lists new ways to improve them here as they come up.';

  return (
    <div className="link-health mh-page" role="region" aria-label="Memory health">
      <div className="lh-head">
        <h2 ref={headRef} tabIndex={-1}>Memory health</h2>
        <span className="mh-head-actions">
          <button className={`icon-btn ${busy ? 'spinning' : ''}`} aria-label="Check again" data-tip="Check again" disabled={busy} onClick={refresh}><IconReset width={16} height={16} /></button>
          <button className="icon-btn" aria-label="Close Memory health" data-tip="Back to graph" onClick={onClose}><IconClose width={16} height={16} /></button>
        </span>
      </div>
      <p className="lh-sum">
        {items === null ? 'Checking your notes…' : gate.stopped ? STOPPED : gate.checking ? 'Checking your memory, this takes a minute' : !counts.length ? 'Every link points at a note.' : countsLine(counts)}
        {nowFixing
          ? <span className="lh-done">{nowFixing.status === 'queued' ? 'Waiting to fix' : 'Fixing'} “{fixingName(nowFixing)}”<button className="text-btn" onClick={() => stopFix(nowFixing, [])}>Stop</button></span>
          : done && <span className="lh-done">{done}</span>}
      </p>
      {engineError && <p className="lh-sum" role="alert">{engineError}</p>}
      {healthy && (
        <div className="mh-healthy" role="status">
          <span className="mh-healthy-icon"><IconCheck width={18} height={18} /></span>
          <div>
            <h3>Your memory is healthy</h3>
            <p>Nothing needs your review.{checkedAt ? ` Last checked ${new Date(checkedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.` : ''}</p>
            <p>{autoOn ? 'Quorum checks your notes as you save them and once a day, and applies the safe fixes on its own. Anything that needs you shows here.' : 'Quorum checks your notes as you save them and once a day, and lists what it finds here. Turn on Apply memory fixes on its own in Settings › Memory to let it fix the safe ones.'}</p>
          </div>
        </div>
      )}
      <div className="nf-bar">
        <Segmented kind="tabs" label="Show" value={tab} onChange={(id) => { setTab(id); if (id === 'archived') { setReview(false); setBlockedOnly(false); } }}
          options={([['all', 'All'], ['unread', 'Unread'], ['archived', 'Archived']] as [Tab, string][]).map(([id, label]) => ({ id, label: <>{label}{id === 'unread' && unreadN ? <span className="nf-count">{unreadN}</span> : null}</> }))} />
        <button className={`nf-toggle${review ? ' on' : ''}`} aria-pressed={review} onClick={() => { setReview((r) => !r); if (tab === 'archived') setTab('all'); }}>
          Needs review{reviewN ? <span className="nf-count review">{reviewN}</span> : null}
        </button>
        {(blockedN > 0 || blockedOnly) && (
          <button className={`nf-toggle${blockedOnly ? ' on' : ''}`} aria-pressed={blockedOnly} onClick={() => { setBlockedOnly((b) => { if (!b) setReviewOnly(false); return !b; }); if (tab === 'archived') setTab('all'); }}>
            Blocked<span className="nf-count blocked">{blockedN}</span>
          </button>
        )}
        <span className="nf-fill" />
        <SearchButton open={searching || !!q} label="Search Memory health" onToggle={() => { if (searching || q) { setQ(''); setSearching(false); } else { setSearching(true); window.setTimeout(() => searchRef.current?.focus(), 60); } }} />
        <PickMenu label="Type" count={cats.length} multi options={typeList} picked={cats} onPick={(c) => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])} />
        <PickMenu label={HEALTH_SORTS.find(([id]) => id === sort)?.[1] ?? 'Sort'} options={HEALTH_SORTS} picked={[sort]} onPick={(v) => setSort(v)} />
      </div>
      <SearchField open={searching || !!q} inputRef={searchRef} value={q} placeholder="Search Memory health" onChange={setQ} onClose={() => { setQ(''); setSearching(false); }} />
      {cats.length > 0 && (
        <div className="nf-chips" aria-label="Type filters">
          {cats.map((c) => <span key={c} className="filter on nf-chip">{catLabel[c] ?? c}<button className="filter-x" aria-label={`Remove ${catLabel[c] ?? c}`} onClick={() => setCats(cats.filter((x) => x !== c))}>×</button></span>)}
          {cats.length > 1 && <button className="text-btn" onClick={() => setCats([])}>Clear all</button>}
        </div>
      )}
      {allShown.count > 1 && (
        <div className="nf-archive-all"><button className="text-btn" disabled={busy} onClick={() => setConfirmAll(true)}>Archive all {allShown.count} shown</button></div>
      )}
      {confirmAll && (
        <ConfirmModal title={`Archive all ${allShown.count} shown?`} action={`Archive ${allShown.count}`}
          body={`The ${allShown.count} items the filters show leave Needs review, on every page. Nothing in your notes changes, and you can move them back from Archived.`}
          onDone={(ok) => { if (ok) archiveAll(); else setConfirmAll(false); }} />
      )}
      {entries.length > 0 && (
        <div className="nf-bulk">
          <BulkPick view={view} across={bulk.across} onPage={() => setBulk((s) => togglePage(pageIds, s))} onAcross={() => setBulk((s) => toggleAcross(pageIds, s))} />
          <span className={`nf-bulk-actions${view.count ? '' : ' hidden'}`} aria-hidden={!view.count}>
            {tab === 'archived'
              ? <button className="act-pill" disabled={busy || !parts.back.length} onClick={() => moveBack(parts.back)}>Move back</button>
              : <>
                  {/* left to right: Archive, Mark read, and Approve as the primary action on the far right. An action that
                      leaves some picked items out says how many */}
                  <button className="icon-btn mh-icon" disabled={busy || !parts.archive.length} aria-label={parts.archiveSkipped ? `Archive ${parts.archive.length} of ${parts.picked}` : 'Archive'} data-tip={leftOut(parts.archiveSkipped, 'Archive') ?? 'Archive: set them aside without fixing them'} onClick={archivePicked}><IconArchive width={16} height={16} /></button>
                  <button className="act-pill" disabled={busy || !unreadPicked.length} onClick={async () => { await markRead(unreadPicked.map((e) => e.id)); clear(); }}>Mark read</button>
                  <button className="act-pill primary" disabled={busy || !parts.approve.length || approveIssues.some(locked)} data-tip={approveIssues.some(locked) ? 'Waits until the run writing these notes finishes' : leftOut(parts.approveSkipped, 'Approve')} onClick={approvePicked}>{parts.approveSkipped && parts.approve.length ? `Approve ${parts.approve.length} of ${parts.picked}` : 'Approve'}</button>
                </>}
          </span>
        </div>
      )}
      {/* long agent work on the memory (the first check, a full sweep, a batch, drafting), the same banner as on Home */}
      <AgentActivityBanner hide={(a) => a.kind === 'batch' && batchLive} />
      {/* Check everything now, suggested once while it has never run on this vault */}
      <CatchupNudge />
      {/* the last Check everything now pass: when it ran, what it checked and what it added to Needs review */}
      <CatchupSummary onDismissed={() => headRef.current?.focus()} />
      {bulkShown && <BatchBanner runs={bulkList} following={runs.find((r) => r.batch === lastBatch && r.round === 0)?.following ?? null} error={bulkOne?.status === 'error' ? bulkOne.error : null} onCancel={() => window.quorum.fixCancel(lastBatch!)} onDismiss={() => { setHiddenBatch(lastBatch!); try { localStorage.setItem('quorum.hiddenBatch', lastBatch!); } catch { /* the banner just shows again next time */ } }} />}
      <div className="nf-list">{pageEntries.map(row)}</div>
      {entries.length > pageEntries.length && <button className="act-pill nf-more-btn" onClick={() => { setShownN(pageEntries.length + PAGE); setBulk(dropAcross); }}>Show more</button>}
      {!entries.length && !healthy && <div className="nf-empty"><p>{empty}</p></div>}
      {summary && (
        <Modal titleId="fix-summary-title" title="Memory fixes finished" onClose={() => setSummary(null)}>
          <p>Fixed {summary.fixed} {summary.fixed === 1 ? 'item' : 'items'}{summary.followed ? `, including ${summary.followed} follow-up ${summary.followed === 1 ? 'fix' : 'fixes'} that the first fixes made possible` : ''}.</p>
          {summary.failed > 0 && (
            <>
              <p>{summary.failed} could not be fixed{summary.blocked ? `; ${summary.blocked === summary.failed ? (summary.failed === 1 ? 'it is' : 'they are') : summary.blocked} under Blocked` : ''}{summary.blocked < summary.failed ? `${summary.blocked ? ', the rest' : ''} back in Review` : ''}:</p>
              <ul className="fix-summary-why">{summary.reasons.map((r) => <li key={r.text}>{r.n} × {r.text}</li>)}</ul>
            </>
          )}
          {(summary.waiting ?? 0) > 0 && (
            <>
              <p>{summary.waiting} of the items you approved could not run in a batch, so {summary.waiting === 1 ? 'it waits' : 'they wait'} in Needs review for your decision:</p>
              <ul className="fix-summary-why">{(summary.waitReasons ?? []).map((r) => <li key={r.text}>{r.n} × {r.text}</li>)}</ul>
            </>
          )}
          {summary.fresh > 0 && <p>The fixes turned up {summary.fresh} new {summary.fresh === 1 ? 'item' : 'items'} that {summary.fresh === 1 ? 'needs' : 'need'} your decision.</p>}
          <p>{summary.left ? `Needs review now: ${summary.left}.` : 'Nothing is left to review.'}</p>
          <ModalActions>
            {summary.left > 0 && <button className="pill" onClick={() => { setSummary(null); setReview(true); if (tab === 'archived') setTab('all'); }}>Show what is left</button>}
            <button className="pill primary" autoFocus onClick={() => setSummary(null)}>Done</button>
          </ModalActions>
        </Modal>
      )}
      {plan && <BulkPlan ids={plan.ids} onClose={() => setPlan(null)} onApplied={() => { clear(); load(); onChanged(); window.dispatchEvent(new Event(CHANGED)); }} />}
    </div>
  );
}

// one Memory health row, the same for every kind: the checkbox, the Quorum mark, the title with its unread dot, and
// under it the time and the kind; on the right the status, with View and the actions sliding in over it on hover, and
// the chevron. Nothing on the row moves when the pointer is over it
function HealthRow({ domId, cls = '', title, at, whenTip, label, extra, unread, picked, open, status, actions, onPick, onFold, onView, viewOff, banner, children }: {
  domId?: string; cls?: string; title: string; at: number; whenTip?: string; label: string; extra?: React.ReactNode; unread: boolean; picked: boolean; open: boolean;
  status: ItemStatus; actions?: React.ReactNode; onPick: () => void; onFold: () => void; onView?: () => void; viewOff?: boolean; banner?: React.ReactNode; children: React.ReactNode;
}) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div id={domId} className={`conn-row nf-row mh-row${cls}`}>
      <div className="conn-line nf-line" role="button" tabIndex={0} aria-label={title} aria-expanded={open} onClick={onFold} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onFold(); } }}>
        <label className="nf-check" onClick={stop}><input type="checkbox" checked={picked} aria-label="Select" onChange={onPick} /></label>
        <span className="nf-who"><img src={markReview} alt="Quorum, needs review" width={32} height={32} /></span>
        <span className="nf-main">
          <span className="nf-head"><strong className="conn-title nf-title" data-tip={title}>{title}</strong>{unread && <i className="nf-dot" role="img" aria-label="Unread" data-tip="Unread" />}</span>
          <span className="nf-sub"><span className="nf-when" title={whenTip ?? (at ? new Date(at).toLocaleString() : undefined)}>{at ? ago(at) : ''}</span>{label && <>{at ? ' · ' : ''}{label}</>}{extra}</span>
        </span>
        <span className="nf-side mh-side">
          <StatusSwap status={status}>{onView || actions ? <>{onView && <ViewButton disabled={viewOff} onView={onView} />}{actions}</> : null}</StatusSwap>
          <span className="nf-tools" onClick={stop} onKeyDown={stop}>
            <button className={`icon-btn conn-fold${open ? ' open' : ''}`} aria-expanded={open} aria-label={open ? 'Hide details' : 'Show details'} onClick={onFold}><IconChevron width={14} height={14} /></button>
          </span>
        </span>
      </div>
      {banner}
      <div className={`fold-anim${open ? ' open' : ''}`} aria-hidden={!open}>
        <div className="fold-inner">
          <div className="conn-sub conn-fold-body nf-details mh-fold">{children}</div>
        </div>
      </div>
    </div>
  );
}

// The drawer for one Memory health issue in an open note: everything the Needs review notification has (the issue, its
// facts, the problem, what fixing it does, the recommendation, where the links come from), with Decline and Approve
export function IssueDrawer({ issue, at, total, locked, busy, run, fixing, onOpen, onDecide, onClose, onNext }: {
  issue: Issue; at: number; total: number; locked: boolean; busy: boolean; run?: FixRun; fixing?: boolean; onOpen: (rel: string) => void; onDecide: (approve: boolean) => void; onClose: () => void; onNext?: () => void;
}) {
  // after Approve: the agent working (the banner with its steps, the title shimmering), then Fixed in green or Not
  // fixed in grey; the item has left Needs review
  const live = fixing && (!run || run.status === 'queued' || run.status === 'running');
  const ended = fixing && !live;
  const kind = !fixing ? `Needs review · ${at + 1} of ${total}` : live ? 'Fixing' : run?.status === 'success' ? 'Fixed' : 'Not fixed';
  const shown = issue.sources.slice(0, 8);
  const c = issue.candidate;
  return (
    <aside className={`mh-drawer${live ? ' running' : ''}${ended ? (run?.status === 'success' ? ' fixed' : ' not-fixed') : ''}`} role="dialog" aria-label="Memory health issue" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header className="mh-drawer-head">
        <img src={markReview} alt="" width={24} height={24} />
        <span className="mh-drawer-kind">{kind}</span>
        <button className="icon-btn" aria-label="Close" data-tip="Close" onClick={onClose}><IconClose width={16} height={16} /></button>
      </header>
      <div className="mh-drawer-body">
        <h3 className="nf-title">{issue.title}</h3>
        {fixing && <RunBanner run={run ?? { id: '', key: issue.key, target: issue.target, title: issue.title, rel: issue.path, status: 'queued', queuedAt: 0, startedAt: null, endedAt: null, steps: [], outcome: null, error: null, dismissedAt: null }} />}
        <ReviewDetails recommendation={fixing ? undefined : issue.recommend} problem={issue.problem} solution={issue.solution} value={issue.value} meta={issueMeta(issue)} />
        <dl className="mh-parts mh-facts">
          <div><dt>Missing note</dt><dd>{issue.target}</dd></div>
          {c && <div><dt>Closest note</dt><dd><button className="keeper-link" onClick={() => onOpen(c.rel)}>{c.name ?? c.title}</button></dd></div>}
          <div>
            <dt>Linked from</dt>
            <dd className="mh-sources">
              {shown.map((rel) => <button key={rel} className="keeper-link" data-tip={rel} onClick={() => onOpen(rel)}>{rel.split('/').pop()!.replace(/\.md$/i, '')}</button>)}
              {issue.sources.length > shown.length && <span className="muted">and {issue.sources.length - shown.length} more</span>}
            </dd>
          </div>
          {issue.contexts.length > 0 && (
            <div>
              <dt>What the linking notes say</dt>
              <dd className="mh-quotes">{issue.contexts.map((c) => <p key={c.rel + c.text}><button className="keeper-link" data-tip={c.rel} onClick={() => onOpen(c.rel)}>{c.rel.split('/').pop()!.replace(/\.md$/i, '')}</button> {c.text}</p>)}</dd>
            </div>
          )}
        </dl>
      </div>
      <footer className="mh-drawer-foot">
        {fixing
          ? live
            ? <span className="mh-drawer-wait"><i className="run-spin" /> Quorum is fixing it</span>
            : onNext ? <button className="act-pill primary" onClick={onNext}>Next item</button> : <button className="act-pill primary" onClick={onClose}>Done</button>
          : <>
              <button className="act-pill" disabled={busy || locked} data-tip="Set it aside without fixing it" onClick={() => onDecide(false)}>Archive</button>
              <button className="act-pill primary" disabled={busy || locked} data-tip={locked ? 'Waits until the run writing this note finishes' : undefined} onClick={() => onDecide(true)}>Approve</button>
            </>}
      </footer>
    </aside>
  );
}

// a batch run's items as the banner lists them, each with its own state and reason. An item fails on its own; a failed
// batch put back every item it had fixed (rolledBack)
const batchItems = (r: FixRun): FixRun[] => (r.items ?? []).map((it) => ({ ...r, id: it.id, key: it.key, target: it.line || it.title, status: r.status === 'error' ? 'error' : it.status, error: it.error ?? (r.status === 'error' ? r.error : null), rolledBack: !!it.rolledBack, steps: it.status === 'running' ? r.steps : [] }));

// a bulk Approve's progress, full width under the bulk bar: the item being fixed shimmers here and in its row, the bar
// fills as items finish, and the fold lists every item with its state. Done, it says how many were fixed
// following: the step the chain is on after its batches ended (main.js followUp), shown as one more live step
function BatchBanner({ runs, error, following, onCancel, onDismiss }: { runs: FixRun[]; error?: string | null; following?: string | null; onCancel: () => Promise<number>; onDismiss: () => void }) {
  const [open, setOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const items = [...runs].sort((a, b) => a.queuedAt - b.queuedAt).map((r) => ({ k: r.id, title: r.target, run: r }));
  const ok = items.filter((x) => x.run.status === 'success').length;
  const bad = items.filter((x) => x.run.status === 'error').length;
  const finished = ok + bad;
  const now = items.find((x) => x.run.status === 'running');
  const live = finished < items.length || !!following;
  const cancelled = !ok && batchCancelled(items.map((x) => x.run));
  const text = following && finished === items.length ? `${following}…`
    : live
    ? `Fixing ${finished + 1} of ${items.length}${now ? `: “${now.title}”${now.run.steps.length ? `, ${now.run.steps[now.run.steps.length - 1].label.toLowerCase()}` : ''}` : ''}`
    : cancelled ? `Cancelled. ${items.length} ${items.length === 1 ? 'item is' : 'items are'} back in Needs review` : batchSummary(items.map((x) => ({ title: x.title, status: x.run.status, error: x.run.error, rolledBack: x.run.rolledBack })));
  return (
    <WorkBanner
      state={live ? 'live' : bad && !ok ? 'error' : 'success'} text={text} startedAt={Math.min(...items.map((x) => x.run.queuedAt))} endedAt={Math.max(...items.map((x) => x.run.endedAt ?? 0))}
      // live, the bar fills as items finish; done, it shows the share fixed, so a run that fixed nothing is not full
      progress={following && finished === items.length ? 0.97 : live ? finished / items.length : ok / items.length}
      note={following && finished === items.length ? 'The fixes are in. Quorum checks your notes again for anything they changed, and fixes what it safely can, before it reports.' : live ? 'This can take a few minutes. You can leave this page; Quorum keeps fixing in the background and each item updates as it finishes.' : error}
      actions={<>
        <button className={`icon-btn conn-fold${open ? ' open' : ''}`} aria-expanded={open} aria-label={open ? 'Hide items' : 'Show items'} onClick={() => setOpen((o) => !o)}><IconChevron width={14} height={14} /></button>
        {/* Cancel stops the batch before its next step; a batch puts back every note it changed, and items not started stay in Needs review */}
        {following && finished === items.length ? <button className="act-pill run-dismiss" onClick={onDismiss}>Dismiss</button> : live
          ? <button className="act-pill run-dismiss" aria-disabled={stopping} onClick={() => { if (stopping) return; setStopping(true); onCancel().then((n) => { if (!n) setStopping(false); }, () => setStopping(false)); }}>{stopping ? 'Stopping' : 'Cancel'}</button>
          : <button className="act-pill run-dismiss" onClick={onDismiss}>Dismiss</button>}
      </>}
    >
      <div className={`fold-anim${open ? ' open' : ''}`}>
        <div className="fold-inner">
          <ol className="run-steps mh-batch-list">
            {items.map((x) => {
              const st = x.run.status;
              // an item that failed on its own shows its reason under it; a put-back item shares the batch's reason above
              const why = st === 'error' && !x.run.rolledBack && x.run.error ? x.run.error : null;
              const whyId = `mh-batch-why-${x.k}`;
              return <li key={x.k} className={st === 'running' ? 'now' : st === 'success' || st === 'error' ? 'done' : ''}><span className={st === 'running' ? 'shimmer' : ''} data-tip={x.title}>{x.title}</span><span className="run-time" aria-describedby={why ? whyId : undefined}>{st === 'success' ? 'Fixed' : st === 'error' ? (x.run.rolledBack ? 'Put back' : 'Could not fix') : st === 'running' ? 'Fixing' : 'Waiting'}</span>{why && <span className="mh-batch-why" id={whyId}>{why}</span>}</li>;
            })}
          </ol>
        </div>
      </div>
    </WorkBanner>
  );
}
