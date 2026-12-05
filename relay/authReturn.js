// GET /v1/auth/callback: where Supabase sends the browser after Google sign-in. It sends the browser on to the
// installed app (quorum://auth/callback) with the sign-in's own parameters, so the browser's "Open Quorum?" prompt
// names this relay and not the Supabase project. The destination is fixed and only the sign-in parameters pass, so
// nothing here can send a browser anywhere else
export const APP_RETURN = 'quorum://auth/callback';
const PASS = ['code', 'error', 'error_code', 'error_description'];

export function appReturnUrl(search) {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const k of PASS) { const v = from.get(k); if (v != null) to.set(k, v.slice(0, 2000)); }
  const q = to.toString();
  return q ? `${APP_RETURN}?${q}` : APP_RETURN;
}

export function handleAuthReturn(req, res) {
  if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
  const to = appReturnUrl(new URL(req.url, 'http://relay').search);
  res.writeHead(302, { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-type': 'text/plain; charset=utf-8' });
  res.end('Opening Quorum. You can close this tab once it opens.\n');
}
