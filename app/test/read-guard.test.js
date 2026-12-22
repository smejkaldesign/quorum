// Runs guards/read-guard.py the way Claude Code does: a PreToolUse payload on stdin, a deny decision on stdout or
// nothing at all. Files live in a temp root so every path check runs against the real filesystem.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const GUARD = fileURLToPath(new URL('../guards/read-guard.py', import.meta.url));
let root;

function run(payload) {
  const r = spawnSync('python3', ['-I', GUARD, '--root', root, '--deny', 'private'], { input: JSON.stringify(payload), encoding: 'utf8' });
  expect(r.status).toBe(0);
  expect(r.stderr).toBe('');
  if (!r.stdout.trim()) return null;
  return JSON.parse(r.stdout).hookSpecificOutput;
}
const read = (file_path) => run({ tool_name: 'Read', tool_input: { file_path } });
const readLogged = (file_path, log) => spawnSync('python3', ['-I', GUARD, '--root', root, '--log', log], { input: JSON.stringify({ tool_name: 'Read', tool_input: { file_path } }), encoding: 'utf8' });
const runWith = (flags, payload) => { const r = spawnSync('python3', ['-I', GUARD, '--root', root, ...flags], { input: JSON.stringify(payload), encoding: 'utf8' }); expect(r.status).toBe(0); return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null; };

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'quorum-guard-'));
  for (const dir of ['private', 'notes', '.git']) mkdirSync(path.join(root, dir));
  writeFileSync(path.join(root, '.env'), 'TOKEN=abc\n');
  writeFileSync(path.join(root, 'id_rsa'), 'not a real key\n');
  writeFileSync(path.join(root, '.git/config'), '[core]\n');
  writeFileSync(path.join(root, 'private/notes.md'), '# private\n');
  writeFileSync(path.join(root, 'notes/plan.md'), '---\ntitle: Plan\nconfidential: personal\n---\n# Plan\n');
  writeFileSync(path.join(root, 'notes/plain.md'), '# Plain\n\nNothing secret here.\n');
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('read guard', () => {
  it('denies secret-looking filenames', () => {
    for (const rel of ['.env', 'id_rsa']) {
      const out = read(path.join(root, rel));
      expect(out).toMatchObject({ hookEventName: 'PreToolUse', permissionDecision: 'deny' });
      expect(out.permissionDecisionReason).toMatch(/secret or credential/);
    }
  });

  it('denies a file inside a --deny dir', () => {
    const out = read(path.join(root, 'private/notes.md'));
    expect(out.permissionDecision).toBe('deny');
    expect(out.permissionDecisionReason).toMatch(/private\/ is private/);
  });

  it('denies .git even without --deny', () => {
    const out = read(path.join(root, '.git/config'));
    expect(out.permissionDecision).toBe('deny');
    expect(out.permissionDecisionReason).toMatch(/\.git\//);
  });

  it('denies a markdown file whose frontmatter carries confidential:', () => {
    const out = read(path.join(root, 'notes/plan.md'));
    expect(out.permissionDecision).toBe('deny');
    expect(out.permissionDecisionReason).toMatch(/confidential/);
  });

  it('allows a plain markdown file, by absolute and by relative path', () => {
    expect(read(path.join(root, 'notes/plain.md'))).toBeNull();
    expect(read('notes/plain.md')).toBeNull();
  });

  it('denies a Grep whose pattern names a private dir and allows one that does not', () => {
    const denied = run({ tool_name: 'Grep', tool_input: { pattern: 'private/notes', path: root } });
    expect(denied.permissionDecision).toBe('deny');
    expect(denied.permissionDecisionReason).toMatch(/private\//);
    expect(run({ tool_name: 'Grep', tool_input: { pattern: 'TODO', path: root } })).toBeNull();
  });

  it('returns matching lines from one checked note at a time, and lists matches over a folder', () => {
    const search = (input) => run({ tool_name: 'Grep', tool_input: { pattern: 'plan', ...input } });
    for (const input of [{ output_mode: 'content' }, { output_mode: 'content', path: root }, { output_mode: 'content', path: 'notes' }]) {
      expect(search(input)?.permissionDecision).toBe('deny');
    }
    expect(search({ output_mode: 'content', path: 'notes/plan.md' })?.permissionDecision).toBe('deny');
    expect(search({ output_mode: 'content', path: 'private/notes.md' })?.permissionDecision).toBe('deny');
    expect(search({ output_mode: 'content', path: 'id_rsa' })?.permissionDecision).toBe('deny');
    expect(search({ output_mode: 'content', path: 'notes/plain.md' })).toBeNull();
    expect(search({ path: root })).toBeNull();
    expect(search({ output_mode: 'files_with_matches' })).toBeNull();
    expect(search({ output_mode: 'count', path: 'notes' })).toBeNull();
  });

  it('ignores tools other than Read, Grep and Glob', () => {
    expect(run({ tool_name: 'Edit', tool_input: { file_path: path.join(root, '.env') } })).toBeNull();
  });

  it('with --log, an allowed note read is appended as one line; denied and non-note reads are not', async () => {
    const { readFileSync, existsSync } = await import('node:fs');
    const log = path.join(root, 'views.jsonl');
    expect(readLogged(path.join(root, 'notes/plain.md'), log).status).toBe(0);
    expect(readLogged(path.join(root, 'notes/plan.md'), log).stdout).toMatch(/confidential/);
    expect(readLogged(path.join(root, '.git/config'), log).stdout).toMatch(/private/);
    const lines = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ who: 'agent', via: 'claude-code' });
    expect(lines[0].file.endsWith('notes/plain.md')).toBe(true);
    expect(lines[0].bytes).toBeGreaterThan(0);
    expect(existsSync(log)).toBe(true);
  });
});

describe('read guard with compiled guardrails', () => {
  it('denies the frontmatter keys it is given, and only those', () => {
    writeFileSync(path.join(root, 'notes/hold.md'), '---\ntitle: Hold\nlegal_hold: true\n---\n');
    expect(runWith(['--frontmatter-key', 'legal_hold'], { tool_name: 'Read', tool_input: { file_path: path.join(root, 'notes/hold.md') } })).toMatchObject({ permissionDecision: 'deny', permissionDecisionReason: expect.stringContaining('legal_hold') });
    // confidential is no longer among the keys when the caller names others, so the plan note passes
    expect(runWith(['--frontmatter-key', 'legal_hold'], { tool_name: 'Read', tool_input: { file_path: path.join(root, 'notes/plan.md') } })).toBeNull();
    expect(runWith([], { tool_name: 'Read', tool_input: { file_path: path.join(root, 'notes/plan.md') } })).toMatchObject({ permissionDecision: 'deny' });
  });
  it('turns the secret pattern off or extends it, and logs every denial', () => {
    const denied = path.join(root, 'denied.jsonl');
    expect(runWith(['--no-secrets'], { tool_name: 'Read', tool_input: { file_path: path.join(root, '.env') } })).toBeNull();
    writeFileSync(path.join(root, 'notes/brain.sqlite'), '');
    expect(runWith(['--secret-pattern', String.raw`\.sqlite$`, '--log-denied', denied], { tool_name: 'Read', tool_input: { file_path: path.join(root, 'notes/brain.sqlite') } })).toMatchObject({ permissionDecision: 'deny' });
    const lines = readFileSync(denied, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.at(-1)).toMatchObject({ tool: 'Read', path: 'notes/brain.sqlite', reason: expect.stringContaining('secret') });
  });
});

describe('a frontmatter key set to an off value', () => {
  it('lets a note marked confidential: false through, and still stops confidential: personal or an empty value', () => {
    writeFileSync(path.join(root, 'notes/open.md'), '---\ntitle: Research\nconfidential: false\n---\n# Research\n');
    writeFileSync(path.join(root, 'notes/quoted.md'), '---\nconfidential: "no"\n---\n# Quoted\n');
    writeFileSync(path.join(root, 'notes/personal.md'), '---\nconfidential: personal\n---\n# Money\n');
    writeFileSync(path.join(root, 'notes/blank.md'), '---\nconfidential:\n---\n# Blank\n');
    const flags = ['--frontmatter-key', 'confidential'];
    const at = (f) => runWith(flags, { tool_name: 'Read', tool_input: { file_path: path.join(root, f) } });
    expect(at('notes/open.md')).toBeNull();
    expect(at('notes/quoted.md')).toBeNull();
    expect(at('notes/personal.md')).toMatchObject({ permissionDecision: 'deny' });
    expect(at('notes/blank.md')).toMatchObject({ permissionDecision: 'deny' });
  });
});

describe('read guard scope', () => {
  let outside, data, allowed, staged;
  beforeAll(() => {
    outside = mkdtempSync(path.join(tmpdir(), 'quorum-guard-outside-'));
    data = mkdtempSync(path.join(tmpdir(), 'quorum-guard-data-'));
    allowed = mkdtempSync(path.join(tmpdir(), 'quorum-guard-allowed-'));
    staged = path.join(data, 'attachments', '0b7c2d6e-1111-4c4c-9d9d-123456789abc');
    mkdirSync(staged, { recursive: true });
    writeFileSync(path.join(outside, 'config'), 'Host *\n');
    writeFileSync(path.join(data, 'settings.json'), '{}');
    writeFileSync(path.join(staged, 'report.md'), '# Report\n');
    writeFileSync(path.join(allowed, 'notes.md'), '# Added folder\n');
  });
  afterAll(() => { for (const d of [outside, data, allowed]) rmSync(d, { recursive: true, force: true }); });
  const scoped = (payload) => runWith(['--data-dir', data, '--allow', staged, '--allow', allowed], payload);

  it('denies a Read, Grep or Glob outside the root and the allowed folders', () => {
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: path.join(outside, 'config') } })).toMatchObject({ permissionDecision: 'deny', permissionDecisionReason: expect.stringContaining('outside this Agent OS') });
    expect(scoped({ tool_name: 'Grep', tool_input: { pattern: 'Host', path: outside } })).toMatchObject({ permissionDecision: 'deny' });
    expect(scoped({ tool_name: 'Glob', tool_input: { pattern: '*', path: outside } })).toMatchObject({ permissionDecision: 'deny' });
    expect(scoped({ tool_name: 'Glob', tool_input: { pattern: `${outside}/**/*` } })).toMatchObject({ permissionDecision: 'deny' });
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: path.join(root, '../', path.basename(outside), 'config') } })).toMatchObject({ permissionDecision: 'deny' });
  });

  it('denies a symlink inside the root that points outside it', () => {
    const link = path.join(root, 'notes/escape.md');
    symlinkSync(path.join(outside, 'config'), link);
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: link } })).toMatchObject({ permissionDecision: 'deny' });
  });

  it('allows the root, an added folder and a staged attachment', () => {
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: path.join(root, 'notes/plain.md') } })).toBeNull();
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: path.join(allowed, 'notes.md') } })).toBeNull();
    expect(scoped({ tool_name: 'Grep', tool_input: { pattern: 'x', path: allowed } })).toBeNull();
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: path.join(staged, 'report.md') } })).toBeNull();
    expect(scoped({ tool_name: 'Glob', tool_input: { pattern: '**/*.md' } })).toBeNull();
  });

  it('reads a notes folder outside the root once it is allowed, and a vault symlinked out of the root', () => {
    const notes = mkdtempSync(path.join(tmpdir(), 'quorum-guard-notes-'));
    writeFileSync(path.join(notes, 'meeting.md'), '# Meeting\n');
    const at = (flags) => runWith(flags, { tool_name: 'Read', tool_input: { file_path: path.join(notes, 'meeting.md') } });
    expect(at(['--data-dir', data])).toMatchObject({ permissionDecision: 'deny' });
    expect(at(['--data-dir', data, '--allow', notes])).toBeNull();
    // the vault is a symlink inside root pointing at the notes folder; the agent reads it through root
    const vault = path.join(root, 'vault-link');
    symlinkSync(notes, vault);
    const viaLink = (flags) => runWith(flags, { tool_name: 'Read', tool_input: { file_path: path.join(vault, 'meeting.md') } });
    expect(viaLink(['--data-dir', data])).toMatchObject({ permissionDecision: 'deny' });
    expect(viaLink(['--data-dir', data, '--allow', vault])).toBeNull();
    rmSync(notes, { recursive: true, force: true });
  });

  it.runIf(process.platform === 'darwin')('denies the data folder through a path that changes its case', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'quorum-guard-case-'));
    const inner = path.join(home, 'Library', 'Quorum');
    mkdirSync(inner, { recursive: true });
    writeFileSync(path.join(inner, 'settings.json'), '{}');
    const variant = path.join(home, 'library', 'QUORUM', 'settings.json');
    const out = runWith(['--data-dir', inner, '--allow', home], { tool_name: 'Read', tool_input: { file_path: variant } });
    expect(out).toMatchObject({ permissionDecision: 'deny', permissionDecisionReason: expect.stringContaining('data folder') });
    rmSync(home, { recursive: true, force: true });
  });

  it('always denies the data folder, even when an allowed folder contains it', () => {
    expect(scoped({ tool_name: 'Read', tool_input: { file_path: path.join(data, 'settings.json') } })).toMatchObject({ permissionDecision: 'deny', permissionDecisionReason: expect.stringContaining('data folder') });
    expect(scoped({ tool_name: 'Glob', tool_input: { pattern: '*', path: data } })).toMatchObject({ permissionDecision: 'deny' });
    const wide = runWith(['--data-dir', data, '--allow', path.dirname(data)], { tool_name: 'Read', tool_input: { file_path: path.join(data, 'settings.json') } });
    expect(wide).toMatchObject({ permissionDecision: 'deny' });
  });
});
