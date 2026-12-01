// The beta gate's code screen (src/BetaGate.tsx) in its two readings: the Local edition's first screen, and the Cloud
// edition's screen for a signed-in account without access to this environment (app/beta.js, migration 0051)
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { BetaGate, otherAccess } from '../src/BetaGate.tsx';

const base = { on: true, code: null, plan: null, email: null, acceptedAt: null, machineId: null, lastHeartbeatAt: null };
const render = (status) => renderToStaticMarkup(createElement(BetaGate, { status, onDone: () => {} }));

describe('the code screen', () => {
  it('asks the Local edition for a code, with no account and no sign-out', () => {
    const html = render({ ...base, gate: true, environment: 'production' });
    expect(html).toContain('Quorum is in early beta');
    expect(html).toContain('reports its code');
    expect(html).not.toContain('Sign out');
  });

  it('names the signed-in account and the environment this copy needs, with a way to sign out', () => {
    const html = render({ ...base, gate: true, environment: 'production', signIn: false, signedIn: true, account: 'ada@example.com', environments: [] });
    expect(html).toContain('Your account needs an access code');
    expect(html).toContain('Signed in as ada@example.com. Enter the access code issued to this email to use the installed Quorum.');
    expect(html).toContain('reports your account');
    expect(html).toContain('Sign out');
    expect(html).not.toContain('This account can use');
  });

  it('says which environment the account is active in when it is the other one', () => {
    const html = render({ ...base, gate: true, environment: 'development', signedIn: true, account: 'ada@example.com', environments: ['production'] });
    expect(html).toContain('to use a development copy. This account can use the installed Quorum.');
  });

  it('names only the environments other than this one', () => {
    expect(otherAccess({ environment: 'production', environments: ['development', 'production'] })).toBe('This account can use a development copy.');
    expect(otherAccess({ environment: 'production', environments: ['production'] })).toBe('');
    expect(otherAccess({ environment: 'development', environments: undefined })).toBe('');
  });
});
