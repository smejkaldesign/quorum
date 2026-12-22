// the guard in front of a connector base URL: https only, and every address the host resolves to must be on the
// public internet. The relay runs inside a private network, so an admin-set URL could otherwise reach internal
// services or the cloud metadata address with the connector key attached.
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';

export const CONNECTOR_URL_REFUSED = 'The connector base URL is not allowed. Use a public https:// address.';
export const CONNECTOR_LOOKUP_FAILED = 'The connector address could not be looked up right now. Try again shortly.';

const BLOCKED_SUFFIXES = ['.internal', '.local', '.localhost'];

const v4Parts = (ip) => ip.split('.').map(Number);

function blockedV4(ip) {
  const [a, b] = v4Parts(ip);
  return a === 0 // 0.0.0.0/8, this network
    || a === 10 // 10/8 private
    || a === 127 // loopback
    || (a === 100 && b >= 64 && b <= 127) // 100.64/10 carrier-grade NAT
    || (a === 169 && b === 254) // link-local, cloud metadata
    || (a === 172 && b >= 16 && b <= 31) // 172.16/12 private
    || (a === 192 && b === 168) // 192.168/16 private
    || (a === 192 && b === 0 && v4Parts(ip)[2] === 0) // 192.0.0/24 protocol assignments
    || (a === 198 && (b === 18 || b === 19)) // 198.18/15 benchmarking
    || a >= 224; // multicast, reserved and broadcast
}

// eight 16-bit groups from any IPv6 text form, including a trailing dotted IPv4 part
function v6Groups(ip) {
  let s = ip.toLowerCase().split('%')[0];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const [a, b, c, d] = v4Parts(dotted[1]);
    s = s.slice(0, -dotted[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? [] : (tail ? tail.split(':') : []);
  const fill = tail === undefined ? [] : Array(8 - h.length - t.length).fill('0');
  return [...h, ...fill, ...t].map((g) => parseInt(g, 16));
}

function blockedV6(ip) {
  const g = v6Groups(ip);
  const v4 = () => `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  if (g.slice(0, 6).every((x) => x === 0)) return true; // ::, ::1 and the old IPv4-compatible ::/96 forms
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return blockedV4(v4()); // IPv4-mapped ::ffff:0:0/96
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return blockedV4(v4()); // NAT64 64:ff9b::/96
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true; // local-use NAT64 64:ff9b:1::/48
  if (g[0] === 0x2002) return blockedV4(`${g[1] >> 8}.${g[1] & 255}.${g[2] >> 8}.${g[2] & 255}`); // 6to4 2002::/16 carries an IPv4 address
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo 2001::/32
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 old site-local
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

export function isBlockedAddress(ip) {
  const family = isIP(ip);
  if (family === 4) return blockedV4(ip);
  if (family === 6) return blockedV6(ip);
  return true;
}

// the parsed URL and the one address the request must use when it is safe to call, else an error carrying the fixed
// message; detail says why, for the log only
export async function checkConnectorUrl(raw, { lookup = dnsLookup } = {}) {
  const refuse = (detail) => Object.assign(new Error(CONNECTOR_URL_REFUSED), { code: 'connector_url', detail });
  let url;
  try { url = new URL(String(raw)); } catch { throw refuse('unparseable'); }
  if (url.protocol !== 'https:') throw refuse(`protocol ${url.protocol}`);
  if (url.username || url.password) throw refuse('credentials in url');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host || host === 'localhost' || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) throw refuse(`host ${host}`);
  let addresses;
  if (isIP(host)) addresses = [host];
  else {
    // a resolver failure is temporary and says nothing about the address, so it has its own code and message
    const unresolved = (detail) => Object.assign(new Error(CONNECTOR_LOOKUP_FAILED), { code: 'connector_dns', detail });
    try { addresses = (await lookup(host, { all: true, verbatim: true })).map((a) => a.address); }
    catch (err) { throw unresolved(`lookup failed: ${err.code ?? err.message}`); }
    if (!addresses.length) throw unresolved('no addresses');
  }
  const bad = addresses.find(isBlockedAddress);
  if (bad) throw refuse(`address ${bad}`);
  return { url, host, address: addresses[0], family: isIP(addresses[0]) };
}

// a fetch-shaped POST over node:https that connects only to the address checkConnectorUrl approved. DNS is never asked
// again, so a name that answers a public address to the check and a private one a moment later cannot redirect the
// request. TLS still verifies the certificate against the host name, and a redirect is refused.
export function pinnedFetch(target, { method = 'GET', headers = {}, body = null, signal } = {}, pin, requestImpl = httpsRequest) {
  return new Promise((resolve, reject) => {
    const u = new URL(target);
    const pinned = (_name, opts, cb) => (opts?.all ? cb(null, [{ address: pin.address, family: pin.family }]) : cb(null, pin.address, pin.family));
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const req = requestImpl({
      protocol: u.protocol, hostname: host, port: u.port || undefined, path: `${u.pathname}${u.search}`, method, signal,
      headers: body ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers,
      lookup: pinned, ...(isIP(host) ? {} : { servername: host }),
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) { res.resume(); reject(new Error(`The connector answered a redirect (${status}), which is refused.`)); return; }
      const h = new Headers();
      for (const [k, v] of Object.entries(res.headers)) if (v != null) h.set(k, Array.isArray(v) ? v.join(', ') : String(v));
      resolve(new Response([204, 205, 304].includes(status) ? null : Readable.toWeb(res), { status, statusText: res.statusMessage ?? '', headers: h }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
