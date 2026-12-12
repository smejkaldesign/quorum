import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SESSION_HOURS, createChallenges, hashToken, newToken } from '../passkeys.js';

describe('passkey sessions', () => {
  it('tokens are long, unique and stored only as their hash', () => {
    const a = newToken(); const b = newToken();
    assert.ok(a.length >= 40);
    assert.notEqual(a, b);
    assert.match(hashToken(a), /^[0-9a-f]{64}$/);
    assert.equal(hashToken(a), hashToken(a));
    assert.notEqual(hashToken(a), hashToken(b));
    assert.equal(SESSION_HOURS, 12);
  });
  it('a challenge is handed out once and forgotten after five minutes', () => {
    let t = 0;
    const c = createChallenges({ now: () => t });
    c.put('u1', 'login', 'abc');
    assert.equal(c.take('u1', 'register'), null);
    assert.equal(c.take('u1', 'login'), 'abc');
    assert.equal(c.take('u1', 'login'), null);
    c.put('u1', 'login', 'def');
    t = 5 * 60 * 1000 + 1;
    assert.equal(c.take('u1', 'login'), null);
  });
});

describe('passkey verify errors', () => {
  it('answer a fixed sentence and keep the library detail in the log', async () => {
    const { passkeyRoutes } = await import('../passkeys.js');
    const { fakeAnon, fakeDb } = await import('./helpers.js');
    const logged = [];
    const clients = { anon: fakeAnon({ tok: { id: 'owner-1', email: 'owner@example.com' } }), db: fakeDb({ tables: { platform_owners: [{ user_id: 'owner-1' }], platform_passkeys: [] } }) };
    const routes = passkeyRoutes({ clients, config: { passkey: { rpId: 'admin.example.com' }, corsOrigins: ['https://admin.example.com'] }, log: (event, data) => logged.push({ event, data }) });
    const call = async (path, body) => {
      const listeners = {};
      const req = { method: 'POST', headers: { authorization: 'Bearer tok' }, socket: { remoteAddress: '127.0.0.1' }, on: (ev, fn) => { listeners[ev] = fn; return req; }, destroy() {} };
      setTimeout(() => { listeners.data?.(Buffer.from(JSON.stringify(body))); listeners.end?.(); }, 0);
      const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = String(b ?? ''); this.done(); } };
      const done = new Promise((r) => { res.done = r; });
      await routes[path](req, res);
      await done;
      return { status: res.status, body: JSON.parse(res.body) };
    };
    assert.equal((await call('/v1/platform/passkey/register-options', {})).status, 200);
    const r = await call('/v1/platform/passkey/register', { response: { id: 'x', rawId: 'x', type: 'public-key', response: { clientDataJSON: 'bad', attestationObject: 'bad' } } });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'The passkey could not be verified.');
    const detail = logged.find((l) => l.event === 'passkey_verify_error');
    assert.equal(detail.data.step, 'register');
    assert.ok(detail.data.message.length > 0, 'the library message is logged');
  });
});
