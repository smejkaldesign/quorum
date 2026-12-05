import { useEffect, useState } from 'react';
import { useFlag } from './flags';

// whether Cloud's workspace, organization and team surfaces show: the workspaces flag, or the platform owner (the
// account check in beta.js answers owner), so the owner tries them while the flag is off for everyone else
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
