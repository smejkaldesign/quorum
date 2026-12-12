// The audit log: one JSON line per security-relevant action in DATA_DIR/audit.jsonl (0600), appended and never
// rewritten. Each line is { at, actor, action, target }, sometimes with via (the AI tool's name) and outcome (ok or
// error). It names what changed (a setting, a connector id, a note path); it never holds a secret, a token or note text.
// At about 5 MB the file is renamed to audit.1.jsonl, replacing the one before, and a new file starts.
import { appendFileSync, chmodSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './edition.js';

export const AUDIT_FILE = path.join(DATA_DIR, 'audit.jsonl');
export const ACTORS = new Set(['ui', 'cli', 'mcp', 'agent']);
const ROTATE_AT = 5 * 1024 * 1024;

// a short single-line value: control characters become spaces, and long values are cut
const clean = (v, max = 200) => String(v ?? '').replace(/\p{Cc}+/gu, ' ').trim().slice(0, max);

export function createAuditLog({ file = AUDIT_FILE, maxBytes = ROTATE_AT, now = () => new Date(), log = () => {} } = {}) {
  const rotated = file.replace(/\.jsonl$/, '.1.jsonl');
  function record(actor, action, target = '', extra = {}) {
    const line = { at: now().toISOString(), actor: ACTORS.has(actor) ? actor : 'agent', action: clean(action, 80), target: clean(target) };
    if (extra.via) line.via = clean(extra.via, 40);
    if (extra.outcome) line.outcome = clean(extra.outcome, 20);
    try {
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      let size = 0;
      try { size = statSync(file).size; } catch {}
      if (size >= maxBytes) renameSync(file, rotated);
      appendFileSync(file, `${JSON.stringify(line)}\n`, { mode: 0o600 });
      chmodSync(file, 0o600);
    } catch (err) { log('audit', `could not write the audit log: ${err?.code ?? err?.message ?? err}`); }
    return line;
  }
  return { record, file };
}

export const auditLog = createAuditLog();
export const audit = auditLog.record;
