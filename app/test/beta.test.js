import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEARTBEAT_EVERY, betaState, createBeta, gateOn, nextHeartbeatIn, otherEnvironment } from '../beta.js';
import { codeHint, isCode, normalizeCode } from '../betaCode.js';
import { DEFAULT_RELAY, FALLBACK_RELAY, httpUrl, relayUrls } from '../relayUrl.js';

const okFetch = (plan = 'free') => vi.fn(async (url) => ({ ok: true, json: async () => (url.endsWith('/v1/beta/check') ? { ok: true, plan } : { ok: true }) }));
const make = (over = {}) => {
  const settings = over.settings ?? {};
  const saveSettings = vi.fn();
  const fetchImpl = over.fetchImpl ?? okFetch();
  const beta = createBeta({ settings, saveSettings, account: over.account ?? null, on: over.on ?? true, edition: over.edition ?? 'local', environment: over.environment ?? 'production', version: '0.2.9', source: over.source ?? 'production', env: over.env ?? { QUORUM_RELAY_URL: 'https://relay.example.com' }, fetchImpl, timers: { set: setTimeout, clear: clearTimeout } });
  return { beta, settings, saveSettings, fetchImpl };
};

describe('the build switch', () => {
  it('is on in a released build, whose package.json the release workflow gave quorumBetaGate: true', () => {
    expect(gateOn({ env: {}, pkg: { quorumBetaGate: true } })).toBe(true);
    expect(gateOn({ env: {}, pkg: { quorumBetaGate: true }, source: 'production' })).toBe(true);
  });
  it('is off in a packaged build without the flag, so a build from a fork has no gate', () => {
    expect(gateOn({ env: {}, pkg: {} })).toBe(false);
    expect(gateOn({ env: {}, pkg: { quorumBetaGate: false } })).toBe(false);
    expect(gateOn({ env: {}, pkg: { quorumBetaGate: 'true' } })).toBe(false);
  });
  it('lets QUORUM_BETA_GATE win either way', () => {
    for (const v of ['0', 'false', 'off', 'no']) expect(gateOn({ env: { QUORUM_BETA_GATE: v }, pkg: { quorumBetaGate: true } })).toBe(false);
    expect(gateOn({ env: { QUORUM_BETA_GATE: '1' }, pkg: {} })).toBe(true);
    expect(gateOn({ env: { QUORUM_BETA_GATE: '0' }, development: true, source: 'production' })).toBe(false);
  });

  it('reaches the relay the Cloud edition uses: the public one with its fallback, a local one on the local stack, or QUORUM_RELAY_URL', () => {
    expect(relayUrls({ env: {} }).map(httpUrl)).toEqual(['https://relay.quorum.watch', httpUrl(FALLBACK_RELAY)]);
    expect(relayUrls({ env: {}, source: 'local' }).map(httpUrl)).toEqual(['http://127.0.0.1:8787']);
    expect(relayUrls({ env: { QUORUM_RELAY_URL: 'wss://relay.example.com/' } }).map(httpUrl)).toEqual(['https://relay.example.com']);
    expect(httpUrl(DEFAULT_RELAY)).toBe('https://relay.quorum.watch');
  });
});

describe('reading a code', () => {
  it('normalizes what people type into XXXX-XXXX from the relay alphabet, reading 0 as O and 1 as I', () => {
    expect(normalizeCode(' abcd efgh ')).toBe('ABCD-EFGH');
    expect(normalizeCode('abcd-efgh')).toBe('ABCD-EFGH');
    expect(normalizeCode('0bcd-1fgh')).toBe('OBCD-IFGH');
    expect(normalizeCode('abc')).toBe('ABC');
    expect(isCode('abcd-2345')).toBe(true);
    expect(isCode('abcd-234')).toBe(false);
    expect(isCode('abcd-0123')).toBe(true);
  });

  it('tells the person about swapped digits and characters outside the alphabet', () => {
    expect(codeHint('AB0D-1FGH')).toBe('0 reads as O, 1 reads as I');
    expect(codeHint('ABCD-EFG!')).toMatch(/cannot be in one/);
    expect(codeHint('ABCD-EFGH')).toBe('');
    expect(codeHint('')).toBe('');
  });
});

describe('the gate', () => {
  it('stands whenever the build has the gate and no code was accepted, onboarded or not', () => {
    expect(betaState({}, true).gate).toBe(true);
    expect(betaState({ onboarded: '2026-11-01T00:00:00.000Z' }, true).gate).toBe(true);
    expect(betaState({ beta: { code: 'ABCD-EFGH' } }, true).gate).toBe(false);
    expect(betaState({}, false).gate).toBe(false);
    expect(betaState({}, false).on).toBe(false);
  });

  it('refuses a malformed code before asking the relay', async () => {
    const { beta, fetchImpl } = make();
    const r = await beta.check('abc');
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('keeps an accepted code with its plan, a machine id and the edition and version it was checked with', async () => {
    const { beta, settings, saveSettings, fetchImpl } = make({ fetchImpl: okFetch('cloud'), edition: 'cloud' });
    const r = await beta.check('abcd-efgh');
    expect(r).toMatchObject({ ok: true, plan: 'cloud' });
    expect(settings.beta.code).toBe('ABCD-EFGH');
    expect(settings.beta.plan).toBe('cloud');
    expect(settings.machineId).toMatch(/^[0-9a-f-]{36}$/);
    expect(saveSettings).toHaveBeenCalled();
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toEqual({ code: 'ABCD-EFGH', machineId: settings.machineId, edition: 'cloud', version: '0.2.9', environment: 'production' });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://relay.example.com/v1/beta/check');
    expect(beta.status().gate).toBe(false);
    beta.stop();
  });

  it('tries the fallback address when the public relay cannot be reached', async () => {
    const calls = [];
    const fetchImpl = vi.fn(async (url) => { calls.push(url); if (url.startsWith('https://relay.quorum.watch')) throw new Error('fetch failed'); return { ok: true, json: async () => ({ ok: true, plan: 'free' }) }; });
    const { beta } = make({ fetchImpl, env: {} });
    const r = await beta.check('ABCD-EFGH');
    expect(r.ok).toBe(true);
    expect(calls).toEqual(['https://relay.quorum.watch/v1/beta/check', `${httpUrl(FALLBACK_RELAY)}/v1/beta/check`]);
    beta.stop();
  });

  it('talks to a relay on this Mac when the account runs on the local stack', async () => {
    const { beta, fetchImpl } = make({ env: {}, source: () => 'local' });
    await beta.check('ABCD-EFGH');
    expect(fetchImpl.mock.calls[0][0]).toBe('http://127.0.0.1:8787/v1/beta/check');
    beta.stop();
  });

  it('sends the environment this copy runs in, so the relay can refuse a code for the other one', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'wrong_environment', error: 'That access code is for the installed Quorum. Ask for a code for a development copy.' }) }));
    const { beta, settings } = make({ fetchImpl, environment: 'development' });
    const r = await beta.check('ABCD-EFGH');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).environment).toBe('development');
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/installed Quorum/) });
    expect(settings.beta).toBeUndefined();
  });

  it('passes the relay\'s reason through and stores nothing when the code is refused', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'revoked', error: 'That access code was revoked.' }) }));
    const { beta, settings } = make({ fetchImpl });
    const r = await beta.check('ABCD-EFGH');
    expect(r).toEqual({ ok: false, refused: true, reason: 'That access code was revoked.' });
    expect(settings.beta).toBeUndefined();
    expect(beta.status().gate).toBe(true);
  });

  it('says the server could not be reached when every address fails', async () => {
    const { beta } = make({ fetchImpl: vi.fn(async () => { throw new Error('fetch failed'); }) });
    const r = await beta.check('ABCD-EFGH');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/could not reach/);
  });

  it('keeps the same machine id across checks', async () => {
    const { beta, settings } = make();
    const first = beta.machineId();
    await beta.check('ABCD-EFGH');
    expect(settings.machineId).toBe(first);
    beta.stop();
  });
});

// a stand-in for the Cloud account (ee/account.js): who is signed in, what account_access answers per environment,
// what access_code_activate does, and the session token
function fakeAccount({ email = 'ada@example.com', access = { production: true }, owner = false, missing = false, offline = false, token = 'tok-ada' } = {}) {
  const st = { email, envs: Object.keys(access).filter((k) => access[k]), owner, missing, offline };
  const codes = { 'ABCD-EFGH': ['production'], 'DEVC-ODES': ['development'], 'BOTH-CODE': ['production', 'development'] };
  return {
    st,
    email: vi.fn(async () => st.email),
    access: vi.fn(async (env) => (st.missing ? { missing: true } : st.offline ? { offline: true } : { active: st.owner || st.envs.includes(env), owner: st.owner, plan: 'free', environments: st.owner ? ['development', 'production'] : [...st.envs].sort() })),
    activate: vi.fn(async (code) => {
      if (st.offline) return { error: 'Quorum could not reach the server. Try again.', offline: true };
      if (!codes[code]) return { error: 'That access code is not valid for this account.' };
      for (const e of codes[code]) if (!st.envs.includes(e)) st.envs.push(e);
      return { ok: true, environment: codes[code].length > 1 ? 'both' : codes[code][0], plan: 'free', environments: [...st.envs].sort() };
    }),
    token: vi.fn(async () => (st.email ? token : null)),
  };
}

describe('the Cloud edition: sign in first, then the account', () => {
  it('asks for sign-in before anything else while no account is signed in', async () => {
    const account = fakeAccount({ email: null });
    const { beta, fetchImpl } = make({ edition: 'cloud', account });
    expect(await beta.gateStatus()).toMatchObject({ gate: true, signIn: true, signedIn: false, environment: 'production' });
    expect(account.access).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('lets an account active for this environment straight through and remembers the answer', async () => {
    const { beta, settings } = make({ edition: 'cloud', account: fakeAccount() });
    expect(await beta.gateStatus()).toMatchObject({ gate: false, signIn: false, signedIn: true, account: 'ada@example.com', environments: ['production'] });
    expect(settings.access.production).toMatchObject({ active: true, email: 'ada@example.com' });
    beta.stop();
  });

  it('shows the code screen, still signed in, to an account active only in the other environment', async () => {
    const account = fakeAccount({ access: { development: true } });
    const { beta } = make({ edition: 'cloud', account });
    const s = await beta.gateStatus();
    expect(s).toMatchObject({ gate: true, signIn: false, signedIn: true, account: 'ada@example.com', environments: ['development'] });
    expect(account.email).toHaveBeenCalled();
    beta.stop();
  });

  it('admits the platform owner in both environments without a code', async () => {
    for (const environment of ['production', 'development']) {
      const { beta } = make({ edition: 'cloud', environment, account: fakeAccount({ access: {}, owner: true }) });
      expect(await beta.gateStatus()).toMatchObject({ gate: false, owner: true });
      beta.stop();
    }
  });

  it('activates a code for the signed-in account without signing out, and the gate comes down', async () => {
    const account = fakeAccount({ access: { development: true } });
    const { beta, settings, fetchImpl } = make({ edition: 'cloud', account });
    const r = await beta.handlers['beta-check']('abcd-efgh');
    expect(r).toMatchObject({ ok: true, email: 'ada@example.com', environments: ['development', 'production'] });
    expect(r.status).toMatchObject({ gate: false, signedIn: true });
    expect(account.activate).toHaveBeenCalledWith('ABCD-EFGH');
    expect(account.st.email).toBe('ada@example.com');
    expect(settings.beta?.code).toBeUndefined();
    expect(fetchImpl.mock.calls.filter((c) => c[0].endsWith('/v1/beta/check'))).toHaveLength(0);
    beta.stop();
  });

  it('says so when the activated code opens only the other environment, and clears it', async () => {
    const account = fakeAccount({ access: {} });
    const { beta } = make({ edition: 'cloud', account });
    const r = await beta.check('DEVC-ODES');
    expect(r).toEqual({ ok: false, refused: true, reason: otherEnvironment('production') });
    expect(r.reason).toBe('That code opens a development copy. This copy needs a code for the installed Quorum.');
    expect((await beta.gateStatus()).environments).toEqual(['development']);
  });

  it('passes a refused activation through and keeps an offline one for another try', async () => {
    const { beta } = make({ edition: 'cloud', account: fakeAccount({ access: {} }) });
    expect(await beta.check('ZZZZ-ZZZZ')).toEqual({ ok: false, refused: true, reason: 'That access code is not valid for this account.' });
    const away = make({ edition: 'cloud', account: fakeAccount({ access: {}, offline: true }) }).beta;
    expect(await away.check('ABCD-EFGH')).toMatchObject({ ok: false, refused: false, reason: expect.stringMatching(/could not reach/) });
  });

  it('never asks an active account for a code after it signs out and back in', async () => {
    const account = fakeAccount();
    const { beta } = make({ edition: 'cloud', account });
    expect((await beta.gateStatus()).gate).toBe(false);
    account.st.email = null;
    expect(await beta.gateStatus()).toMatchObject({ gate: true, signIn: true });
    account.st.email = 'ada@example.com';
    expect(await beta.gateStatus()).toMatchObject({ gate: false, signedIn: true });
    beta.stop();
  });

  it('never asks an active account for a code on a second Mac, where nothing is stored yet', async () => {
    const { beta, settings } = make({ edition: 'cloud', account: fakeAccount(), settings: {} });
    expect((await beta.gateStatus()).gate).toBe(false);
    expect(settings.beta?.code).toBeUndefined();
    beta.stop();
  });

  it('opens offline with a stored session the way the last answer for that account did', async () => {
    const settings = { access: { production: { active: true, email: 'ada@example.com', checkedAt: 1 } } };
    const { beta } = make({ edition: 'cloud', account: fakeAccount({ offline: true }), settings });
    expect(await beta.gateStatus()).toMatchObject({ gate: false, offline: true });
    const closed = make({ edition: 'cloud', account: fakeAccount({ offline: true }), settings: { access: { production: { active: false, email: 'ada@example.com', checkedAt: 1 } } } }).beta;
    expect((await closed.gateStatus()).gate).toBe(true);
    // another account never inherits the answer
    const other = make({ edition: 'cloud', environment: 'development', account: fakeAccount({ offline: true }), settings: { access: { development: { active: true, email: 'rick@example.com', checkedAt: 1 } } } }).beta;
    expect((await other.gateStatus()).gate).toBe(true);
    beta.stop();
  });

  it('keeps the gate down in both environments on a project without account_access, the owner included', async () => {
    for (const environment of ['production', 'development']) {
      const { beta } = make({ edition: 'cloud', environment, account: fakeAccount({ missing: true, access: {} }) });
      expect((await beta.gateStatus()).gate).toBe(false);
      beta.stop();
    }
  });

  it('reads no answer and no earlier one as production open, development closed', async () => {
    const prod = make({ edition: 'cloud', account: fakeAccount({ offline: true }) }).beta;
    expect((await prod.gateStatus()).gate).toBe(false);
    prod.stop();
    const dev = make({ edition: 'cloud', environment: 'development', account: fakeAccount({ offline: true }) }).beta;
    expect((await dev.gateStatus()).gate).toBe(true);
  });

  it('asks a signed-out install to sign in even when an earlier version stored an accepted code', async () => {
    const account = fakeAccount({ email: null });
    const { beta } = make({ edition: 'cloud', account, settings: { beta: { code: 'ABCD-EFGH', plan: 'free', email: 'ada@example.com' } } });
    expect(await beta.gateStatus()).toMatchObject({ gate: true, signIn: true, signedIn: false, code: 'ABCD-EFGH' });
    expect(account.access).not.toHaveBeenCalled();
  });

  it('asks the account once someone is signed in, stored code or not, so a revoked environment takes effect', async () => {
    const stored = { beta: { code: 'ABCD-EFGH', plan: 'free', email: 'ada@example.com' } };
    // the backfill gave every existing account production, so the account behind a stored code stays in
    const kept = make({ edition: 'cloud', account: fakeAccount(), settings: structuredClone(stored) }).beta;
    expect(await kept.gateStatus()).toMatchObject({ gate: false, signedIn: true });
    kept.stop();
    const account = fakeAccount({ access: {} });
    const revoked = make({ edition: 'cloud', account, settings: structuredClone(stored) }).beta;
    expect(await revoked.gateStatus()).toMatchObject({ gate: true, signedIn: true, account: 'ada@example.com' });
    expect(account.access).toHaveBeenCalledWith('production');
  });

  it('still keeps a code the relay accepted with no account signed in, and the email it was issued to', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, plan: 'cloud', email: 'Ada@Example.com' }) }));
    const { beta, settings } = make({ edition: 'cloud', fetchImpl, account: fakeAccount({ email: null }) });
    expect(await beta.check('abcd-efgh')).toMatchObject({ ok: true, email: 'ada@example.com' });
    expect(settings.beta).toMatchObject({ code: 'ABCD-EFGH', email: 'ada@example.com' });
    beta.stop();
  });

  it('ignores an email in the answer in the open-source edition', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, plan: 'free', email: 'ada@example.com' }) }));
    const { beta, settings } = make({ edition: 'local', fetchImpl });
    const r = await beta.check('abcd-efgh');
    expect(r.email).toBeNull();
    expect(settings.beta.email).toBeNull();
    beta.stop();
  });
});

describe('the heartbeat', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-12T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('is due at once with no record, and a day after the last one otherwise', () => {
    const now = Date.now();
    expect(nextHeartbeatIn(null, now)).toBe(0);
    expect(nextHeartbeatIn(now - 1000, now)).toBe(HEARTBEAT_EVERY - 1000);
    expect(nextHeartbeatIn(now - 2 * HEARTBEAT_EVERY, now)).toBe(0);
  });

  it('sends nothing before a code was accepted', async () => {
    const { beta, fetchImpl } = make();
    beta.start();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_EVERY + 1);
    expect(fetchImpl).not.toHaveBeenCalled();
    beta.stop();
  });

  it('beats once on start and then once a day, recording the time of each', async () => {
    const { beta, settings, fetchImpl } = make({ settings: { beta: { code: 'ABCD-EFGH', plan: 'free' } } });
    beta.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://relay.example.com/v1/beta/heartbeat');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({ code: 'ABCD-EFGH', version: '0.2.9', edition: 'local', environment: 'production' });
    expect(fetchImpl.mock.calls[0][1].headers.authorization).toBeUndefined();
    expect(settings.beta.lastHeartbeatAt).toBeGreaterThanOrEqual(Date.now() - 1);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_EVERY - 10);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    beta.stop();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_EVERY * 2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('runs one cycle however often start() is called, including through the gate accepting a code', async () => {
    const { beta, fetchImpl } = make();
    beta.start();
    beta.start();
    const r = await beta.handlers['beta-check']('ABCD-EFGH');
    expect(r.ok).toBe(true);
    expect(r.status.gate).toBe(false);
    beta.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl.mock.calls.map((c) => c[0].split('/').pop())).toEqual(['check', 'heartbeat']);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_EVERY + 1);
    expect(fetchImpl.mock.calls.filter((c) => c[0].endsWith('heartbeat'))).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_EVERY + 1);
    expect(fetchImpl.mock.calls.filter((c) => c[0].endsWith('heartbeat'))).toHaveLength(3);
    beta.stop();
  });

  it('waits out the rest of the day when the last beat was recent, so a relaunch sends nothing extra', async () => {
    const { beta, fetchImpl } = make({ settings: { beta: { code: 'ABCD-EFGH', plan: 'free', lastHeartbeatAt: Date.now() - 60 * 60 * 1000 } } });
    beta.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchImpl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(23 * 60 * 60 * 1000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    beta.stop();
  });

  it('reports a signed-in Cloud install with its session token, with no code needed', async () => {
    const { beta, fetchImpl } = make({ edition: 'cloud', environment: 'development', account: fakeAccount({ access: {}, owner: true }) });
    beta.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://relay.example.com/v1/beta/heartbeat');
    expect(init.headers.authorization).toBe('Bearer tok-ada');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ edition: 'cloud', environment: 'development', version: '0.2.9' });
    expect(body.code).toBeUndefined();
    beta.stop();
  });

  it('prefers the session token over a stored code when both are there', async () => {
    const { beta, fetchImpl } = make({ edition: 'cloud', account: fakeAccount(), settings: { beta: { code: 'ABCD-EFGH', plan: 'free' } } });
    beta.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl.mock.calls[0][1].headers.authorization).toBe('Bearer tok-ada');
    beta.stop();
  });

  it('starts beating once an account signs in, rather than a day later', async () => {
    const account = fakeAccount({ email: null });
    const { beta, fetchImpl } = make({ edition: 'cloud', account });
    beta.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    account.st.email = 'ada@example.com';
    await beta.gateStatus();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    beta.stop();
  });

  it('stays quiet when the build has no gate', async () => {
    const { beta, fetchImpl } = make({ on: false, settings: { beta: { code: 'ABCD-EFGH' } } });
    beta.start();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_EVERY + 1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('gateOn in a development copy', () => {
  it('runs the real gate when the copy signs in to a hosted project', () => {
    for (const source of ['production', 'development', 'shell']) expect(gateOn({ env: {}, pkg: {}, development: true, source })).toBe(true);
  });
  it('is off on the local Supabase stack, in the open-source edition, or with QUORUM_BETA_GATE=0', () => {
    expect(gateOn({ env: {}, pkg: { quorumBetaGate: true }, development: true, source: 'local' })).toBe(false);
    expect(gateOn({ env: {}, pkg: {}, development: true, source: null })).toBe(false);
    expect(gateOn({ env: { QUORUM_BETA_GATE: '0' }, pkg: {}, development: true, source: 'production' })).toBe(false);
    expect(gateOn({ env: { QUORUM_BETA_GATE: '1' }, pkg: {}, development: true, source: 'local' })).toBe(true);
  });
  it('follows the copy when on is a function, as main.js passes it', async () => {
    let source = 'local';
    const { beta } = make({ on: () => gateOn({ env: {}, development: true, source }) });
    expect(beta.status().on).toBe(false);
    source = 'production';
    expect(beta.status()).toMatchObject({ on: true, gate: true });
  });
});
