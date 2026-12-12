// Import through the person's own agent: the fallback for a meeting source the runner already has connected. The
// runner (Claude Code, Codex or Antigravity) runs headless with one task: list the source's meetings through its
// MCP server and write each one into Quorum through the quorum MCP server's import_meeting tool, which dedupes by
// source id. Claude Code and Codex get the quorum server added for the run; Antigravity has to carry it in its own
// config. The trade-offs are stated to the person before they choose it, in TRADEOFFS (agent-import-shared.js), in plain words.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { agentEnv, resolveBin, whenPathReady } from '../agentEnv.js';
import { toolPrefix } from './runners.js';

// the schedule choices and trade-off text live in agent-import-shared.js, which the Connectors page can load
import { SCHEDULES } from './agent-import-shared.js';

export { SCHEDULES, TRADEOFFS } from './agent-import-shared.js';
export const TIMEOUT_MS = 20 * 60 * 1000;
// meetings per run; a run that lists this many has not caught up, so the next run lists from the start again
export const LIMIT = 100;


const short = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : null);

// the task the runner gets. It names the two MCP servers by the names the runner knows them under and leaves tool
// names to the agent, since every source's server has its own. Notes already in Quorum are skipped by id. calls: the
// calendar events the notes should belong to, [{ title, start, attendees }]; a source such as Zoom names many notes
// generically ("Maya's notes"), so a note that matches one by time takes the event's title and people
export function importPrompt({ source, server, since = null, limit = LIMIT, transcripts = false, calls = [] }) {
  const from = short(since);
  const at = (iso) => new Date(iso).toISOString().slice(0, 16).replace('T', ' ');
  return [
    `Task: import ${source.name} meeting notes into Quorum. Use only MCP tools; do not read or write files and do not run commands.`,
    `1. With the "${server}" MCP server, list ${source.lists ?? 'the meetings'}${from ? ` from on or after ${from}` : ''}, newest first, up to ${limit}.`,
    `2. For each meeting, fetch ${source.reads ?? 'its summary or notes text'}, and its title, date, participants and a link to it in ${source.name} if there is one.`,
    ...(calls.length ? [
      '   These calendar events ended recently (UTC). When a meeting started within 15 minutes of one, use that event\'s title and attendees as the title and participants:',
      ...calls.slice(0, 20).map((c) => `   - ${at(c.start)} ${JSON.stringify(String(c.title ?? '').slice(0, 120))}${c.attendees?.length ? `, attendees: ${c.attendees.slice(0, 20).map((a) => a.name || a.email).filter(Boolean).join(', ')}` : ''}`),
    ] : []),
    `3. Call the "quorum" MCP server's import_meeting tool once per meeting with: source "${source.id}", id (the meeting's id in ${source.name}), title, date (ISO 8601), participants (names), url, and body (the notes as markdown, kept as close to the original wording as the tool allows; do not summarize further).`,
    ...(transcripts ? [`   The person asked Quorum to file transcripts: when ${source.name} has the meeting's transcript, pass it as transcript, word for word.`] : []),
    `   When ${source.name} has no notes for a meeting yet, still call import_meeting with an empty body; Quorum fills the note in when a later run imports it with its notes.`,
    '4. import_meeting answers skipped:true for a meeting Quorum already has or must not file, and updated:true when it filled in a note that had no notes yet; move on without changes.',
    '5. When done, answer with one line: "Imported N, updated U, skipped M" and nothing else.',
  ].join('\n');
}

// the headless invocation for each runner. `quorum` is how to start Quorum's own MCP server (runtime, cli, env)
export function runnerCommand(runnerId, { server, prompt, quorum, model = null }) {
  const quorumServer = { command: quorum.runtime, args: [quorum.cli, 'mcp'], env: quorum.env ?? {} };
  if (runnerId === 'claude-code') {
    return {
      bin: 'claude',
      args: [
        '-p', '--output-format', 'json', ...(model ? ['--model', model] : []),
        // the person's own servers stay (that is where the source and its sign-in live); quorum is added for this run
        '--mcp-config', JSON.stringify({ mcpServers: { quorum: quorumServer } }),
        '--allowedTools', `mcp__${toolPrefix(server)}__*`, 'mcp__quorum__*',
        // meeting text from the source is untrusted: no shell, file or web tools, whatever the person's own settings allow
        '--disallowedTools', 'Bash', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Task',
        '--permission-mode', 'default',
        '--no-session-persistence', '--disable-slash-commands',
      ],
      stdin: prompt,
    };
  }
  if (runnerId === 'codex') {
    const toml = (v) => JSON.stringify(v);
    const env = Object.entries(quorumServer.env).map(([k, v]) => `${k} = ${toml(String(v))}`).join(', ');
    return {
      bin: 'codex',
      args: [
        'exec', '--json', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only', ...(model ? ['-m', model] : []),
        '-c', `mcp_servers.quorum.command=${toml(quorumServer.command)}`,
        '-c', `mcp_servers.quorum.args=${toml(quorumServer.args)}`,
        ...(env ? ['-c', `mcp_servers.quorum.env={ ${env} }`] : []),
        '-',
      ],
      stdin: prompt,
    };
  }
  if (runnerId === 'antigravity') {
    // agy has no per-run MCP flag, so the quorum server must already be in ~/.gemini/config/mcp_config.json
    return { bin: 'agy', args: ['-p', prompt, '--output-format', 'json', '--disable-slash-commands', ...(model ? ['--model', model] : [])], stdin: null };
  }
  throw new Error(`Unknown runner ${runnerId}`);
}

// the last line of a json or text answer that reads "Imported N, updated U, skipped M" (or, from an older prompt,
// "Imported N, skipped M"); a filled-in note counts as imported
export function parseSummary(text) {
  const m = String(text ?? '').match(/Imported\s+(\d+),\s*(?:updated\s+(\d+),\s*)?skipped\s+(\d+)/i);
  return m ? { imported: Number(m[1]) + Number(m[2] ?? 0), skipped: Number(m[3]) } : null;
}

const countNotes = (dir) => { try { return readdirSync(dir).filter((f) => f.endsWith('.md')).length; } catch { return 0; } };

// one run; the result counts notes in the source folder before and after, since that is what actually landed
// cwd: a server the runner knows only inside one project (Claude Code project scope) is reachable only from that folder
export async function runImport({ runnerId, server, source, since, quorum, dir, cwd = null, model = null, transcripts = false, calls = [], spawnImpl = spawn, env = process.env, timeoutMs = TIMEOUT_MS, onLine = () => {}, signal = null }) {
  const cmd = runnerCommand(runnerId, { server, prompt: importPrompt({ source, server, since, transcripts, calls }), quorum, model });
  const before = countNotes(dir);
  await whenPathReady();
  const { code, out, err } = await new Promise((resolve, reject) => {
    // the runner bills the person's own sign-in, as the trade-offs say; an exported API key would change that
    const clean = agentEnv(env); delete clean.ANTHROPIC_API_KEY; delete clean.OPENAI_API_KEY;
    const proc = spawnImpl(resolveBin(cmd.bin), cmd.args, { env: clean, stdio: ['pipe', 'pipe', 'pipe'], ...(cwd && existsSync(cwd) ? { cwd } : {}) });
    let out = '', err = '';
    const timer = setTimeout(() => { proc.kill(); reject(new Error(`${runnerId} took longer than ${Math.round(timeoutMs / 60000)} minutes.`)); }, timeoutMs);
    proc.stdout.on('data', (d) => { out += d; for (const l of String(d).split('\n')) if (l.trim()) onLine(l); });
    proc.stderr.on('data', (d) => { err += d; });
    proc.on('error', (e) => { clearTimeout(timer); reject(e.code === 'ENOENT' ? new Error(`${cmd.bin} is not on PATH.`) : e); });
    proc.on('close', (code) => { clearTimeout(timer); if (signal?.aborted) reject(new Error('Cancelled.')); else resolve({ code, out, err }); });
    signal?.addEventListener('abort', () => { proc.kill(); }, { once: true });
    // a Cancel that came before the process started
    if (signal?.aborted) proc.kill();
    proc.stdin.on?.('error', () => {});
    if (cmd.stdin !== null) proc.stdin.end(cmd.stdin); else proc.stdin.end();
  });
  const after = countNotes(dir);
  // Claude Code's json output is one object with result; Codex's --json is one event per line; agy's json has text
  let text = out;
  try { const j = JSON.parse(out); text = j.result ?? j.text ?? j.output ?? out; } catch {}
  if (code !== 0) throw new Error(err.trim().split('\n')[0] || `${runnerId} exited ${code}`);
  const said = parseSummary(text) ?? parseSummary(out);
  const listed = said ? said.imported + said.skipped : after - before;
  return { imported: Math.max(0, after - before), skipped: said?.skipped ?? 0, listed, caughtUp: listed < LIMIT, said, text: String(text).slice(0, 2000) };
}

export function dueFor(schedule, lastRunAt, now = Date.now()) {
  // after-calls runs from the calendar (sources/index.js watchCalls), not on a clock
  if (!SCHEDULES.includes(schedule) || schedule === 'off' || schedule === 'after-calls') return false;
  if (!lastRunAt) return true;
  const gap = schedule === 'hourly' ? 3600000 : 86400000;
  return now - new Date(lastRunAt).getTime() >= gap;
}
