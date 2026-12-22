// Quorum Cloud transcription relay. Health at /healthz, audio in over the websocket at /v1/transcribe, notes at
// POST /v1/notes, billing under /v1/billing, platform connections (OAuth bounce, token exchange, webhooks) under
// /v1/connect, the stateless code exchange for personal connectors under /v1/oauth, the beta gate under /v1/beta, the public feature flags at GET /v1/flags, page crash reports at POST /v1/errors, issue reports at POST /v1/reports (screenshots for the admin app at POST /v1/platform/report-screenshots), and KB folder sync attachments at POST /v1/kb-sync/attach (the sync worker in kbSync/ runs in this process when KB_SYNC_WORKER=on). Audio is forwarded to the speech engine and never stored; logs carry durations and engine names only.
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { makeClients } from './lib/auth.js';
import { checkConfig, config } from './lib/config.js';
import { ENGINES } from './lib/engines/index.js';
import { log } from './lib/log.js';
import { handleConnection } from './lib/session.js';
import { handleNotes } from './summary.js';
import { handleCard, handleCheckout, handlePacks, handlePortal, handleWebhook } from './billing.js';
import { createConnectEventsPurge, handleConnect } from './connect.js';
import { handleOAuth, oauthStatus } from './oauth.js';
import { corsHeaders, handleAccessRequest, handleSendCode } from './platform.js';
import { passkeyRoutes } from './passkeys.js';
import { createBetaInstallsPurge, handleBetaCheck, handleBetaHeartbeat } from './beta.js';
import { flagsRoute } from './flags.js';
import { createErrorPurge, errorsRoute } from './errors.js';
import { createReportPurge, reportShotsRoute, reportsRoute } from './reports.js';
import { handleKbSyncAttach } from './kbSync/routes.js';
import { createKbSyncWorker } from './kbSync/worker.js';
import { createKbFilesCleanup } from './kbFilesCleanup.js';
import { handleAuthReturn } from './authReturn.js';
import { setSecurityHeaders } from './lib/headers.js';

checkConfig();
const clients = makeClients();
const deps = { clients, config, engines: ENGINES, log };
const passkeys = passkeyRoutes(deps);
const handleFlags = flagsRoute(deps);
const handleErrors = errorsRoute(deps);
// stored crash reports are deleted within 90 days; the database purges on every report and this sweeps hourly
const errorPurge = createErrorPurge({ db: clients.db, log });
errorPurge.start();
const handleReports = reportsRoute(deps);
const handleReportShots = reportShotsRoute(deps);
// issue reports and their screenshots are deleted within 90 days; this sweeps hourly
const reportPurge = createReportPurge({ db: clients.db, log });
reportPurge.start();
// platform webhook events are routing data only and are deleted once delivered or after seven days; this sweeps hourly
const connectPurge = createConnectEventsPurge({ db: clients.db, log });
connectPurge.start();
// beta install records are kept 12 months after their last report (privacy policy); this sweeps daily
const installsPurge = createBetaInstallsPurge({ db: clients.db, log });
installsPurge.start();
// the KB sync worker runs in this process when KB_SYNC_WORKER=on; relay/kbSyncWorker.js runs it as its own service
const kbSync = config.kbSync.enabled ? createKbSyncWorker({ db: clients.db, config, log }) : null;
kbSync?.start();
// the sweep for hosted KB files rides with the sync worker (relay/kbFilesCleanup.js)
const kbFiles = config.kbSync.enabled ? createKbFilesCleanup({ db: clients.db, log }) : null;
kbFiles?.start();

const server = createServer((req, res) => {
  setSecurityHeaders(res);
  const { pathname } = new URL(req.url, 'http://relay');
  // the admin app reads the health line from the browser, so the listed origins get CORS headers on it
  if (pathname === '/healthz') { res.writeHead(200, { 'content-type': 'application/json', ...corsHeaders(req.headers.origin, config.corsOrigins) }); return res.end(JSON.stringify({ ok: true, engine: config.engine, notes: !!config.keys.anthropic, billing: !!(config.stripe.key && config.stripe.seatPrice), mail: !!config.mail.resendKey, connect: { zoom: !!(config.connect.zoom.clientId && config.connect.zoom.clientSecret), zoomWebhook: !!config.connect.zoom.webhookSecret }, oauth: oauthStatus(config), kbSync: !!kbSync, flags: true, errors: !!config.errors.salt })); }
  if (pathname === '/v1/auth/callback') return handleAuthReturn(req, res);
  if (pathname === '/v1/flags') return handleFlags(req, res);
  if (pathname === '/v1/errors') return handleErrors(req, res);
  if (pathname === '/v1/reports') return handleReports(req, res);
  if (pathname === '/v1/platform/report-screenshots') return handleReportShots(req, res);
  if (pathname === '/v1/notes') return handleNotes(req, res, deps);
  if (pathname === '/v1/access-requests') return handleAccessRequest(req, res, deps);
  if (pathname === '/v1/platform/send-code') return handleSendCode(req, res, deps);
  if (pathname === '/v1/beta/check') return handleBetaCheck(req, res, deps);
  if (pathname === '/v1/beta/heartbeat') return handleBetaHeartbeat(req, res, deps);
  if (passkeys[pathname]) return passkeys[pathname](req, res);
  if (pathname === '/v1/billing/checkout') return handleCheckout(req, res, deps);
  if (pathname === '/v1/billing/portal') return handlePortal(req, res, deps);
  if (pathname === '/v1/billing/packs') return handlePacks(req, res, deps);
  if (pathname === '/v1/billing/card') return handleCard(req, res, deps);
  if (pathname === '/v1/billing/webhook') return handleWebhook(req, res, deps);
  if (pathname.startsWith('/v1/connect/')) return handleConnect(req, res, deps);
  if (pathname.startsWith('/v1/oauth/')) return handleOAuth(req, res, deps);
  if (pathname === '/v1/kb-sync/attach') return handleKbSyncAttach(req, res, { ...deps, worker: kbSync });
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url, 'http://relay');
  if (pathname !== '/v1/transcribe') { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => handleConnection(ws, req, deps));
});

server.listen(config.port, () => log('listening', { port: config.port, engine: config.engine, notes: !!config.keys.anthropic }));
const stop = () => { log('stopping'); kbSync?.stop(); kbFiles?.stop(); errorPurge.stop(); reportPurge.stop(); installsPurge.stop(); wss.clients.forEach((c) => c.close(1001, 'restart')); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
