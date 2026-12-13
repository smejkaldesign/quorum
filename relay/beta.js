// The beta gate for every install, both editions. The app asks once with its access code (POST /v1/beta/check) and
// then reports a heartbeat (POST /v1/beta/heartbeat) carrying the code, a machine id, the app version and the
// environment it runs in. The relay reads and writes access_codes and beta_installs with the service role. In the
// open-source edition a code is held by the first Mac that enters it in each environment it opens and stays bound to
// that Mac. In the Cloud edition the account is the identity: the code is not tied to a Mac, and the Cloud sign-in
// redeems it by the account email, one account per code (migrations 0009, 0018). A code opens production, development
// or both (migration 0051); a build that sends no environment is an installed app, so production. A signed-in Cloud
// install sends its session token with the heartbeat instead of a code, and is recorded by account, Mac and
// environment, the platform owner included. Both routes are public and rate limited per connection; a signed-in
// heartbeat also per account.
import { RelayError, bearer, verifyToken } from './lib/auth.js';
import { readJson } from './summary.js';
import { CODE, EMAIL, clientAddress, corsHeaders, createLimiter, json } from './platform.js';

const EDITIONS = ['local', 'cloud'];
const ENVIRONMENTS = ['production', 'development'];

// the pieces both routes read the same way
export const cleanCode = (v) => { const code = String(v ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(); if (!CODE.test(code)) throw new RelayError('bad_request', 'That is not an access code.', 400); return code; };
export const cleanMachine = (v) => { const id = String(v ?? '').trim().slice(0, 120); if (!id) throw new RelayError('bad_request', 'The machine id is missing.', 400); return id; };
export const cleanVersion = (v) => String(v ?? '').trim().slice(0, 40) || null;
// the environment the app runs in; an older build sends none and is an installed app
export const cleanEnvironment = (v) => {
  const e = String(v ?? '').trim().toLowerCase();
  if (!e) return 'production';
  if (!ENVIRONMENTS.includes(e)) throw new RelayError('bad_request', 'The environment is production or development.', 400);
  return e;
};
// whether a code opens an environment; a row read before migration 0051 has no environment and opens production
export const covers = (row, environment) => { const e = row?.environment ?? 'production'; return e === 'both' || e === environment; };

// the check request as the store wants it: the edition one of two, the email kept only when it is one
export function cleanCheck(b = {}) {
  const code = cleanCode(b.code);
  const machineId = cleanMachine(b.machineId);
  const edition = String(b.edition ?? '').trim().toLowerCase();
  if (!EDITIONS.includes(edition)) throw new RelayError('bad_request', 'The edition is local or cloud.', 400);
  const email = String(b.email ?? '').trim().toLowerCase();
  return { code, machineId, edition, version: cleanVersion(b.version), email: EMAIL.test(email) ? email : null, environment: cleanEnvironment(b.environment) };
}
export const cleanHeartbeat = (b = {}) => ({ code: cleanCode(b.code), machineId: cleanMachine(b.machineId), version: cleanVersion(b.version), environment: cleanEnvironment(b.environment) });
// a signed-in heartbeat names no code: the token says who, the body which Mac, edition and environment
export function cleanSignedHeartbeat(b = {}) {
  const edition = String(b.edition ?? 'cloud').trim().toLowerCase();
  return { machineId: cleanMachine(b.machineId), version: cleanVersion(b.version), edition: EDITIONS.includes(edition) ? edition : 'cloud', environment: cleanEnvironment(b.environment) };
}

// the installs of a code in one environment; rows from before migration 0051 are production
const inEnvironment = (installs, environment) => installs.filter((i) => (i.environment ?? 'production') === environment);

// the Mac that holds a free code in an environment: redeemed_machine_id in production (0018), development_machine_id
// in development (0051). A row read before 0051 has no development column and nobody holds it there
const HOLDER = { production: 'redeemed_machine_id', development: 'development_machine_id' };
export const holderOf = (row, environment = 'production') => row?.[HOLDER[environment] ?? HOLDER.production] ?? null;

// whether this Mac already holds the code in this environment: the holding Mac, or an install row for it there. A
// development copy and the installed app on one Mac report different machine ids, so one code that opens both is held
// once in each
export const boundTo = (row, installs, machineId, environment = 'production') =>
  holderOf(row, environment) === machineId || inEnvironment(installs, environment).some((i) => i.machine_id === machineId);

const USED = 'That access code is already in use on another Mac.';
const WRONG = {
  production: 'That access code is for a development copy of Quorum. Ask for a code for the installed app.',
  development: 'That access code is for the installed Quorum. Ask for a code for a development copy.',
};

// the decision, with no database in sight: a code row, the installs already on it, and what the app sent. Expiry
// counts at first use only; a Mac the code is already bound to stays admitted. Revocation always counts, and so does
// the environment the code opens.
export function betaDecision({ row, installs = [], machineId, edition, environment = 'production', now = Date.now() }) {
  if (!row) return { ok: false, reason: 'unknown', message: 'That access code is not valid.' };
  if (row.revoked_at) return { ok: false, reason: 'revoked', message: 'That access code was revoked.' };
  if (!covers(row, environment)) return { ok: false, reason: 'wrong_environment', message: WRONG[environment] ?? WRONG.production };
  const plan = row.plan === 'cloud' ? 'cloud' : 'free';
  const expired = new Date(row.expires_at).getTime() <= now;
  // the Cloud edition: the account sign-in is the identity, so the code is not tied to a Mac. A live code, or one an
  // account already redeemed, is admitted on any Mac; the sign-up trigger (auth_user_gate, migration 0018) keeps one
  // account per code. Any email an older build sends is ignored.
  if (edition === 'cloud') {
    if (expired && !row.redeemed_at) return { ok: false, reason: 'expired', message: 'That access code has expired. Ask for a new one.' };
    return { ok: true, plan, bind: false };
  }
  // the open-source edition: one code, one Mac per environment. The first Mac holds it and the same Mac checking again
  // is admitted; expiry counts at first use only. The hold is written by a conditional update (redeemLocal), so two
  // Macs racing for one code in one environment cannot both win
  const bound = boundTo(row, installs, machineId, environment);
  if (!bound && expired) return { ok: false, reason: 'expired', message: 'That access code has expired. Ask for a new one.' };
  const held = inEnvironment(installs, environment).some((i) => i.edition !== 'cloud') || !!holderOf(row, environment);
  if (!bound && held) return { ok: false, reason: 'used', message: USED };
  return { ok: true, plan, bind: !holderOf(row, environment) };
}

// what a heartbeat may do: touch a known install of a live code; a revoked code is refused, an expired one too
// unless this Mac already holds it
export function heartbeatDecision({ row, installs = [], machineId, environment = 'production', now = Date.now() }) {
  if (!row) return { ok: false, reason: 'unknown' };
  if (row.revoked_at) return { ok: false, reason: 'revoked' };
  if (!covers(row, environment)) return { ok: false, reason: 'wrong_environment' };
  const bound = boundTo(row, installs, machineId, environment);
  if (!bound) return { ok: false, reason: 'unknown' };
  if (new Date(row.expires_at).getTime() <= now && !inEnvironment(installs, environment).some((i) => i.machine_id === machineId) && holderOf(row, environment) !== machineId) return { ok: false, reason: 'expired' };
  return { ok: true };
}

// a column or table the project does not have yet: the relay can deploy before migration 0051 is applied, and then
// reads every code and install as production
export const missingColumn = (error) => ['42703', 'PGRST204'].includes(String(error?.code ?? '')) || /column .* does not exist|could not find the .* column/i.test(String(error?.message ?? ''));
export const missingTable = (error) => ['42P01', 'PGRST205'].includes(String(error?.code ?? '')) || /relation .* does not exist|could not find the table/i.test(String(error?.message ?? ''));

// the reads and writes, on the service role client; tests pass a stand-in. `environments` turns false on the first
// missing column and stays so for this process
export function betaStore(db) {
  let environments = true;
  const fail = (message) => new RelayError('server', message, 500);
  // runs `withEnv`, and once the project answers that the 0051 columns are missing, `without` from then on
  const read = async (withEnv, without) => {
    if (environments) {
      const r = await withEnv();
      if (!r.error || !missingColumn(r.error)) return r;
      environments = false;
    }
    return without();
  };
  return {
    get environments() { return environments; },
    async code(code) {
      const q = (cols) => () => db.from('access_codes').select(cols).eq('code', code).order('issued_at', { ascending: false }).limit(1).maybeSingle();
      const { data, error } = await read(q('id, email, plan, environment, expires_at, revoked_at, redeemed_at, redeemed_machine_id, development_machine_id'), q('id, email, plan, expires_at, revoked_at, redeemed_at, redeemed_machine_id'));
      if (error) throw fail('The code could not be checked. Try again.');
      return data;
    },
    async installs(codeId) {
      const q = (cols) => () => db.from('beta_installs').select(cols).eq('code_id', codeId);
      const { data, error } = await read(q('machine_id, edition, environment'), q('machine_id, edition'));
      if (error) throw fail('The code could not be checked. Try again.');
      return data ?? [];
    },
    async upsert({ codeId, email, machineId, edition, version, environment = 'production' }) {
      const row = { code_id: codeId, email, machine_id: machineId, edition, app_version: version, last_seen: new Date().toISOString() };
      const q = (r) => () => db.from('beta_installs').upsert(r, { onConflict: 'code_id,machine_id' });
      const { error } = await read(q({ ...row, environment }), q(row));
      if (error) throw fail('The install could not be recorded. Try again.');
    },
    // a free code is held by its first Mac in each environment. The update only lands while no Mac holds the code
    // there, so two Macs racing for it cannot both win; the loser reads the row back and is told the code is in use.
    // True when this Mac holds it.
    async redeemLocal({ codeId, machineId, environment = 'production' }) {
      const col = HOLDER[environment] ?? HOLDER.production;
      const { data, error } = await db.from('access_codes').update({ redeemed_at: new Date().toISOString(), [col]: machineId }).eq('id', codeId).is(col, null).select('id');
      if (error) throw fail('The install could not be recorded. Try again.');
      if ((data ?? []).length > 0) return true;
      const again = await db.from('access_codes').select(col).eq('id', codeId).maybeSingle();
      if (again.error) throw fail('The install could not be recorded. Try again.');
      return again.data?.[col] === machineId;
    },
    async touch({ codeId, machineId, version, environment = 'production' }) {
      const patch = { last_seen: new Date().toISOString(), ...(version ? { app_version: version } : {}) };
      const q = (byEnv) => () => { const b = db.from('beta_installs').update(patch).eq('code_id', codeId).eq('machine_id', machineId); return (byEnv ? b.eq('environment', environment) : b).select('id'); };
      // before 0051 every install is production, so a development heartbeat has nothing to touch
      const { data, error } = await read(q(true), environment === 'production' ? q(false) : async () => ({ data: [], error: null }));
      if (error) throw fail('The heartbeat could not be recorded.');
      return (data ?? []).length > 0;
    },
    // whether an account may use an environment: the platform owner always, anyone else with a live
    // account_environments row (migration 0051). Before 0051 nobody is recorded this way
    async accountActive({ userId, environment }) {
      const owner = await db.from('platform_owners').select('user_id').eq('user_id', userId).maybeSingle();
      if (owner.error) throw fail('The heartbeat could not be recorded.');
      if (owner.data) return true;
      const { data, error } = await db.from('account_environments').select('id').eq('user_id', userId).eq('environment', environment).is('revoked_at', null).limit(1);
      if (error) { if (missingTable(error) || missingColumn(error)) return false; throw fail('The heartbeat could not be recorded.'); }
      return (data ?? []).length > 0;
    },
    // a signed-in install: one row per account, Mac and environment, created on its first heartbeat (migration 0051).
    // False when the project has no such columns yet
    async touchAccount({ userId, email, machineId, edition, environment, version }) {
      const { error } = await db.from('beta_installs').upsert({ user_id: userId, email, machine_id: machineId, edition, environment, app_version: version, last_seen: new Date().toISOString() }, { onConflict: 'user_id,machine_id,environment' });
      if (error) { if (missingColumn(error)) return false; throw fail('The heartbeat could not be recorded.'); }
      return true;
    },
  };
}

// a code check is rare, a heartbeat routine; each has its own bucket per connection, read before anything the body
// says, so a caller cannot get a fresh bucket by sending a new machine id. A signed-in heartbeat also has a bucket per
// account once its token is verified: one install beats once a day, so this leaves room for many Macs and both
// environments
const checkLimiter = createLimiter({ max: 30 });
const heartbeatLimiter = createLimiter({ max: 600 });
const accountLimiter = createLimiter({ max: 60 });

const refuse = (res, err, cors, log, what) => {
  const status = err instanceof RelayError ? err.status : 500;
  log(`${what}_failed`, { status, message: err.message });
  json(res, status, { ok: false, reason: err.code ?? 'server', error: err instanceof RelayError ? err.message : 'Something went wrong. Try again.' }, cors);
};

export async function handleBetaCheck(req, res, { clients, config, log = () => {}, store = betaStore(clients.db) }) {
  const cors = corsHeaders(req.headers.origin, config.corsOrigins);
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  try {
    if (req.method !== 'POST') throw new RelayError('bad_request', 'POST only.', 405);
    if (!checkLimiter.allow(clientAddress(req))) throw new RelayError('rate_limit', 'Too many attempts. Try again in an hour.', 429);
    const b = await readJson(req, 16 * 1024);
    const c = cleanCheck(b);
    const row = await store.code(c.code);
    const installs = row ? await store.installs(row.id) : [];
    const d = betaDecision({ row, installs, machineId: c.machineId, edition: c.edition, environment: c.environment });
    if (!d.ok) { log('beta_refused', { reason: d.reason, edition: c.edition, environment: c.environment }); return json(res, 200, { ok: false, reason: d.reason, error: d.message }, cors); }
    // bind before recording the install, so a Mac that lost the race leaves no row behind
    if (d.bind && !(await store.redeemLocal({ codeId: row.id, machineId: c.machineId, environment: c.environment }))) {
      log('beta_refused', { reason: 'used', edition: c.edition, race: true });
      return json(res, 200, { ok: false, reason: 'used', error: USED }, cors);
    }
    await store.upsert({ codeId: row.id, email: row.email, machineId: c.machineId, edition: c.edition, version: c.version, environment: c.environment });
    log('beta_admitted', { plan: d.plan, edition: c.edition, environment: c.environment, version: c.version, bound: d.bind });
    // the Cloud edition signs up as the person the code was issued to, so the answer names that email while no account
    // has redeemed the code yet; the code is the secret that unlocks it, and a refused code never reveals it
    json(res, 200, { ok: true, plan: d.plan, ...(c.edition === 'cloud' && row.email && !row.redeemed_at ? { email: row.email } : {}) }, cors);
  } catch (err) { refuse(res, err, cors, log, 'beta_check'); }
}

// a heartbeat with a Bearer token is a signed-in Cloud install, recorded by account when that account may use the
// environment it reports (the platform owner always); without one it is the code heartbeat as before. A token the
// project refuses is a 401, never a silent fall back to the code
export async function handleBetaHeartbeat(req, res, { clients, config, log = () => {}, store = betaStore(clients.db), verify = (token) => verifyToken(clients.anon, token) }) {
  const cors = corsHeaders(req.headers.origin, config.corsOrigins);
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  try {
    if (req.method !== 'POST') throw new RelayError('bad_request', 'POST only.', 405);
    if (!heartbeatLimiter.allow(clientAddress(req))) throw new RelayError('rate_limit', 'Too many heartbeats. Slow down.', 429);
    const b = await readJson(req, 16 * 1024);
    const token = bearer(req.headers.authorization);
    if (token) {
      const s = cleanSignedHeartbeat(b);
      const user = await verify(token);
      if (!accountLimiter.allow(user.userId)) throw new RelayError('rate_limit', 'Too many heartbeats. Slow down.', 429);
      if (!(await store.accountActive({ userId: user.userId, environment: s.environment }))) return json(res, 200, { ok: false, reason: 'inactive' }, cors);
      const seen = await store.touchAccount({ userId: user.userId, email: user.email ? String(user.email).toLowerCase() : null, ...s });
      return json(res, 200, seen ? { ok: true } : { ok: false, reason: 'unsupported' }, cors);
    }
    const h = cleanHeartbeat(b);
    const row = await store.code(h.code);
    const installs = row ? await store.installs(row.id) : [];
    const d = heartbeatDecision({ row, installs, machineId: h.machineId, environment: h.environment });
    if (!d.ok) return json(res, 200, { ok: false, reason: d.reason }, cors);
    const seen = await store.touch({ codeId: row.id, machineId: h.machineId, version: h.version, environment: h.environment });
    json(res, 200, seen ? { ok: true } : { ok: false, reason: 'unknown' }, cors);
  } catch (err) { refuse(res, err, cors, log, 'beta_heartbeat'); }
}

// the privacy policy keeps each install's record for 12 months after its last report (last_seen); this deletes older
// rows. createBetaInstallsPurge runs it daily, the same way the error and issue report purges run
export const INSTALLS_PURGE_EVERY_MS = 24 * 60 * 60 * 1000;
export const installsCutoff = (now = new Date()) => { const d = new Date(now); d.setUTCMonth(d.getUTCMonth() - 12); return d.toISOString(); };

export function createBetaInstallsPurge({ db, log = () => {}, everyMs = INSTALLS_PURGE_EVERY_MS, now = () => new Date() }) {
  let timer = null;
  async function run() {
    try {
      const { count, error } = await db.from('beta_installs').delete({ count: 'exact' }).lt('last_seen', installsCutoff(now()));
      if (error) throw new Error(error.message || 'beta_installs purge failed');
      if (count) log('beta_installs_purged', { deleted: count });
      return { deleted: count ?? 0 };
    } catch (err) { log('beta_installs_purge_failed', { message: err.message }); return null; }
  }
  return {
    run,
    start() { if (timer) return; run(); timer = setInterval(run, everyMs); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
  };
}
