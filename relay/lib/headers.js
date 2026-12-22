// security headers on every relay response. The relay answers JSON, server-sent events and redirects and serves no
// page of its own, so the content policy allows nothing and no site may frame it. A route that later serves HTML sets
// its own content-security-policy in writeHead, which takes precedence over these.
export const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
};

export function setSecurityHeaders(res) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
}
