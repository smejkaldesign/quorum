// The beta gate: while Quorum is in early beta, an install needs access before it does anything. The open-source
// edition checks an access code with the relay (POST /v1/beta/check) and keeps it in settings with an anonymous
// machine id. The Cloud edition signs in first and then asks the account (account_access, migration 0051) whether it
// may use the environment this copy runs in; an account that may not enters a code for its own email, which the
// database redeems without signing out (access_code_activate). Once a day the install reports to the relay (POST
// /v1/beta/heartbeat) so active installs can be counted: a signed-in Cloud install with its session token, an install
// with a code with that code. An install that stored an accepted code before this change keeps working while signed
// out; once signed in, the account's access decides.
// Pure Node: the main process registers it; the tests call it with fake fetch, account and timers.
import { randomUUID } from 'node:crypto';
import { CODE, LENGTH_MESSAGE, definiteRefusal, normalizeCode } from './betaCode.js';
import { relayFetch, unreachable } from './relayUrl.js';

export const HEARTBEAT_EVERY = 24 * 60 * 60 * 1000;
export { normalizeCode };

// the build-time switch. QUORUM_BETA_GATE in the environment wins (0, false, off, no turn it off; anything else on).
// A development copy runs the gate when it signs in to a hosted project (`source` is the account config of a Cloud
// copy, ee/account.js resolveCloudConfig) and leaves it off on the local Supabase stack and in the open-source
// edition, which has no account. A packaged build runs it only when the official release wrote quorumBetaGate: true
// into its package.json (.github/workflows/release.yml), so a build from source has no gate.
export function gateOn({ env = process.env, pkg = {}, development = false, source = null } = {}) {
  const v = String(env.QUORUM_BETA_GATE ?? '').trim().toLowerCase();
  if (v) return !['0', 'false', 'off', 'no'].includes(v);
  if (development) return typeof source === 'string' && source !== '' && source !== 'local';
  return pkg.quorumBetaGate === true;
}

// what the renderer sees from settings alone: whether the gate stands, the accepted code, its plan and the email it
// was issued to (Cloud edition only), and the id this install reports under
export function betaState(settings, on) {
  const b = settings.beta ?? {};
  return { gate: on === true && !b.code, on: on === true, code: b.code ?? null, plan: b.plan ?? null, email: b.email ?? null, acceptedAt: b.acceptedAt ?? null, machineId: settings.machineId ?? null, lastHeartbeatAt: b.lastHeartbeatAt ?? null };
}

// how long until the next heartbeat is due: at once when none was sent, otherwise a day after the last one
export const nextHeartbeatIn = (lastAt, now = Date.now()) => (lastAt ? Math.max(0, lastAt + HEARTBEAT_EVERY - now) : 0);

// what an account reads as when the server gives no answer and there is no earlier one for this account. Every account
// that existed before 0051 holds production, so production admits it as before; development stays closed until the
// account has been checked once. A project without account_access at all (0051 not applied) is a different case: it
// cannot tell anyone apart, so the gate stays down in both environments
export const unknownAccess = (environment) => environment === 'production';

const ENV_NAMES = { production: 'the installed Quorum', development: 'a development copy' };
export const environmentName = (e) => ENV_NAMES[e] ?? e;
// the sentence for a code that the account redeemed but that opens only the other environment
export const otherEnvironment = (environment) => `That code opens ${environmentName(environment === 'production' ? 'development' : 'production')}. This copy needs a code for ${environmentName(environment)}.`;

export const CHECK_TIMEOUT = 15000;
export const OFFLINE = 'Quorum could not reach the server. Try again.';

// `source` is which Supabase config the account runs on (relayUrl.js): a copy on the local stack talks to a relay on
// this Mac, everything else to Quorum's, with its fallback address tried on a connection-level failure. `on` is a
// boolean or a function, so a development copy that switches between the local stack and the hosted project follows.
// `environment` is production or development (edition.js ENV).
// `account` (Cloud edition only) is { email(), access(environment), activate(code), token() }: the signed-in email or
// null, the account_access answer ({ active, owner, plan, environments }, { missing: true } when the project has no
// such function, { offline: true } or { error }), the access_code_activate answer, and the session's access token.
export function createBeta({ settings, saveSettings = () => {}, account = null, on = true, edition = 'local', environment = 'production', version = '0.0.0', source = () => 'production', env = process.env, fetchImpl = globalThis.fetch, log = () => {}, now = Date.now, timers = { set: setTimeout, clear: clearTimeout }, timeout = CHECK_TIMEOUT }) {
  const isOn = () => (typeof on === 'function' ? on() : on) === true;
  const machineId = () => {
    if (!settings.machineId) { settings.machineId = randomUUID(); saveSettings(); }
    return settings.machineId;
  };
  const post = async (path, body, { ms = null, token = null } = {}) => {
    const signal = ms && typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
    const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const res = await relayFetch(path, { method: 'POST', headers, body: JSON.stringify(body), ...(signal ? { signal } : {}) }, { env, source, fetchImpl });
    const json = await res.json().catch(() => ({}));
    if (!res.ok && json.ok === undefined) throw new Error(json.error || json.reason || `The relay answered ${res.status}`);
    return json;
  };
  const status = () => ({ ...betaState(settings, isOn()), environment });
  const accountEmail = async () => {
    if (!account) return null;
    try { const e = await account.email(); return e ? String(e).toLowerCase() : null; } catch (err) { log('beta account', err?.message ?? err); return null; }
  };

  // the account's access to this environment, with the last answer kept per environment so an offline launch with a
  // stored session opens the way it did last time. The cache names the account, so another sign-in never inherits it
  const remember = (active, email) => {
    settings.access = { ...(settings.access ?? {}), [environment]: { active, email, checkedAt: now() } };
    saveSettings();
  };
  async function accountAccess(email) {
    let r;
    try { r = await account.access(environment); } catch (err) { r = { offline: unreachable(err), error: String(err?.message ?? err) }; }
    if (r && typeof r.active === 'boolean') {
      remember(r.active, email);
      return { active: r.active, owner: r.owner === true, environments: Array.isArray(r.environments) ? r.environments : [] };
    }
    if (r?.missing) { log('beta', 'the project has no account_access (migration 0051); the gate stays down'); return { active: true, environments: [], missing: true }; }
    log('beta access', r?.error ?? 'no answer');
    const last = settings.access?.[environment];
    if (last && last.email === email) return { active: last.active === true, environments: [], offline: true };
    return { active: unknownAccess(environment), environments: [], offline: true };
  }

  // the renderer's reading. Local edition: settings alone. Cloud: while no account is signed in, a stored accepted code
  // from before sign-in came first keeps the gate down and anything else asks for sign-in; once an account is signed
  // in, its own access to this environment decides, stored code or not, so platform_revoke_environment reaches it.
  // Every account that existed before 0051 holds production (the backfill), so a stored code's account stays in
  let wasSignedIn = false;
  async function gateStatus() {
    const s = status();
    if (!s.on || !account) return s;
    const email = await accountEmail();
    // Cloud signs in first: a code an earlier version stored only keeps the heartbeat going, it never stands in for an account
    if (!email) { wasSignedIn = false; return { ...s, gate: true, signIn: true, signedIn: false }; }
    const a = await accountAccess(email);
    // a sign-in starts the heartbeat for this account at once rather than a day later
    if (!wasSignedIn) { wasSignedIn = true; if (a.active) start(); }
    return { ...s, gate: !a.active, signIn: false, signedIn: true, account: email, owner: a.owner === true, environments: a.environments, offline: a.offline === true };
  }

  // a signed-in Cloud account enters a code for its own email: the database redeems it and adds the environments it
  // opens. Nothing is stored on this Mac and nobody is signed out
  async function activate(code, email) {
    let r;
    try { r = await account.activate(code); } catch (err) { r = { error: unreachable(err) ? OFFLINE : String(err?.message || 'That code could not be checked.'), offline: unreachable(err) }; }
    if (!r || r.error) return { ok: false, refused: !r?.offline, reason: r?.error || 'That access code is not valid for this account.' };
    const a = await accountAccess(email);
    if (!a.active) return { ok: false, refused: true, reason: otherEnvironment(environment) };
    log('beta', 'code activated for the signed-in account');
    return { ok: true, plan: r.plan ?? null, email, environments: a.environments };
  }

  // the code the person typed, and nothing else. `reason` is the sentence to show; `refused` is true when the code
  // itself was turned down (so the screen clears it) and false when the server could not be reached or answered with
  // an error. Without a signed-in account the relay says whether the code is good and which plan it carries, and an
  // accepted code is kept
  async function check(code) {
    const c = normalizeCode(code);
    if (!CODE.test(c)) return { ok: false, refused: true, reason: LENGTH_MESSAGE };
    const signedIn = await accountEmail();
    if (signedIn) return activate(c, signedIn);
    try {
      const r = await post('/v1/beta/check', { code: c, machineId: machineId(), edition, version, environment }, { ms: timeout });
      if (r.ok !== true) return { ok: false, refused: definiteRefusal(r.reason), reason: r.error || r.reason || 'That code was not accepted.' };
      const email = edition === 'cloud' && typeof r.email === 'string' && r.email ? r.email.toLowerCase() : null;
      settings.beta = { ...(settings.beta ?? {}), code: c, plan: r.plan ?? 'free', email, acceptedAt: new Date(now()).toISOString() };
      saveSettings();
      log('beta', 'code accepted', r.plan ?? 'free');
      return { ok: true, plan: settings.beta.plan, email };
    } catch (err) {
      log('beta check', err?.message ?? err);
      const offline = unreachable(err) || err?.name === 'TimeoutError' || err?.name === 'AbortError';
      return { ok: false, refused: false, reason: offline ? OFFLINE : String(err?.message || 'That code could not be checked.') };
    }
  }

  // once per launch and once a day while running. A signed-in Cloud install reports with its session token, so the
  // platform owner, who has no code, is counted too; otherwise an accepted code reports; with neither nothing is sent
  async function heartbeat() {
    if (!isOn()) return { ok: false, skipped: true };
    let token = null;
    if (account?.token) { try { token = await account.token(); } catch (err) { log('beta token', err?.message ?? err); } }
    const code = settings.beta?.code ?? null;
    if (!token && !code) return { ok: false, skipped: true };
    try {
      const body = { machineId: machineId(), version, edition, environment, ...(token ? {} : { code }) };
      const r = await post('/v1/beta/heartbeat', body, { token });
      settings.beta = { ...(settings.beta ?? {}), lastHeartbeatAt: now() };
      saveSettings();
      return { ok: r.ok === true };
    } catch (err) { log('beta heartbeat', err?.message ?? err); return { ok: false }; }
  }

  // one timer at a time: arm() clears whatever is pending, so start() can be called again without a second cycle
  let timer = null;
  let stopped = false;
  const clear = () => { if (timer) timers.clear(timer); timer = null; };
  const tick = async () => {
    timer = null;
    if (stopped) return;
    await heartbeat();
    if (!stopped && !timer) arm(HEARTBEAT_EVERY);
  };
  const arm = (ms) => { clear(); timer = timers.set(tick, ms); timer?.unref?.(); };
  // the schedule: the first beat waits for a day after the last recorded one, so a relaunch within the day sends nothing
  function start() {
    stopped = false;
    if (!isOn()) return;
    arm(nextHeartbeatIn(settings.beta?.lastHeartbeatAt ?? null, now()));
  }
  function stop() { stopped = true; clear(); }

  const handlers = {
    'beta-status': () => gateStatus(),
    'beta-check': async (code) => { const r = await check(code); if (r.ok) start(); return { ...r, status: await gateStatus() }; },
  };
  return { status, gateStatus, check, heartbeat, start, stop, machineId, handlers };
}

export function registerBeta({ ipcMain, settings, saveSettings, account = null, on, edition, environment, version, source, log }) {
  const beta = createBeta({ settings, saveSettings, account, on, edition, environment, version, source, log });
  for (const [name, fn] of Object.entries(beta.handlers)) ipcMain.handle(name, (_e, ...a) => fn(...a));
  beta.start();
  const s = beta.status();
  log('beta', s.on ? (s.gate ? (account ? `gate up until the account is checked (${environment})` : 'gate up, no code yet') : `code accepted (${s.plan})`) : 'gate off');
  return beta;
}
