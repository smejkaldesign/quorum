// The installed app on real data, the development copy on demo data: the quorum-dev names in Claude Code, Codex and
// Terminal (agentLink.js), the guard on the installed app's folders (cli/devGuard.mjs), the demo vault (scripts/dev-demo.mjs)
// and the one-time carry-over (scripts/move-dev-memory.mjs). Every home folder here is a temp folder.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexServer, createAgentLink, withCodexServer, withoutCodexServer } from '../agentLink.js';
import { devBlocked, devGuard, installedFolders, overlaps } from '../cli/devGuard.mjs';
import { inspectBrain } from '../brainDetect.js';
import { createVersionStore } from '../memoryVersions.js';
import { buildDemo, demoPaths } from '../scripts/dev-demo.mjs';
import { applyMove, planMove } from '../scripts/move-dev-memory.mjs';
import { registerOnboarding } from '../onboarding.js';
import { createSuggester } from '../suggest.js';

const tmp = (p = 'qsplit-') => mkdtempSync(path.join(tmpdir(), p));
const support = (home, app) => path.join(home, 'Library/Application Support', app);
const put = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

describe('the development copy in Claude Code, Codex and Terminal', () => {
  it('adds and removes itself as quorum-dev', async () => {
    const calls = [];
    const run = async (bin, args) => { calls.push([bin, ...args]); return { ok: false, missing: true, out: '' }; };
    const link = createAgentLink({ runtime: '/rt', cli: '/cli.mjs', env: { QUORUM_ENV: 'development' }, name: 'quorum-dev', home: tmp(), codexHome: tmp(), run, shell: async () => ({ kind: 'zsh', path: '', which: {} }) });
    await link.claude.status();
    await link.codex.add();
    expect(calls[0]).toEqual(['claude', 'mcp', 'get', 'quorum-dev']);
    expect(calls[1].slice(0, 4)).toEqual(['codex', 'mcp', 'add', 'quorum-dev']);
  });
  it('keeps the installed app entry when the development entry comes and goes in config.toml', () => {
    const dev = withCodexServer('a = 1\n', { command: '/dev', args: ['c', 'mcp'], env: { QUORUM_ENV: 'development' }, name: 'quorum-dev' });
    const both = withCodexServer(dev, { command: '/app', args: ['c', 'mcp'], env: {} });
    expect(codexServer(both)).toEqual({ form: 'table', ours: true });
    expect(codexServer(both, 'quorum-dev')).toEqual({ form: 'table', ours: true });
    const left = withoutCodexServer(both, 'quorum-dev');
    expect(codexServer(left)).toEqual({ form: 'table', ours: true });
    expect(codexServer(left, 'quorum-dev')).toBeNull();
    expect(withoutCodexServer(both)).toContain('[mcp_servers.quorum-dev]');
    expect(codexServer(withoutCodexServer(both), 'quorum-dev')).toEqual({ form: 'table', ours: true });
  });
});

describe('devGuard', () => {
  const home = tmp();
  const vault = path.join(home, 'brain', 'MyBrain');
  put(path.join(support(home, 'Quorum'), 'settings.json'), JSON.stringify({ brainRoot: path.join(home, 'brain'), vaultPath: vault, meetingSources: [path.join(home, 'granola')] }));
  it('reads the installed app folders', () => {
    expect(installedFolders({ home })).toEqual([path.join(home, 'brain'), vault, path.join(home, 'granola')]);
    expect(installedFolders({ home: tmp() })).toEqual([]);
  });
  it('rules out the same folder, one inside it and one around it, in the development copy only', () => {
    const at = (f, extra = {}) => devBlocked(f, { development: true, home, env: {}, ...extra });
    expect(at(vault)).toBe(path.join(home, 'brain'));
    expect(at(path.join(vault, '08-meetings'))).toBeTruthy();
    expect(at(home)).toBeTruthy();
    expect(at(path.join(home, 'demo'))).toBeNull();
    expect(at(path.join(home, 'brain-two'))).toBeNull();
    expect(devBlocked(vault, { development: false, home, env: {} })).toBeNull();
    expect(at(vault, { env: { QUORUM_DEV_REAL_VAULT: '1' } })).toBeNull();
    expect(overlaps('/a/b', '/a/bc')).toBe(false);
  });
  it('keeps each answer until the installed app settings change', () => {
    const h = tmp();
    const file = path.join(support(h, 'Quorum'), 'settings.json');
    put(file, JSON.stringify({ brainRoot: path.join(h, 'a') }));
    const taken = devGuard({ development: true, home: h, env: {} });
    expect(taken(path.join(h, 'a'))).toBe(path.join(h, 'a'));
    expect(taken(path.join(h, 'b'))).toBeNull();
    put(file, JSON.stringify({ brainRoot: path.join(h, 'b'), vaultPath: path.join(h, 'b', 'vault') }));
    expect(taken(path.join(h, 'a'))).toBeNull();
    expect(taken(path.join(h, 'b'))).toBe(path.join(h, 'b'));
    expect(devGuard({ development: false, home: h, env: {} })(path.join(h, 'b'))).toBeNull();
  });
});

describe('places a copy writes without a folder', () => {
  it('guesses no vault when none is saved', () => {
    const s = createSuggester({ runClaude: async () => '', toUI: () => {}, log: () => {}, getTranscript: () => [], getSettings: () => ({}), owner: 'Someone', noteLink: () => ({}), gate: () => ({}) });
    expect(s.vault()).toBeNull();
    expect(s.isExcluded('anything')).toBe(false);
  });
  it('refuses a new folder before writing any file into it', () => {
    const handlers = {};
    const dir = path.join(tmp(), 'taken');
    registerOnboarding({ ipcMain: { handle: (n, fn) => { handlers[n] = fn; } }, settings: {}, saveSettings: () => {}, inspectBrain, connect: (b) => b, refuse: (d) => (d === dir ? 'taken' : null), systemPreferences: {}, shell: {}, helperAsk: async () => ({}), axTrusted: async () => null, pickDir: async () => null, claudeStatus: async () => ({}), modelStatus: async () => null, log: () => {} });
    expect(() => handlers['onboarding-create-vault']({}, dir, 'Mine', null)).toThrow('taken');
    expect(existsSync(dir)).toBe(false);
  });
});

describe('the demo vault', () => {
  const NOW = Date.UTC(2026, 10, 30, 18);
  it('connects the development copy to a vault full of made-up notes, with imports paused and the old settings kept', () => {
    const home = tmp();
    const p = demoPaths(home);
    put(p.settings, JSON.stringify({ brainRoot: '/real', vaultPath: '/real/MyBrain', meetingsDir: '/real/m', sources: { granola: { connected: true, account: 'a@example.com' } }, modelSource: 'claude-code' }));
    buildDemo({ home, now: NOW, log: () => {} });
    const s = json(p.settings);
    expect(s).toMatchObject({ brainRoot: p.vault, vaultPath: p.vault, meetingsDir: null, modelSource: 'claude-code', sources: { granola: { connected: false, account: 'a@example.com' } } });
    expect(json(path.join(p.data, 'settings.before-demo.json')).vaultPath).toBe('/real/MyBrain');
    const b = inspectBrain(p.vault, { home });
    expect(b).toMatchObject({ root: p.vault, vault: p.vault, markers: { agentOS: 'CLAUDE.md', obsidian: true } });
    expect(readFileSync(path.join(p.vault, '03-projects/atlas-launch.md'), 'utf8')).toContain('[[Atlas Roadmap]]');
    expect(existsSync(path.join(p.vault, '08-meetings/granola'))).toBe(true);
  });
  it('plants updates for the review: one shown once, one waiting for approval, and a note an update made', () => {
    const home = tmp();
    const p = buildDemo({ home, now: NOW, log: () => {} });
    const store = createVersionStore({ dir: p.versions, now: () => NOW + 1000 });
    expect(store.dots(p.vault).files).toEqual({ '03-projects/atlas-launch.md': 'blue', '02-people/chen-li.md': 'green', '00-inbox/follow-up-globex.md': 'blue' });
    expect(store.review(p.vault, '00-inbox/follow-up-globex.md')).toMatchObject({ created: true });
    expect(store.review(p.vault, '03-projects/atlas-launch.md').before).toContain('end of this month');
  });
  it('builds it again on reset, and leaves a folder alone that is not the demo vault', () => {
    const home = tmp();
    const p = buildDemo({ home, now: NOW, log: () => {} });
    writeFileSync(path.join(p.vault, 'scratch.md'), 'test');
    buildDemo({ home, now: NOW, reset: true, log: () => {} });
    expect(existsSync(path.join(p.vault, 'scratch.md'))).toBe(false);
    expect(createVersionStore({ dir: p.versions, now: () => NOW }).list(p.vault, '03-projects/atlas-launch.md')).toHaveLength(1);
    const other = tmp();
    put(path.join(demoPaths(other).vault, 'mine.md'), 'keep');
    expect(() => buildDemo({ home: other, reset: true, log: () => {} })).toThrow(/not the demo vault/);
    expect(readFileSync(path.join(demoPaths(other).vault, 'mine.md'), 'utf8')).toBe('keep');
  });
  it('builds again a demo vault an older version wrote, and keeps one this version wrote', () => {
    const home = tmp();
    const p = buildDemo({ home, now: NOW, log: () => {} });
    writeFileSync(path.join(p.vault, 'scratch.md'), 'test');
    buildDemo({ home, now: NOW, log: () => {} });
    expect(existsSync(path.join(p.vault, 'scratch.md'))).toBe(true);
    const setup = path.join(p.vault, '.quorum', 'setup.json');
    // what the first version of the demo wrote: the name, with no demoVersion
    writeFileSync(setup, JSON.stringify({ name: 'Demo memory' }));
    buildDemo({ home, now: NOW, log: () => {} });
    expect(existsSync(path.join(p.vault, 'scratch.md'))).toBe(false);
    expect(existsSync(path.join(p.vault, '03-projects/atlas-launch.md'))).toBe(true);
  });
});

describe('carrying the development copy memory over to the installed app', () => {
  function homes() {
    const home = tmp();
    const dev = support(home, 'Quorum Dev'), prod = support(home, 'Quorum');
    const vault = path.join(home, 'brain', 'MyBrain');
    put(path.join(vault, '08-meetings/quorum-dev/2026-11-20 Sync.md'), '# Sync');
    put(path.join(vault, '08-meetings/quorum-dev/2026-11-21 Plan.md'), '# Plan');
    put(path.join(vault, '08-meetings/quorum/2026-11-21 Plan.md'), '# Plan, installed');
    put(path.join(dev, 'settings.json'), JSON.stringify({ brainRoot: path.join(home, 'brain'), vaultPath: vault, guardrails: { rules: [1] }, keeper: { on: true }, accounts: { slack: { connected: true } } }));
    put(path.join(dev, 'memory-findings.json'), '{"dev":1}');
    put(path.join(dev, 'fix-undo/a.json'), '{}');
    put(path.join(dev, 'auth.json'), '{"token":"x"}');
    put(path.join(prod, 'settings.json'), JSON.stringify({ brainRoot: path.join(home, 'brain'), vaultPath: vault, modelSource: 'claude-code' }));
    put(path.join(prod, 'memory-findings.json'), '{"prod":1}');
    return { home, dev, prod, vault };
  }
  it('lists the moves without changing anything, then copies memory and settings but never sign-ins', () => {
    const h = homes();
    const p = planMove({ home: h.home });
    expect(p.steps.filter((s) => s.kind === 'copy').map((s) => path.basename(s.from))).toEqual(['fix-undo', 'memory-findings.json']);
    expect(readFileSync(path.join(h.prod, 'memory-findings.json'), 'utf8')).toBe('{"prod":1}');
    applyMove(p);
    expect(readFileSync(path.join(h.prod, 'memory-findings.json'), 'utf8')).toBe('{"dev":1}');
    expect(readFileSync(path.join(h.prod, 'memory-findings.json.before-dev-move'), 'utf8')).toBe('{"prod":1}');
    expect(existsSync(path.join(h.prod, 'fix-undo/a.json'))).toBe(true);
    expect(existsSync(path.join(h.prod, 'auth.json'))).toBe(false);
    const s = json(path.join(h.prod, 'settings.json'));
    expect(s).toMatchObject({ modelSource: 'claude-code', guardrails: { rules: [1] }, keeper: { on: true } });
    expect(s.accounts).toBeUndefined();
  });
  it('runs once, and keeps the installed app files when a folder is already there', () => {
    const h = homes();
    put(path.join(h.prod, 'fix-undo/b.json'), '{"prod":1}');
    applyMove(planMove({ home: h.home }));
    expect(readFileSync(path.join(h.prod, 'fix-undo.before-dev-move/b.json'), 'utf8')).toBe('{"prod":1}');
    expect(existsSync(path.join(h.prod, 'fix-undo/a.json'))).toBe(true);
    expect(() => planMove({ home: h.home })).toThrow(/already ran/);
    expect(readFileSync(path.join(h.prod, 'memory-findings.json.before-dev-move'), 'utf8')).toBe('{"prod":1}');
    expect(json(path.join(h.prod, 'settings.json.before-dev-move')).modelSource).toBe('claude-code');
  });
  it('stops before any write when a backup from an unfinished run is there', () => {
    const h = homes();
    put(path.join(h.prod, 'memory-findings.json.before-dev-move'), 'old');
    expect(() => planMove({ home: h.home })).toThrow(/earlier run/);
    expect(readFileSync(path.join(h.prod, 'memory-findings.json'), 'utf8')).toBe('{"prod":1}');
  });
  it('moves the meeting notes the development copy recorded, and leaves one the installed app has', () => {
    const h = homes();
    applyMove(planMove({ home: h.home, meetings: true }));
    expect(readFileSync(path.join(h.vault, '08-meetings/quorum/2026-11-20 Sync.md'), 'utf8')).toBe('# Sync');
    expect(existsSync(path.join(h.vault, '08-meetings/quorum-dev/2026-11-20 Sync.md'))).toBe(false);
    expect(readFileSync(path.join(h.vault, '08-meetings/quorum/2026-11-21 Plan.md'), 'utf8')).toBe('# Plan, installed');
    expect(existsSync(path.join(h.vault, '08-meetings/quorum-dev/2026-11-21 Plan.md'))).toBe(true);
  });
  it('uses the vault from before the demo, and stops when the two apps use different vaults', () => {
    const h = homes();
    buildDemo({ home: h.home, now: Date.UTC(2026, 10, 30), log: () => {} });
    expect(planMove({ home: h.home }).vault).toBe(h.vault);
    put(path.join(h.prod, 'settings.json'), JSON.stringify({ vaultPath: path.join(h.home, 'other') }));
    expect(() => planMove({ home: h.home })).toThrow(/do not match/);
  });
});
