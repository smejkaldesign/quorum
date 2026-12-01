// Links that bring this copy of Quorum forward on a connector's page, e.g. from the browser tab a sign-in ends on.
// The installed app owns quorum:// (package.json build.protocols); a development copy answers on quorum-dev://
// (dev-app.cjs declares it), so a link from a dev sign-in returns to the dev copy and never opens the installed app.
// Pure, shared by the main process and the loopback page in sources/oauth.js.
import { CONNECTOR_BY_ID } from './library.js';

export const appScheme = (packaged) => (packaged ? 'quorum' : 'quorum-dev');

// the scheme the loopback page links back to; main.js sets it once at start-up
let current = 'quorum';
export const setLinkScheme = (scheme) => { current = scheme; };
export const linkScheme = () => current;

// the app itself, as it is: Back to Quorum on the page an account sign-in ends on (ee/account.js)
export const appLink = (scheme = current) => `${scheme}://open`;
export const isAppLink = (url, scheme = current) => String(url ?? '').toLowerCase().replace(/\/+$/, '') === `${scheme}://open`;

// a connector's page, or with no id the Connectors list
export const connectorLink = (id, scheme = current) => (id ? `${scheme}://connectors/${encodeURIComponent(id)}` : `${scheme}://connectors`);

// what a connectors link opens: { id } for a connector's page, { id: null } for the list, or null for another route,
// another scheme or an id the library does not know
export function connectorRoute(url, scheme = current) {
  const m = /^([a-z][a-z0-9+.-]*):\/\/connectors(?:\/([^/?#]*))?\/?(?:[?#].*)?$/i.exec(String(url ?? ''));
  if (!m || m[1].toLowerCase() !== scheme) return null;
  if (!m[2]) return { id: null };
  let id;
  try { id = decodeURIComponent(m[2]); } catch { return null; }
  return Object.hasOwn(CONNECTOR_BY_ID, id) ? { id } : null;
}
export const parseConnectorLink = (url, scheme = current) => connectorRoute(url, scheme)?.id ?? null;

// connectors links wait here until the window exists and the renderer said it listens (a link can launch the app);
// open(url) answers whether the link was a connectors link, deliver(id) brings the window forward on it
export function createConnectorLinks({ deliver, windowReady, scheme = () => current }) {
  const queue = [];
  let listening = false;
  const flush = () => {
    if (!listening || !windowReady()) return;
    for (const id of queue.splice(0)) deliver(id);
  };
  return {
    open(url) { const route = connectorRoute(url, scheme()); if (!route) return false; queue.push(route.id); flush(); return true; },
    ready() { listening = true; flush(); },
    flush,
  };
}
