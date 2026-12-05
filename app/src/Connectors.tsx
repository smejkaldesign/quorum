import { useEffect, useState, type ReactNode } from 'react';
import type { ConnectorId, ConnectorRole, ModelSourceStatus, Providers, Settings } from './quorum';
import { Modal, ModalActions, Row, useMenu } from './controls';
import { BY_ID, CATALOG, MODEL_ROLES, ROLES, ROLE_LABEL, canServe, modelName, needsBaseUrl, needsKey, rolesFor, type ConnectorManifest } from '../connectors/catalog';
import { MODELS } from './Composer';
import { IconChat, IconCheck, IconClose, IconCode, IconExternal, IconGrid, IconMic, IconMore, IconNotes, IconPerson, IconPlus, IconReset, IconTrash, ProviderMark, Wave } from './icons';
import { isCloud } from './edition';
import type { McpLink } from './AgentLinks';
import { INCLUDED_HOURS } from '../connectors/catalog';
import { SPEECH_ENGINES } from '../speech/provider';

// the provider's mark: the logos icons.tsx has, the first letter for the rest
export function Mark({ id }: { id: ConnectorId }) {
  if (id === 'anthropic' || id === 'claude-code') return <ProviderMark provider="anthropic" />;
  if (id === 'openai' || id === 'google') return <ProviderMark provider={id} />;
  if (id === 'codex') return <ProviderMark provider="openai" />;
  if (id === 'antigravity') return <ProviderMark provider="google" />;
  if (id === 'ollama') return <IconCode width={18} height={18} />;
  if (id === 'apple') return <IconMic width={18} height={18} />;
  return <span className="conn-mark">{BY_ID[id].name[0]}</span>;
}

export const RolePills = ({ roles }: { roles: ConnectorRole[] }) => <span className="conn-roles">{roles.map((r) => <em key={r} className="stub">{ROLE_LABEL[r]}</em>)}</span>;

const ROLE_ICON: Record<ConnectorRole, () => React.ReactElement> = {
  speech: () => <IconMic width={18} height={18} />,
  summary: () => <Wave live={false} />,
  notes: () => <IconNotes width={18} height={18} />,
  agent: () => <IconChat width={18} height={18} />,
  voice: () => <IconPerson width={18} height={18} />,
};
const ROLE_DESC: Record<ConnectorRole, string> = {
  speech: 'Turns call audio into the transcript',
  summary: 'Folds new turns into the running summary during a call',
  notes: 'Writes the saved note when a call ends',
  agent: 'Answers your questions in chat',
  voice: 'Reads notes and answers aloud',
};

// the add flow: the catalog in three groups, each provider once; Apple needs no adding and is always present
const GROUPS: { label: string; ids: ConnectorId[] }[] = [
  { label: 'Agents on this Mac', ids: ['claude-code', 'codex', 'antigravity'] },
  { label: 'Language models', ids: ['anthropic', 'openai', 'google', 'ollama', 'openai_compatible'] },
  { label: 'Speech to text', ids: ['assemblyai', 'deepgram'] },
  { label: 'Voice', ids: ['elevenlabs'] },
];
const ADD_LABEL: Partial<Record<ConnectorId, string>> = { 'claude-code': 'Claude Code sign-in', anthropic: 'Anthropic API key', google: 'Google Gemini', ollama: 'Ollama local model', openai_compatible: 'OpenAI-compatible endpoint' };
const ADD_NOTE: Partial<Record<ConnectorId, string>> = {
  'claude-code': 'Your own claude.ai sign-in on this Mac; the only provider that reads your memory',
  codex: 'Your own Codex sign-in on this Mac; summary and notes',
  antigravity: 'Your own Antigravity sign-in on this Mac; summary and notes',
  anthropic: 'A key from console.anthropic.com, kept in your Keychain',
  openai: 'A key from platform.openai.com; models, speech and voice',
  google: 'A key from aistudio.google.com; models and speech',
  ollama: 'A model running at localhost:11434, nothing leaves this Mac',
  openai_compatible: 'Any chat-completions server: a base URL, a model name and a key',
  assemblyai: 'Speech to text', deepgram: 'Speech to text', elevenlabs: 'Voice, and speech to text',
};

// connected: a key saved, Claude Code signed in, Ollama running, and Apple always, on this Mac
const claudeReady = (st: ModelSourceStatus | null) => !!st?.claude?.installed && !!st?.claude?.loggedIn;
const isRunner = (id: ConnectorId): id is 'codex' | 'antigravity' => id === 'codex' || id === 'antigravity';
// agents Quorum finds on this Mac by themselves; they list only once added (main.js AGENT_IDS)
const AGENTS: ConnectorId[] = ['claude-code', 'codex', 'antigravity', 'ollama'];
export const isConnected = (st: ModelSourceStatus, id: ConnectorId) => id === 'apple' ? true : id === 'claude-code' ? claudeReady(st) : id === 'ollama' ? st.ollama.reachable : isRunner(id) ? !!st.runners?.[id]?.installed : !!st.keys[id];
export const connectedIds = (st: ModelSourceStatus): ConnectorId[] => CATALOG.filter((p) => isConnected(st, p.id)).map((p) => p.id);
const effectiveOf = (st: ModelSourceStatus | null, role: ConnectorRole): ConnectorId | '' => st?.providers[role] ?? (role === 'speech' ? 'apple' : '');

// Settings › Connectors, personal edition (docs/open-source-strategy.md: bring your own key). One list of the connected
// providers; each key is proven with one read-only request, kept in the Keychain, and comes back only as "set". Below
// the list, which connected provider handles each step
// Settings > AI tools: top is the Quorum CLI row and the check under the list; mcp gives Claude Code and Codex their
// quorum MCP control; settings holds the rows that go in the Settings card after the step choices
export function PersonalConnectors({ top, below, mcp, settingsRows }: { top?: ReactNode; below?: ReactNode; mcp?: Partial<Record<ConnectorId, McpLink>>; settingsRows?: ReactNode }) {
  const [st, setSt] = useState<ModelSourceStatus | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [sheet, setSheet] = useState<{ kind: 'add'; id: ConnectorId | null } | { kind: 'default'; id: ConnectorId } | null>(null);
  const [note, setNote] = useState<{ id: ConnectorId; ok: boolean; text: string } | null>(null);
  const refresh = () => Promise.all([window.quorum.modelSourceStatus(), window.quorum.getSettings()]).then(([s, g]) => { setSt(s); setSettings(g); });
  useEffect(() => { refresh(); }, []);
  // Cloud, signed in to a workspace: speech can run on Quorum's engine; the seat's hours left this period ride along
  const [managed, setManaged] = useState<{ on: boolean; hoursLeft: number | null }>({ on: false, hoursLeft: null });
  useEffect(() => {
    if (!isCloud) return;
    let live = true;
    window.quorum.accountStatus().then(async (a) => {
      if (!live || !a.signedIn || !a.workspace) return;
      let hoursLeft: number | null = null;
      try { const u = await window.quorum.workspaceUsage(); const mine = u.usage?.seats.find((s) => s.userId === a.userId); hoursLeft = Math.max(0, Math.round((INCLUDED_HOURS - (mine?.managedHours ?? 0)) * 10) / 10); } catch {}
      if (live) setManaged({ on: true, hoursLeft });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  const engine = settings?.transcription?.engine === 'managed' ? 'managed' : 'local';
  // an agent found on this Mac lists once it is added (here, from Connectors or onboarding) or runs a step; providers
  // added with a key list as soon as they are connected
  const added = new Set(settings?.agentsAdded ?? []);
  const inUse = (id: ConnectorId) => ROLES.some((r) => effectiveOf(st, r.id) === id);
  const rows = st ? connectedIds(st).filter((id) => !AGENTS.includes(id) || added.has(id) || inUse(id)) : [];
  const addAgent = async (id: ConnectorId) => { if (AGENTS.includes(id) && !added.has(id)) await window.quorum.setSettings({ agentsAdded: [...added, id] }); };
  const dropAgent = async (id: ConnectorId) => { await window.quorum.setSettings({ agentsAdded: [...added].filter((x) => x !== id) }); refresh(); };
  // the zero state: nothing beyond Apple can run a model step
  const zero = !!st && !rows.some((id) => MODEL_ROLES.some((r) => canServe(id, r)));
  const effective = (role: ConnectorRole) => effectiveOf(st, role);
  const defaults = (id: ConnectorId) => ROLES.filter((r) => effective(r.id) === id).map((r) => r.id);
  const remove = async (id: ConnectorId) => { setNote(null); await window.quorum.connectorKeyRemove(id); refresh(); };
  const test = async (id: ConnectorId) => {
    setNote(null);
    if (id === 'claude-code') { const s = await window.quorum.modelSourceStatus(); setSt(s); setNote({ id, ok: claudeReady(s), text: claudeReady(s) ? `Claude Code is signed in as ${s.claude?.email}.` : 'Claude Code is not signed in.' }); return; }
    if (isRunner(id)) { const s = await window.quorum.modelSourceStatus(); setSt(s); const r = s.runners?.[id]; setNote({ id, ok: !!r?.installed, text: r?.installed ? `${BY_ID[id].name} is installed${r.version ? ` (${r.version})` : ''}. It runs on your own ${BY_ID[id].name} sign-in.` : `${BY_ID[id].name} is not installed on this Mac.` }); return; }
    const r = await window.quorum.connectorKeyTest(id);
    setNote({ id, ok: !r.error, text: r.error ?? `${BY_ID[id].name} answered.` });
  };
  const setRole = async (role: ConnectorRole, id: string) => {
    if (role === 'speech') {
      if (id === 'managed') { await window.quorum.setSettings({ transcription: { engine: 'managed' } }); refresh(); return; }
      await window.quorum.setSettings({ transcription: { engine: 'local' }, providers: { speech: (id || null) as ConnectorId } }); refresh(); return;
    }
    await window.quorum.setSettings({ providers: { [role]: (id || null) as ConnectorId } }); refresh();
  };
  // speech lists only engines with a streaming adapter (speech/provider.js); the others wait for theirs
  const options = (role: ConnectorRole) => CATALOG.filter((p) => canServe(p.id, role) && (rows.includes(p.id) || effective(role) === p.id) && (role !== 'speech' || p.id === 'apple' || SPEECH_ENGINES.includes(p.id)));
  const speech = effective('speech');
  return (
    <>
      <div className="set-head">
        <h3>Connected agents</h3>
        {st && <span className="set-head-actions"><button className="pill small-pill with-icon" onClick={() => setSheet({ kind: 'add', id: null })}><IconPlus width={15} height={15} />Add</button></span>}
      </div>
      <p className="mcp-lede">The agents Quorum works with on this Mac. Add one to list it here; Claude Code and Codex can also read your notes and meetings through the quorum MCP.</p>
      <div className="set-card">
        {top}
        {st && rows.filter((id) => id !== 'apple').map((id) => (
          <ProviderRow key={id} p={BY_ID[id]} st={st} settings={settings} defaults={defaults(id)} note={note?.id === id ? note : null} mcp={mcp?.[id]}
            onDefault={() => setSheet({ kind: 'default', id })} onTest={() => test(id)} onEdit={() => { setNote(null); setSheet({ kind: 'add', id }); }} onRemove={() => (AGENTS.includes(id) ? dropAgent(id) : remove(id))} removable={AGENTS.includes(id) && !inUse(id)} />
        ))}
        {st && (['claude-code', 'codex'] as ConnectorId[]).filter((id) => !rows.includes(id) && added.has(id) && (mcp?.[id]?.installed || mcp?.[id]?.registered)).map((id) => (
          <McpOnlyRow key={id} p={BY_ID[id]} mcp={mcp![id]!} />
        ))}
        {zero && <Row icon={<IconGrid width={18} height={18} />} title="No AI provider yet" desc="Quorum has no key of its own. Add the AI you already use." />}
      </div>
      {below}

      <h3>Settings</h3>
      <div className="set-card even">
        {!zero && ROLES.map((r) => (
          <Row key={r.id} icon={ROLE_ICON[r.id]()} title={ROLE_LABEL[r.id]} desc={ROLE_DESC[r.id]}>
            <select className="set-select" aria-label={ROLE_LABEL[r.id]} value={r.id === 'speech' && engine === 'managed' ? 'managed' : effective(r.id)} onChange={(e) => setRole(r.id, e.target.value)}>
              {r.id !== 'speech' && <option value="">{r.id === 'voice' ? 'Off' : 'Not set'}</option>}
              {r.id === 'speech' && managed.on && <option value="managed">Quorum managed{managed.hoursLeft != null ? ` · ${managed.hoursLeft} h left this period` : ''}</option>}
              {options(r.id).map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === 'apple' ? ' on this Mac' : rows.includes(p.id) ? '' : ' (not connected)'}</option>)}
            </select>
          </Row>
        ))}
        {settingsRows}
      </div>
      {!zero && (engine === 'managed' ? <p className="set-note">Calls stream to Quorum's speech engine and the running summary and final notes run on Quorum's models. Each seat includes {INCLUDED_HOURS} hours a month.</p>
        : speech !== 'apple' ? <p className="set-note">Calls stream to {(speech && BY_ID[speech]?.name) || speech} on your own key, with your vocabulary as key terms. If it refuses or drops, the call continues on this Mac.</p>
        : <p className="set-note">Apple transcribes on this Mac. A connected AssemblyAI or Deepgram key can take this step; ElevenLabs, OpenAI and Google speech arrive with their adapters.</p>)}
      {sheet?.kind === 'add' && <ProviderSheet id={sheet.id} st={st} settings={settings} onPick={(id) => setSheet({ kind: 'add', id })} onRefresh={refresh} onDone={async (changed) => { const id = sheet.id; setSheet(null); if (changed && id) await addAgent(id); if (changed) refresh(); }} />}
      {sheet?.kind === 'default' && <DefaultSheet p={BY_ID[sheet.id]} st={st} onDone={(changed) => { setSheet(null); if (changed) refresh(); }} />}
    </>
  );
}

const plan = (p?: string) => (p ? `${p[0].toUpperCase()}${p.slice(1)} plan` : '');
const host = (url?: string) => { try { return url ? new URL(url).host : ''; } catch { return url ?? ''; } };

// one connected provider: mark, name, the Default pill, and the grey subtext (the model it runs, where the credential
// is); ••• menu with Set as default, Test, Edit, Docs, Remove. Apple, Claude Code and Ollama have nothing to remove
function ProviderRow({ p, st, settings, defaults, note, mcp, onDefault, onTest, onEdit, onRemove, removable = false }: {
  p: ConnectorManifest; st: ModelSourceStatus; settings: Settings | null; defaults: ConnectorRole[]; note: { ok: boolean; text: string } | null; mcp?: McpLink;
  onDefault: () => void; onTest: () => void; onEdit: () => void; onRemove: () => void; removable?: boolean;
}) {
  const [more, setMore] = useMenu();
  const c = st.claude;
  const alias = settings?.model ?? 'sonnet';
  const aliasLabel = MODELS.find((m) => m.id === alias)?.label ?? alias;
  const sub = p.id === 'apple' ? 'Speech to text on this Mac · no account needed'
    : p.id === 'claude-code' ? ['AI usage', c?.email, c?.org, plan(c?.plan), aliasLabel].filter(Boolean).join(' · ')
    : isRunner(p.id) ? ['Your own sign-in', 'summary and notes', st.runners?.[p.id]?.version ? `v${st.runners[p.id]!.version}` : null].filter(Boolean).join(' · ')
    : p.id === 'anthropic' ? `${aliasLabel} · key in Keychain`
    : p.id === 'ollama' ? `${st.localModel}${st.ollama.hasModel ? '' : ' (not pulled)'} · localhost:11434`
    : p.id === 'openai_compatible' ? [modelName(p.id, alias, st.localModel, st.connectors), host(st.connectors.openai_compatible?.baseUrl), 'key in Keychain'].filter(Boolean).join(' · ')
    : p.models ? `${modelName(p.id, alias, st.localModel, st.connectors)} · key in Keychain`
    : `${rolesFor(p.id).map((r) => ROLE_LABEL[r]).join(', ')} · key in Keychain`;
  const editLabel = p.id === 'claude-code' || p.id === 'ollama' ? 'Edit model' : p.id === 'anthropic' ? 'Edit key or model' : p.id === 'openai_compatible' ? 'Edit key or endpoint' : 'Edit key';
  return (
    <>
      <Row icon={<Mark id={p.id} />} title={<>{p.name}{p.id === 'claude-code' && c?.version && <em className="muted ver">v{c.version}</em>}{defaults.length > 0 && <em className="stub" data-tip={`Default for ${defaults.map((r) => ROLE_LABEL[r]).join(', ')}`}>Default</em>}</>} desc={sub}>
        {mcp && <McpControl name={p.name} mcp={mcp} />}
        <span className="menu-wrap" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn" aria-label={`${p.name} options`} aria-haspopup="menu" aria-expanded={more} data-tip="More options" onClick={() => setMore((o) => !o)}><IconMore /></button>
          {more && (
            <div className="menu end" role="menu">
              <button role="menuitem" onClick={() => { setMore(false); onDefault(); }}><IconCheck width={15} height={15} /> Set as default</button>
              {p.id !== 'apple' && <button role="menuitem" onClick={() => { setMore(false); onTest(); }}><IconReset width={15} height={15} /> {p.id === 'claude-code' ? 'Check again' : 'Test'}</button>}
              {p.id !== 'apple' && !isRunner(p.id) && <button role="menuitem" onClick={() => { setMore(false); onEdit(); }}><IconCode width={15} height={15} /> {editLabel}</button>}
              {p.id === 'claude-code' && <button role="menuitem" onClick={() => { setMore(false); window.quorum.claudeLogin(); }}><IconPerson width={15} height={15} /> Switch account</button>}
              {mcp?.registered && <button role="menuitem" disabled={mcp.busy} onClick={() => { setMore(false); mcp.remove(); }}><IconClose width={15} height={15} /> Disconnect MCP</button>}
              <button role="menuitem" onClick={() => { setMore(false); window.quorum.openExternal(p.docs); }}><IconExternal width={15} height={15} /> Docs</button>
              {(needsKey(p.id) || removable) && <><div className="menu-sep" /><button role="menuitem" className="danger" onClick={() => { setMore(false); onRemove(); }}><IconTrash width={15} height={15} /> Remove</button></>}
            </div>
          )}
        </span>
      </Row>
      {mcp && <McpNotes mcp={mcp} />}
      {note && <div className="row-extra conn-extra"><p className={note.ok ? 'set-ok' : 'set-error'}>{note.ok && <IconCheck width={14} height={14} className="ok" />} {note.text}</p></div>}
    </>
  );
}

// the quorum MCP for Claude Code or Codex inside its row: connected, or a button to connect or fix it
function McpControl({ name, mcp }: { name: string; mcp: McpLink }) {
  if (mcp.added) return <span className="conn-ok"><i />MCP connected</span>;
  return (
    <button className="pill small-pill" aria-label={`${mcp.error ? 'Fix' : 'Connect'} ${name} MCP`} disabled={mcp.busy || !mcp.installed}
      data-tip={mcp.installed ? undefined : `${name} is not installed on this Mac`} onClick={mcp.add}>
      {mcp.busy ? 'Connecting…' : mcp.error ? 'Fix MCP' : 'Connect MCP'}
    </button>
  );
}
function McpNotes({ mcp }: { mcp: McpLink }) {
  return <>{mcp.error && <p className="set-error mcp-msg">{mcp.error}</p>}{mcp.msg && mcp.msg !== mcp.error && <p className="set-note mcp-msg">{mcp.msg}</p>}</>;
}
// Claude Code or Codex installed on this Mac but not signed in: Quorum does not run on it, and its MCP still works
function McpOnlyRow({ p, mcp }: { p: ConnectorManifest; mcp: McpLink }) {
  return (
    <>
      <Row icon={<Mark id={p.id} />} title={p.name} desc="Installed, not signed in, so Quorum does not run on it">
        <McpControl name={p.name} mcp={mcp} />
        {mcp.registered && <button className="pill small-pill" aria-label={`Disconnect ${p.name} MCP`} disabled={mcp.busy} onClick={mcp.remove}>Disconnect</button>}
      </Row>
      <McpNotes mcp={mcp} />
    </>
  );
}
// Claude Code, Codex and Antigravity run on their own sign-in. Check again rereads this Mac and keeps the sheet open
// with the answer; Done appears once it is found
function RunnerSheet({ p, existing, onRefresh, onDone }: { p: ConnectorManifest; existing: boolean; onRefresh: () => Promise<void>; onDone: (changed: boolean) => void }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Scrim title={`Add ${p.name}`} onClose={() => onDone(checked)}>
      <p>{existing ? `${p.name} is installed on this Mac. Done adds it to your connected agents.` : `${p.name} runs on your own sign-in. Install it on this Mac from its docs and sign in, then check again.`}</p>
      {checked && !existing && <p className="set-error" role="status">{p.name} is not on this Mac yet.</p>}
      <ModalActions>
        <button className="pill" onClick={() => window.quorum.openExternal(p.docs)}>Docs</button>
        {existing
          ? <button className="pill primary" onClick={() => onDone(true)}>Done</button>
          : <button className="pill primary" disabled={busy} onClick={async () => { setBusy(true); try { await onRefresh(); } finally { setBusy(false); setChecked(true); } }}>{busy ? 'Checking…' : 'Check again'}</button>}
      </ModalActions>
    </Scrim>
  );
}

function Scrim({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal titleId="conn-title" title={title} className="conn-sheet" onClose={onClose}>{children}</Modal>
  );
}

// Set as default: the steps this provider can run, checked where it already is the default
function DefaultSheet({ p, st, onDone }: { p: ConnectorManifest; st: ModelSourceStatus | null; onDone: (changed: boolean) => void }) {
  const roles = rolesFor(p.id);
  const [picked, setPicked] = useState<ConnectorRole[]>(roles.filter((r) => effectiveOf(st, r) === p.id));
  const toggle = (r: ConnectorRole) => setPicked((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
  const save = async () => {
    // a step this provider gives up falls back: Apple for speech, otherwise unset until another provider is picked
    const patch = Object.fromEntries(roles.map((r) => [r, picked.includes(r) ? p.id : effectiveOf(st, r) === p.id ? null : effectiveOf(st, r) || null])) as Providers;
    await window.quorum.setSettings({ providers: patch });
    onDone(true);
  };
  return (
    <Scrim title={`${p.name} as the default`} onClose={() => onDone(false)}>
      <p>Pick the steps {p.name} should handle. Each step runs on one provider.</p>
      <div className="conn-roles-pick">
        {roles.map((r) => <label key={r} className="conn-role"><input type="checkbox" checked={picked.includes(r)} onChange={() => toggle(r)} />{ROLE_LABEL[r]}<span className="muted"> · {ROLE_DESC[r]}</span></label>)}
      </div>
      <ModalActions>
        <button className="pill" onClick={() => onDone(false)}>Cancel</button>
        <button className="pill primary" onClick={save}>Save</button>
      </ModalActions>
    </Scrim>
  );
}

// the add flow: a provider from the catalog, grouped, then its fields; Edit opens the fields for a connected provider.
// Save proves a pasted key with the catalog's read-only request before keeping it; Test runs the same request without saving
function ProviderSheet({ id, st, settings, onPick, onRefresh, onDone }: {
  id: ConnectorId | null; st: ModelSourceStatus | null; settings: Settings | null; onPick: (id: ConnectorId) => void; onRefresh: () => Promise<void>; onDone: (changed: boolean) => void;
}) {
  if (!id) {
    const taken = st ? connectedIds(st) : [];
    return (
      <Scrim title="Add AI provider" onClose={() => onDone(false)}>
        <p>Every provider is your own. A key stays in your Mac's Keychain and goes only to the provider you gave it to.</p>
        <div className="conn-pick">
          {GROUPS.map((g) => {
            const ids = g.ids.filter((x) => !taken.includes(x));
            if (!ids.length) return null;
            return (
              <div key={g.label} role="list" aria-label={g.label}>
                <p className="menu-label conn-group">{g.label}</p>
                {ids.map((x) => (
                  <button key={x} type="button" role="listitem" className="onb-choice pick conn-pick-item" onClick={() => onPick(x)}>
                    <Mark id={x} /><div><strong>{ADD_LABEL[x] ?? BY_ID[x].name}</strong><em>{ADD_NOTE[x]}</em></div><RolePills roles={rolesFor(x)} />
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <ModalActions><button className="pill" onClick={() => onDone(false)}>Cancel</button></ModalActions>
      </Scrim>
    );
  }
  const p = BY_ID[id];
  const existing = !!st && isConnected(st, id);
  if (isRunner(id)) return <RunnerSheet p={p} existing={existing} onRefresh={onRefresh} onDone={onDone} />;
  return <Scrim title={`${existing ? 'Edit' : 'Add'} ${p.name}`} onClose={() => onDone(false)}><ProviderFields p={p} st={st} settings={settings} existing={existing} onRefresh={onRefresh} onDone={onDone} /></Scrim>;
}

function ProviderFields({ p, st, settings, existing, onRefresh, onDone }: { p: ConnectorManifest; st: ModelSourceStatus | null; settings: Settings | null; existing: boolean; onRefresh: () => Promise<void>; onDone: (changed: boolean) => void }) {
  const saved = st?.connectors[p.id] ?? {};
  const key = needsKey(p.id);
  const url = needsBaseUrl(p.id);
  const claudeModel = p.id === 'claude-code' || p.id === 'anthropic';
  const [secret, setSecret] = useState('');
  const [baseUrl, setBaseUrl] = useState(saved.baseUrl ?? '');
  const [model, setModel] = useState(p.id === 'ollama' ? st?.localModel ?? '' : saved.model ?? '');
  const [alias, setAlias] = useState<Settings['model']>(settings?.model ?? 'sonnet');
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const c = st?.claude;
  const urlOk = !url || /^https?:\/\/\S+$/.test(baseUrl.trim());
  const ready = p.id === 'claude-code' ? claudeReady(st)
    : p.id === 'ollama' ? !!model.trim()
    : urlOk && (!!secret.trim() || existing) && (!url || !!model.trim());
  const canTest = p.id === 'ollama' || (urlOk && (!!secret.trim() || existing));
  const test = async () => {
    setBusy('test'); setMsg(null);
    if (p.id === 'claude-code') { await onRefresh(); setBusy(null); return; }
    const r = await window.quorum.connectorKeyTest(p.id, secret.trim() || undefined, url ? baseUrl.trim() : undefined);
    setBusy(null);
    setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: p.id === 'ollama' ? 'Ollama answered.' : `${p.name} accepted the key.` });
  };
  const save = async () => {
    setBusy('save'); setMsg(null);
    if (key && secret.trim()) {
      const r = await window.quorum.connectorKeySet(p.id, secret.trim(), url ? baseUrl.trim() : undefined);
      if (r.error) { setBusy(null); setMsg({ ok: false, text: r.error }); return; }
    }
    if (url) await window.quorum.setSettings({ connectors: { [p.id]: { baseUrl: baseUrl.trim(), model: model.trim() } } });
    if (p.id === 'ollama') await window.quorum.localModelSet(model.trim());
    if (claudeModel && alias !== settings?.model) await window.quorum.setSettings({ model: alias });
    // a new provider takes the steps nobody handles yet; Apple keeps speech until the user says otherwise
    if (!existing) {
      const open = rolesFor(p.id).filter((r) => r !== 'speech' && !effectiveOf(st, r));
      if (open.length) await window.quorum.setSettings({ providers: Object.fromEntries(open.map((r) => [r, p.id])) as Providers });
    }
    setBusy(null);
    onDone(true);
  };
  return (
    <>
      <p>{ADD_NOTE[p.id]}{existing && key ? ' Leave the key blank to keep the one saved.' : ''}</p>
      {p.id === 'claude-code' && (
        <div className="set-line">
          <div className="set-label"><strong>Sign-in</strong><span>{!c ? 'Checking…' : !c.installed ? 'Claude Code is not installed on this Mac' : !c.loggedIn ? 'Signed out' : `Signed in as ${c.email}`}</span></div>
          {c && !c.loggedIn && c.installed && <button className="pill" onClick={() => window.quorum.claudeLogin()}>Sign in</button>}
          {c?.loggedIn && <IconCheck width={18} height={18} className="ok" />}
        </div>
      )}
      {p.id === 'ollama' && st && !st.ollama.reachable && <p className="set-note conn-note">Ollama is not running at localhost:11434. Start it and the row appears here.</p>}
      {url && (
        <div className="set-line">
          <div className="set-label"><strong>Base URL</strong><span>The chat-completions endpoint, up to /v1</span></div>
          <label className="set-field wide"><input aria-label="Base URL" placeholder="https://llm.example.com/v1" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} /></label>
        </div>
      )}
      {(url || p.id === 'ollama') && (
        <div className="set-line">
          <div className="set-label"><strong>Model</strong><span>{p.id === 'ollama' ? 'An Ollama tag, such as llama3.1 or qwen2.5:7b' : 'The model name the server expects'}</span></div>
          <label className="set-field wide"><input aria-label="Model name" placeholder={p.id === 'ollama' ? 'llama3.1' : 'Model name'} value={model} onChange={(e) => setModel(e.target.value)} /></label>
        </div>
      )}
      {key && (
        <div className="set-line">
          <div className="set-label"><strong>{p.keyHint}</strong></div>
          <label className="set-field wide"><input type="password" autoFocus aria-label={p.keyHint} placeholder={existing ? 'Saved in Keychain' : p.placeholder} value={secret} onChange={(e) => { setSecret(e.target.value); setMsg(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && ready && !busy) save(); }} /></label>
        </div>
      )}
      {claudeModel && (
        <div className="set-line">
          <div className="set-label"><strong>Model</strong><span>Which Claude answers</span></div>
          <select className="set-select" aria-label="Claude model" value={alias} onChange={(e) => setAlias(e.target.value as Settings['model'])}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}{m.note ? ` · ${m.note}` : ''}</option>)}
          </select>
        </div>
      )}
      {p.models && !claudeModel && <p className="set-note conn-note">Runs {p.models.sonnet}; the running summary uses {p.models.haiku}.</p>}
      {msg && <p className={msg.ok ? 'set-ok' : 'set-error'}>{msg.text}</p>}
      <ModalActions start={
        <span>
          {p.test && <button className="pill with-icon" disabled={!canTest || busy !== null} onClick={test}><IconReset width={15} height={15} />{busy === 'test' ? 'Testing…' : 'Test'}</button>}
          {p.id === 'claude-code' && <button className="pill with-icon" disabled={busy !== null} onClick={test}><IconReset width={15} height={15} />Check again</button>}
          <button className="link-btn" onClick={() => window.quorum.openExternal(p.docs)}>Docs</button>
          {p.pricing && <button className="link-btn" onClick={() => window.quorum.openExternal(p.pricing!)}>Pricing</button>}
        </span>
      }>
        <button className="pill" onClick={() => onDone(false)}>Cancel</button>
        <button className="pill primary" disabled={!ready || busy !== null} onClick={save}>{busy === 'save' ? 'Checking…' : existing ? 'Save' : 'Add'}</button>
      </ModalActions>
    </>
  );
}
