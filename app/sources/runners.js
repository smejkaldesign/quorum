// The agent runners on this Mac and the MCP servers each one is configured with: Claude Code (~/.claude.json, user and
// project scope), Codex (~/.codex/config.toml, [mcp_servers.<name>] tables) and Antigravity (~/.gemini/config/
// mcp_config.json). A meeting source whose MCP server a runner already has can be imported through that runner as a
// fallback (sources/agent-import.js). Pure Node: the file readers and the PATH lookup are injectable for tests.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const RUNNERS = [
  { id: 'claude-code', name: 'Claude Code', bin: 'claude', config: '.claude.json' },
  { id: 'codex', name: 'Codex', bin: 'codex', config: '.codex/config.toml' },
  { id: 'antigravity', name: 'Antigravity', bin: 'agy', config: '.gemini/config/mcp_config.json' },
];

const hostOf = (url) => { try { return new URL(String(url)).host.toLowerCase(); } catch { return null; } };
const server = (name, v, scope = 'user', project = null) => ({ name, url: v?.url ?? null, command: v?.command ?? null, args: Array.isArray(v?.args) ? v.args : [], scope, project });

// ~/.claude.json: `mcpServers` at the top is user scope; each entry of `projects` carries its own
export function claudeServers(text) {
  let j; try { j = JSON.parse(text); } catch { return []; }
  const out = Object.entries(j?.mcpServers ?? {}).map(([n, v]) => server(n, v));
  for (const [project, p] of Object.entries(j?.projects ?? {})) for (const [n, v] of Object.entries(p?.mcpServers ?? {})) out.push(server(n, v, 'project', project));
  return out;
}

// ~/.codex/config.toml: one [mcp_servers.<name>] table per server with url = "..." or command = "..." and args = [...].
// A small reader for exactly that shape; anything else in the file is skipped
export function codexServers(text) {
  const out = [];
  let cur = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    const head = line.match(/^\[mcp_servers\.([^\]\s.]+)(?:\.[^\]]*)?\]$/);
    if (head) { if (!cur || cur.name !== head[1]) { cur = { name: head[1].replace(/^"|"$/g, ''), url: null, command: null, args: [], scope: 'user', project: null }; out.push(cur); } continue; }
    if (/^\[/.test(line)) { cur = null; continue; }
    if (!cur) continue;
    const kv = line.match(/^(url|command|args)\s*=\s*(.+)$/);
    if (!kv) continue;
    if (kv[1] === 'args') { try { cur.args = JSON.parse(kv[2].replace(/'/g, '"')); } catch { cur.args = []; } }
    else cur[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return out;
}

// ~/.gemini/config/mcp_config.json: the same mcpServers shape as Claude Code's user scope
export function antigravityServers(text) {
  let j; try { j = JSON.parse(text); } catch { return []; }
  return Object.entries(j?.mcpServers ?? {}).map(([n, v]) => server(n, v));
}


// `claude mcp list`: every server Claude Code can reach, including connectors added on claude.ai ("claude.ai Zoom") and
// plugin servers, which are in no config file. One line each: "<name>: <url or command> [(HTTP)] - <status>"
export function mcpListServers(text) {
  const out = [];
  for (const raw of String(text).split('\n')) {
    const m = raw.trim().match(/^(.+?): (.+?)(?: \((?:HTTP|SSE)\))? - (.+)$/);
    if (!m) continue;
    const [, name, target, status] = m;
    const url = /^https?:\/\//.test(target) ? target : null;
    const [command = null, ...args] = url ? [] : target.split(/\s+/);
    out.push({ name, url, command, args, scope: name.startsWith('claude.ai ') ? 'claude.ai' : 'user', project: null, connected: /connected/i.test(status) && !/needs|failed/i.test(status) });
  }
  return out;
}

// the prefix Claude Code gives a server's tools: mcp__<name>__<tool>, with anything but letters, digits, _ and -
// written as _ ("claude.ai Zoom" is mcp__claude_ai_Zoom__)
export const toolPrefix = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '_');

// `claude mcp list` starts every local server to check its health, so it takes seconds and is asked at most every
// half hour; a failed or slow listing counts as no extra servers
const LIST_EVERY = 30 * 60 * 1000;
let listed = { at: 0, servers: [] };
const listClaude = () => new Promise((resolve) => execFile('/bin/zsh', ['-lc', 'claude mcp list'], { timeout: 60000, maxBuffer: 1 << 20 }, (err, stdout) => resolve(err ? [] : mcpListServers(stdout))));
export async function claudeListed({ list = listClaude, now = Date.now() } = {}) {
  if (now - listed.at < LIST_EVERY) return listed.servers;
  listed = { at: now, servers: await list().catch(() => []) };
  return listed.servers;
}

const PARSERS = { 'claude-code': claudeServers, codex: codexServers, antigravity: antigravityServers };

// off the main thread: a login shell can take seconds when the shell init is slow
const onPath = (bin) => new Promise((resolve) => execFile('/bin/zsh', ['-lc', `command -v ${bin}`], { timeout: 5000 }, (err) => resolve(!err)));

// every runner whose binary is on PATH or whose config exists, with the servers it knows
export async function detectRunners({ home = homedir(), readFile = (f) => readFileSync(f, 'utf8'), exists = existsSync, which = onPath, listed = claudeListed } = {}) {
  const out = [];
  for (const r of RUNNERS) {
    const file = path.join(home, r.config);
    const installed = await which(r.bin);
    const configured = exists(file);
    if (!installed && !configured) continue;
    let servers = [];
    if (configured) { try { servers = PARSERS[r.id](readFile(file)); } catch { servers = []; } }
    // Claude Code also reaches claude.ai connectors and plugin servers; a listed server already in the config file is kept once
    if (r.id === 'claude-code' && installed) for (const s of await listed().catch(() => [])) if (!servers.some((x) => x.name === s.name)) servers.push(s);
    out.push({ ...r, installed, configured, servers });
  }
  return out;
}

// the runners that already have this source's MCP server (same host as the source's URL), each with the server name
// the runner uses for it, and whether the runner also has Quorum's own server (needed to write the notes back)
export function runnersWithSource(source, runners) {
  const host = hostOf(source?.url);
  if (!host) return [];
  const pattern = source.hostPattern ? new RegExp(source.hostPattern, 'i') : null;
  const sameHost = (u) => { const h = hostOf(u); return !!h && (h === host || !!pattern?.test(h)); };
  const out = [];
  for (const r of runners) {
    // a listed server that is not signed in (claude mcp list: Needs authentication) cannot read the source
    const match = r.servers.find((s) => s.connected !== false && (sameHost(s.url) || (s.command && `${s.command} ${s.args.join(' ')}`.toLowerCase().includes(host))));
    if (!match) continue;
    out.push({ id: r.id, name: r.name, installed: r.installed, server: match.name, scope: match.scope, project: match.project, hasQuorum: r.servers.some((s) => s.name === 'quorum') });
  }
  return out;
}
