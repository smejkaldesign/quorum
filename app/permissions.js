// Web permissions for every Electron session: refused unless Quorum's own page asks for one it uses. Electron grants
// every request by default, so without this a sign-in page in a Quorum window could use the microphone, location or
// clipboard reads with no prompt. The bundled page only writes to the clipboard (Copy buttons).
const APP_PERMISSIONS = new Set(['clipboard-sanitized-write']);

const pageOf = (url) => String(url ?? '').split(/[?#]/)[0];

// whether a permission asked for by a page at url is allowed; appPage is the bundled page's file URL
export function allowPermission(permission, url, appPage) {
  return APP_PERMISSIONS.has(permission) && pageOf(url) === appPage;
}

// the page asking: the frame's own URL when Electron passes it, else the window's
const requester = (contents, details) => details?.requestingUrl || contents?.getURL?.() || '';

export function lockPermissions(sess, appPage) {
  sess.setPermissionRequestHandler((contents, permission, callback, details) => callback(allowPermission(permission, requester(contents, details), appPage)));
  sess.setPermissionCheckHandler((contents, permission, _origin, details) => allowPermission(permission, requester(contents, details), appPage));
  sess.setDevicePermissionHandler(() => false);
}

// a sign-in window may go to https pages and to the loopback callback that ends the sign-in, nowhere else
export function signInNavigationAllowed(url) {
  return /^https:\/\//i.test(String(url)) || /^http:\/\/127\.0\.0\.1(:\d+)?\//.test(String(url));
}

// a popup a sign-in page opens (a provider's own sign-in step) opens as a child window when it is https, or blank
// (some pages open about:blank and then set its address, which the navigation guard then checks)
export function signInPopupAllowed(url) {
  return /^https:\/\/[^/\s]+/i.test(String(url)) || String(url) === 'about:blank';
}
