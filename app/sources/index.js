// Meeting sources wired to the app: the Sources page's IPC, Keychain-backed tokens, one MCP client per connected
// source, background import jobs with progress, and a timer that keeps connected sources in sync while Quorum runs.
// Edition-agnostic: a Local user connects Granola on their own account exactly like a Cloud user.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BY_ID, SOURCES, publicManifest } from './catalog.js';
import { setFrontmatterKey } from '../frontmatter.js';
import { adapterFor } from './adapters.js';
import { createJobs } from './jobs.js';
import { countTranscripts, syncTranscripts, vaultRemote } from './transcripts.js';
import { createMcp } from './mcp.js';
import { connect as oauthConnect, discover, refresh as oauthRefresh } from './oauth.js';
import { createTokenStore } from './tokens.js';
import { detectRunners, runnersWithSource } from './runners.js';
import { SCHEDULES, dueFor, runImport } from './agent-import.js';
import { granolaSearch } from './granola-search.js';
import { idsOf, meetingIndex, sameMeeting } from '../cli/sameMeeting.mjs';
import { NO_ACCOUNT } from './granola.js';

const SYNC_EVERY = 30 * 60 * 1000;
const FILED_FOR = 10 * 60 * 1000;
// the raw Granola refusal, or the plain wording adapters put on it: this sign-in has no account at the source
const UNKNOWN_ACCOUNT = new RegExp(`${NO_ACCOUNT.source}|No Granola account|no .* account for this sign-in`, 'i');

// ids already in the vault: every markdown note under the meetings folder that names a granola_id, source_id or zoom_note_id
// how long a meeting filed before its notes is fetched again
const PENDING_DAYS = 14;

export function scanExisting(root) {
  const ids = new Set();
  if (!root || !existsSync(root)) return ids;
  const walk = (dir, depth) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3 && !e.name.startsWith('.')) walk(p, depth + 1); continue; }
      if (!e.name.endsWith('.md')) continue;
      let head;
      try { head = readFileSync(p, 'utf8').slice(0, 2000); } catch { continue; }
      if (!head.startsWith('---')) continue;
      for (const id of idsOf(head)) ids.add(id);
    }
  };
  walk(root, 0);
  return ids;
}

export function createSources({ settings, saveSettings, toUI = () => {}, log = () => {}, meetingsDir, openExternal, openFresh = null, afterWrite = () => {}, onNoteWrite = () => {}, linkNote = (text) => text, keepKeys = (_prev, next) => next, store = createTokenStore(), version = '0', agentRuntime = null, detect = detectRunners, recentCalls = async () => [], now = () => Date.now(), importer = runImport, audit = () => {} }) {
  const conf = () => (settings.sources ??= {});
  const stateOf = (id) => (conf()[id] ??= { method: BY_ID[id]?.recommended ?? 'connect', connected: false, syncNotes: true, syncTranscripts: false, lastSyncAt: null, imported: 0 });
  // 0.4.9 kept a Zoom import on a schedule without marking it connected; such a source now reads as connected, since that
  // schedule is its connection
  for (const src of SOURCES) { const s = conf()[src.id]; if (s && !src.methods.includes('connect') && !s.connected && SCHEDULES.includes(s.agentSchedule) && s.agentSchedule !== 'off') { s.connected = true; s.method = 'agent'; saveSettings(); } }
  const jobs = createJobs({ emit: (job) => toUI('source-job', job) });
  const clients = {};
  const metaCache = {};

  // the bearer for a source: the saved token, refreshed when it is within a minute of expiring
  const tokenFor = async (id, force = false) => {
    const t = await store.tokens.get(id);
    if (!t) return null;
    const stale = force || (t.expiresAt && t.expiresAt - Date.now() < 60000);
    if (!stale || !t.refreshToken) return t.accessToken;
    const src = BY_ID[id];
    metaCache[src.url] ??= await discover(src.url);
    const client = await store.clients.get(metaCache[src.url].issuer);
    if (!client) return t.accessToken;
    try {
      const fresh = await oauthRefresh(metaCache[src.url], client, t.refreshToken);
      await store.tokens.set(id, fresh);
      return fresh.accessToken;
    } catch (err) { log('sources refresh', id, err.message); return t.accessToken; }
  };
  const mcpFor = (id) => {
    const src = BY_ID[id];
    clients[id] ??= createMcp({ url: src.url, token: () => tokenFor(id), onUnauthorized: () => tokenFor(id, true), clientInfo: { name: 'Quorum', version } });
    return clients[id];
  };

  // an identity the source does not know is dropped, the same from a sync or a search
  const forgetIfUnknown = async (id, err) => {
    if (!UNKNOWN_ACCOUNT.test(err?.message ?? '')) return false;
    await store.tokens.set(id, null); stateOf(id).connected = false; saveSettings(); delete clients[id];
    return true;
  };
  // meeting ids the vault holds, for granola_search; a sync and every write keep it current, and it is rebuilt after
  // ten minutes for notes that arrived another way
  let filed = null, filedAt = 0;
  const filedIds = () => { if (!filed || Date.now() - filedAt > FILED_FOR) { filed = scanExisting(meetingsDir()); filedAt = Date.now(); } return filed; };

  const folderFor = (id) => { const root = meetingsDir(); return root ? path.join(root, BY_ID[id].folder) : null; };

  // the runners on this Mac that already have a source's MCP server. Detection shells out, so it runs in the background
  // into a cache (at start, then once a minute while something asks); list() only ever reads the cache
  let runnersAt = 0, runnersCache = [], detecting = null;
  const refreshRunners = () => { if (detecting) return detecting; detecting = Promise.resolve().then(() => detect()).then((r) => { runnersCache = r ?? []; }, () => { runnersCache = []; }).finally(() => { runnersAt = Date.now(); detecting = null; }); return detecting; };
  const runners = () => { if (Date.now() - runnersAt > 60000) refreshRunners(); return runnersCache; };
  if (agentRuntime) refreshRunners();
  const agentInfo = (src) => {
    if (!agentRuntime) return null;
    const s = stateOf(src.id);
    const found = runnersWithSource(src, runners()).map((r) => ({
      id: r.id, name: r.name, server: r.server, installed: r.installed, project: r.project ?? null,
      // Claude Code and Codex get the quorum server for the run; Antigravity has to carry it in its own config
      writable: r.installed && (r.id !== 'antigravity' || r.hasQuorum),
      note: !r.installed ? `${r.name} has ${src.name} configured but is not on PATH` : r.id === 'antigravity' && !r.hasQuorum ? 'Add the quorum MCP server to Antigravity first' : null,
    }));
    return { runners: found, schedule: SCHEDULES.includes(s.agentSchedule) ? s.agentSchedule : 'off', runner: s.agentRunner ?? found.find((r) => r.writable)?.id ?? null, lastRunAt: s.agentLastRunAt ?? null, lastResult: s.agentLastResult ?? null, since: s.agentSince ?? null, afterCalls: !!src.calls };
  };
  // opts: { since, calls } from the call watcher; otherwise the listing starts where the last run caught up, or on a
  // first run at the date the person picked (agentSince), so the gap from switching tools gets filled
  const runAgentImport = (id, runnerId, opts = {}) => {
    const src = BY_ID[id];
    const info = agentInfo(src);
    const r = info?.runners.find((x) => x.id === (runnerId ?? info.runner));
    if (!r) return Promise.resolve({ error: 'No agent on this Mac has this source connected.' });
    if (!r.writable) return Promise.resolve({ error: r.note ?? `${r.name} cannot write notes back yet.` });
    const dir = folderFor(id);
    if (!dir) return Promise.resolve({ error: 'Pick a meeting notes folder in Settings › Memory first.' });
    return jobs.run(id, `Importing through ${r.name}`, async (progress, signal) => {
      const s = stateOf(id);
      progress({ message: `Reading ${src.name}, and importing your existing notes.`, total: null });
      // a project-scoped server is reachable only from its project folder; the listing narrows to new meetings only once a run has caught up
      // a cancelled run counts as a run, so the schedule waits its full gap before trying again
      let result;
      try { result = await importer({ runnerId: r.id, server: r.server, source: src, since: opts.since ?? (s.agentCaughtUp ? s.agentLastRunAt ?? null : s.agentSince ?? null), calls: opts.calls ?? [], quorum: agentRuntime, dir, cwd: r.project ?? null, transcripts: !!s.syncTranscripts, signal }); }
      catch (e) { if (signal.aborted) { s.agentLastRunAt = new Date().toISOString(); s.agentLastResult = 'Cancelled'; saveSettings(); } throw e; }
      s.agentRunner = r.id; s.agentLastRunAt = new Date().toISOString(); s.agentCaughtUp = !!result.caughtUp;
      s.agentLastResult = `${result.imported} imported, ${result.skipped} skipped`;
      saveSettings();
      log('sources', id, `agent import through ${r.id}: ${s.agentLastResult}`);
      if (result.imported) toUI('log', `${src.name}: ${result.imported} ${result.imported === 1 ? 'meeting' : 'meetings'} added to your notes through ${r.name}.`);
      return { listed: result.listed, imported: result.imported, skipped: result.skipped, failed: [] };
    });
  };
  const countNotes = (dir) => { try { return readdirSync(dir).filter((f) => f.endsWith('.md')).length; } catch { return 0; } };

  // the note carries the account it came from (source_account), so a team workspace can ask once per account whether
  // its meetings are shared. A re-import of a note already on disk keeps what keepKeys keeps of it (main.js: the
  // share choice, the confidential mark and the guardrail keys)
  // the files of the meetings a sync fetches again because they were filed before their notes, by meeting id
  const pendingFiles = new Map();
  const writeNote = (dir, id) => async (name, text, m) => {
    mkdirSync(dir, { recursive: true });
    let file = pendingFiles.get(m.id) ?? path.join(dir, name);
    // a second meeting with the same title on the same day keeps the first file and gets the id in its own name
    let prev = existsSync(file) ? readFileSync(file, 'utf8') : null;
    if (prev !== null && !prev.includes(m.id)) { file = path.join(dir, name.replace(/\.md$/, `-${m.id.slice(0, 8)}.md`)); prev = existsSync(file) ? readFileSync(file, 'utf8') : null; }
    const acct = stateOf(id).account;
    const signed = acct && !/[\r\n]/.test(acct) ? setFrontmatterKey(text, 'source_account', JSON.stringify(String(acct))) : text;
    // Quorum's own frontmatter lines only (main.js: the link back to the meeting's prep note); the body is the source's
    const own = linkNote(signed, m);
    const next = keepKeys(prev, own);
    // a note fetched again while its notetaker still has no notes comes back the same: nothing to write or record
    if (next === prev) { filed?.add(m.id); return null; }
    writeFileSync(file, next);
    // the text before and after, for the note's versions and the Memory tab's live view (main.js)
    onNoteWrite(file, prev, next);
    filed?.add(m.id);
    afterWrite(file);
    return file;
  };

  const runSync = (id, label = 'Importing') => jobs.run(id, label, async (progress) => {
    const src = BY_ID[id];
    const dropIfUnknown = async (err) => { await forgetIfUnknown(id, err); throw err; };
    const dir = folderFor(id);
    if (!dir) throw new Error('Pick a meeting notes folder in Settings › Memory first.');
    const s = stateOf(id);
    const scanned = scanExisting(meetingsDir());
    filed = scanned; filedAt = Date.now();
    const existing = new Set(scanned);
    progress({ message: 'Checking Granola', total: null });
    const adapter = adapterFor(src);
    // one calendar event, one note: a meeting another source (Zoom, Quorum's own capture) already filed is left out
    const index = meetingIndex(meetingsDir());
    // a meeting this source filed before its notes existed is fetched again for two weeks, and its note filled in where
    // it is, under a new title too (cli/meetingBody.mjs); after that the notetaker is taken to have none
    pendingFiles.clear();
    for (const n of index) {
      if (!n.pending || n.source !== id || Date.now() - n.date > PENDING_DAYS * 86400000) continue;
      for (const i of n.ids) { existing.delete(i); pendingFiles.set(i, n.file); }
    }
    const elsewhere = (m) => !!sameMeeting(index, { date: m.meetingAt, title: m.title, source: id, id: m.id, recorder: m.participants?.find((p) => p.recorder)?.name ?? null });
    const result = await adapter.sync({ mcp: mcpFor(id), existing, since: s.since ?? undefined, write: writeNote(dir, id), progress, elsewhere }).catch(dropIfUnknown);
    // extras run after the notes, so a failing transcript never costs a note
    if (s.syncTranscripts && adapter.transcript) {
      const t = await syncTranscripts({ adapter, mcp: mcpFor(id), dir, source: id, progress, afterWrite });
      result.transcripts = t;
      result.failed.push(...t.failed);
      log('sources', id, `transcripts: checked ${t.checked}, saved ${t.saved}, failed ${t.failed.length}`);
    }
    s.lastSyncAt = new Date().toISOString();
    s.imported = (s.imported ?? 0) + result.imported;
    saveSettings();
    log('sources', id, `listed ${result.listed}, imported ${result.imported}, skipped ${result.skipped}, failed ${result.failed.length}`);
    if (result.failed.length) progress({ failed: result.failed });
    if (result.imported) toUI('log', `${src.name}: ${result.imported} ${result.imported === 1 ? 'meeting' : 'meetings'} added to your notes.`);
    return result;
  });

  const list = () => { const remote = vaultRemote(meetingsDir()); return SOURCES.map((src) => {
    const s = stateOf(src.id);
    const dir = folderFor(src.id);
    return { ...publicManifest(src), vaultRemote: remote, method: s.method, connected: !!s.connected, syncNotes: s.syncNotes !== false, syncTranscripts: !!s.syncTranscripts, transcripts: dir ? countTranscripts(dir) : 0, freshNext: !!s.freshNext, account: s.account ?? null, lastSyncAt: s.lastSyncAt, imported: s.imported ?? 0, folderPath: dir, notes: dir ? countNotes(dir) : 0, job: jobs.snapshot(src.id), agent: agentInfo(src) };
  }); };

  const fail = (err, fallback) => { log('sources', err?.message ?? err); return { error: err?.message && !/[{};]|ECONN|ENOTFOUND|fetch failed/i.test(err.message) ? err.message : fallback }; };

  const handlers = {
    'sources-list': () => list(),
    // stops the source's running import; notes it already wrote stay
    'source-cancel': (id) => ({ ok: jobs.cancel(id) }),
    // Settings tab: sync on or off; off keeps the connection and the folder but imports nothing until it is on again
    'source-set-option': (id, patch = {}) => { if (!BY_ID[id]) return { error: 'Unknown source.' }; const s = stateOf(id); if (SCHEDULES.includes(patch.agentSchedule)) s.agentSchedule = patch.agentSchedule; if (typeof patch.agentRunner === 'string') s.agentRunner = patch.agentRunner; if (typeof patch.syncNotes === 'boolean') s.syncNotes = patch.syncNotes; if (typeof patch.syncTranscripts === 'boolean') s.syncTranscripts = patch.syncTranscripts; if (patch.agentSince === null || (typeof patch.agentSince === 'string' && !Number.isNaN(Date.parse(patch.agentSince)))) s.agentSince = patch.agentSince; saveSettings(); return { ok: true }; },
    'source-set-method': (id, method) => { const src = BY_ID[id]; if (!src || !src.methods.includes(method)) return { error: 'Unknown method.' }; stateOf(id).method = method; saveSettings(); return { ok: true }; },
    // the browser flow; when it lands the first import starts on its own and the card shows progress
    // fresh: the default browser's session would be reused (that is how a wrong account gets connected twice), so the
    // sign-in opens in a window Quorum owns with a throwaway session (main.js openFresh); the link also goes to the UI
    'source-connect': async (id, opts = {}) => {
      const src = BY_ID[id];
      if (!src || src.kind !== 'mcp') return { error: 'Unknown source.' };
      // a source with no direct connection (Zoom): Connect turns on the import through the person's agent, after each call
      // where the source names its calls, and starts a first run that reaches back to the "since" date
      if (!src.methods.includes('connect')) {
        if (!runners().length) await refreshRunners();
        const info = agentInfo(src);
        // the agent the person picked earlier stays, while it can still write; otherwise the first one that can
        const r = info?.runners.find((x) => x.writable && x.id === stateOf(id).agentRunner) ?? info?.runners.find((x) => x.writable);
        if (!r) return { error: info?.runners[0]?.note ?? `No agent on this Mac has ${src.name} connected. Add the ${src.name} connector in Claude Code or on claude.ai, then connect again.` };
        if (!folderFor(id)) return { error: 'Pick a meeting notes folder in Settings › Memory first.' };
        const st = stateOf(id);
        st.connected = true; st.method = 'agent'; st.agentRunner = r.id;
        audit('ui', 'connector-connect', id);
        if (!SCHEDULES.includes(st.agentSchedule) || st.agentSchedule === 'off') st.agentSchedule = src.calls ? 'after-calls' : 'daily';
        saveSettings();
        if (!jobs.running(id)) Promise.resolve(runAgentImport(id, r.id)).catch(() => {});
        return { ok: true };
      }
      const s = stateOf(id);
      const open = (opts.fresh || s.freshNext) && openFresh
        ? async (url) => { log('sources', id, 'sign-in in a fresh window'); toUI('source-auth-link', { id, url, opened: 'window' }); await openFresh(url, src.name); }
        : async (url) => { log('sources', id, 'sign-in in the default browser'); await openExternal(url); };
      try {
        // the sign-in has to be an account the service knows, or nothing is kept; the browser tab learns the outcome too
        const verify = adapterFor(src).verify ? (tokens) => adapterFor(src).verify(createMcp({ url: src.url, token: async () => tokens.accessToken, clientInfo: { name: 'Quorum', version } })) : null;
        const { meta, tokens } = await oauthConnect({ resourceUrl: src.url, open, clients: store.clients, verify, name: src.name, connector: src.id });
        metaCache[src.url] = meta;
        await store.tokens.set(id, tokens);
        s.connected = true; s.method = 'connect'; s.connectedAt = new Date().toISOString(); s.freshNext = false; s.account = tokens.email ?? null; saveSettings();
        audit('ui', 'connector-connect', id);
        delete clients[id];
        runSync(id, 'Importing').catch(() => {});
        return { ok: true };
      } catch (err) { if (err.code === 'wrong-account') { s.freshNext = true; saveSettings(); log('sources', id, 'sign-in refused:', err.message); return { error: err.message, wrongAccount: true }; } return fail(err, `Quorum could not connect to ${src.name}. Check your connection and try again.`); }
    },
    'source-disconnect': async (id) => {
      if (!BY_ID[id]) return { error: 'Unknown source.' };
      await store.tokens.set(id, null);
      delete clients[id];
      const s = stateOf(id); s.connected = false; if (!BY_ID[id].methods.includes('connect')) s.agentSchedule = 'off'; saveSettings();
      audit('ui', 'connector-disconnect', id, { outcome: 'ok' });
      return { ok: true };
    },
    'source-sync': async (id) => {
      if (!BY_ID[id]) return { error: 'Unknown source.' };
      if (!stateOf(id).connected) return { error: 'Connect first.' };
      // a source with no direct connection syncs by running its agent import now
      if (!BY_ID[id].methods.includes('connect')) { if (jobs.running(id)) return { error: 'An import is already running.' }; const r = runAgentImport(id, stateOf(id).agentRunner); const first = await Promise.race([r, new Promise((res) => setTimeout(() => res(null), 50))]); if (first?.error) return first; r.catch?.(() => {}); return { ok: true }; }
      if (stateOf(id).syncNotes === false) return { error: 'Sync is off for this connector. Turn it on under Settings.' };
      runSync(id, 'Syncing').catch(() => {});
      return { ok: true };
    },
    'source-open-folder': (id) => folderFor(id),
    // the fallback: the person's own agent imports through the source's MCP server it already has
    'source-agent-import': async (id, runnerId = null) => { if (!BY_ID[id]) return { error: 'Unknown source.' }; if (jobs.running(id)) return { error: 'An import is already running.' }; const r = runAgentImport(id, runnerId); if (r && typeof r.then === 'function') { const first = await Promise.race([r, new Promise((res) => setTimeout(() => res(null), 50))]); if (first?.error) return first; r.catch(() => {}); } return { ok: true }; },
  };

  // connected sources sync on a timer; a run that fails is logged and tried again next time
  const tick = () => {
    for (const src of SOURCES) {
      const s = stateOf(src.id);
      // a source with no direct connection (Zoom) never syncs on its own; connected means its agent import is on
      const direct = src.methods.includes('connect');
      if (direct && s.connected && s.syncNotes !== false && !jobs.running(src.id)) runSync(src.id, 'Syncing').catch(() => {});
      // a scheduled agent import runs on the person's tokens, so only on the schedule they picked, only while Quorum is open
      else if (!(direct && s.connected) && dueFor(s.agentSchedule, s.agentLastRunAt) && !jobs.running(src.id)) Promise.resolve(runAgentImport(src.id, s.agentRunner)).catch(() => {});
    }
  };
  const timer = setInterval(tick, SYNC_EVERY); timer.unref?.();
  setTimeout(tick, 20000).unref?.();

  // after-calls: a call on the calendar for a source that names its calls (Zoom) is imported soon after it ends. The
  // source finishes its notes a few minutes after the call, so each call is tried at these minutes past its end, and
  // no more once a note within 15 minutes of its start is in the meetings folder. Nothing runs, and no tokens are
  // spent, while no call is waiting. recentCalls: [{ title, start, end, attendees, platform }] that ended lately
  const AFTER_CALL_MIN = [5, 20, 45, 90];
  const tried = new Map();
  const callKey = (c) => `${c.start}|${c.title ?? ''}`;
  const watchCalls = async () => {
    const t = now();
    for (const [k, v] of tried) if (t - v.end > 3 * 3600000) tried.delete(k);
    for (const src of SOURCES) {
      const s = stateOf(src.id);
      if (!src.calls || (src.methods.includes('connect') && s.connected) || s.agentSchedule !== 'after-calls' || jobs.running(src.id)) continue;
      const calls = (await recentCalls().catch(() => [])).filter((c) => c.platform === src.calls && !Number.isNaN(Date.parse(c.end)));
      if (!calls.length) continue;
      const filed = meetingIndex(meetingsDir());
      const due = calls.filter((c) => {
        const at = Date.parse(c.start);
        if (filed.some((n) => Math.abs(n.date - at) <= 15 * 60000)) return false;
        const n = tried.get(callKey(c))?.n ?? 0;
        return n < AFTER_CALL_MIN.length && t - Date.parse(c.end) >= AFTER_CALL_MIN[n] * 60000;
      });
      if (!due.length) continue;
      for (const c of due) tried.set(callKey(c), { n: (tried.get(callKey(c))?.n ?? 0) + 1, end: Date.parse(c.end) });
      const since = new Date(Math.min(...due.map((c) => Date.parse(c.start)))).toISOString();
      log('sources', src.id, `after ${due.length === 1 ? 'a call' : `${due.length} calls`}: importing through the agent`);
      await Promise.resolve(runAgentImport(src.id, s.agentRunner, { since, calls })).catch(() => {});
    }
  };
  const callTimer = setInterval(() => { watchCalls().catch(() => {}); }, 5 * 60000); callTimer.unref?.();

  // the quorum MCP server's granola_search, asked over the control socket; the token never leaves this process
  const searchGranola = async (input, { isExcluded }) => {
    if (!stateOf('granola').connected || !(await store.tokens.get('granola'))) throw new Error('Granola is not connected in Quorum. Connect it in Quorum under Connectors, or search with your own Granola MCP.');
    try { return await granolaSearch({ mcp: mcpFor('granola'), input, isExcluded, filed: filedIds() }); }
    catch (err) {
      log('sources granola_search', err.message);
      if (err.code === 'unauthorized') throw new Error('Granola no longer accepts Quorum\'s sign-in. Reconnect Granola in Quorum under Connectors.', { cause: err });
      if (await forgetIfUnknown('granola', err)) throw new Error('No Granola account for the sign-in connected in Quorum, so Quorum disconnected it. Connect Granola again with the account your Granola app uses.', { cause: err });
      throw err;
    }
  };

  return { handlers, list, runSync, jobs, searchGranola, stop: () => { clearInterval(timer); clearInterval(callTimer); }, watchCalls };
}

export function registerSources({ ipcMain, ...deps }) {
  const s = createSources(deps);
  for (const [name, fn] of Object.entries(s.handlers)) ipcMain.handle(name, (_e, ...a) => fn(...a));
  return s;
}
