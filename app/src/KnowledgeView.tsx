import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { HeadingLinks, headingText, slugsOf } from './HeadingLinks';
import { MemoryBell, MemoryNotifications } from './MemoryNotifications';
import { FolderApp, FolderIcon } from './FolderApp';
import { NoteMeta, type NoteMetaInfo } from './NoteMeta';
import type { TreeSort, Brain, TreeItem, NoteViews, MemoryDots, MemoryReview, MemoryVersion, LiveRun, LiveState, MissingLink } from './quorum';
import { LiveBanner, ReviewBanner, UpdateNotice, VersionBar, VersionList, when, type ReviewMode } from './MemoryUpdates';
import { ConfirmModal } from './ConfirmModal';
import { ConfidentialMark } from './BulkPlan';
import { Segmented, useMenu } from './controls';
import { noteDiff } from './noteDiff';
import { fileIssues, issueOf, type Issue } from '../memoryHealth.js';
import { Graph, type GraphData, type GraphView } from './Graph';
import type { ZoomSpeed } from './graphZoom';
import { NotePanel, Palette, type PaletteItem, type PaletteMode } from './NoteTools';
import { reportMemoryNote } from './navHistory';
import { toast } from './Toasts';
import type { FixRun } from './quorum';
import { IssueDrawer, LinkHealth, acceptIssue, dismissIssue, leftOf, migrateLeft, toastWhenFixed, waitFix } from './LinkHealth';
import { holdsLink, outcomeOf } from './fixToast';
import { Markdown } from './Markdown';
import { VaultEditor } from './editor/VaultEditor';
import { LinkPreview } from './editor/LinkPreview';
import { useSession } from './session';
import { feedCounts, onFeedChange } from './feedEvents';
import { IconChevron, IconClose, IconCollapse, IconExpand, IconFolder, IconGraph, IconNewFolder, IconNewNote, IconHistory, IconLink, IconLock, IconMore, IconReset, IconSearch, IconSidebar, IconSliders, IconSort, IconStar, IconCalendar } from './icons';

type Creating = { kind: 'note' | 'folder'; parent: string } | null;
type Preview = { rel: string; title: string; body: string; abs: string; app: string; views?: NoteViews; meta?: NoteMetaInfo | null } | null;

export type KbCommand = { kind: 'switcher' | 'search' | 'palette'; n: number } | { kind: 'health'; key: string; n: number } | { kind: 'open' | 'graph'; rel: string; anchor?: string | null; n: number } | { kind: 'missing'; id: string; n: number } | null;

export function KnowledgeView({ brain, command, extraCommands }: { brain: Brain | null; command?: KbCommand; extraCommands?: PaletteItem[] }) {
  const [tree, setTree] = useState<TreeItem[]>([]);
  const [sort, setSort] = useState<TreeSort>(() => { try { return (localStorage.getItem('quorum.treeSort') as TreeSort) || 'name-asc'; } catch { return 'name-asc'; } });
  const pickSort = async (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const next = await window.quorum.vaultSortMenu(sort, { x: r.left, y: r.bottom + 4 });
    if (!next) return;
    setSort(next);
    try { localStorage.setItem('quorum.treeSort', next); } catch {}
  };
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string>('');
  const beforeCollapse = useRef<Set<string> | null>(null);
  const [userCollapsed, setUserCollapsed] = useState(false);
  // only a collapse you asked for shows as active, not the closed tree on first load
  const collapsed = userCollapsed && open.size === 0;
  useEffect(() => { if (open.size) setUserCollapsed(false); }, [open]);
  const toggleCollapse = () => {
    if (!collapsed) { beforeCollapse.current = open; setOpen(new Set()); setUserCollapsed(true); return; }
    setUserCollapsed(false);
    const focus = preview?.rel ?? selected;
    setOpen(new Set([...(beforeCollapse.current ?? []), ...(focus ? ancestors(focus) : [])]));
    beforeCollapse.current = null;
    if (focus) requestAnimationFrame(() => document.querySelector('.kb-item.sel')?.scrollIntoView({ block: 'nearest' }));
  };
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState<Creating>(null);
  const [preview, setPreview] = useState<Preview>(null);
  // review of agent changes (memoryVersions.js): the tree's dots, the open note's banner and Before or After, and a
  // version opened read-only from the side panel. stamp refreshes the versions list after a change
  const [dots, setDots] = useState<MemoryDots>({ files: {}, folders: {} });
  // confidential marks: a folder marked in Quorum's settings, a note tagged confidential:, for the lock in the tree
  const [locks, setLocks] = useState<{ folders: Record<string, string>; notes: Record<string, string> }>({ folders: {}, notes: {} });
  const [marking, setMarking] = useState<{ rel: string; dir: boolean } | null>(null);
  const [noteMore, setNoteMore] = useMenu();
  const [review, setReview] = useState<MemoryReview | null>(null);
  // the updates' review is open; until View, the note shows only the notice over it
  const [viewing, setViewing] = useState(false);
  // the change the arrows are on in that review; cursor is the issues' own
  const [change, setChange] = useState(-1);
  // Decline on a note that also changed some other way since the update: asked first
  const [confirmDecline, setConfirmDecline] = useState<{ rel: string; ids: string[]; created: boolean } | null>(null);
  // the updates the open note shows, kept after opening the note cleared its dot
  const shownIds = useRef<string[]>([]);
  shownIds.current = review?.ids ?? [];
  useEffect(() => { if (!review) { setViewing(false); setMode('after'); setChange(-1); } }, [review]);
  const [mode, setMode] = useState<ReviewMode>('after');
  const [version, setVersion] = useState<{ v: MemoryVersion; body: string } | null>(null);
  const [stamp, setStamp] = useState(0);
  const [restoring, setRestoring] = useState(false);
  // highlight starts from Settings > Memory on each open; the banner's button changes it for this view only
  const [highlight, setHighlight] = useState(true);
  // Memory health review of one note: its issues in line order. cursor is the item the arrows are on, in whichever
  // banner shows
  const [issueReview, setIssueReview] = useState<{ line: number; issue: Issue }[] | null>(null);
  const [cursor, setCursor] = useState(-1);
  // the drawer for the issue under the cursor: the arrows, a click on an issue line, and View from Notifications open it
  const [issueOpen, setIssueOpen] = useState(false);
  const [deciding, setDeciding] = useState(false);
  // the issue being fixed from the drawer: the drawer stays on it, showing the agent working, then whether it was fixed
  const [fixShown, setFixShown] = useState<{ issue: Issue; at: number; total: number; run: FixRun | null } | null>(null);
  // runs writing notes right now (liveRuns.js): shimmer in the tree and the graph, and a lock with Stop on an open note
  const [live, setLive] = useState<LiveState>({ runs: [], files: {}, folders: [], vault: [] });
  const [confirmStop, setConfirmStop] = useState<LiveRun | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  // the open memory's Notifications, in place of its text while open; its headings' links
  const [notifsOpen, setNotifsOpen] = useState(false);
  // a link to a note that is not on this Mac or shared with this person
  const [missing, setMissing] = useState<string | null>(null);
  // a link's heading: the note's headings numbered the way links number them, then the one that matches
  const scrollToAnchor = (anchor: string) => {
    const tryIt = (left: number) => {
      const hs = [...document.querySelectorAll<HTMLElement>('.kb-preview .mu-text h1, .kb-preview .mu-text h2, .kb-preview .mu-text h3, .kb-preview .mu-text h4')];
      if (!hs.length && left > 0) { window.setTimeout(() => tryIt(left - 1), 120); return; }
      const slugs = slugsOf(hs.map(headingText));
      const i = slugs.indexOf(anchor) >= 0 ? slugs.indexOf(anchor) : slugs.findIndex((x) => x === anchor.replace(/-\d+$/, ''));
      if (i >= 0) { hs[i].scrollIntoView({ behavior: 'smooth', block: 'start' }); hs[i].classList.add('h-target'); window.setTimeout(() => hs[i].classList.remove('h-target'), 1600); }
    };
    tryIt(15);
  };
  const memRoot = useRef<HTMLDivElement>(null);
  const [openRel, setOpenRel] = useSession<string>('note', '');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const dragging = useRef<string | null>(null);
  const [view, setView] = useState<GraphView | null>(null);
  const [panel, setPanel] = useState(false);
  // the links and outline panel starts closed; the choice sticks on this Mac
  const [side, setSide] = useState(false);
  const toggleSide = () => setSide((o) => !o);
  const [lapse, setLapse] = useState(0);
  const endLapse = useCallback(() => setLapse(0), []);
  const [palette, setPalette] = useState<PaletteMode | null>(null);
  const [scope, setScope] = useState<{ search?: string; moving?: string }>({});
  const [health, setHealth] = useState<{ focus: string | null } | null>(null);
  // Memory health is a takeover laid over the graph: the graph fades back as it fades in, and the reverse on close
  const [healthShown, setHealthShown] = useState<{ focus: string | null } | null>(null);
  useEffect(() => {
    if (health) { setHealthShown(health); return; }
    const t = setTimeout(() => setHealthShown(null), 240);
    return () => clearTimeout(t);
  }, [health]);
  // the items waiting in Needs review (main's feed-counts); the button goes red while there are any
  const [issues, setIssues] = useState(0);
  // the same items on the tree: a red dot on each note an item is about, and on each folder the number of items about
  // a note inside it
  const [issueMarks, setIssueMarks] = useState<{ files: Record<string, number>; folders: Record<string, number> }>({ files: {}, folders: {} });
  const migrated = useRef<Promise<void> | null>(null);
  const countIssues = useCallback(async (fresh = false) => {
    migrated.current ??= migrateLeft().catch(() => {});
    await migrated.current;
    const c = (await feedCounts(fresh).catch(() => null))?.review;
    if (!c) return;
    setIssues(c.total);
    setIssueMarks((m) => (sameCounts(m.files, c.files) && sameCounts(m.folders, c.folders) ? m : { files: c.files, folders: c.folders }));
  }, []);
  // an item decided anywhere else (Notifications), a gate run, a fix that ends or a vault change moves the counts here
  // too (feedEvents.ts)
  useEffect(() => { countIssues(); return onFeedChange(() => { countIssues(); }); }, [countIssues, brain]);
  useEffect(() => { if (command?.kind === 'open') { setMissing(null); openNote(command.rel).then(() => { if (command.anchor) scrollToAnchor(command.anchor); }); } else if (command?.kind === 'missing') { setPreview(null); setMissing(command.id); } else if (command?.kind === 'health' && !command.key) { setPreview(null); setPanel(false); setHealth({ focus: null }); } else if (command?.kind === 'health') { reviewKey(command.key); } else if (command?.kind === 'graph') { setPreview(null); setSelected(command.rel); setFocus(command.rel); } else if (command) { setScope({}); setPalette(command.kind); } }, [command]);

  // the graph (about half a megabyte for a large vault) is read while it shows or the palette is open; a vault change
  // while neither shows marks it stale, and it is read again when one opens
  const graphStale = useRef(false);
  const graphWanted = useRef(true);
  const loadGraph = useCallback(async () => {
    graphStale.current = false;
    const g = await window.quorum.vaultGraph();
    setGraph(g);
    // your own tweaks win over the vault's graph.json until you reset them
    let saved: Partial<GraphView> = {};
    try { saved = JSON.parse(localStorage.getItem('quorum.graphView') ?? '{}'); } catch {}
    if (g) setView((v) => v ?? { ...g.settings, ...saved });
  }, []);
  // bookmarked notes, from Obsidian's bookmarks file; it lives in .obsidian, which the watcher skips, so it is read
  // with the tree and whenever the window comes back
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const loadTree = useCallback(async () => {
    window.quorum.vaultBookmarks().then(setBookmarks).catch(() => {});
    setTree(await window.quorum.vaultTree());
    window.quorum.memoryDots().then(setDots).catch(() => {});
    window.quorum.confidentialMarks().then(setLocks).catch(() => {});
  }, []);
  const load = useCallback(async () => { await Promise.all([loadTree(), loadGraph()]); }, [loadTree, loadGraph]);

  const tweak = (patch: Partial<GraphView>) => setView((v) => {
    if (!v) return v;
    const next = { ...v, ...patch };
    try {
      const diff = Object.fromEntries(Object.entries(next).filter(([k, val]) => graph?.settings[k as keyof GraphView] !== val));
      localStorage.setItem('quorum.graphView', JSON.stringify(diff));
    } catch {}
    return next;
  });
  const resetView = () => { try { localStorage.removeItem('quorum.graphView'); } catch {} if (graph) setView(graph.settings); };
  useEffect(() => { load(); }, [load, brain]);
  // Claude (or anything else) edited the vault: refresh the tree and graph in place, and the open note if it changed
  const previewRel = useRef('');
  previewRel.current = preview?.rel ?? '';
  // the note you came from when a link opened this one; its row in the side panel goes back to it
  const [prev, setPrev] = useState<{ rel: string; title: string } | null>(null);
  const viaLink = useRef(false);
  const here = useRef<{ rel: string; title: string } | null>(null);
  here.current = preview ? { rel: preview.rel, title: preview.title } : null;
  // Back from a page opened here reopens this note (navHistory.ts)
  useEffect(() => { reportMemoryNote(preview?.rel ?? null); }, [preview?.rel]);
  useEffect(() => () => reportMemoryNote(null), []);
  // a burst of writes (a sync pull, the keeper filing a meeting) reloads the tree and graph once, after it settles
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const touched = new Set<string>();
    const off = window.quorum.onVaultChanged((rels) => {
      for (const r of rels) touched.add(r);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        loadTree();
        if (graphWanted.current) loadGraph(); else graphStale.current = true;
        const open = previewRel.current;
        const openChanged = !!open && touched.has(open);
        touched.clear();
        if (openChanged) Promise.all([window.quorum.vaultNote(open), window.quorum.memoryReview(open, shownIds.current)]).then(([n, r]) => {
          if (!n) { setPreview(null); return; }
          if (previewRel.current !== open) return;
          setPreview({ rel: open, ...n });
          setReview(r);
          if (r) window.quorum.memoryOpened(open);
        });
      }, 400);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [loadTree, loadGraph]);
  useEffect(() => { window.quorum.liveRuns().then(setLive).catch(() => {}); return window.quorum.onLiveRuns(setLive); }, []);
  // a note's versions or updates changed: new dots, and a fresh versions list for the open note. Main sends null when
  // it does not name the notes (a sweep or a gate run), and that leaves the open note's versions as they are
  useEffect(() => window.quorum.onMemoryUpdates((rels) => {
    window.quorum.memoryDots().then(setDots).catch(() => {});
    if (rels?.includes(previewRel.current)) setStamp((n) => n + 1);
  }), []);
  // reopen the note that was showing before a reload, then keep tracking whichever one is open
  useEffect(() => { if (openRel) openNote(openRel); }, []);
  useEffect(() => { setOpenRel(preview?.rel ?? ''); }, [preview?.rel, setOpenRel]);
  // the open page shows selected in the tree, with its folders expanded and the row scrolled as high as it goes
  useEffect(() => {
    const rel = preview?.rel;
    if (!rel) return;
    setOpen((o) => new Set([...o, ...ancestors(rel)]));
    const t = setTimeout(() => document.querySelector('.kb-item.sel')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    return () => clearTimeout(t);
  }, [preview?.rel]);

  useEffect(() => {
    const again = () => { window.quorum.vaultBookmarks().then(setBookmarks).catch(() => {}); };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);
  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };
  const linksMsg = (r: { files: number; links: number }) => `Updated ${r.links} ${r.links === 1 ? 'link' : 'links'} in ${r.files} ${r.files === 1 ? 'note' : 'notes'}`;
  const errText = (e: unknown) => String(e).replace(/^.*Error:\s*/, '');
  // the arrows: the item becomes current and scrolls into view
  const jump = (at: number, line: number, set: (at: number) => void = setCursor) => {
    set(at);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => document.querySelector(`.mu-text [data-line="${line}"]`)?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' }));
  };
  // the review is read before the note counts as opened, so a blue banner shows on the open that clears its dot
  // counts note opens, so the issues of a note opened earlier never land on the one open now
  const opening = useRef(0);
  const openNote = useCallback(async (rel: string) => {
    setMissing(null);
    setSelected(rel);
    const [n, r, s] = await Promise.all([window.quorum.vaultNote(rel), window.quorum.memoryReview(rel).catch(() => null), window.quorum.getSettings().catch(() => null)]);
    const lit = s?.memoryHighlight !== false;
    if (!n) return;
    const from = here.current;
    setPrev(viaLink.current && from && from.rel !== rel ? from : null);
    viaLink.current = false;
    setPreview({ rel, ...n });
    setReview(r);
    setViewing(false);
    setMode('after');
    setVersion(null);
    setIssueReview(null);
    setIssueOpen(false);
    setCursor(-1);
    setHighlight(lit);
    window.quorum.memoryOpened(rel);
    // a note with open Memory health issues (a red dot in the tree) opens with the red banner on its first issue
    const token = ++opening.current;
    const [lines, items] = await Promise.all([window.quorum.vaultFileIssues(rel), window.quorum.vaultLinkHealth()]).catch((): [{ target: string; line: number }[], MissingLink[]] => [[], []]);
    const found = fileIssues(lines, items, leftOf(items));
    if (token !== opening.current || !found.length) return;
    setIssueReview(found);
    setCursor(0);
  }, []);
  const reloadOpen = async (rel: string) => {
    const [n, r] = await Promise.all([window.quorum.vaultNote(rel), window.quorum.memoryReview(rel, shownIds.current).catch(() => null)]);
    if (n) setPreview({ rel, ...n });
    setReview(r);
    setStamp((x) => x + 1);
  };
  const startReview = () => { setViewing(true); setMode('after'); setChange(-1); setIssueOpen(false); requestAnimationFrame(() => document.querySelector<HTMLElement>('.mu-dock .mu-seg button')?.focus()); };
  // the note's issues, when it has any, take the banner back
  const endReview = () => { shownIds.current = []; setReview(null); requestAnimationFrame(() => memRoot.current?.focus({ preventScroll: true })); };
  const accept = async () => {
    if (!preview) return;
    // updates approved on their own are in the note already
    const rel = preview.rel;
    if (review?.dot === 'green') await window.quorum.memoryAccept(rel);
    if (previewRel.current === rel) endReview();
  };
  // Decline puts back the text from before the updates
  const reject = async (rel: string, ids: string[], created: boolean, edits = false) => {
    try {
      if (await window.quorum.memoryReject(rel, ids, edits) === 'edited') { setConfirmDecline({ rel, ids, created }); return; }
      flash(created ? 'Declined. The note Quorum made is in the Trash.' : 'Declined. The earlier text is back, and the text it replaced is kept as a version.');
      // another note may be open by now
      if (previewRel.current !== rel) return;
      endReview();
      if (created) { setPreview(null); return; }
      const [n, items] = await Promise.all([window.quorum.vaultNote(rel), issueReview ? loadIssues(rel) : null]);
      if (previewRel.current !== rel) return;
      if (n) setPreview({ rel, ...n });
      setStamp((x) => x + 1);
      if (items) setIssueReview(items.length ? items : null);
    } catch (e) { flash(errText(e)); }
  };
  // the open note's issues, from Memory health
  const loadIssues = async (rel: string) => {
    const [lines, items] = await Promise.all([window.quorum.vaultFileIssues(rel), window.quorum.vaultLinkHealth()]);
    return fileIssues(lines, items, leftOf(items));
  };
  // Review from a Memory health card: the note opens with its issues marked, on the one the card is about
  const reviewIssue = async (issue: Issue) => {
    setHealth(null);
    await openNote(issue.path);
    const items = await loadIssues(issue.path);
    setIssueReview(items);
    setViewing(false);
    const at = Math.max(0, items.findIndex((x) => x.issue.key === issue.key));
    if (items.length) { jump(at, items[at].line); setIssueOpen(true); }
  };
  // View from a Memory health row in Notifications: the same review, found by the issue's key
  const reviewKey = async (key: string) => {
    const m = (await window.quorum.vaultLinkHealth()).find((x) => x.target.toLowerCase() === key.toLowerCase());
    if (m) await reviewIssue(issueOf(m));
  };
  const decideIssue = async (approve: boolean) => {
    if (!preview || !issueReview || deciding) return;
    const item = issueReview[cursor] ?? issueReview[0];
    if (!item) return;
    setDeciding(true);
    try {
      if (approve) {
        setFixShown({ issue: item.issue, at: cursor, total: issueReview.length, run: null });
        setIssueOpen(true);
        const off = window.quorum.onFixRun((r) => { if (holdsLink(r, item.issue.key)) setFixShown((f) => (f && holdsLink(r, f.issue.key) ? { ...f, run: r } : f)); });
        const done = waitFix(item.issue.key);
        try {
          flash(await acceptIssue(item.issue));
          toastWhenFixed([{ key: item.issue.key, target: item.issue.target, done }]);
          const run = await done;
          setFixShown((f) => (f && holdsLink(run, f.issue.key) ? { ...f, run } : f));
          const out = outcomeOf(run, item.issue.key);
          flash(out.ok ? run.outcome ?? 'Fixed' : out.error ?? 'Could not fix it');
        } catch (e) { done.off(); setFixShown(null); throw e; } finally { off(); }
      } else { flash(await dismissIssue(item.issue)); toast(`Archived “${item.issue.target}” without fixing it. It is under Archived in Memory health.`); }
      countIssues();
      await reloadOpen(preview.rel);
      const items = await loadIssues(preview.rel);
      countIssues();
      if (!items.length) { setIssueReview(null); if (!approve) setIssueOpen(false); setCursor(-1); return; }
      setIssueReview(items);
      const at = Math.min(Math.max(cursor, 0), items.length - 1);
      jump(at, items[at].line);
    } catch (e) { flash(errText(e)); } finally { setDeciding(false); }
  };
  // a click on an issue line opens its drawer; a link on that line to a note that exists still opens the note
  const clickIssue = (e: React.MouseEvent) => {
    if (!issueReview || diff || version) return;
    const block = (e.target as HTMLElement).closest<HTMLElement>('.md-issue[data-line]');
    if (!block) return;
    const line = Number(block.dataset.line);
    const here = issueReview.map((x, i) => ({ ...x, i })).filter((x) => x.line === line);
    if (!here.length) return;
    const link = (e.target as HTMLElement).closest('.md-link, a');
    const text = link?.textContent?.trim().toLowerCase();
    const hit = link ? here.find((x) => x.issue.target.toLowerCase() === text || x.issue.target.toLowerCase().split('/').pop() === text) : here[0];
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    setCursor(hit.i);
    setIssueOpen(true);
  };
  const stopRun = async (run: LiveRun) => {
    try {
      const restored = await window.quorum.liveStop(run.id);
      flash(`Stopped. ${restored.length} ${restored.length === 1 ? 'note is' : 'notes are'} back as they were before the run.`);
      if (preview) await reloadOpen(preview.rel);
    } catch (e) { flash(errText(e)); }
  };
  const viewVersion = async (v: MemoryVersion) => {
    if (!preview) return;
    if (version?.v.id === v.id) { setVersion(null); return; }
    const r = await window.quorum.memoryVersion(preview.rel, v.id);
    if (r) setVersion({ v, body: r.body });
  };
  const restore = async () => {
    if (!preview || !version) return;
    setRestoring(true);
    try {
      await window.quorum.memoryRestore(preview.rel, version.v.id);
      const n = await window.quorum.vaultNote(preview.rel);
      if (n) setPreview({ rel: preview.rel, ...n });
      setVersion(null);
      setStamp((x) => x + 1);
      flash('Restored. The text it replaced is kept as a version.');
    } catch (e) { flash(errText(e)); } finally { setRestoring(false); }
  };

  // clicking a note in the graph zooms to it and its links; the title in the header opens it
  // a ghost node is a link to a missing note: open Memory health on it instead
  const openGraphNode = useCallback((id: string) => {
    if (id.startsWith('?')) { setPanel(false); setHealth({ focus: id.slice(1) }); } else setFocus(id);
  }, []);
  // a cluster renamed from the graph badge: saved in main, which answers with every note's cluster name; the graph
  // applies them in place
  const renameCluster = useCallback((key: string, name: string) => window.quorum.vaultClusterName(key, name), []);

  // [[links]] in an open note resolve the way the graph does, then open inside Quorum
  const openLink = useCallback(async (target: string) => {
    const rel = await window.quorum.vaultResolve(target, previewRel.current || '');
    if (rel) { viaLink.current = true; openNote(rel); }
    else flash(`No note named "${target}" yet`);
  }, [openNote]);

  const starred = !!preview && bookmarks.includes(preview.rel);
  const toggleBookmark = async (rel: string, on: boolean) => {
    try { setBookmarks(await window.quorum.vaultBookmark(rel, on)); } catch (e) { flash(errText(e)); }
  };
  // today's daily note opens, made from its template the first time
  const openToday = async () => {
    try {
      const rel = await window.quorum.vaultToday();
      await loadTree();
      openNote(rel);
    } catch (e) { flash(errText(e)); }
  };

  // where a note made from here goes: the inbox when the vault has one
  const inboxFolder = () => (tree.some((t) => t.dir && t.path === '00-inbox') ? '00-inbox' : '');
  async function quickCreate(name: string) {
    const rel = await window.quorum.vaultNewNote(inboxFolder(), name);
    await load();
    openNote(rel);
  }

  const noteRels = useMemo(() => graph?.nodes.map((n) => n.id) ?? [], [graph]);
  const commands: PaletteItem[] = [
    { id: 'new-note', label: 'New note', hint: '⌘N', run: () => startCreate('note') },
    { id: 'new-folder', label: 'New folder', run: () => startCreate('folder') },
    { id: 'today', label: "Open today's daily note", run: openToday },
    { id: 'switcher', label: 'Open a note', hint: '⌘O', run: () => setTimeout(() => setPalette('switcher'), 0) },
    { id: 'search', label: 'Search inside notes', hint: '⌘⇧F', run: () => setTimeout(() => setPalette('search'), 0) },
    { id: 'graph', label: 'Show graph view', run: () => setPreview(null) },
    { id: 'graph-settings', label: 'Graph settings', run: () => { setPreview(null); setPanel(true); } },
    { id: 'link-health', label: 'Memory health: fix missing links', run: () => { setPreview(null); setPanel(false); setHealth({ focus: null }); } },
    { id: 'timelapse', label: 'Start timelapse animation', run: () => { setPreview(null); setLapse(Date.now()); } },
    { id: 'collapse', label: 'Collapse all folders', run: () => { if (!collapsed) toggleCollapse(); } },
    ...(preview ? [
      { id: 'rename', label: 'Rename this note', hint: 'F2', run: () => setRenaming(preview.rel) },
      { id: 'bookmark', label: starred ? 'Remove bookmark' : 'Bookmark this note', run: () => toggleBookmark(preview.rel, !starred) },
      { id: 'reveal', label: `Show this note in ${preview.app}`, run: () => window.quorum.vaultReveal(preview.rel) },
    ] : []),
    ...(extraCommands ?? []),
  ];

  // the folder new things land in: the selected folder, or the selected note's folder
  const targetFolder = () => {
    if (!selected) return '';
    const isDir = findItem(tree, selected)?.dir;
    return isDir ? selected : selected.split('/').slice(0, -1).join('/');
  };

  async function create(name: string) {
    if (!creating) return;
    const c = creating;
    setCreating(null);
    if (!name.trim()) return;
    const rel = c.kind === 'note' ? await window.quorum.vaultNewNote(c.parent, name) : await window.quorum.vaultNewFolder(c.parent, name);
    await load();
    setOpen((o) => new Set([...o, ...ancestors(rel), ...(c.kind === 'folder' ? [rel] : [])]));
    if (c.kind === 'note') openNote(rel);
    else setSelected(rel);
  }

  const startCreate = (kind: 'note' | 'folder') => {
    const parent = targetFolder();
    setOpen((o) => new Set([...o, ...(parent ? [parent, ...ancestors(parent)] : [])]));
    setCreating({ kind, parent });
  };


  // keep open folders, the selection and the open preview pointing at the same things after a rename or move
  const followMove = (from: string, to: string) => {
    const swap = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
    setOpen((o) => new Set([...o].map(swap)));
    setSelected((sel) => swap(sel));
    setPreview((pv) => (pv ? { ...pv, rel: swap(pv.rel) } : pv));
  };

  async function rename(it: TreeItem, name: string) {
    setRenaming(null);
    if (!name.trim() || name.trim() === it.name) return;
    try { const r = await window.quorum.vaultRename(it.path, name); followMove(it.path, r.rel); await load(); if (r.links) flash(linksMsg(r)); } catch (e) { flash(errText(e)); }
  }

  async function trash(rel: string) {
    if (!(await window.quorum.vaultTrash(rel))) return;
    setPreview((pv) => (pv && (pv.rel === rel || pv.rel.startsWith(`${rel}/`)) ? null : pv));
    setSelected('');
    await load();
  }

  async function menu(it: TreeItem, at?: { x: number; y: number }) {
    setSelected(it.path);
    const pick = await window.quorum.vaultMenu(it.path, it.dir, at);
    if (pick === 'rename') setRenaming(it.path);
    if (pick === 'reveal') window.quorum.vaultReveal(it.path);
    if (pick === 'trash') trash(it.path);
    if (pick === 'new-note') { setOpen((o) => new Set([...o, it.path, ...ancestors(it.path)])); setCreating({ kind: 'note', parent: it.path }); }
    if (pick === 'duplicate') { try { const rel = await window.quorum.vaultDuplicate(it.path); await load(); setSelected(rel); flash(`Duplicated as ${rel.split('/').pop()!.replace(/\.md$/, '')}`); } catch (e) { flash(errText(e)); } }
    if (pick === 'move') { setScope({ moving: it.path }); setPalette('move'); }
    if (pick === 'search') { setScope({ search: it.path }); setPalette('search'); }
    if (pick === 'confidential') setMarking({ rel: it.path, dir: !!it.dir });
    if (pick === 'unconfidential') unmark(it.path, !!it.dir);
  }

  async function unmark(rel: string, dir: boolean) {
    try { flash(await window.quorum.confidentialMark(rel, dir, null)); } catch (e) { flash(errText(e)); }
    window.quorum.confidentialMarks().then(setLocks).catch(() => {});
  }

  async function moveTo(folder: string) {
    const rel = scope.moving;
    if (!rel) return;
    dragging.current = rel;
    await drop(folder);
  }

  async function drop(folder: string) {
    const rel = dragging.current;
    dragging.current = null;
    setDropTarget(null);
    if (!rel || rel.split('/').slice(0, -1).join('/') === folder) return;
    try {
      const r = await window.quorum.vaultMove(rel, folder);
      followMove(rel, r.rel);
      if (folder) setOpen((o) => new Set([...o, folder]));
      await load();
      if (r.links) flash(linksMsg(r));
    } catch (e) { flash(errText(e)); }
  }

  const onTreeKey = (e: ReactKeyboardEvent) => {
    if (renaming || !selected || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'F2') { e.preventDefault(); setRenaming(selected); }
    if (e.key === 'Backspace' && e.metaKey) { e.preventDefault(); trash(selected); }
  };

  // the open note's run, the updates' changes for After (while highlight is on) and the class of each marked line: the
  // issues, or in an open review the change the arrows are on. Before shows the earlier text with nothing marked
  const openRun = preview ? live.runs.find((r) => r.id === live.files[preview.rel]) ?? null : null;
  const locked = !!openRun;
  const openBody = preview?.body ?? null;
  const diff = useMemo(() => (review && viewing && openBody !== null ? noteDiff(review.before, openBody) : null), [review, viewing, openBody]);
  const at = diff ? Math.min(change, diff.hunks.length - 1) : -1;
  const marks = useMemo(() => {
    const m = new Map<number, string>();
    if (version) return m;
    if (diff) { if (mode === 'after' && highlight) for (const k of diff.hunks[at] ?? []) m.set(k, 'md-now'); }
    else if (issueReview) issueReview.forEach((it, i) => m.set(it.line, `${m.get(it.line) ?? ''} md-issue${i === cursor ? ' md-cur' : ''}`.trim()));
    return m;
  }, [version, mode, diff, at, highlight, issueReview, cursor]);
  // the note's text is edited in place (VaultEditor), except while something is shown over it: a version, the text
  // before the updates, the changed lines highlighted, issues to review, or a run writing the note
  const reading = !!(version || locked || (diff ? mode === 'before' || highlight : issueReview));
  const readView = preview && (
    <>
      <HeadingLinks root={memRoot} base={`quorum://note/${encodeURIComponent(preview.rel)}`} />
      <Markdown text={version ? version.body : diff && review && mode === 'before' ? review.before : preview.body} diff={!version && mode === 'after' && highlight ? diff?.rows : null} headings root={brain?.root} onWiki={openLink} marks={marks} />
    </>
  );
  const navOver = (lines: number[], now = cursor, set = setCursor) => ({
    at: now, total: lines.length,
    onPrev: () => { const i = now <= 0 ? lines.length - 1 : now - 1; jump(i, lines[i], set); },
    onNext: () => { const i = now < 0 || now >= lines.length - 1 ? 0 : now + 1; jump(i, lines[i], set); },
  });
  const liveFiles = useMemo(() => new Set(Object.keys(live.files)), [live]);
  const liveFolders = useMemo(() => new Set(live.folders), [live]);
  const vaultRun = live.runs.find((r) => r.wholeVault) ?? null;

  const opsRef = useRef<TreeOps | null>(null);
  const q0 = query.trim().toLowerCase();
  const ops: TreeOps = {
    open: null, selected, creating, renaming, dropTarget, dots, marks: issueMarks, liveFiles, liveFolders, locks, self: opsRef,
    onToggle: (p) => { setSelected(p); setOpen((o) => { const n = new Set(o); if (n.has(p)) n.delete(p); else n.add(p); return n; }); },
    onOpen: openNote, onCreate: create, onRename: rename, onMenu: menu,
    onDragStart: (p) => { dragging.current = p; }, onDragOver: setDropTarget, onDrop: drop,
  };

  const treeOps: TreeOps = { ...ops, open: q0 ? null : open };
  opsRef.current = treeOps;
  graphWanted.current = (missing === null && !preview) || !!palette;
  useEffect(() => { if (graphWanted.current && graphStale.current) loadGraph(); }, [missing, preview, palette, loadGraph]);

  const focusName = focus ? graph?.nodes.find((n) => n.id === focus)?.name ?? null : null;
  const q = q0;
  const sorted = useMemo(() => sortTree(tree, sort), [tree, sort]);
  // a bookmark to a note that isn't in the vault any more stays in the file, and is left off the list
  const shownBookmarks = useMemo(() => { const have = new Set(noteFiles(tree)); return bookmarks.filter((b) => have.has(b)); }, [bookmarks, tree]);
  const filtered = useMemo(() => (q ? filterTree(sorted, q) : sorted), [sorted, q]);

  return (
    <div className="knowledge">
      <aside className="kb-side">
        <div className="kb-tools">
          <button className="icon-btn" data-tip="New note" aria-label="New note" onClick={() => startCreate('note')}><IconNewNote /></button>
          <button className="icon-btn" data-tip="New folder" aria-label="New folder" onClick={() => startCreate('folder')}><IconNewFolder /></button>
          <button className="icon-btn" data-tip="Today's daily note" aria-label="Today's daily note" onClick={openToday}><IconCalendar /></button>
          <button className="icon-btn" data-tip="Change sort order" aria-label="Change sort order" aria-haspopup="menu" onClick={pickSort}><IconSort /></button>
          <button className={`icon-btn ${collapsed ? 'active' : ''}`} aria-pressed={collapsed} data-tip={collapsed ? 'Expand back' : 'Collapse all'} aria-label={collapsed ? 'Expand back' : 'Collapse all'} onClick={toggleCollapse}><IconCollapse /></button>
        </div>
        <label className="kb-search">
          <IconSearch width={15} height={15} />
          <input value={query} placeholder="Search notes" onChange={(e) => setQuery(e.target.value)} />
        </label>
        {shownBookmarks.length > 0 && (
          <nav className="kb-bookmarks" aria-label="Bookmarks">
            <h3>Bookmarks</h3>
            {shownBookmarks.map((rel) => (
              <button key={rel} className={`kb-bookmark ${preview?.rel === rel ? 'sel' : ''}`} data-tip={rel} onClick={() => openNote(rel)}>
                <IconStar filled width={13} height={13} />{rel.split('/').pop()!.replace(/\.md$/i, '')}
              </button>
            ))}
          </nav>
        )}
        <div className={`kb-tree ${dropTarget === '' ? 'drop' : ''}`} role="tree" onKeyDown={onTreeKey}
          onDragOver={(e) => { if (dragging.current) { e.preventDefault(); setDropTarget(''); } }}
          onDragLeave={(e) => { if (e.currentTarget === e.target) setDropTarget(null); }}
          onDrop={(e) => { e.preventDefault(); drop(''); }}>
          {creating && creating.parent === '' && <NewItemRow kind={creating.kind} depth={0} onDone={create} />}
          <TreeLevel items={filtered} depth={0} ops={treeOps} />
        </div>
        <p className={`kb-soon ${!notice && vaultRun ? 'kb-live-note' : ''}`} role="status">{notice || (vaultRun ? `${vaultRun.label} is working in your vault. The notes it changes show when it finishes.` : 'Right-click to rename or delete · Drag to move')}</p>
      </aside>

      <section className="kb-main">
        <div className="kb-head">
          {preview ? (
            <>
              <span className="kb-title"><IconGraph width={16} height={16} />
                <button className="kb-crumb" onClick={() => { setFocus(null); setPreview(null); }}>Graph</button>
                <span className="kb-sep">/</span>
                <span className="kb-here">{preview.title}</span>
              </span>
              <div className="kb-actions">
                <button className={`icon-btn ${starred ? 'active' : ''}`} aria-pressed={starred} aria-label={starred ? 'Remove bookmark' : 'Bookmark'} data-tip={starred ? 'Remove bookmark' : 'Bookmark'}
                  onClick={() => toggleBookmark(preview.rel, !starred)}><IconStar filled={starred} /></button>
                <button className="icon-btn" aria-label="View in graph" data-tip="View in graph" onClick={() => { setFocus(preview.rel); setPreview(null); }}><IconGraph /></button>
                <span className="menu-wrap">
                  <button className="icon-btn" aria-label="More" data-tip="More" aria-haspopup="menu" aria-expanded={noteMore} onClick={(e) => { e.stopPropagation(); setNoteMore((o) => !o); }}><IconMore /></button>
                  {noteMore && (
                    <div className="menu end" role="menu">
                      {locks.notes[preview.rel]
                        ? <button role="menuitem" onClick={() => unmark(preview.rel, false)}><IconLock width={15} height={15} /> Remove confidential mark</button>
                        : <button role="menuitem" onClick={() => setMarking({ rel: preview.rel, dir: false })}><IconLock width={15} height={15} /> Mark confidential…</button>}
                    </div>
                  )}
                </span>
                <button className={`icon-btn ${side ? 'active' : ''}`} aria-label={side ? 'Hide links and outline' : 'Show links and outline'} aria-expanded={side}
                  data-tip={side ? 'Hide links and outline' : 'Show links and outline'} onClick={toggleSide}><IconSidebar /></button>
              </div>
            </>
          ) : (
            <>
              {health ? (
                <nav className="kb-title" aria-label="Breadcrumb"><IconGraph width={16} height={16} />
                  <button className="kb-crumb" onClick={() => setHealth(null)}>Graph</button>
                  <span className="kb-sep" aria-hidden="true">›</span>
                  <span className="kb-here" aria-current="page">Memory health</span>
                </nav>
              ) : focusName ? (
                <span className="kb-title"><IconGraph width={16} height={16} />
                  <button className="kb-crumb" onClick={() => setFocus(null)}>Graph</button>
                  <span className="kb-sep">/</span>
                  <button className="kb-focus" onClick={() => focus && openNote(focus)}>{focusName}</button>
                  <button className="icon-btn kb-expand" data-tip="Back to the full graph" aria-label="Back to the full graph" onClick={() => setFocus(null)}><IconExpand width={15} height={15} /></button>
                </span>
              ) : (
                <span className="kb-title"><IconGraph width={16} height={16} /> Graph</span>
              )}
              <div className="kb-actions">
                <button className={`icon-btn lh-btn ${health ? 'active' : ''} ${issues ? 'alert' : ''}`} aria-label={issues ? `Memory health, ${issues} to review` : 'Memory health'} aria-pressed={!!health}
                  data-tip={issues ? `Memory health · ${issues} to review` : 'Memory health'} onClick={() => { setPanel(false); setLapse(0); setHealth((h) => (h ? null : { focus: null })); }}>
                  <IconLink />{issues > 0 && <span className="lh-count">{issues}</span>}
                </button>
                <button className={`icon-btn ${panel ? 'active' : ''}`} aria-label="Graph settings" aria-expanded={panel} data-tip="Graph settings" onClick={() => { setHealth(null); setPanel((o) => !o); }}><IconSliders /></button>
                <button className={`icon-btn ${lapse ? 'active' : ''}`} aria-label={lapse ? 'Stop timelapse' : 'Start timelapse animation'} aria-pressed={!!lapse}
                  data-tip={lapse ? 'Stop timelapse' : 'Start timelapse animation'} onClick={() => setLapse((l) => (l ? 0 : Date.now()))}><IconHistory /></button>
              </div>
            </>
          )}
        </div>
        {missing !== null ? (
          // a link to a note that is not on this Mac, or not shared with this person yet
          <div className="kb-missing">
            <h2>This note isn't shared with you yet</h2>
            <p>The link points to a note that is not on this Mac or not public. Ask its owner to share it with you.</p>
            <button className="act-pill" onClick={() => setMissing(null)}>Back to Memory</button>
          </div>
        ) : preview ? (
          <>
            {/* docked under the header row so it stays in view and the issue drawer opens below it: a version opened
                read-only, else the updates' review once View opens it, else the issues from Memory health in orange,
                with the notice of new updates under it or on its own */}
            {(() => {
              const banner = version
                ? <VersionBar version={version.v} busy={restoring} locked={locked} onRestore={restore} onClose={() => setVersion(null)} />
                : review && diff
                  ? <ReviewBanner tone={review.dot} locked={locked}
                      label={`${review.count} ${review.count === 1 ? 'update' : 'updates'} on ${when(review.at)}${diff.hunks.length ? '' : '. No text in the note changed'}`}
                      mode={mode} onMode={(m) => { setMode(m); setChange(-1); }} highlight={highlight} onHighlight={() => setHighlight((h) => !h)}
                      nav={mode === 'after' && highlight ? navOver(diff.hunks.map((h) => h[0]), at, setChange) : undefined}
                      onAccept={accept} acceptTip="Keep the updates" onReject={() => reject(preview.rel, review.ids, review.created)} rejectTip={review.created ? 'Move this new note to the Trash' : 'Put the earlier text back'} />
                  : issueReview && <ReviewBanner tone="orange" locked={locked}
                      label={`${issueReview.length} ${issueReview.length === 1 ? 'item needs' : 'items need'} review`}
                      nav={(() => { const n = navOver(issueReview.map((x) => x.line)); return { ...n, onPrev: () => { n.onPrev(); setIssueOpen(true); }, onNext: () => { n.onNext(); setIssueOpen(true); } }; })()}
                      onAccept={() => decideIssue(true)} onReject={() => decideIssue(false)} acceptLabel="Approve" rejectLabel="Archive" acceptTip="Take the recommended fix" rejectTip="Set it aside without fixing it" />;
              const notice = !version && review && !diff;
              if (!banner && !notice) return null;
              return <div className="mu-dock">{banner}{notice && <UpdateNotice review={review} disabled={deciding} onView={startReview} />}</div>;
            })()}
          <div className={`kb-preview ${side ? "side-open" : ""}`}>
            <article className="doc">
              {openRun && <LiveBanner run={openRun} onStop={() => setConfirmStop(openRun)} />}
              <h1>{preview.title}</h1>
              {/* the full path under the title; a long one loses its start, so the file name stays readable */}
              {/* the details row: date, apps, people, then the file in its folder (the path is in the tooltip) */}
              <NoteMeta meta={{ ...(preview.meta ?? {}), title: preview.title }} onSetDate={locked ? undefined : async (day) => { await window.quorum.vaultNoteDate(preview.rel, day); await reloadOpen(preview.rel); }}>
                <button className="meta-pill meta-icon" aria-label="Open in your editor" disabled={locked} data-tip={locked ? 'Locked until the update finishes' : `Open in your editor: ${preview.rel}`} onClick={() => window.quorum.openNote(preview.abs)}><IconFolder width={17} height={17} /></button>
                <MemoryBell rel={preview.rel} open={notifsOpen} onToggle={() => setNotifsOpen((o) => !o)} />
              </NoteMeta>
              {notifsOpen && <MemoryNotifications key={preview.rel} rel={preview.rel} abs={preview.abs} />}
              <LinkPreview root={memRoot} from={preview.rel} />
              {/* After shows what the updates removed struck through and what they added highlighted; Before and an opened
                  version show their saved text, dimmed */}
              <div ref={memRoot} tabIndex={-1} hidden={notifsOpen} onClickCapture={clickIssue} className={`mu-text ${version || (diff && mode === 'before') ? 'mu-old' : ''} ${locked ? 'locked' : ''}`}>
                {reading ? readView : (
                  <VaultEditor key={preview.rel} rel={preview.rel} onWiki={openLink} onSaved={(body) => { const rel = preview.rel; setPreview((p) => (p && p.rel === rel ? { ...p, body } : p)); }}>{readView}</VaultEditor>
                )}
              </div>
            </article>
            {fixShown && issueOpen ? (
              // the fix in progress, then its result; Next goes on to the next item still waiting
              <IssueDrawer issue={fixShown.issue} at={fixShown.at} total={fixShown.total} locked busy run={fixShown.run ?? undefined} fixing
                onOpen={(rel) => openNote(rel)} onDecide={() => {}} onClose={() => { setFixShown(null); setIssueOpen(false); }}
                onNext={issueReview?.length ? () => { setFixShown(null); const at = Math.min(Math.max(cursor, 0), issueReview.length - 1); jump(at, issueReview[at].line); } : undefined} />
            ) : issueReview && issueOpen && issueReview[cursor] && (
              <IssueDrawer issue={issueReview[cursor].issue} at={cursor} total={issueReview.length} locked={locked} busy={deciding}
                onOpen={(rel) => openNote(rel)} onDecide={decideIssue} onClose={() => setIssueOpen(false)} />
            )}
            <NotePanel rel={preview.rel} body={preview.body} views={preview.views ?? null} previous={prev} onOpen={(rel) => { viaLink.current = true; openNote(rel); }} onResolve={openLink}>
              <VersionList rel={preview.rel} stamp={stamp} viewing={version?.v.id ?? null} onView={viewVersion} />
            </NotePanel>
          </div>
          </>
        ) : graph ? (
          <>
            <div className={`kb-stage ${health ? 'taken-over' : ''}`}>
              {view && <Graph data={graph} view={view} query={query} focus={focus} timelapse={lapse} onOpen={openGraphNode} onTimelapseEnd={endLapse} onRenameCluster={renameCluster} live={liveFiles} />}
              {healthShown && (
                <div className={`kb-takeover ${health ? 'in' : 'out'}`}>
                  <LinkHealth focus={healthShown.focus} isLive={(rel) => !!live.files[rel]} onReview={reviewIssue} onClose={() => setHealth(null)} onChanged={() => { load(); countIssues(true); }} />
                </div>
              )}
            </div>
            {panel && view && <GraphPanel view={view} groups={graph.groups} onChange={tweak} onReset={resetView} onClose={() => setPanel(false)} />}
          </>
        ) : <div className="end-loading"><span className="spinner big" /><p>Building graph…</p></div>}
      </section>
      {marking && <ConfidentialMark rel={marking.rel} dir={marking.dir} onClose={() => setMarking(null)} onDone={(msg) => { flash(msg); window.quorum.confidentialMarks().then(setLocks).catch(() => {}); }} />}
      {confirmDecline && (
        <ConfirmModal title="Decline and undo the other changes too?" action="Decline"
          body={confirmDecline.created
            ? 'Quorum made this note, and it was changed after that. Declining moves the note to the Trash with those changes in it.'
            : 'This note was also changed after the update. Declining puts back the text from before the update, so those changes leave the note too. The current text is kept under Versions.'}
          onDone={(ok) => { const d = confirmDecline; setConfirmDecline(null); if (ok) reject(d.rel, d.ids, d.created, true); }} />
      )}
      {confirmStop && (
        <ConfirmModal title={`Stop ${confirmStop.label}?`} action="Stop and delete updates"
          body="The updates from this run will be deleted and cannot be recovered. The notes it changed go back to how they were before the run."
          onDone={(ok) => { const run = confirmStop; setConfirmStop(null); if (ok) stopRun(run); }} />
      )}
      {palette && <Palette mode={palette} notes={noteRels} commands={commands} onOpen={openNote} onCreate={quickCreate} onClose={() => { setPalette(null); setScope({}); }}
        scope={palette === 'search' ? scope.search : undefined} folders={folderRels(tree).filter((f) => f !== scope.moving && !f.startsWith(`${scope.moving}/`))} onMove={moveTo} />}
    </div>
  );
}

const SLIDERS: Record<string, { key: keyof GraphView; label: string; min: number; max: number; step: number }[]> = {
  Display: [
    { key: 'textFadeMultiplier', label: 'Text fade threshold', min: -3, max: 3, step: 0.1 },
    { key: 'nodeSizeMultiplier', label: 'Node size', min: 0.1, max: 5, step: 0.05 },
    { key: 'lineSizeMultiplier', label: 'Link thickness', min: 0.1, max: 5, step: 0.05 },
  ],
  Forces: [
    { key: 'centerStrength', label: 'Center force', min: 0, max: 1, step: 0.01 },
    { key: 'repelStrength', label: 'Repel force', min: 0, max: 20, step: 0.01 },
    { key: 'linkStrength', label: 'Link force', min: 0, max: 1, step: 0.01 },
    { key: 'linkDistance', label: 'Link distance', min: 30, max: 500, step: 1 },
  ],
};

const ZOOM_SPEEDS: { id: ZoomSpeed; label: string }[] = [{ id: 'slow', label: 'Slow' }, { id: 'normal', label: 'Normal' }, { id: 'fast', label: 'Fast' }];

// Obsidian's graph settings, same four sections; changes apply live
function GraphPanel({ view, groups, onChange, onReset, onClose }: {
  view: GraphView; groups: GraphData['groups']; onChange: (p: Partial<GraphView>) => void; onReset: () => void; onClose: () => void;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set(['Forces']));
  const toggle = (name: string) => setOpen((o) => { const n = new Set(o); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const section = (name: string, body: ReactNode, actions?: ReactNode) => (
    <section className="gp-section">
      <div className="gp-head">
        <button className="gp-toggle" aria-expanded={open.has(name)} onClick={() => toggle(name)}>
          <IconChevron className={open.has(name) ? '' : 'closed'} />{name}
        </button>
        {actions}
      </div>
      {open.has(name) && <div className="gp-body">{body}</div>}
    </section>
  );
  const sliders = (name: string) => SLIDERS[name].map((sl) => {
    const val = view[sl.key] as number;
    const pct = ((val - sl.min) / (sl.max - sl.min)) * 100;
    return (
      <label key={sl.key} className="gp-slider">
        <span>{sl.label}</span>
        <div className="gp-range">
          <em>{sl.step >= 1 ? Math.round(val) : val.toFixed(2)}</em>
          <input type="range" min={sl.min} max={sl.max} step={sl.step} value={val} style={{ '--pct': `${pct}%` } as CSSProperties}
            onChange={(e) => onChange({ [sl.key]: Number(e.target.value) })} />
        </div>
      </label>
    );
  });
  return (
    <div className="graph-panel" role="dialog" aria-label="Graph settings">
      {section('Filters', (
        <>
        <label className="gp-check">
          <span>Orphans</span>
          <span className="switch"><input type="checkbox" checked={view.showOrphans} onChange={(e) => onChange({ showOrphans: e.target.checked })} /><span className="track"><span className="thumb" /></span></span>
        </label>
        <label className="gp-check">
          <span>Missing notes</span>
          <span className="switch"><input type="checkbox" checked={view.showUnresolved} onChange={(e) => onChange({ showUnresolved: e.target.checked })} /><span className="track"><span className="thumb" /></span></span>
        </label>
        </>
      ), (
        <div className="gp-actions">
          <button className="icon-btn" aria-label="Restore defaults" data-tip="Restore defaults" onClick={onReset}><IconReset width={16} height={16} /></button>
          <button className="icon-btn" aria-label="Close" data-tip="Close" onClick={onClose}><IconClose width={16} height={16} /></button>
        </div>
      ))}
      {section('Groups', groups.length ? (
        <ul className="gp-groups">
          {groups.map((g) => <li key={g.query}><span className="gp-swatch" style={{ background: g.color }} /><code>{g.query}</code></li>)}
        </ul>
      ) : <p className="gp-note">No color groups yet.</p>)}
      {section('Display', (
        <>
          <div className="gp-slider gp-zoom">
            <span>Zoom speed</span>
            <Segmented kind="radio" label="Zoom speed" options={ZOOM_SPEEDS} value={view.zoomSpeed ?? 'normal'} onChange={(zoomSpeed) => onChange({ zoomSpeed })} />
          </div>
          {sliders('Display')}
        </>
      ))}
      {section('Forces', sliders('Forces'))}
    </div>
  );
}

type TreeOps = {
  open: Set<string> | null; selected: string; creating: Creating; renaming: string | null; dropTarget: string | null; dots: MemoryDots; marks: { files: Record<string, number>; folders: Record<string, number> }; liveFiles: Set<string>; liveFolders: Set<string>; locks: { folders: Record<string, string>; notes: Record<string, string> };
  // the latest ops, for the rows' handlers: a row that did not change keeps its last render
  self: RefObject<TreeOps | null>;
  onToggle: (p: string) => void; onOpen: (p: string) => void; onCreate: (name: string) => void;
  onRename: (it: TreeItem, name: string) => void; onMenu: (it: TreeItem, at?: { x: number; y: number }) => void;
  onDragStart: (p: string) => void; onDragOver: (p: string | null) => void; onDrop: (folder: string) => void;
};

function TreeLevel({ items, depth, ops }: { items: TreeItem[]; depth: number; ops: TreeOps }) {
  return (
    <>
      {items.map((it) => {
        const isOpen = ops.open === null || ops.open.has(it.path);
        // drops onto a note land in that note's folder
        const target = it.dir ? it.path : it.path.split('/').slice(0, -1).join('/');
        return (
          <div key={it.path}>
            {ops.renaming === it.path ? (
              <RenameRow item={it} depth={depth} onDone={(name) => ops.onRename(it, name)} />
            ) : (
              <TreeRow it={it} depth={depth} isOpen={isOpen} sel={ops.selected === it.path} drop={it.dir && ops.dropTarget === it.path}
                busy={it.dir ? ops.liveFolders.has(it.path) : ops.liveFiles.has(it.path)}
                dot={it.dir ? ops.dots.folders[it.path] : ops.dots.files[it.path]}
                issues={(it.dir ? ops.marks.folders[it.path] : ops.marks.files[it.path]) ?? 0}
                lock={it.dir ? ops.locks.folders[it.path] : ops.locks.notes[it.path]} target={target} ops={ops.self} />
            )}
            {it.dir && isOpen && (
              <>
                {ops.creating && ops.creating.parent === it.path && <NewItemRow kind={ops.creating.kind} depth={depth + 1} onDone={ops.onCreate} />}
                <TreeLevel items={it.children ?? []} depth={depth + 1} ops={ops} />
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

type RowProps = { it: TreeItem; depth: number; isOpen: boolean; sel: boolean; drop: boolean; busy: boolean; dot: MemoryDots['files'][string] | undefined; issues: number; lock: string | undefined; target: string; ops: RefObject<TreeOps | null> };
// a row renders again only when what it shows changed; a fresh tree from main has new objects with the same values.
// Rows compare only path, name and dir of it, so the handlers must not read any other field of it
const sameRow = (a: RowProps, b: RowProps) => a.it.path === b.it.path && a.it.name === b.it.name && a.it.dir === b.it.dir && a.depth === b.depth && a.isOpen === b.isOpen && a.sel === b.sel
  && a.drop === b.drop && a.busy === b.busy && a.dot === b.dot && a.issues === b.issues && a.lock === b.lock && a.target === b.target;
const TreeRow = memo(function TreeRow({ it, depth, isOpen, sel, drop, busy, dot, issues, lock, target, ops }: RowProps) {
  const act = () => ops.current!;
  const issueTip = `${issues} Memory health ${issues === 1 ? 'issue' : 'issues'}${it.dir ? ' in this folder' : ''}`;
  return (
    <div className={`kb-row ${dot || issues ? 'has-dot' : ''}${issues && it.dir ? ' has-count' : ''}`}>
    <button role="treeitem" aria-expanded={it.dir ? isOpen : undefined} draggable
      className={`kb-item ${sel ? 'sel' : ''} ${it.dir ? 'dir' : ''} ${drop ? 'drop' : ''} ${busy ? 'live' : ''}`}
      aria-busy={busy || undefined}
      style={{ paddingLeft: 10 + depth * 16 }}
      onClick={() => (it.dir ? act().onToggle(it.path) : act().onOpen(it.path))}
      onContextMenu={(e) => { e.preventDefault(); act().onMenu(it); }}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; act().onDragStart(it.path); }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); act().onDragOver(target); }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); act().onDrop(target); }}>
      {it.dir ? <FolderIcon rel={it.path} open={isOpen} /> : <span className="kb-spacer" />}
      <span>{it.name}</span>
      {lock ? <IconLock className="kb-lock" width={12} height={12} role="img" aria-label={`Confidential: ${lock}`} data-tip={`Confidential: ${lock}`} /> : null}
      {it.dir && <FolderApp rel={it.path} />}
    </button>
    <button className="kb-more" aria-label={`More options for ${it.name}`} data-tip="More options"
      onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); act().onMenu(it, { x: r.left, y: r.bottom + 4 }); }}>
      <IconMore width={16} height={16} />
    </button>
    {/* the issue mark sits at the far right of the row: a count on a folder, a red dot on a note */}
    {issues > 0 && (it.dir
      ? <span className="kb-issues" role="img" aria-label={issueTip} data-tip={issueTip}>{issues}</span>
      : <span className="kb-dot red" role="img" aria-label={issueTip} data-tip={issueTip} />)}
    {dot && !issues && <span className={`kb-dot ${dot}`} role="img" aria-label={dot === 'green' ? 'Updates to review' : 'Updated since you last opened it'} data-tip={dot === 'green' ? 'Updates to review' : 'Updated since you last opened it'} />}
    </div>
  );
}, sameRow);

const sameCounts = (a: Record<string, number>, b: Record<string, number>) => { const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]); };

function RenameRow({ item, depth, onDone }: { item: TreeItem; depth: number; onDone: (name: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (name: string) => { if (!done.current) { done.current = true; onDone(name); } };
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <div className="kb-item new" style={{ paddingLeft: 10 + depth * 16 }}>
      {item.dir ? <IconFolder className="kb-folder" width={16} height={16} /> : <span className="kb-spacer" />}
      <input ref={ref} defaultValue={item.name} aria-label={`Rename ${item.name}`}
        onKeyDown={(e) => { if (e.key === 'Enter') finish(e.currentTarget.value); if (e.key === 'Escape') finish(''); }}
        onBlur={(e) => finish(e.target.value)} />
    </div>
  );
}

function NewItemRow({ kind, depth, onDone }: { kind: 'note' | 'folder'; depth: number; onDone: (name: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="kb-item new" style={{ paddingLeft: 10 + depth * 16 }}>
      {kind === 'folder' ? <IconNewFolder width={15} height={15} /> : <IconNewNote width={15} height={15} />}
      <input ref={ref} placeholder={kind === 'note' ? 'Untitled' : 'New folder'}
        onKeyDown={(e) => { if (e.key === 'Enter') onDone((e.target as HTMLInputElement).value || (kind === 'note' ? 'Untitled' : 'New folder')); if (e.key === 'Escape') onDone(''); }}
        onBlur={(e) => onDone(e.target.value)} />
    </div>
  );
}

function noteFiles(items: TreeItem[], out: string[] = []): string[] {
  for (const it of items) { if (it.dir) noteFiles(it.children ?? [], out); else out.push(it.path); }
  return out;
}
function folderRels(items: TreeItem[]): string[] {
  return items.flatMap((it) => (it.dir ? [it.path, ...folderRels(it.children ?? [])] : []));
}

function findItem(items: TreeItem[], p: string): TreeItem | undefined {
  for (const it of items) {
    if (it.path === p) return it;
    if (it.children) { const f = findItem(it.children, p); if (f) return f; }
  }
}

// folders stay A to Z on top like Obsidian; the chosen order applies to notes inside each folder
function sortTree(items: TreeItem[], sort: TreeSort): TreeItem[] {
  const byName = (a: TreeItem, b: TreeItem) => a.name.localeCompare(b.name, undefined, { numeric: true });
  const [key, dir] = sort.split('-') as ['name' | 'mtime' | 'ctime', 'asc' | 'desc'];
  const notes = (a: TreeItem, b: TreeItem) => {
    const d = key === 'name' ? byName(a, b) : (a[key] ?? 0) - (b[key] ?? 0) || byName(a, b);
    return dir === 'asc' ? d : -d;
  };
  const dirs = items.filter((i) => i.dir).map((i) => ({ ...i, children: sortTree(i.children ?? [], sort) }));
  dirs.sort((a, b) => (key === 'name' && dir === 'desc' ? -byName(a, b) : byName(a, b)));
  return [...dirs, ...items.filter((i) => !i.dir).sort(notes)];
}

function ancestors(rel: string) {
  const parts = rel.split('/');
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'));
}

function filterTree(items: TreeItem[], q: string): TreeItem[] {
  const out: TreeItem[] = [];
  for (const it of items) {
    if (it.dir) {
      const kids = filterTree(it.children ?? [], q);
      if (kids.length || it.name.toLowerCase().includes(q)) out.push({ ...it, children: kids });
    } else if (it.name.toLowerCase().includes(q)) out.push(it);
  }
  return out;
}
