import { useEffect, useState } from 'react';
import type { AgentOsStatus, Brain } from './quorum';
import { Row } from './controls';
import { IconListCheck, IconPeople } from './icons';

const since = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// the QuorumBrain Quorum built: its routines and add-ons (Change opens the setup form) and the notes it fills from
// meetings (Refresh runs that now). Shows nothing for a folder the person connected
export function AgentOsCard({ brain, onSetup }: { brain: Brain | null; onSetup: () => void }) {
  const [st, setSt] = useState<AgentOsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const load = () => window.quorum.agentosStatus().then(setSt).catch(() => setSt(null));
    load();
    return window.quorum.onAgentOsChanged(load);
  }, [brain?.root]);
  if (!st?.built) return null;
  const kept = st.kept.length ? ` Quorum skipped ${st.kept.length} ${st.kept.length === 1 ? 'file' : 'files'} you edited: ${st.kept.join(', ')}.` : '';
  const addons = st.packs.filter((p) => p.id !== 'core').map((p) => p.name);
  return (
    <div className="set-card">
      <Row icon={<IconListCheck width={18} height={18} />} title="Routines and add-ons"
        desc={st.legacy
          ? 'Add routines that start the day, capture, recall, sort the inbox, prep and follow up meetings, and save a session.'
          : `Core${addons.length ? ` with ${addons.join(', ')}` : ''}. Quorum keeps the routines current with each update.${kept}`}>
        <button className="pill" onClick={onSetup}>{st.legacy ? 'Add routines' : 'Change add-ons'}</button>
      </Row>
      <Row icon={<IconPeople width={18} height={18} />} title="Notes from your meetings" busy={busy}
        desc={<span aria-live="polite">{`Person and project notes list their meetings, people and decisions${st.autoPeople ? ', and people you meet often get a note' : ''}. ${st.seededAt ? `Updated ${since(st.seededAt)}${st.made ? ` · ${st.made} ${st.made === 1 ? 'person' : 'people'} added so far` : ''}.` : 'Runs after each import.'}${failed ? ' Refresh failed. Try again.' : ''}`}</span>}>
        <button className="pill" disabled={busy} onClick={async () => { setBusy(true); setFailed(false); try { setSt(await window.quorum.agentosSeed()); } catch { setFailed(true); } finally { setBusy(false); } }}>{busy ? 'Refreshing…' : 'Refresh'}</button>
      </Row>
    </div>
  );
}
