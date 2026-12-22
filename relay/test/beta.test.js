import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { RelayError } from '../lib/auth.js';
import { betaDecision, betaStore, missingColumn, cleanCheck, cleanHeartbeat, cleanSignedHeartbeat, handleBetaCheck, handleBetaHeartbeat, heartbeatDecision } from '../beta.js';

const now = Date.parse('2026-11-12T00:00:00Z');
const row = (over = {}) => ({ id: 'c1', email: 'x@example.com', plan: 'free', expires_at: '2099-12-12T00:00:00Z', revoked_at: null, redeemed_at: null, redeemed_machine_id: null, ...over });
const expired = { expires_at: '2026-11-11T00:00:00Z' };

describe('the beta requests', () => {
  it('normalizes the code, bounds the ids and keeps a real email only', () => {
    const c = cleanCheck({ code: 'k7pq-2mx9', machineId: ' mac-1 ', edition: 'Local', version: '0.2.9', email: 'X@Example.com' });
    assert.deepEqual(c, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'local', version: '0.2.9', email: 'x@example.com', environment: 'production' });
    assert.equal(cleanCheck({ code: 'K7PQ2MX9', machineId: 'm', edition: 'cloud', email: 'nope' }).email, null);
    assert.deepEqual(cleanHeartbeat({ code: 'k7pq 2mx9', machineId: 'mac-1 ', version: '' }), { code: 'K7PQ2MX9', machineId: 'mac-1', version: null, environment: 'production' });
  });
  it('reads the environment, and an older build that sends none as production', () => {
    assert.equal(cleanCheck({ code: 'K7PQ2MX9', machineId: 'm', edition: 'local' }).environment, 'production');
    assert.equal(cleanCheck({ code: 'K7PQ2MX9', machineId: 'm', edition: 'local', environment: 'Development' }).environment, 'development');
    assert.equal(cleanHeartbeat({ code: 'K7PQ2MX9', machineId: 'm', environment: 'development' }).environment, 'development');
    assert.throws(() => cleanCheck({ code: 'K7PQ2MX9', machineId: 'm', edition: 'local', environment: 'staging' }), /production or development/);
    assert.deepEqual(cleanSignedHeartbeat({ machineId: 'mac-1', version: '0.4.0', environment: 'development' }), { machineId: 'mac-1', version: '0.4.0', edition: 'cloud', environment: 'development' });
  });
  it('refuses a bad code, a missing machine id or an unknown edition', () => {
    assert.throws(() => cleanCheck({ code: 'short', machineId: 'm', edition: 'local' }), /not an access code/);
    assert.throws(() => cleanCheck({ code: 'K7PQ2MX9', machineId: '', edition: 'local' }), /machine id/);
    assert.throws(() => cleanCheck({ code: 'K7PQ2MX9', machineId: 'm', edition: 'web' }), /local or cloud/);
    assert.throws(() => cleanHeartbeat({ code: 'K7PQ2MX9' }), /machine id/);
  });
});

describe('the check decision', () => {
  it('admits a live free code on its first Mac and asks to bind it; the same Mac again is admitted without a new bind', () => {
    assert.deepEqual(betaDecision({ row: row(), installs: [], machineId: 'mac-1', edition: 'local', now }), { ok: true, plan: 'free', bind: true });
    assert.deepEqual(betaDecision({ row: row({ redeemed_machine_id: 'mac-1', redeemed_at: '2026-11-10T00:00:00Z' }), installs: [], machineId: 'mac-1', edition: 'local', now }), { ok: true, plan: 'free', bind: false });
  });
  it('a free code bound to one Mac refuses another, and expiry no longer counts for the bound Mac', () => {
    const bound = row({ redeemed_machine_id: 'mac-1', redeemed_at: '2026-11-10T00:00:00Z', ...expired });
    assert.equal(betaDecision({ row: bound, installs: [], machineId: 'mac-2', edition: 'local', now }).reason, 'expired');
    assert.equal(betaDecision({ row: row({ redeemed_machine_id: 'mac-1', redeemed_at: '2026-11-10T00:00:00Z' }), installs: [], machineId: 'mac-2', edition: 'local', now }).reason, 'used');
    assert.equal(betaDecision({ row: bound, installs: [], machineId: 'mac-1', edition: 'local', now }).ok, true);
    assert.equal(betaDecision({ row: row(expired), installs: [{ machine_id: 'mac-1', edition: 'local' }], machineId: 'mac-1', edition: 'local', now }).ok, true);
  });
  it('a cloud check is not tied to a Mac: any Mac is admitted and nothing is bound or refused as used', () => {
    const cloud = row({ plan: 'cloud' });
    const installs = [{ machine_id: 'mac-1', edition: 'cloud' }];
    assert.deepEqual(betaDecision({ row: cloud, installs: [], machineId: 'mac-1', edition: 'cloud', now }), { ok: true, plan: 'cloud', bind: false });
    assert.deepEqual(betaDecision({ row: cloud, installs, machineId: 'mac-2', edition: 'cloud', now }), { ok: true, plan: 'cloud', bind: false });
    assert.deepEqual(betaDecision({ row: row({ redeemed_machine_id: 'mac-1' }), installs, machineId: 'mac-3', edition: 'cloud', now }), { ok: true, plan: 'free', bind: false });
  });
  it('a cloud check refuses an expired code unless an account already redeemed it, and a revoked code always', () => {
    assert.equal(betaDecision({ row: row({ plan: 'cloud', ...expired }), machineId: 'mac-1', edition: 'cloud', now }).reason, 'expired');
    assert.equal(betaDecision({ row: row({ plan: 'cloud', redeemed_at: '2026-11-01T00:00:00Z', ...expired }), machineId: 'mac-1', edition: 'cloud', now }).ok, true);
    assert.equal(betaDecision({ row: row({ plan: 'cloud', revoked_at: '2026-11-01T00:00:00Z' }), machineId: 'mac-1', edition: 'cloud', now }).reason, 'revoked');
  });
  it('ignores any email an older build sends', () => {
    assert.equal(betaDecision({ row: row({ plan: 'cloud' }), installs: [], machineId: 'mac-1', edition: 'cloud', email: 'other@example.com', now }).ok, true);
    assert.equal(betaDecision({ row: row(), installs: [], machineId: 'mac-1', edition: 'local', email: 'other@example.com', now }).ok, true);
  });
  it('a free code held by a Cloud install alone is still open to its first open-source Mac', () => {
    assert.deepEqual(betaDecision({ row: row(), installs: [{ machine_id: 'mac-9', edition: 'cloud' }], machineId: 'mac-1', edition: 'local', now }), { ok: true, plan: 'free', bind: true });
  });
  it('refuses a code that does not open the environment the app runs in', () => {
    const dev = row({ environment: 'development' });
    const r = betaDecision({ row: dev, installs: [], machineId: 'mac-1', edition: 'local', environment: 'production', now });
    assert.equal(r.reason, 'wrong_environment');
    assert.match(r.message, /development copy/);
    assert.equal(betaDecision({ row: row({ environment: 'production' }), machineId: 'mac-1', edition: 'cloud', environment: 'development', now }).reason, 'wrong_environment');
    assert.deepEqual(betaDecision({ row: dev, installs: [], machineId: 'mac-1', edition: 'local', environment: 'development', now }), { ok: true, plan: 'free', bind: true });
  });
  it('a code from before migration 0051 opens production only, and an older build without an environment is production', () => {
    assert.equal(betaDecision({ row: row(), machineId: 'mac-1', edition: 'local', now }).ok, true);
    assert.equal(betaDecision({ row: row(), machineId: 'mac-1', edition: 'local', environment: 'development', now }).reason, 'wrong_environment');
  });
  it('one code that opens both is held once in each environment: the installed app and the development copy on one Mac', () => {
    const both = row({ environment: 'both' });
    // the installed app (mac-app) takes production first and binds the code
    assert.deepEqual(betaDecision({ row: both, installs: [], machineId: 'mac-app', edition: 'local', environment: 'production', now }), { ok: true, plan: 'free', bind: true });
    const held = row({ environment: 'both', redeemed_machine_id: 'mac-app', redeemed_at: '2026-11-10T00:00:00Z' });
    const installs = [{ machine_id: 'mac-app', edition: 'local', environment: 'production' }];
    // the development copy on the same Mac reports another machine id and is admitted for development, where it binds
    assert.deepEqual(betaDecision({ row: held, installs, machineId: 'mac-dev', edition: 'local', environment: 'development', now }), { ok: true, plan: 'free', bind: true });
    const devHeld = row({ environment: 'both', redeemed_machine_id: 'mac-app', development_machine_id: 'mac-dev' });
    assert.deepEqual(betaDecision({ row: devHeld, installs, machineId: 'mac-dev', edition: 'local', environment: 'development', now }), { ok: true, plan: 'free', bind: false });
    assert.equal(betaDecision({ row: devHeld, installs, machineId: 'mac-dev-2', edition: 'local', environment: 'development', now }).reason, 'used');
    const both2 = [...installs, { machine_id: 'mac-dev', edition: 'local', environment: 'development' }];
    assert.equal(betaDecision({ row: held, installs: both2, machineId: 'mac-dev', edition: 'local', environment: 'development', now }).ok, true);
    assert.equal(betaDecision({ row: held, installs: both2, machineId: 'mac-app', edition: 'local', environment: 'production', now }).ok, true);
    // a third copy is refused in either environment
    assert.equal(betaDecision({ row: held, installs: both2, machineId: 'mac-other', edition: 'local', environment: 'development', now }).reason, 'used');
    assert.equal(betaDecision({ row: held, installs: both2, machineId: 'mac-other', edition: 'local', environment: 'production', now }).reason, 'used');
  });
  it('refuses an unknown, revoked or expired code', () => {
    assert.equal(betaDecision({ row: null, machineId: 'm', edition: 'local', now }).reason, 'unknown');
    assert.equal(betaDecision({ row: row({ revoked_at: '2026-11-01T00:00:00Z', redeemed_machine_id: 'm' }), machineId: 'm', edition: 'local', now }).reason, 'revoked');
    assert.equal(betaDecision({ row: row(expired), machineId: 'm', edition: 'local', now }).reason, 'expired');
  });
});

// a stand-in for the access_codes table: the conditional update lands only while no Mac holds the code
function fakeCodesDb(holder, devHolder = null) {
  const table = { redeemed_machine_id: holder, development_machine_id: devHolder };
  const builder = (op, patch) => {
    const filters = [];
    const b = {
      eq: () => b,
      is: (col, val) => { filters.push([col, val]); return b; },
      select: () => b,
      maybeSingle: async () => ({ data: { ...table }, error: null }),
      then: (resolve) => {
        if (op === 'update') {
          const open = filters.every(([col, val]) => table[col] === val);
          if (open) Object.assign(table, patch);
          return resolve({ data: open ? [{ id: 'c1' }] : [], error: null });
        }
        return resolve({ data: [{ ...table }], error: null });
      },
    };
    return b;
  };
  return { table, from: () => ({ update: (patch) => builder('update', patch), select: () => builder('select') }) };
}

describe('binding a free code', () => {
  it('lets the first Mac hold the code and refuses a second, even when both pass the earlier check', async () => {
    const db = fakeCodesDb(null);
    const store = betaStore(db);
    assert.equal(await store.redeemLocal({ codeId: 'c1', machineId: 'mac-1' }), true);
    assert.equal(await store.redeemLocal({ codeId: 'c1', machineId: 'mac-2' }), false);
    assert.equal(db.table.redeemed_machine_id, 'mac-1');
  });
  it('holds a code in development the same way: two Macs racing for one code there cannot both win', async () => {
    const db = fakeCodesDb('mac-app');
    const store = betaStore(db);
    const [a, b] = await Promise.all([store.redeemLocal({ codeId: 'c1', machineId: 'mac-dev-1', environment: 'development' }), store.redeemLocal({ codeId: 'c1', machineId: 'mac-dev-2', environment: 'development' })]);
    assert.deepEqual([a, b], [true, false]);
    assert.equal(db.table.development_machine_id, 'mac-dev-1');
    assert.equal(db.table.redeemed_machine_id, 'mac-app');
  });
  it('answers true for the Mac that already holds the code', async () => {
    const store = betaStore(fakeCodesDb('mac-1'));
    assert.equal(await store.redeemLocal({ codeId: 'c1', machineId: 'mac-1' }), true);
  });
});

describe('the heartbeat decision', () => {
  it('touches only a Mac the code is bound to, refuses a revoked code, and keeps a bound Mac past expiry', () => {
    const installs = [{ machine_id: 'mac-1', edition: 'local' }];
    assert.deepEqual(heartbeatDecision({ row: row(), installs, machineId: 'mac-1', now }), { ok: true });
    assert.equal(heartbeatDecision({ row: row(), installs, machineId: 'mac-9', now }).reason, 'unknown');
    assert.equal(heartbeatDecision({ row: row({ revoked_at: '2026-11-01T00:00:00Z' }), installs, machineId: 'mac-1', now }).reason, 'revoked');
    assert.equal(heartbeatDecision({ row: row(expired), installs, machineId: 'mac-1', now }).ok, true);
    assert.equal(heartbeatDecision({ row: null, installs, machineId: 'mac-1', now }).reason, 'unknown');
  });
  it('matches the environment: a development install is not touched by a production heartbeat', () => {
    const installs = [{ machine_id: 'mac-dev', edition: 'local', environment: 'development' }];
    const both = row({ environment: 'both' });
    assert.deepEqual(heartbeatDecision({ row: both, installs, machineId: 'mac-dev', environment: 'development', now }), { ok: true });
    assert.equal(heartbeatDecision({ row: both, installs, machineId: 'mac-dev', environment: 'production', now }).reason, 'unknown');
    assert.equal(heartbeatDecision({ row: row(), installs, machineId: 'mac-dev', environment: 'development', now }).reason, 'wrong_environment');
  });
});

// a request and response the handlers can read and write, and a store that remembers what it was asked
let addr = 0;
function call(handler, body, deps, headers = {}) {
  const req = new PassThrough();
  req.method = 'POST'; req.headers = { 'content-type': 'application/json', 'x-forwarded-for': `10.0.${Math.floor(addr / 250)}.${addr++ % 250}`, ...headers }; req.socket = {};
  req.end(JSON.stringify(body));
  const out = { status: 0, body: '' };
  const res = { writeHead: (s) => { out.status = s; }, end: (b) => { out.body = String(b ?? ''); } };
  return handler(req, res, deps).then(() => ({ status: out.status, body: JSON.parse(out.body || '{}') }));
}
function fakeStore(codeRow, installs = [], { bindWins = true, active = ['u-member', 'u-owner', 'u-busy'] } = {}) {
  const calls = { upserts: [], touches: [], redeems: [], accounts: [] };
  return {
    calls,
    code: async (code) => (codeRow && code === 'K7PQ2MX9' ? codeRow : null),
    installs: async () => installs,
    upsert: async (i) => { calls.upserts.push(i); },
    redeemLocal: async (r) => { calls.redeems.push(r); return bindWins; },
    touch: async (t) => { calls.touches.push(t); return installs.some((i) => i.machine_id === t.machineId); },
    accountActive: async ({ userId }) => active.includes(userId),
    touchAccount: async (a) => { calls.accounts.push(a); return true; },
  };
}
// the token check stands in for Supabase Auth: two known sessions, everything else refused as verifyToken does
const USERS = { 'tok-member': { userId: 'u-member', email: 'Member@Example.com' }, 'tok-owner': { userId: 'u-owner', email: 'owner@example.com' }, 'tok-busy': { userId: 'u-busy', email: 'busy@example.com' } };
const verify = async (token) => { if (!USERS[token]) throw new RelayError('unauthorized', 'You are signed out. Sign in again.', 401); return USERS[token]; };
const deps = (store) => ({ clients: { db: null }, config: { corsOrigins: [] }, store, verify });

describe('POST /v1/beta/check', () => {
  it('records a cloud install on a second Mac with the code row email, ignoring the email the request sent, and binds nothing', async () => {
    const store = fakeStore(row({ plan: 'cloud' }), [{ machine_id: 'mac-1', edition: 'cloud' }]);
    const r = await call(handleBetaCheck, { code: 'K7PQ-2MX9', machineId: 'mac-2', edition: 'cloud', version: '0.3.1', email: 'other@example.com' }, deps(store));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true, plan: 'cloud', email: 'x@example.com' });
    assert.deepEqual(store.calls.upserts, [{ codeId: 'c1', email: 'x@example.com', machineId: 'mac-2', edition: 'cloud', version: '0.3.1', environment: 'production' }]);
    assert.equal(store.calls.redeems.length, 0);
  });
  it('names the code email to the Cloud edition only, and never on a refusal', async () => {
    const free = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'cloud' }, deps(fakeStore(row())));
    assert.deepEqual(free.body, { ok: true, plan: 'free', email: 'x@example.com' });
    const local = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'local' }, deps(fakeStore(row())));
    assert.equal(local.body.email, undefined);
    const revoked = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'cloud' }, deps(fakeStore(row({ revoked_at: '2026-11-10T00:00:00Z' }))));
    assert.equal(revoked.body.ok, false);
    assert.equal(revoked.body.email, undefined);
    const redeemed = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'cloud' }, deps(fakeStore(row({ redeemed_at: '2026-11-10T00:00:00Z' }))));
    assert.deepEqual(redeemed.body, { ok: true, plan: 'free' });
  });
  it('a free code on its first Mac is bound before the install is recorded', async () => {
    const store = fakeStore(row());
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'local', version: '0.2.9' }, deps(store));
    assert.deepEqual(r.body, { ok: true, plan: 'free' });
    assert.deepEqual(store.calls.redeems, [{ codeId: 'c1', machineId: 'mac-1', environment: 'production' }]);
    assert.equal(store.calls.upserts.length, 1);
  });
  it('a Mac that loses the race to bind a free code is told it is in use and leaves no install row', async () => {
    const store = fakeStore(row(), [], { bindWins: false });
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-2', edition: 'local', version: '0.2.9' }, deps(store));
    assert.deepEqual(r.body, { ok: false, reason: 'used', error: 'That access code is already in use on another Mac.' });
    assert.equal(store.calls.upserts.length, 0);
  });
  it('answers ok false with a reason and writes nothing when the code is refused', async () => {
    const store = fakeStore(row({ redeemed_machine_id: 'mac-1', redeemed_at: '2026-11-10T00:00:00Z' }), [{ machine_id: 'mac-1', edition: 'local' }]);
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-2', edition: 'local' }, deps(store));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: false, reason: 'used', error: 'That access code is already in use on another Mac.' });
    assert.equal(store.calls.upserts.length, 0);
    const unknown = await call(handleBetaCheck, { code: 'ZZZZ2222', machineId: 'mac-2', edition: 'local' }, deps(store));
    assert.equal(unknown.body.reason, 'unknown');
  });
  it('refuses a code for the other environment with wrong_environment and records nothing', async () => {
    const store = fakeStore(row({ environment: 'development' }));
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'local', version: '0.4.0' }, deps(store));
    assert.equal(r.body.ok, false);
    assert.equal(r.body.reason, 'wrong_environment');
    assert.equal(store.calls.upserts.length + store.calls.redeems.length, 0);
  });
  it('a development check of a both code binds it in development and records a development install', async () => {
    const store = fakeStore(row({ environment: 'both', redeemed_machine_id: 'mac-app', redeemed_at: '2026-11-10T00:00:00Z' }), [{ machine_id: 'mac-app', edition: 'local', environment: 'production' }]);
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-dev', edition: 'local', environment: 'development' }, deps(store));
    assert.deepEqual(r.body, { ok: true, plan: 'free' });
    assert.deepEqual(store.calls.redeems, [{ codeId: 'c1', machineId: 'mac-dev', environment: 'development' }]);
    assert.equal(store.calls.upserts[0].environment, 'development');
  });
  it('a Mac that loses the development race is told the code is in use and leaves no install row', async () => {
    const store = fakeStore(row({ environment: 'development' }), [], { bindWins: false });
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-dev-2', edition: 'local', environment: 'development' }, deps(store));
    assert.deepEqual(r.body, { ok: false, reason: 'used', error: 'That access code is already in use on another Mac.' });
    assert.equal(store.calls.upserts.length, 0);
  });
  it('limits checks per connection, so a new machine id on each request gets no fresh bucket', async () => {
    const store = fakeStore(null);
    let last;
    for (let i = 0; i < 31; i++) last = await call(handleBetaCheck, { code: 'ZZZZ2222', machineId: `rotating-${i}`, edition: 'local' }, deps(store), { 'x-forwarded-for': '10.200.0.1' });
    assert.equal(last.status, 429);
  });
  it('a malformed body is a 400 with ok false', async () => {
    const r = await call(handleBetaCheck, { code: 'nope', machineId: 'mac-2', edition: 'local' }, deps(fakeStore(null)));
    assert.equal(r.status, 400);
    assert.equal(r.body.ok, false);
  });
});

describe('POST /v1/beta/heartbeat', () => {
  it('touches a known install and says so; an unknown Mac or a revoked code answers ok false with a reason and no touch', async () => {
    const store = fakeStore(row(), [{ machine_id: 'mac-1', edition: 'local' }]);
    const seen = await call(handleBetaHeartbeat, { code: 'K7PQ2MX9', machineId: 'mac-1', version: '0.3.0' }, deps(store));
    assert.deepEqual(seen.body, { ok: true });
    assert.deepEqual(store.calls.touches, [{ codeId: 'c1', machineId: 'mac-1', version: '0.3.0', environment: 'production' }]);
    const unknown = await call(handleBetaHeartbeat, { code: 'K7PQ2MX9', machineId: 'mac-9' }, deps(store));
    assert.deepEqual(unknown.body, { ok: false, reason: 'unknown' });
    const revoked = fakeStore(row({ revoked_at: '2026-11-01T00:00:00Z' }), [{ machine_id: 'mac-1', edition: 'local' }]);
    const r = await call(handleBetaHeartbeat, { code: 'K7PQ2MX9', machineId: 'mac-1' }, deps(revoked));
    assert.deepEqual(r.body, { ok: false, reason: 'revoked' });
    assert.equal(revoked.calls.touches.length, 0);
  });
  it('with a session token, records the signed-in install by account, Mac and environment, code or not', async () => {
    const store = fakeStore(row());
    const member = await call(handleBetaHeartbeat, { code: 'K7PQ2MX9', machineId: 'mac-1', version: '0.4.0', edition: 'cloud', environment: 'production' }, deps(store), { authorization: 'Bearer tok-member' });
    assert.deepEqual(member.body, { ok: true });
    // the platform owner holds no code at all
    const owner = await call(handleBetaHeartbeat, { machineId: 'mac-2', version: '0.4.0', edition: 'cloud', environment: 'development' }, deps(store), { authorization: 'Bearer tok-owner' });
    assert.deepEqual(owner.body, { ok: true });
    assert.deepEqual(store.calls.accounts, [
      { userId: 'u-member', email: 'member@example.com', machineId: 'mac-1', version: '0.4.0', edition: 'cloud', environment: 'production' },
      { userId: 'u-owner', email: 'owner@example.com', machineId: 'mac-2', version: '0.4.0', edition: 'cloud', environment: 'development' },
    ]);
    assert.equal(store.calls.touches.length, 0);
  });
  it('a token the project refuses is a 401 and records nothing', async () => {
    const store = fakeStore(row(), [{ machine_id: 'mac-1', edition: 'local' }]);
    const r = await call(handleBetaHeartbeat, { code: 'K7PQ2MX9', machineId: 'mac-1' }, deps(store), { authorization: 'Bearer forged' });
    assert.equal(r.status, 401);
    assert.equal(r.body.ok, false);
    assert.equal(store.calls.accounts.length + store.calls.touches.length, 0);
  });
  it('records a signed-in install only when the account may use that environment', async () => {
    const store = fakeStore(null, [], { active: ['u-owner'] });
    const r = await call(handleBetaHeartbeat, { machineId: 'mac-1', edition: 'cloud', environment: 'production' }, deps(store), { authorization: 'Bearer tok-member' });
    assert.deepEqual(r.body, { ok: false, reason: 'inactive' });
    assert.equal(store.calls.accounts.length, 0);
  });
  it('limits signed-in heartbeats per connection before the token is checked, and per account after', async () => {
    let verified = 0;
    const counting = { ...deps(fakeStore(null)), verify: async (t) => { verified++; return verify(t); } };
    let last;
    for (let i = 0; i < 601; i++) last = await call(handleBetaHeartbeat, { machineId: `rotating-${i}` }, counting, { authorization: 'Bearer forged', 'x-forwarded-for': '10.200.0.2' });
    assert.equal(last.status, 429);
    assert.equal(verified, 600);
    // one account from many connections and machine ids still meets its own bucket
    for (let i = 0; i < 61; i++) last = await call(handleBetaHeartbeat, { machineId: `busy-${i}` }, deps(fakeStore(null)), { authorization: 'Bearer tok-busy' });
    assert.equal(last.status, 429);
  });
});

// a project without migration 0051: every select, write or filter that names an 0051 column fails as PostgREST does
function preMigrationDb() {
  const calls = [];
  const builder = (table, op, arg) => {
    const q = { cols: null, filters: [] };
    const run = async () => {
      const text = JSON.stringify([q.cols, arg ?? null, q.filters]);
      calls.push({ table, op, text });
      if (/environment|development_machine_id|user_id/.test(text)) return { data: null, error: { code: '42703', message: `column ${table}.environment does not exist` } };
      if (table === 'access_codes') return { data: { id: 'c1', email: 'x@example.com', plan: 'free', expires_at: '2099-12-12T00:00:00Z', revoked_at: null, redeemed_at: '2026-11-10T00:00:00Z', redeemed_machine_id: 'mac-1' }, error: null };
      if (op === 'select') return { data: [{ machine_id: 'mac-1', edition: 'local' }], error: null };
      return { data: [{ id: 'i1' }], error: null };
    };
    const chain = {
      select: (cols) => { if (op === 'select') q.cols = cols; return chain; },
      eq: (col) => { q.filters.push(col); return chain; },
      is: () => chain, order: () => chain, limit: () => chain,
      maybeSingle: () => run(),
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return chain;
  };
  return { calls, from: (t) => ({ select: (c) => builder(t, 'select').select(c), update: (p) => builder(t, 'update', p), upsert: (r) => builder(t, 'upsert', r) }) };
}

describe('a relay deployed before migration 0051', () => {
  it('reads the missing column error', () => {
    assert.equal(missingColumn({ code: '42703', message: 'column access_codes.environment does not exist' }), true);
    assert.equal(missingColumn({ code: 'PGRST204', message: "Could not find the 'environment' column of 'beta_installs' in the schema cache" }), true);
    assert.equal(missingColumn({ code: '23505', message: 'duplicate key' }), false);
  });
  it('asks again without the environment, reads every code and install as production, and remembers that', async () => {
    const db = preMigrationDb();
    const store = betaStore(db);
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'local', version: '0.4.0' }, { clients: { db }, config: { corsOrigins: [] }, store });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true, plan: 'free' });
    assert.equal(store.environments, false);
    const upsert = db.calls.filter((c) => c.op === 'upsert');
    assert.equal(upsert.length, 1);
    assert.doesNotMatch(upsert[0].text, /environment/);
    const before = db.calls.length;
    assert.equal(await store.touch({ codeId: 'c1', machineId: 'mac-1', version: '0.4.0' }), true);
    assert.equal(db.calls.length, before + 1);
    assert.equal(await store.touch({ codeId: 'c1', machineId: 'mac-1', environment: 'development' }), false);
  });
  it('a development check is refused, since no code opens development before 0051', async () => {
    const db = preMigrationDb();
    const r = await call(handleBetaCheck, { code: 'K7PQ2MX9', machineId: 'mac-1', edition: 'local', environment: 'development' }, { clients: { db }, config: { corsOrigins: [] }, store: betaStore(db) });
    assert.equal(r.body.reason, 'wrong_environment');
  });
});

describe('beta install records purge', () => {
  it('deletes rows last seen more than 12 months ago and logs the count', async () => {
    const { createBetaInstallsPurge } = await import('../beta.js');
    const calls = [];
    const db = { from: (table) => ({ delete: (opts) => ({ lt: async (col, value) => { calls.push({ table, opts, col, value }); return { count: 2, error: null }; } }) }) };
    const logs = [];
    const purge = createBetaInstallsPurge({ db, log: (k, d) => logs.push([k, d]), now: () => new Date('2026-12-12T10:00:00Z') });
    assert.deepEqual(await purge.run(), { deleted: 2 });
    assert.deepEqual(calls, [{ table: 'beta_installs', opts: { count: 'exact' }, col: 'last_seen', value: '2025-12-12T10:00:00.000Z' }]);
    assert.deepEqual(logs, [['beta_installs_purged', { deleted: 2 }]]);
  });
  it('logs a failure and keeps going', async () => {
    const { createBetaInstallsPurge } = await import('../beta.js');
    const db = { from: () => ({ delete: () => ({ lt: async () => ({ count: null, error: { message: 'permission denied' } }) }) }) };
    const logs = [];
    assert.equal(await createBetaInstallsPurge({ db, log: (k, d) => logs.push([k, d]) }).run(), null);
    assert.deepEqual(logs, [['beta_installs_purge_failed', { message: 'permission denied' }]]);
  });
});
