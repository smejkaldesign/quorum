import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { agentArgs, safetySettings } from '../agent.js';

describe('safetySettings', () => {
  it('passes the compiled guardrails to the read guard as flags and attaches only the included hooks that exist', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'agent-safety-'));
    mkdirSync(path.join(root, '.claude/hooks'), { recursive: true });
    writeFileSync(path.join(root, '.claude/hooks/opted-out-guard.py'), '# guard\n');
    writeFileSync(path.join(root, '.claude/hooks/tripwire.sh'), '# post\n');
    const s = safetySettings(root, {
      denyDirs: ['02-personal', 'clients/acme'], frontmatterKeys: ['confidential', 'legal_hold'], secretPattern: null, secretsOff: false,
      hooks: [{ path: path.join(root, '.claude/hooks/opted-out-guard.py'), stage: 'pre' }, { path: path.join(root, '.claude/hooks/tripwire.sh'), stage: 'post' }, { path: path.join(root, '.claude/hooks/missing.py'), stage: 'pre' }],
    });
    const guard = s.hooks.PreToolUse[0].hooks[0].command;
    expect(guard).toContain('read-guard.py');
    expect(guard).toContain("--deny '02-personal' --deny 'clients/acme'");
    expect(guard).toContain("--frontmatter-key 'confidential' --frontmatter-key 'legal_hold'");
    expect(guard).toContain('--log-denied');
    expect(guard).not.toContain('--no-secrets');
    expect(s.hooks.PreToolUse).toHaveLength(2);
    expect(s.hooks.PreToolUse[1].hooks[0].command).toBe(`python3 '${path.join(root, '.claude/hooks/opted-out-guard.py')}'`);
    expect(s.hooks.PostToolUse).toHaveLength(1);
    expect(s.hooks.PostToolUse[0].hooks[0].command).toBe(`zsh '${path.join(root, '.claude/hooks/tripwire.sh')}'`);
  });
  it('keeps a folder name with shell syntax as plain text when the shell runs the hook', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'agent-safety-'));
    const marker = path.join(root, 'ran');
    const hostile = `private$(touch ${marker})\`touch ${marker}\`'x"y`;
    const cmd = safetySettings(root, { denyDirs: [hostile] }).hooks.PreToolUse[0].hooks[0].command;
    // the same command line with printf in place of the guard: the shell prints each argument as it receives it
    const out = execSync(cmd.replace(/^python3 '[^']*'/, "printf '%s\\n'"), { shell: '/bin/sh' }).toString();
    expect(out.split('\n')).toContain(hostile);
    expect(existsSync(marker)).toBe(false);
  });
  it('turns the secret rule off or extends it when the rules say so, and runs with nothing but the built-in guard by default', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'agent-safety-'));
    expect(safetySettings(root, { secretsOff: true }).hooks.PreToolUse[0].hooks[0].command).toContain('--no-secrets');
    expect(safetySettings(root, { secretPattern: String.raw`\.sqlite$` }).hooks.PreToolUse[0].hooks[0].command).toContain(String.raw`--secret-pattern '\.sqlite$'`);
    const plain = safetySettings(root);
    expect(plain.hooks.PreToolUse).toHaveLength(1);
    expect(plain.hooks.PostToolUse).toHaveLength(0);
  });
});

describe('the agent command line', () => {
  const base = { model: 'sonnet', system: 'S', root: '/v', guards: { denyDirs: [] } };
  const flag = (args, name) => args[args.indexOf(name) + 1];
  it('stays read-only with nothing included', () => {
    const a = agentArgs(base);
    expect(flag(a, '--tools')).toBe('Read,Grep,Glob');
    expect(flag(a, '--setting-sources')).toBe('');
    expect(a).not.toContain('--mcp-config');
    expect(flag(a, '--append-system-prompt')).toBe('S');
  });
  it('loads nothing from the vault, whatever an older saved Memory list included', () => {
    const a = agentArgs({ ...base, extra: { dirs: [], powers: { instructions: '/v/CLAUDE.md', skills: true, agents: true, mcp: '/v/.mcp.json' } } });
    expect(a).toEqual(agentArgs(base));
    expect(a).toContain('--strict-mcp-config');
  });
  it('adds each included folder as a readable directory', () => {
    const a = agentArgs({ ...base, extra: { dirs: ['/notes/a', '/notes/b'] } });
    expect(a.slice(-4)).toEqual(['--add-dir', '/notes/a', '--add-dir', '/notes/b']);
  });
  it('passes the attachment and included folders to the read guard as its only folders outside root', () => {
    const a = agentArgs({ ...base, files: ['/tmp/att/1111/report.pdf'], extra: { dirs: ['/notes/a'] } });
    const guard = JSON.parse(flag(a, '--settings')).hooks.PreToolUse[0].hooks[0].command;
    expect(guard).toContain("--allow '/tmp/att/1111'");
    expect(guard).toContain("--allow '/notes/a'");
    expect(guard).toMatch(/--data-dir '[^']+'/);
    expect(a.slice(-4)).toEqual(['--add-dir', '/tmp/att/1111', '--add-dir', '/notes/a']);
  });
  it('lets the guard read the vault and meeting folders that sit outside root', () => {
    const a = agentArgs({ ...base, extra: { dirs: [], readRoots: ['/Volumes/Notes/vault', '/Volumes/Notes/meetings'] } });
    const guard = JSON.parse(flag(a, '--settings')).hooks.PreToolUse[0].hooks[0].command;
    expect(guard).toContain("--allow '/Volumes/Notes/vault'");
    expect(guard).toContain("--allow '/Volumes/Notes/meetings'");
    expect(a.slice(-4)).toEqual(['--add-dir', '/Volumes/Notes/vault', '--add-dir', '/Volumes/Notes/meetings']);
  });
});
