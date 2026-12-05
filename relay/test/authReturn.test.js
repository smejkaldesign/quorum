import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { APP_RETURN, appReturnUrl, handleAuthReturn } from '../authReturn.js';

describe('the sign-in return', () => {
  it('passes the sign-in code to the app and nothing else', () => {
    assert.equal(appReturnUrl('?code=abc123&next=https://evil.example&redirect=x'), `${APP_RETURN}?code=abc123`);
  });
  it('passes a refusal through', () => {
    assert.equal(appReturnUrl('?error=access_denied&error_description=Database+error+saving+new+user'), `${APP_RETURN}?error=access_denied&error_description=Database+error+saving+new+user`);
  });
  it('opens the app with no parameters when there are none', () => {
    assert.equal(appReturnUrl(''), APP_RETURN);
  });
  it('answers a redirect to the app, and only for GET', () => {
    const out = {};
    const res = { writeHead: (s, h) => Object.assign(out, { s, h }), end: () => {} };
    handleAuthReturn({ method: 'GET', url: '/v1/auth/callback?code=k' }, res);
    assert.equal(out.s, 302);
    assert.equal(out.h.location, `${APP_RETURN}?code=k`);
    handleAuthReturn({ method: 'POST', url: '/v1/auth/callback' }, res);
    assert.equal(out.s, 405);
  });
});
