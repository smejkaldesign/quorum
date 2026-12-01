import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { POLICY_CHANGED, policyOf, type ConnectorPolicy } from '../connectors/approval';
import { createReporter } from './connectorReport';
import { LocalDataZone } from './DeleteData';

// The renderer's edition, fixed at build time by Vite's define (vite.config.ts). Cloud-only UI lives in ee/src and is
// reached only through the dynamic imports below. Because __QUORUM_EDITION__ is a string literal in the bundle, the
// local build drops the cloud branches and never includes ee/src; scripts/check-edition-boundary.mjs verifies that.
export const EDITION: 'local' | 'cloud' = __QUORUM_EDITION__;
export const isCloud = __QUORUM_EDITION__ === 'cloud';

const CloudAccount = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/Account').then((m) => ({ default: m.AccountSlot }))) : null;
const CloudMembers = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/Account').then((m) => ({ default: m.MembersPage }))) : null;
const CloudConnectors = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/WorkspaceConnectors').then((m) => ({ default: m.WorkspaceConnectorsPage }))) : null;
const CloudVoice = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/WorkspaceVoice').then((m) => ({ default: m.WorkspaceVoicePage }))) : null;
const CloudGuardrails = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/WorkspaceGuardrails').then((m) => ({ default: m.WorkspaceGuardrailsPage }))) : null;
const CloudBilling = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/Billing').then((m) => ({ default: m.BillingPage }))) : null;
const CloudTeams = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/Teams').then((m) => ({ default: m.TeamsPage }))) : null;
const CloudKnowledge = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/Knowledge').then((m) => ({ default: m.KnowledgePage }))) : null;
const CloudKnowledgeBases = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/KnowledgeBases').then((m) => ({ default: m.KnowledgeBasesPage }))) : null;
const CloudSyncGrants = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/KbSyncGrants').then((m) => ({ default: m.KbSyncGrants }))) : null;
const CloudKnowledgeTab = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/KnowledgeTab').then((m) => ({ default: m.KnowledgeTab }))) : null;
const CloudDeleteAccount = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/AccountDelete').then((m) => ({ default: m.DeleteAccountZone }))) : null;
const CloudDeleteOrg = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/AccountDelete').then((m) => ({ default: m.DeleteOrgCard }))) : null;
const CloudFirstSignIn = __QUORUM_EDITION__ === 'cloud' ? lazy(() => import('../ee/src/Account').then((m) => ({ default: m.FirstSignIn }))) : null;

// whether this build can reach a hosted account at runtime: the cloud edition without QUORUM_SUPABASE_URL and the anon key
// reports configured: false from account-status. Local is always false; null while the cloud answer is on its way
export function useHostedAccounts(): boolean | null {
  const [hosted, setHosted] = useState<boolean | null>(isCloud ? null : false);
  useEffect(() => {
    if (!isCloud) return;
    let live = true;
    window.quorum.accountStatus().then((s) => { if (live) setHosted(s.configured !== false); }).catch(() => { if (live) setHosted(false); });
    return () => { live = false; };
  }, []);
  return hosted;
}

const NOT_SET_UP = <p className="muted">Hosted accounts are not set up in this build</p>;

// the account card for Settings › Workspace and the onboarding wizard. Cloud: the ee card, with `fallback` while the
// account status loads and `unconfigured` when the build has no hosted account configured. Local: the `local` line.
export function AccountArea({ fallback = null, local, unconfigured = NOT_SET_UP }: { fallback?: ReactNode; local: ReactNode; unconfigured?: ReactNode }) {
  const hosted = useHostedAccounts();
  if (!CloudAccount) return <>{local}</>;
  if (hosted === null) return <>{fallback}</>;
  if (!hosted) return <>{unconfigured}</>;
  return <Suspense fallback={null}><CloudAccount fallback={fallback} /></Suspense>;
}

// Settings, Connections: the sign-ins only Quorum's relay holds for synced folders (GitHub), each with Disconnect.
// Nothing in the local edition, or without a hosted account
export function SyncedFolderConnections() {
  const hosted = useHostedAccounts();
  if (!CloudSyncGrants || !hosted) return null;
  return <Suspense fallback={null}><CloudSyncGrants /></Suspense>;
}

// the Members page; the local edition has no workspace, and an unconfigured cloud build has no account to list members for
export function MembersArea() {
  const hosted = useHostedAccounts();
  if (!CloudMembers || !hosted) return null;
  return <Suspense fallback={null}><CloudMembers /></Suspense>;
}

// a Workspace page that exists only with a hosted workspace: the ee page in Cloud, `local` in the Local edition
function CloudPage({ Page, local }: { Page: ReturnType<typeof lazy> | null; local: ReactNode }) {
  const hosted = useHostedAccounts();
  if (!Page) return <>{local}</>;
  if (hosted === null) return null;
  if (!hosted) return NOT_SET_UP;
  return <Suspense fallback={null}><Page /></Suspense>;
}

// Settings › Preferences, Danger zone: Delete my data in both editions, and in a signed-in cloud build deleting the
// hosted account too (migrations 0039, 0047). Without a signed-in account the zone holds Delete my data alone
export function DeleteAccountArea() {
  const hosted = useHostedAccounts();
  if (!CloudDeleteAccount || hosted === false) return <LocalDataZone />;
  if (hosted === null) return null;
  return <Suspense fallback={null}><CloudDeleteAccount fallback={<LocalDataZone />} /></Suspense>;
}
// Settings › Admin › General: deleting the workspace, for its owner only
export function DeleteOrgArea() {
  const hosted = useHostedAccounts();
  if (!CloudDeleteOrg || !hosted) return null;
  return <Suspense fallback={null}><CloudDeleteOrg /></Suspense>;
}

// the beta gate's first screen in the Cloud edition: sign in (app/beta.js). The Local edition never asks for it
export function GateSignIn() {
  const hosted = useHostedAccounts();
  if (!CloudFirstSignIn || hosted === null) return null;
  if (!hosted) return <div className="onb"><div className="onb-card"><section className="onb-step">{NOT_SET_UP}</section></div></div>;
  return <Suspense fallback={null}><CloudFirstSignIn /></Suspense>;
}

// Settings › Admin › Billing: the plan, seats, hours, the card and the upgrade; the Local edition has nothing to bill
export const BillingArea = () => <CloudPage Page={CloudBilling} local={null} />;
// Settings › Admin › Teams: the "Enable a team" switch, with the company card (a core settings form) shown once it is on
export function TeamsArea({ company }: { company: ReactNode }) {
  const hosted = useHostedAccounts();
  if (!CloudTeams) return null;
  if (hosted === null) return null;
  if (!hosted) return NOT_SET_UP;
  return <Suspense fallback={null}><CloudTeams company={company} /></Suspense>;
}
// the Knowledge top tab: the workspace's shared notes and the admin review queue; the Local edition has no such tab
export const KnowledgeTabArea = () => <CloudPage Page={CloudKnowledgeTab} local={null} />;
// Settings › Admin › Knowledge: the workspace's knowledge bases, their readers and imports; the Local edition shows `local`
export const KnowledgeBasesArea = ({ local }: { local: ReactNode }) => <CloudPage Page={CloudKnowledgeBases} local={local} />;
// Settings › Knowledge: auto-include and what each member shared; the Local edition shows its own zero state
export const KnowledgeQueueArea = ({ local }: { local: ReactNode }) => <CloudPage Page={CloudKnowledge} local={local} />;
// Settings › Admin › Connectors: organization providers an admin manages for everyone
export const WorkspaceConnectorsArea = ({ local }: { local: ReactNode }) => <CloudPage Page={CloudConnectors} local={local} />;
// Settings › Admin › Voice typing: the managed pipeline, its usage, and which connector handles each step
export const WorkspaceVoiceArea = ({ local }: { local: ReactNode }) => <CloudPage Page={CloudVoice} local={local} />;
export const WorkspaceGuardrailsArea = ({ local }: { local: ReactNode }) => <CloudPage Page={CloudGuardrails} local={local} />;

// Settings › Connections in Cloud: the workspace's connector policy (migration 0030). null in the Local edition, while
// it loads, and whenever no policy applies (signed out, no team, or the switch off with no org connectors), so the page
// shows the full library. It loads at mount and on the first account update that has a workspace, and refreshes on a
// workspace or team switch, on window focus, every few minutes, and when the admin page changes a connector
// (POLICY_CHANGED). report tells the workspace which of its connectors this member has connected, for the admin page's
// connection counts; a list is recorded as sent only once the workspace accepted it, so a failure is retried later.
const POLICY_REFRESH_MS = 3 * 60 * 1000;
export function useConnectorPolicy(): { policy: ConnectorPolicy | null; report: (connected: string[]) => void } {
  const [policy, setPolicy] = useState<ConnectorPolicy | null>(null);
  const [reporter] = useState(() => (isCloud ? createReporter((ids) => window.quorum.memberIntegrationsSync(ids)) : null));
  useEffect(() => {
    if (!isCloud) return;
    let live = true;
    const load = () => window.quorum.connectorPolicy().then((r) => { if (live) setPolicy(policyOf(r?.policy)); }).catch(() => {});
    const refresh = () => { load(); reporter?.flush(); };
    load();
    let seen: string | null = null;
    const off = window.quorum.onAccount((s) => {
      if (!s.workspace) { seen = null; return; }
      // the account emits on every sync; only the first update with a workspace, a workspace switch or the team switch
      // changes the policy. A new workspace has its own connection list, so the last report is sent again
      const key = `${s.workspace.id}:${s.workspace.teamEnabled === true}`;
      if (key !== seen) {
        const switched = seen !== null && seen.split(':')[0] !== s.workspace.id;
        seen = key;
        load();
        if (switched) reporter?.reset(); else reporter?.flush();
      }
    });
    const timer = setInterval(refresh, POLICY_REFRESH_MS);
    window.addEventListener('focus', refresh);
    window.addEventListener(POLICY_CHANGED, load);
    return () => { live = false; off(); clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener(POLICY_CHANGED, load); };
  }, [reporter]);
  const report = useCallback((connected: string[]) => { reporter?.report(connected); }, [reporter]);
  return { policy, report };
}
