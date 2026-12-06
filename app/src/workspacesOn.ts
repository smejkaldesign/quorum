import { useEffect, useState } from 'react';
import { useFlag } from './flags';

// whether Cloud's workspace, organization and team surfaces are switched on: the workspaces flag, or the platform owner
// (the account check in beta.js answers owner), so the owner tries them while the flag is off for everyone else. The
// pages still need a Cloud plan (useCloudPlan), for the owner too
export function useWorkspacesOn(): boolean {
  const flag = useFlag('workspaces');
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    let live = true;
    const read = () => window.quorum.betaStatus().then((s) => { if (live) setOwner(s?.owner === true); }).catch(() => {});
    read();
    const off = window.quorum.onAccount?.(() => read());
    return () => { live = false; off?.(); };
  }, []);
  return flag || owner;
}

// the plans that include Quorum Cloud's service, as ee/billing.js hasService reads them (test/settings-nav.test.js
// keeps the two lists the same)
export const SERVICE_PLANS: readonly string[] = ['paid', 'cloud', 'internal'];
// whether the signed-in workspace is on a Cloud plan. The workspace pages need it whatever the flag says, so the
// platform owner sees what a person on the same plan sees. workspaceId: null outside Cloud or without a workspace.
// It reads again when the account changes and when the window comes back (after checkout in the browser)
export function useCloudPlan(workspaceId: string | null | undefined): boolean {
  const [cloud, setCloud] = useState(false);
  useEffect(() => {
    if (!workspaceId) { setCloud(false); return; }
    let live = true;
    const read = () => window.quorum.billingStatus().then((r) => { if (live) setCloud(SERVICE_PLANS.includes(r.billing?.plan ?? '')); }).catch(() => {});
    read();
    const off = window.quorum.onAccount?.(() => read());
    window.addEventListener('focus', read);
    return () => { live = false; off?.(); window.removeEventListener('focus', read); };
  }, [workspaceId]);
  return cloud;
}
