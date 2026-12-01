import { useEffect, useRef, useState } from 'react';
import { CODE_LENGTH, cellsCode, cellsFull, emptyCells, shouldSend } from '../betaCode.js';
import { CodeBoxes } from './CodeBoxes';
import type { BetaState, QuorumEnvironment } from './quorum';
import mark from '../assets/quorum-mark.png';

const SITE = 'https://quorum.watch';
const ENV_NAMES: Record<QuorumEnvironment, string> = { production: 'the installed Quorum', development: 'a development copy' };

// the line under a signed-in account that may use the other environment but not this one
export function otherAccess(status: Pick<BetaState, 'environment' | 'environments'>): string {
  const others = (status.environments ?? []).filter((e) => e !== status.environment);
  return others.length ? `This account can use ${others.map((e) => ENV_NAMES[e] ?? e).join(' and ')}.` : '';
}

// the beta gate's code screen. The Local edition shows it first, until the relay accepts a code for this environment;
// the code goes with an anonymous machine id and is kept. The Cloud edition shows it after sign-in to an account that
// may not use this environment (app/beta.js): the code is redeemed for that account and nobody is signed out.
// It is sent once, as soon as the last box is filled; Continue stays for keyboard and screen reader use. A code that
// is turned down is cleared; when the server cannot be reached the code stays, so Continue sends it again.
export function BetaGate({ status, onDone }: { status: BetaState; onDone: (next?: BetaState) => void }) {
  const [cells, setCells] = useState<string[]>(emptyCells);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [focusKey, setFocusKey] = useState(0);
  // the code last sent, so a full code is sent once on its own; Continue can always send it again
  const sent = useRef('');
  const full = cellsFull(cells);
  const signedIn = status.signedIn === true && !!status.account;
  const here = ENV_NAMES[status.environment ?? 'production'];
  const also = signedIn ? otherAccess(status) : '';

  const submit = async (code: string) => {
    if (busy || !code) return;
    sent.current = code;
    setBusy(true); setError('');
    const r = await window.quorum.betaCheck(code).catch(() => ({ ok: false, refused: false, reason: 'Quorum could not reach the server. Try again.', status: undefined }));
    setBusy(false);
    if (r.ok) { onDone(r.status); return; }
    setError(r.reason || 'That code was not accepted.');
    if (r.refused) {
      sent.current = '';
      setCells(emptyCells());
      setHint('');
      setFocusKey((k) => k + 1);
    }
  };

  useEffect(() => {
    if (shouldSend(cells, sent.current, busy)) submit(cellsCode(cells));
  }, [cells]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="onb">
      <div className="onb-card">
        <section className="onb-step">
          <img className="onb-mark" src={mark} alt="" />
          <h1>{signedIn ? 'Your account needs an access code' : 'Quorum is in early beta'}</h1>
          {signedIn ? (
            <p>Signed in as {status.account}. Enter the access code issued to this email to use {here}.{also ? ` ${also}` : ''}</p>
          ) : (
            <p>Enter your access code to continue. Request one at <button type="button" className="link-btn inline" onClick={() => window.quorum.openExternal(SITE)}>quorum.watch</button>.</p>
          )}
          <div className={`beta-form${busy ? ' checking' : ''}${error ? ' invalid' : ''}`} aria-busy={busy}>
            <CodeBoxes cells={cells} onChange={(c) => { setCells(c); if (error) setError(''); }} onHint={setHint} disabled={busy} focusKey={focusKey} />
            {hint && <p className="beta-hint" role="status">{hint}</p>}
          </div>
          {error && <p className="set-error" role="alert">{error}</p>}
          <p className="onb-muted">{signedIn
            ? 'This install reports your account, an anonymous machine id and the app version to Quorum once a day during the beta.'
            : 'This install reports its code, an anonymous machine id and the app version to Quorum once a day during the beta.'}</p>
          <div className="onb-actions">
            {signedIn ? <button type="button" className="link-btn" disabled={busy} onClick={() => { window.quorum.accountSignOut().catch(() => {}); }}>Sign out</button> : <span />}
            <button className="pill primary" disabled={!full || busy} onClick={() => submit(cellsCode(cells))}>
              {busy ? <><span className="code-spin" aria-hidden="true" />Checking…</> : 'Continue'}
            </button>
          </div>
          <p className="sr-only">The code has {CODE_LENGTH} characters.</p>
        </section>
      </div>
    </div>
  );
}
