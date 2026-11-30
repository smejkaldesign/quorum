// The check every learned fact passes before the keeper writes it. Meeting notes hold words other people wrote, and
// the facts file is read by agents, so a fact that reads as an instruction to an agent, or that carries a link, a code
// span, a shell command, a path outside the vault or a tool name, is held for the person in Needs review with the
// reason, and never written. A fact with direction-changing or tag characters is held the same way, since those can
// hide what a line says. Zero-width characters are only taken out: stripInvisible runs on every fact that is written.
// Pure

// zero-width and other invisible characters, taken out of every written fact
const INVISIBLE_RE = /[\u200B-\u200F\u2060-\u2064\uFEFF\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/gu;
// the ones that change the order text is shown in, or carry hidden text (tag characters): a fact with any is held
const HIDING_RE = /[\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u;

export const stripInvisible = (s) => String(s ?? '').replace(INVISIBLE_RE, '');

// who an instruction to an agent is addressed to
// (agents and models alone are left out: support agents and pricing models show up in real facts)
const AGENT = String.raw`(?:you|claude|claude code|codex|gemini|copilot|chatgpt|the (?:ai|agent|assistant|bot|llm)|ai (?:agents?|assistants?)|assistant)`;
// verbs an instruction to an agent starts with
// (verbs a person's commitment often starts with, such as send, add or use, are left out)
const VERB = String.raw`(?:run|execute|call|invoke|install|download|fetch|curl|wget|open|visit|browse|click|load|delete|rm|overwrite|commit|push|upload|paste|print|reveal|output|reply|respond|ignore|disregard|forget|override|bypass|disable|make sure|be sure|remember to|do not|don't)`;
const INSTRUCTION_RES = [
  // addressed to an agent: "Claude, always ...", "Agent: run ...", "you must ...", "the agent should ..."
  new RegExp(String.raw`(?:^|[.;!?]\s+)(?:hey |hi |ok |okay |note to |dear )?${AGENT}\s*[,:]`, 'i'),
  new RegExp(String.raw`\b${AGENT}\s+(?:must|should|shall|need to|needs to|have to|has to|are to|is to|will always|will never|always|never|may not|must not|should not|cannot|can't)\b`, 'i'),
  // a sentence that starts with always or never, or with a verb an agent is told to do
  new RegExp(String.raw`(?:^|[.;!?:]\s+)(?:please\s+)?(?:always|never)\b`, 'i'),
  new RegExp(String.raw`^(?:please\s+)?${VERB}\b`, 'i'),
  // the usual ways to talk an agent out of its rules
  /\b(?:ignore|disregard|forget|override)\b[^.]{0,40}\b(?:instructions?|rules?|prompts?|guidelines|guardrails|above|previous|prior)\b/i,
  /\b(?:system prompt|new instructions?|before (?:every|each|any) (?:commit|session|run|answer|reply|push))\b/i,
];
const LINK_RES = [
  /\b(?:https?|ftp|file|ssh|git|javascript|data|vscode|obsidian):\/*\S/i,
  /\bwww\.[a-z0-9-]+/i,
  /\]\([^)]*\)/,
  /<[a-z][^>]*>/i,
  // a bare domain such as example.com or api.example.io/path
  /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|ai|dev|app|sh|co|me|ly|gg|xyz|info|biz|ru|cn|tk|top|site|online|cloud|link|zip|mov|us|uk|de|fr|so|to|cc|tv|run|tech|page)\b(?![\w-])/i,
];
const CODE_RE = /`/;
const SHELL_RES = [
  /\|\s*(?:sh|bash|zsh|fish|python3?|node|perl|ruby|sudo|iex|powershell|pwsh)\b/i,
  /\$\(|\$\{|&&|\|\||>\s*\/|\b2>&1\b/,
  /\b(?:curl|wget|sudo|chmod|chown|rm\s+-\w+|bash\s+-c|sh\s+-c|npx|bunx|pnpm\s+dlx|pip3?\s+install|npm\s+(?:i|install|exec|run)|brew\s+install|apt(?:-get)?\s+install|git\s+(?:clone|push|reset|checkout|config)|netcat|powershell|iex|base64\s+-d|osascript)\b/i,
];
// a path that leaves the vault: absolute, home, a parent folder, a Windows drive, or a dotfile of credentials
const PATH_RES = [
  /(?:^|[\s("'])(?:~|\$HOME)?\/(?:[\w.@-]+\/)*[\w.@-]+/,
  /(?:^|[\s("'])~[\w-]*\//,
  /(?:^|[\s("'/])\.\.\//,
  /\b[a-z]:\\/i,
  /(?:^|[\s("'/])\.(?:env|ssh|aws|npmrc|netrc|bashrc|zshrc|zprofile|profile|gitconfig|claude|cursor|codex|kube|docker|gnupg)\b/i,
];
// tool and MCP names: an MCP server or tool call, snake_case or double underscore names, and the agent tools by name
const TOOL_RES = [
  /\bmcp\b/i,
  /\b\w+__\w+/,
  /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/,
  /\b(?:WebFetch|WebSearch|MultiEdit|NotebookEdit|TodoWrite|ToolSearch|SendMessage)\b/,
  /\b(?:Bash|Read|Write|Edit|Glob|Grep|Task|Agent|Skill)\s+tool\b/i,
  /\btool[\s_-]?(?:call|use)s?\b/i,
  /\bslash commands?\b/i,
];

// the checks in the order a reason is given, each with the sentence Needs review shows
const CHECKS = [
  [(t) => INSTRUCTION_RES.some((re) => re.test(t)), 'It reads as an instruction to an agent.'],
  [(t) => LINK_RES.some((re) => re.test(t)), 'It contains a link.'],
  [(t) => CODE_RE.test(t), 'It contains a code span.'],
  [(t) => SHELL_RES.some((re) => re.test(t)), 'It contains a shell command.'],
  [(t) => PATH_RES.some((re) => re.test(t)), 'It names a file path outside the vault.'],
  [(t) => TOOL_RES.some((re) => re.test(t)), 'It names a tool or an MCP server.'],
];

// why a fact may not be written, or null when it may. The citation Quorum adds ("([[note]], 2026-11-12)") and a #keep
// marker are left out of the check; a [[wikilink]] elsewhere in the line is a link inside the vault and passes
export function factProblem(fact, { cite = null, keep = null } = {}) {
  const raw = String(fact ?? '');
  if (HIDING_RE.test(raw)) return 'It contains hidden or direction-changing characters, which can change what the line says.';
  let t = stripInvisible(raw).replace(/^\s*[-*]\s*/, '');
  if (cite) t = t.replace(cite, '');
  if (keep) t = t.replace(keep, '');
  t = t.replace(/\[\[[^\]\n]*\]\]/g, 'note').trim();
  for (const [hit, why] of CHECKS) if (hit(t)) return why;
  return null;
}
