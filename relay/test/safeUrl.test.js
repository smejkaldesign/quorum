import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EventEmitter } from 'node:events';
import { createServer, request as httpRequest } from 'node:http';
import { PassThrough } from 'node:stream';
import { checkConnectorUrl, isBlockedAddress, pinnedFetch } from '../lib/safeUrl.js';

const resolvesTo = (...addresses) => async () => addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
const refused = { code: 'connector_url', message: 'The connector base URL is not allowed. Use a public https:// address.' };

describe('connector base URL guard', () => {
  it('allows a public https host and returns the parsed URL', async () => {
    const pin = await checkConnectorUrl('https://llm.example.com/v1', { lookup: resolvesTo('93.184.215.14', '2606:2800:21f:cb07:6820:80da:af6b:8b2c') });
    assert.equal(pin.url.host, 'llm.example.com');
    assert.deepEqual([pin.address, pin.family], ['93.184.215.14', 4]);
  });

  it('refuses plain http, credentials in the URL and unparseable text', async () => {
    const lookup = resolvesTo('93.184.215.14');
    await assert.rejects(checkConnectorUrl('http://llm.example.com/v1', { lookup }), refused);
    await assert.rejects(checkConnectorUrl('https://user:pw@example.com/v1', { lookup }), refused);
    await assert.rejects(checkConnectorUrl('not a url', { lookup }), refused);
  });

  it('refuses internal host names without asking DNS', async () => {
    let asked = 0;
    const lookup = async () => { asked += 1; return [{ address: '93.184.215.14', family: 4 }]; };
    for (const u of ['https://localhost/v1', 'https://relay.railway.internal/v1', 'https://printer.local/v1', 'https://app.localhost/v1', 'https://svc.internal./v1']) {
      await assert.rejects(checkConnectorUrl(u, { lookup }), refused, u);
    }
    assert.equal(asked, 0);
  });

  it('refuses a host when any one of its addresses is private', async () => {
    await assert.rejects(checkConnectorUrl('https://llm.example.com', { lookup: resolvesTo('93.184.215.14', '192.168.1.10') }), refused);
  });

  it('reports a host DNS cannot resolve as a temporary lookup failure', async () => {
    const unresolved = { code: 'connector_dns', message: 'The connector address could not be looked up right now. Try again shortly.' };
    await assert.rejects(checkConnectorUrl('https://llm.example.com', { lookup: async () => { throw Object.assign(new Error('getaddrinfo EAI_AGAIN'), { code: 'EAI_AGAIN' }); } }), unresolved);
    await assert.rejects(checkConnectorUrl('https://llm.example.com', { lookup: async () => [] }), unresolved);
  });

  it('refuses IP literals in blocked ranges, including bracketed IPv6 and mapped forms', async () => {
    const lookup = async () => { throw new Error('IP literals skip DNS'); };
    for (const u of ['https://127.0.0.1', 'https://169.254.169.254/latest', 'https://0.0.0.0', 'https://[::1]', 'https://[::ffff:127.0.0.1]', 'https://[::ffff:a9fe:a9fe]', 'https://[fe80::1]', 'https://[fd00::1]', 'https://[2002:7f00:1::]', 'https://[64:ff9b:1::a9fe:a9fe]', 'https://[2001:0:4136:e378::1]', 'https://[fec0::1]']) {
      await assert.rejects(checkConnectorUrl(u, { lookup }), refused, u);
    }
    assert.equal((await checkConnectorUrl('https://8.8.8.8/v1', { lookup })).address, '8.8.8.8');
  });

  it('classifies addresses by range', () => {
    const blocked = ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.1', '127.0.0.1', '169.254.0.1', '100.64.0.1', '100.127.255.255', '0.0.0.0', '224.0.0.1', '255.255.255.255',
      '::', '::1', 'fe80::1', 'febf::1', 'fc00::1', 'fdff::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', 'ff02::1',
      '2002:7f00:1::', '2002:a9fe:a9fe::1', '2002:0a00:0001::', '64:ff9b:1::a9fe:a9fe', '2001:0:4136:e378::1', 'fec0::1', 'feff::1'];
    const open = ['8.8.8.8', '172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1', '169.253.0.1', '93.184.215.14', '2606:4700::1111', '::ffff:8.8.8.8', '2002:808:808::1', '2001:db9::1', '2001:4860::8888', 'fe7f:ffff::1'];
    for (const ip of blocked) assert.equal(isBlockedAddress(ip), true, ip);
    for (const ip of open) assert.equal(isBlockedAddress(ip), false, ip);
  });
});

describe('pinned connector request', () => {
  it('connects to the address the check approved even when DNS answers a private address afterwards', async () => {
    let asked = 0;
    const rebinding = async () => { asked += 1; return [{ address: asked === 1 ? '93.184.215.14' : '169.254.169.254', family: 4 }]; };
    const pin = await checkConnectorUrl('https://llm.example.com/v1', { lookup: rebinding });
    let options = null, connectedTo = null;
    // stands in for https.request: opens the "connection" through the lookup it was given, the way node:net does
    const requestImpl = (opts, onResponse) => {
      options = opts;
      const req = new EventEmitter();
      req.write = () => {};
      req.end = () => opts.lookup(opts.hostname, { all: true }, (err, list) => {
        connectedTo = list[0].address;
        const res = new PassThrough();
        Object.assign(res, { statusCode: 200, statusMessage: 'OK', headers: { 'content-type': 'text/event-stream' } });
        onResponse(res);
        res.end('data: ok\n');
      });
      return req;
    };
    const r = await pinnedFetch('https://llm.example.com/v1/chat/completions', { method: 'POST', headers: { authorization: 'Bearer k' }, body: '{}' }, pin, requestImpl);
    assert.equal(await r.text(), 'data: ok\n');
    assert.equal(connectedTo, '93.184.215.14');
    assert.equal(asked, 1, 'DNS is asked once, by the check');
    assert.equal(options.servername, 'llm.example.com', 'TLS checks the certificate against the host name');
    assert.equal(options.hostname, 'llm.example.com');
    assert.equal(options.headers['content-length'], 2);
    await new Promise((done) => options.lookup('llm.example.com', {}, (err, address, family) => { assert.deepEqual([address, family], ['93.184.215.14', 4]); done(); }));
  });

  it('streams a real response through the pinned address and refuses a redirect', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/moved') { res.writeHead(302, { location: 'http://169.254.169.254/' }); return res.end(); }
      let got = ''; req.on('data', (c) => { got += c; });
      req.on('end', () => { res.writeHead(200, { 'content-type': 'text/event-stream', 'x-host': req.headers.host }); res.write('data: a\n'); res.end(`data: ${got}\n`); });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const pin = { address: '127.0.0.1', family: 4 };
    try {
      const r = await pinnedFetch(`http://llm.example.com:${port}/v1`, { method: 'POST', body: 'hi' }, pin, httpRequest);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('x-host'), `llm.example.com:${port}`, 'the Host header keeps the name');
      assert.equal(await r.text(), 'data: a\ndata: hi\n');
      await assert.rejects(pinnedFetch(`http://llm.example.com:${port}/moved`, {}, pin, httpRequest), /redirect \(302\)/);
    } finally { server.close(); }
  });
});
