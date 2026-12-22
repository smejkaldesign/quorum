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

describe('the relay server', () => {
  it('applies the security headers in server.js itself', async () => {
    const { spawn } = await import('node:child_process');
    const { fileURLToPath } = await import('node:url');
    // a free port, then the real server.js on it with placeholder settings; nothing it starts needs a live service
    // for this check (the purge sweeps fail against the closed Supabase address and only log)
    const probe = createServer();
    await new Promise((r) => probe.listen(0, '127.0.0.1', r));
    const port = probe.address().port;
    await new Promise((r) => probe.close(r));
    const env = { PATH: process.env.PATH, PORT: String(port), SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_ANON_KEY: 'anon-placeholder', SUPABASE_SERVICE_ROLE_KEY: 'service-placeholder', ASSEMBLYAI_API_KEY: 'placeholder', RELAY_ENGINE: 'assemblyai' };
    const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('server.js did not start')), 10000);
        child.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(t); resolve(); } });
        child.on('exit', (code) => { clearTimeout(t); reject(new Error(`server.js exited ${code}`)); });
      });
      for (const path of ['/no-such-route', '/v1/auth/callback?code=x']) {
        const res = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual' });
        await res.arrayBuffer();
        assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains', path);
        assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'", path);
        assert.equal(res.headers.get('x-frame-options'), 'DENY', path);
      }
    } finally { child.kill('SIGTERM'); }
  });
});
