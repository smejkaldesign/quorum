// auditLog.js: one JSON line per action in a 0600 file, appended, rotated to audit.1.jsonl at the size cap, with the
// actor kept to the known set and every value cut to one short line.
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAuditLog } from '../auditLog.js';
import { createAppActions } from '../appActions.js';

const fixed = () => new Date('2026-12-01T10:00:00.000Z');
const tmpFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'quorum-audit-')), 'data', 'audit.jsonl');
const lines = (file) => readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

describe('audit log', () => {
  it('appends one line per action to a 0600 file', () => {
    const file = tmpFile();
    const a = createAuditLog({ file, now: fixed });
    a.record('ui', 'connector-connect', 'slack');
    a.record('cli', 'settings-set', 'model=opus');
    expect(lines(file)).toEqual([
      { at: '2026-12-01T10:00:00.000Z', actor: 'ui', action: 'connector-connect', target: 'slack' },
      { at: '2026-12-01T10:00:00.000Z', actor: 'cli', action: 'settings-set', target: 'model=opus' },
    ]);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('keeps the actor to ui, cli, mcp or agent and records the AI tool name as via', () => {
    const file = tmpFile();
    const a = createAuditLog({ file, now: fixed });
    a.record('someone', 'x');
    a.record('mcp', 'app-action review_approve', 'item-1', { via: 'claude-code' });
    expect(lines(file).map((l) => [l.actor, l.via ?? null])).toEqual([['agent', null], ['mcp', 'claude-code']]);
    a.record('ui', 'connector-disconnect', 'slack', { outcome: 'error' });
    expect(lines(file).at(-1)).toMatchObject({ action: 'connector-disconnect', target: 'slack', outcome: 'error' });
  });

  it('writes each value as one short line', () => {
    const file = tmpFile();
    const a = createAuditLog({ file, now: fixed });
    a.record('ui', 'export', `first\nsecond${'x'.repeat(400)}`);
    const [l] = lines(file);
    expect(l.target.startsWith('first second')).toBe(true);
    expect(l.target).toHaveLength(200);
    expect(readFileSync(file, 'utf8').split('\n')).toHaveLength(2);
  });

  it('renames the file to audit.1.jsonl at the size cap and starts a new one', () => {
    const file = tmpFile();
    const rotated = path.join(path.dirname(file), 'audit.1.jsonl');
    const a = createAuditLog({ file, now: fixed, maxBytes: 200 });
    for (let i = 0; i < 4; i++) a.record('ui', 'access', `step-${i}`);
    expect(existsSync(rotated)).toBe(true);
    const all = [...lines(rotated), ...lines(file)].map((l) => l.target);
    expect(all).toEqual(['step-0', 'step-1', 'step-2', 'step-3']);
    expect(statSync(file).size).toBeLessThan(200);
    for (let i = 4; i < 7; i++) a.record('ui', 'access', `step-${i}`);
    expect(lines(rotated).map((l) => l.target)).toEqual(['step-3', 'step-4', 'step-5']);
    expect(lines(file).map((l) => l.target)).toEqual(['step-6']);
  });

  it('never throws when the folder cannot be written', () => {
    const errs = [];
    const a = createAuditLog({ file: '/dev/null/audit.jsonl', log: (...m) => errs.push(m.join(' ')) });
    expect(() => a.record('ui', 'access', 'read')).not.toThrow();
    expect(errs).toHaveLength(1);
  });
});

describe('AI tool writes reach the audit log', () => {
  it('records a write tool with the tool name and id, and no read tool', async () => {
    const seen = [];
    const actions = createAppActions({
      call: async (name) => (name === 'fix-undo' ? 'Undid the fix' : []),
      settings: () => ({ access: 'write', memoryAgentActions: true }),
      audit: (...a) => seen.push(a),
    });
    await actions.run('fix_runs', {}, 'codex');
    await actions.run('fix_undo', { id: 'fix-7' }, 'claude-code');
    expect(seen.filter(([, action]) => action === 'app-action fix_runs')).toHaveLength(0);
    expect(seen).toEqual([['mcp', 'app-action fix_undo', 'fix-7', { via: 'claude-code' }]]);
  });
});
