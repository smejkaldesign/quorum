import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BY_ID } from '../sources/catalog.js';
import { detectRunners, mcpListServers, runnersWithSource, toolPrefix } from '../sources/runners.js';
import { dueFor, importPrompt, runnerCommand } from '../sources/agent-import.js';
import { createSources } from '../sources/index.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cli', 'quorum.mjs');

const LISTED = [
  'Checking MCP server health…',
  '',
  'claude.ai Zoom: https://mcp-us.zoom.us/mcp/zoom/streamable - ✔ Connected',
  'claude.ai artlist: https://mcp.artlist.io/mcp - ! Needs authentication',
  'granola: https://mcp.granola.ai/mcp (HTTP) - ✔ Connected',
  'quorum: /opt/homebrew/bin/node /x/cli/quorum.mjs mcp - ✔ Connected',
].join('\n');

describe('Zoom through the agent: finding the connector', () => {
  it('reads claude.ai connectors and plugin servers from claude mcp list', () => {
    const s = mcpListServers(LISTED);
    expect(s.map((x) => [x.name, x.url, x.command, x.scope, x.connected])).toEqual([
      ['claude.ai Zoom', 'https://mcp-us.zoom.us/mcp/zoom/streamable', null, 'claude.ai', true],
      ['claude.ai artlist', 'https://mcp.artlist.io/mcp', null, 'claude.ai', false],
      ['granola', 'https://mcp.granola.ai/mcp', null, 'user', true],
      ['quorum', null, '/opt/homebrew/bin/node', 'user', true],
    ]);
  });

  it('counts a claude.ai Zoom connector on a regional host as having Zoom, and one that needs sign in as not', async () => {
    const runners = await detectRunners({ home: '/h', exists: () => false, which: async (bin) => bin === 'claude', listed: async () => mcpListServers(LISTED) });
    expect(runnersWithSource(BY_ID.zoom, runners)).toEqual([{ id: 'claude-code', name: 'Claude Code', installed: true, server: 'claude.ai Zoom', scope: 'claude.ai', project: null, hasQuorum: true }]);
    const signedOut = await detectRunners({ home: '/h', exists: () => false, which: async (bin) => bin === 'claude', listed: async () => mcpListServers(LISTED.replace('Zoom: https://mcp-us.zoom.us/mcp/zoom/streamable - ✔ Connected', 'Zoom: https://mcp.zoom.us/mcp - ! Needs authentication')) });
    expect(runnersWithSource(BY_ID.zoom, signedOut)).toEqual([]);
    expect(runnersWithSource(BY_ID.zoom, [{ id: 'codex', name: 'Codex', installed: true, servers: [{ name: 'z', url: 'https://mcp.zoom.us.evil.example/mcp', args: [] }] }])).toEqual([]);
  });

  it('does not list servers for a Claude Code that is not on PATH', async () => {
    let asked = false;
    await detectRunners({ home: '/h', exists: () => false, which: async () => false, listed: async () => { asked = true; return []; } });
    expect(asked).toBe(false);
  });

  it('allows the connector\'s tools under the prefix Claude Code gives them', () => {
    expect(toolPrefix('claude.ai Zoom')).toBe('claude_ai_Zoom');
    expect(toolPrefix('plugin:zoom:zoom-mcp')).toBe('plugin_zoom_zoom-mcp');
    expect(toolPrefix('granola')).toBe('granola');
    const cmd = runnerCommand('claude-code', { server: 'claude.ai Zoom', prompt: 'p', quorum: { runtime: 'node', cli: 'q.mjs' } });
    expect(cmd.args).toContain('mcp__claude_ai_Zoom__*');
  });
});

describe('Zoom through the agent: the task', () => {
  it('asks for My Notes and gives the calendar titles and people for generic note names', () => {
    const p = importPrompt({ source: BY_ID.zoom, server: 'claude.ai Zoom', since: '2026-12-02T17:00:00Z', calls: [{ title: 'Design review', start: '2026-12-02T18:00:00Z', attendees: [{ name: 'Maya Chen', email: 'maya@example.com' }] }] });
    expect(p).toContain('Zoom My Notes');
    expect(p).toContain('2026-12-02 18:00 "Design review", attendees: Maya Chen');
    expect(p).toContain('source "zoom"');
    expect(p).toContain('on or after 2026-12-02');
  });
  it('runs after-calls from the calendar, never on the clock', () => {
    expect(dueFor('after-calls', null)).toBe(false);
    expect(dueFor('hourly', null)).toBe(true);
  });
});

describe('Zoom through the agent: after each call', () => {
  const ZOOM_RUNNERS = [{ id: 'claude-code', name: 'Claude Code', installed: true, servers: [{ name: 'claude.ai Zoom', url: 'https://mcp.zoom.us/mcp', args: [] }, { name: 'quorum', command: 'node', args: [] }] }];
  const setup = ({ schedule = 'after-calls', calls = [], runners = ZOOM_RUNNERS, zoom = {} } = {}) => {
    const root = mkdtempSync(path.join(tmpdir(), 'zoom-calls-'));
    let t = Date.parse('2026-12-02T19:00:00Z');
    const runs = [];
    const settings = { sources: { zoom: { agentSchedule: schedule, agentRunner: 'claude-code', ...zoom } } };
    const s = createSources({
      settings, saveSettings: () => {}, meetingsDir: () => root, openExternal: () => {}, agentRuntime: { runtime: 'node', cli: 'q.mjs', env: {} },
      detect: async () => runners, recentCalls: async () => calls, now: () => t,
      importer: async (a) => { runs.push(a); return { imported: 0, skipped: 0, listed: 0, caughtUp: true }; },
    });
    s.stop();
    return { s, root, runs, settings, advance: (min) => { t += min * 60000; } };
  };
  const call = { title: 'Design review', start: '2026-12-02T18:00:00Z', end: '2026-12-02T18:55:00Z', attendees: [], platform: 'zoom' };
  const settle = () => new Promise((r) => setTimeout(r, 20));

  it('waits five minutes after the call, imports, then tries again at 20, 45 and 90 minutes and stops', async () => {
    const { s, runs, advance } = setup({ calls: [call] });
    await settle();
    await s.watchCalls();
    expect(runs).toHaveLength(1);
    expect(runs[0].since).toBe('2026-12-02T18:00:00.000Z');
    expect(runs[0].calls).toEqual([call]);
    expect(runs[0].source.id).toBe('zoom');
    await s.watchCalls();
    expect(runs).toHaveLength(1);
    for (const m of [15, 25, 45, 60]) { advance(m); await s.watchCalls(); }
    expect(runs).toHaveLength(4);
  });

  it('stops trying once a note for the call is in the meetings folder', async () => {
    const { s, root, runs, advance } = setup({ calls: [call] });
    await settle();
    await s.watchCalls();
    mkdirSync(path.join(root, 'zoom'));
    writeFileSync(path.join(root, 'zoom', '2026-12-02-design-review.md'), '---\nsource: zoom\nsource_id: "z1"\ntitle: "Design review"\ndate: 2026-12-02T18:01:00.000Z\n---\n# Design review\n');
    advance(15);
    await s.watchCalls();
    expect(runs).toHaveLength(1);
  });

  it('runs nothing for calls on other platforms, a call that just ended, or a schedule that is not after-calls', async () => {
    const other = setup({ calls: [{ ...call, platform: 'meet' }] });
    await settle(); await other.s.watchCalls();
    expect(other.runs).toHaveLength(0);
    const early = setup({ calls: [{ ...call, end: '2026-12-02T18:58:00Z' }] });
    await settle(); await early.s.watchCalls();
    expect(early.runs).toHaveLength(0);
    const hourly = setup({ schedule: 'hourly', calls: [call] });
    await settle(); await hourly.s.watchCalls();
    expect(hourly.runs).toHaveLength(0);
  });

  it('starts a first import at the date the person picked', async () => {
    const { s, runs, settings } = setup({ schedule: 'off' });
    await settle();
    s.handlers['source-set-option']('zoom', { agentSince: '2026-10-01T00:00:00.000Z' });
    expect(settings.sources.zoom.agentSince).toBe('2026-10-01T00:00:00.000Z');
    s.handlers['source-set-option']('zoom', { agentSince: 'not a date' });
    expect(settings.sources.zoom.agentSince).toBe('2026-10-01T00:00:00.000Z');
    expect(await s.handlers['source-agent-import']('zoom')).toEqual({ ok: true });
    await settle();
    expect(runs[0].since).toBe('2026-10-01T00:00:00.000Z');
  });

  it('Connect turns on the import after each call and starts a first run from the since date', async () => {
    const { s, runs, settings } = setup({ schedule: 'off', zoom: { agentSince: '2026-11-01T00:00:00.000Z' } });
    await settle();
    expect(await s.handlers['source-connect']('zoom')).toEqual({ ok: true });
    expect(settings.sources.zoom).toMatchObject({ connected: true, method: 'agent', agentSchedule: 'after-calls', agentRunner: 'claude-code' });
    await settle();
    expect(runs).toHaveLength(1);
    expect(runs[0].since).toBe('2026-11-01T00:00:00.000Z');
  });

  it('keeps importing after each call once connected', async () => {
    const { s, runs } = setup({ calls: [call], zoom: { connected: true } });
    await settle();
    await s.watchCalls();
    expect(runs).toHaveLength(1);
  });

  it('Sync on a connected Zoom row runs the agent import, never the direct sync', async () => {
    const { s, runs } = setup({ schedule: 'off', zoom: { connected: true } });
    await settle();
    expect(await s.handlers['source-sync']('zoom')).toEqual({ ok: true });
    await settle();
    expect(runs).toHaveLength(1);
    expect(runs[0].source.id).toBe('zoom');
  });

  it('Connect keeps a schedule and an agent the person picked earlier', async () => {
    const codex = { id: 'codex', name: 'Codex', installed: true, servers: [{ name: 'zoom', url: 'https://mcp-eu.zoom.us/mcp', args: [] }] };
    const { s, settings } = setup({ schedule: 'daily', runners: [...ZOOM_RUNNERS, codex], zoom: { agentRunner: 'codex' } });
    await settle();
    expect(await s.handlers['source-connect']('zoom')).toEqual({ ok: true });
    expect(settings.sources.zoom).toMatchObject({ connected: true, agentSchedule: 'daily', agentRunner: 'codex' });
  });

  it('reads a Zoom import 0.4.9 kept on a schedule as connected', () => {
    for (const [schedule, connected] of [['after-calls', true], ['hourly', true], ['off', false]]) {
      const { settings } = setup({ schedule });
      expect(!!settings.sources.zoom.connected, schedule).toBe(connected);
    }
  });

  it('says what is missing when no agent has Zoom, and turns the import off on Disconnect', async () => {
    const none = setup({ runners: [], schedule: 'off' });
    await settle();
    expect((await none.s.handlers['source-connect']('zoom')).error).toMatch(/No agent on this Mac has Zoom connected/);
    expect(none.settings.sources.zoom.connected).toBeFalsy();
    const { s, settings } = setup({ zoom: { connected: true } });
    await s.handlers['source-disconnect']('zoom');
    expect(settings.sources.zoom).toMatchObject({ connected: false, agentSchedule: 'off' });
  });
});

describe('Zoom My Notes on the Connectors page', () => {
  it('has a Meeting notes row that reads the zoom source, with capture on or off', async () => {
    const { connectorsFor, isConnected } = await import('../connectors/library.js');
    for (const meetingCapture of [false, true]) {
      const row = connectorsFor({ meetingCapture }).find((x) => x.id === 'zoom-notes');
      expect(row).toMatchObject({ kind: 'mcp-source', source: 'zoom', category: 'meeting-notes', status: 'available' });
      expect(isConnected(row, { sources: [{ id: 'zoom', connected: true }] })).toBe(true);
      expect(isConnected(row, { sources: [{ id: 'zoom', connected: false }] })).toBe(false);
    }
    expect(connectorsFor().find((x) => x.id === 'zoom').source).toBeUndefined();
  });
  it('keeps a Zoom note\'s chip on Zoom', async () => {
    const { sourceApp } = await import('../src/AppChip.tsx');
    expect(sourceApp('zoom')).toEqual({ id: 'zoom', name: 'Zoom' });
    expect(sourceApp('granola')).toEqual({ id: 'granola', name: 'Granola' });
  });
});

describe('import_meeting keeps opted-out meetings out', () => {
  it('skips a meeting whose title or people name an opted-out company', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'quorum-home-'));
    const meetings = path.join(home, 'vault', '08-meetings');
    mkdirSync(meetings, { recursive: true });
    const support = path.join(home, 'Library', 'Application Support', 'Quorum');
    mkdirSync(support, { recursive: true });
    writeFileSync(path.join(support, 'settings.json'), JSON.stringify({ meetingsDir: meetings, workspace: { optOuts: [{ name: 'Globex' }] } }));
    const send = (args) => spawnSync(process.execPath, [CLI, 'mcp'], { input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'import_meeting', arguments: args } })}\n`, env: { ...process.env, HOME: home, QUORUM_ENV: '' }, encoding: 'utf8', timeout: 15000 });
    expect(send({ source: 'zoom', id: 'z1', title: 'Globex renewal', date: '2026-12-02T18:00:00Z', body: 'x' }).stdout).toContain('opt-out');
    expect(send({ source: 'zoom', id: 'z2', title: 'Maya\'s notes', date: '2026-12-02T19:00:00Z', participants: ['Pat (Globex)'], body: 'x' }).stdout).toContain('opt-out');
    expect(existsSync(path.join(meetings, 'zoom')) ? readdirSync(path.join(meetings, 'zoom')) : []).toEqual([]);
    send({ source: 'zoom', id: 'z3', title: 'Design review', date: '2026-12-02T20:00:00Z', body: 'x' });
    expect(readdirSync(path.join(meetings, 'zoom'))).toHaveLength(1);
  });
});
