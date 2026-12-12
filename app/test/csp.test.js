// index.html: the page's Content-Security-Policy keeps its fetch rules and closes plugins, <base> and form posts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
const directives = Object.fromEntries(policy.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v.join(' ')]));

describe('content security policy', () => {
  it('allows only the bundle and closes object, base and form targets', () => {
    expect(directives).toMatchObject({ 'default-src': "'self'", 'object-src': "'none'", 'base-uri': "'none'", 'form-action': "'none'" });
    expect(policy).not.toMatch(/unsafe-eval/);
    expect(directives['script-src']).toBeUndefined();
  });
});
