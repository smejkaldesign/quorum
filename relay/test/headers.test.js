import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { handleAuthReturn } from '../authReturn.js';
import { setSecurityHeaders } from '../lib/headers.js';

// a real server so the check covers how Node merges setHeader with the headers a route passes to writeHead
async function serve(handler, path) {
  const server = createServer((req, res) => { setSecurityHeaders(res); handler(req, res); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: 'manual' });
    await res.arrayBuffer();
    return res;
  } finally { server.close(); }
}

describe('security headers', () => {
  it('go out on a JSON answer next to the route\'s own headers', async () => {
    const res = await serve((_req, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"ok":true}'); }, '/x');
    assert.equal(res.headers.get('content-type'), 'application/json');
    assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  });

  it('go out on the sign-in bounce, which still redirects', async () => {
    const res = await serve(handleAuthReturn, '/v1/auth/callback?code=abc');
    assert.equal(res.status, 302);
    assert.ok(res.headers.get('location'));
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
  });

  it('let a route set its own content policy', async () => {
    const res = await serve((_req, r) => { r.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); r.end('<p>ok</p>'); }, '/page');
    assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; style-src 'unsafe-inline'");
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });
});
