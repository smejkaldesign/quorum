// permissions.js: every session refuses web permissions except the clipboard write Quorum's own page uses, and a
// sign-in window may only go to https pages and the loopback callback.
import { describe, expect, it } from 'vitest';
import { allowPermission, lockPermissions, signInNavigationAllowed, signInPopupAllowed } from '../permissions.js';

const APP = 'file:///Applications/Quorum.app/Contents/Resources/app.asar/dist/index.html';

function fakeSession() {
  const h = {};
  return {
    h,
    setPermissionRequestHandler: (fn) => { h.request = fn; },
    setPermissionCheckHandler: (fn) => { h.check = fn; },
    setDevicePermissionHandler: (fn) => { h.device = fn; },
  };
}
const page = (url) => ({ getURL: () => url });

describe('web permissions', () => {
  it('lets the app page, with any hash, write to the clipboard', () => {
    expect(allowPermission('clipboard-sanitized-write', APP, APP)).toBe(true);
    expect(allowPermission('clipboard-sanitized-write', `${APP}#popup`, APP)).toBe(true);
  });

  it('refuses everything else, and the clipboard write to any other page', () => {
    for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'fullscreen']) expect(allowPermission(p, APP, APP)).toBe(false);
    expect(allowPermission('clipboard-sanitized-write', 'https://auth.example.com/authorize', APP)).toBe(false);
    expect(allowPermission('clipboard-sanitized-write', 'file:///tmp/dropped.html', APP)).toBe(false);
  });

  it('installs request, check and device handlers that follow the same rule', () => {
    const s = fakeSession();
    lockPermissions(s, APP);
    const answers = [];
    s.h.request(page('https://auth.example.com/authorize'), 'media', (ok) => answers.push(ok), { requestingUrl: 'https://auth.example.com/authorize' });
    s.h.request(page(APP), 'clipboard-sanitized-write', (ok) => answers.push(ok), {});
    expect(answers).toEqual([false, true]);
    expect(s.h.check(null, 'media', 'https://auth.example.com', { requestingUrl: 'https://auth.example.com/' })).toBe(false);
    expect(s.h.check(page(APP), 'clipboard-sanitized-write', 'file://', {})).toBe(true);
    expect(s.h.device({ deviceType: 'usb' })).toBe(false);
  });
});

describe('sign-in window navigation', () => {
  it('allows https and the 127.0.0.1 callback only', () => {
    expect(signInNavigationAllowed('https://auth.example.com/authorize?x=1')).toBe(true);
    expect(signInNavigationAllowed('http://127.0.0.1:53111/callback?code=abc')).toBe(true);
    for (const url of ['http://auth.example.com/', 'file:///etc/hosts', 'javascript:alert(1)', 'http://127.0.0.1.example.com/', 'quorum://kb', 'http://localhost:5000/']) expect(signInNavigationAllowed(url)).toBe(false);
  });
});

describe('sign-in popups', () => {
  it('opens https and blank popups and refuses every other address', () => {
    expect(signInPopupAllowed('https://accounts.example.com/o/oauth2/auth?x=1')).toBe(true);
    expect(signInPopupAllowed('about:blank')).toBe(true);
    for (const url of ['http://accounts.example.com/', 'http://127.0.0.1:5000/callback', 'about:blank#x', 'file:///etc/hosts', 'javascript:alert(1)', 'https://', '']) expect(signInPopupAllowed(url)).toBe(false);
  });
});
