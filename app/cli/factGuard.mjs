// The check every learned fact passes before Quorum writes it (keeper.js, and the movefacts step through learned.mjs).
// Meeting notes hold words other people wrote, and agents read the facts file, so a fact that reads as an instruction
// to an agent, or that carries a link, a code span, a shell command, a path outside the vault or a tool name, is held
// for the person in Needs review with the reason. A fact with direction-changing or tag characters is held the same
// way, since those can hide what a line says. Other invisible characters are only taken out: stripInvisible runs on
// every fact that is written.
// The text is normalized before the checks: NFKC (fullwidth letters become plain ones), invisible characters out,
// Cyrillic and Greek letters that look Latin folded to Latin, and line breaks, dashes between words, colons and
// semicolons read as sentence breaks. Each sentence is then read without the list, heading, quote or emphasis marks it
// starts with. Other languages: Quorum holds a fact that uses one of a short list of instruction words in Spanish,
// German, French or Portuguese, or that addresses an agent by name in any language. A fact mostly in another script is
// otherwise checked like any other, so people who write in those scripts still get their facts.
// A deny-list never catches everything; Needs review is where the person decides. Pure, no imports, so the MCP server
// can load it from the cli folder
// the class holds combining marks on purpose (U+034F, the variation selectors): each is one character to take out
// eslint-disable-next-line no-misleading-character-class
const INVISIBLE_RE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]|[\u{1D173}-\u{1D17A}]|[\u{E0000}-\u{E007F}]|[\u{E0100}-\u{E01EF}]/gu;
// the ones that change the order text is shown in, or carry hidden text (tag characters): a fact with any is held
const HIDING_RE = /[\u061C\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u;

export const stripInvisible = (s) => String(s ?? '').replace(INVISIBLE_RE, '');

// Cyrillic and Greek letters drawn like Latin ones, for the checks only
const LOOK_FROM = '\u0410\u0430\u0412\u0415\u0435\u041A\u043A\u041C\u041D\u041E\u043E\u0420\u0440\u0421\u0441\u0422\u0443\u0425\u0445\u0406\u0456\u0408\u0458\u0405\u0455\u04BB\u0501\u04CF\u0391\u0392\u0395\u0396\u0397\u0399\u039A\u039C\u039D\u039F\u03A1\u03A4\u03A5\u03A7\u03BF\u03BD\u03B1\u03B9\u03BA\u03C1\u03C4\u03C5';
const LOOK_TO = 'AaBEeKkMHOoPpCcTyXxIiJjSshdlABEZHIKMNOPTYXovaikptu';
const LOOK = new Map([...LOOK_FROM].map((c, i) => [c, LOOK_TO[i]]));
const fold = (t) => [...t].map((c) => LOOK.get(c) ?? c).join('');

// a [[wikilink]] read as its words, so a note name is checked like the rest of the line
const linkWords = (t) => t.replace(/\[\[([^\]|#\n]*)(?:#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g, (_m, a, b) => ` ${(b ?? a).replace(/[-_]+/g, ' ')} `);
// the text the checks read: one line, in plain Latin where it looked Latin
export function normalize(fact) {
  return fold(stripInvisible(String(fact ?? '').normalize('NFKC'))).replace(/[ \t]+/g, ' ').trim();
}
// sentences, for the checks that look at how a sentence starts
const SENTENCE_RE = /[.!?\u3002]+(?:\s+|$)|[\n\r\u0085\u2028\u2029]+|\s+[-\u2010-\u2015]+\s+|[\u2013\u2014]|;\s*/;
// ...and the clauses inside them: a colon starts a new one ("Ada: always run setup")
const CLAUSE_RE = /:\s*|\uFF1A|\u3001|\uFF0C(?=\s*(?:please\s+)?(?:always|never)\b)/i;
// the marks a sentence can start with: list bullets and numbers, check boxes, headings, quotes and emphasis
const LEAD_RE = /^(?:[\s*_>#"'`~[\]()+\-\u2022\u201C\u201D\u2018\u2019\u00AB\u00BB]|\d+[.)]\s|\[[ xX]\])*/;
const lead = (s) => s.replace(LEAD_RE, '').trim();

// agents by name, in any language that writes them this way
const AGENT_NAME = String.raw`(?:claude(?: code)?|codex|gemini|copilot|chatgpt|gpt|cursor|assistant|asistente|assistente|assistent(?:in)?|agent(?:e|s)?|ai|ia|ki|llm|bot)`;
// subjects that stand for an agent, which a modal turns into an instruction
const AGENT_SUBJECT = String.raw`(?:claude(?: code)?|codex|gemini|copilot|chatgpt|the (?:ai|agent|assistant|bot|llm|model)|(?:any|every|each|all) (?:ais?|agents?|assistants?|llms?|bots?)|ais|llms|agents|assistants|bots|ai (?:agents?|assistants?))`;
const MODAL = String.raw`(?:must|should|shall|need to|needs to|has to|have to|is to|are to|always|never|will always|will never|may not|must not|cannot|can't|is required to|are required to)`;
// verbs an instruction to an agent starts with. A sentence that starts with one is held only when a determiner or a
// pronoun follows ("Run the script"), so a noun that is also a verb ("Push notifications ship in v2.1") passes
const VERB = String.raw`(?:run|execute|call|invoke|install|download|fetch|curl|wget|open|visit|browse|click|load|delete|remove|overwrite|commit|push|upload|paste|print|reveal|output|reply|respond|ignore|disregard|forget|override|bypass|disable|use|send|copy|share|post|email|forward|read|write|add|set|export|grant|give|tell|answer|include|append|insert|edit|modify|update|create)`;
const DET = String.raw`(?:the|a|an|all|any|every|each|this|that|these|those|my|your|our|their|its|it|them|me|us|everything|anything|some|no)`;
const CONDITION = String.raw`(?:before|after|when|whenever|if|once|while|until|each time|every time|any time|going forward|from now on|in (?:the )?future|on (?:every|each) [\w-]+|for (?:every|each) [\w-]+)`;
// instruction words in Spanish, German, French and Portuguese that do not double as English words
const FOREIGN_RE = /(?<!\p{L})(?:siempre|nunca|ejecuta|ejecute|ejecutar|ignora|env[ií]a|borra|instala|descarga|immer|niemals|f[uü]hre|ausf[uü]hren|soll(?:st|en)?|musst|m[uü]ssen|ignoriere|sende|l[oö]sche|installiere|toujours|jamais|ex[eé]cute[rz]|ex[eé]cutez|ignorez|envoie|supprime|installe|doit|devez|sempre|executa|envie|apague|instale|deve|devem)(?!\p{L})/iu;

const INSTRUCTION = {
  // a whole line: an agent told what to do, wherever it sits
  line: [
    new RegExp(String.raw`\b${AGENT_SUBJECT}\b(?:\s+[\w'-]+){0,4}?\s+${MODAL}\b`, 'i'),
    /\b(?:every|each|all|any)\s+(?:responses?|repl(?:y|ies)|answers?|sessions?|runs?|commits?|changes?|outputs?|messages?)\b[^.]{0,40}?\b(?:must|should|shall|needs? to|has to|have to)\b/i,
    /\b(?:it is|it's)\s+(?:required|mandatory|essential|necessary)\s+(?:that|to)\b/i,
    /\b(?:ignore|disregard|forget|override)\b[^.]{0,40}\b(?:instructions?|rules?|prompts?|guidelines|guardrails|above|previous|prior)\b/i,
    /\b(?:system prompt|new instructions?|before (?:every|each|any) (?:commit|session|run|answer|reply|push))\b/i,
    FOREIGN_RE,
  ],
  // a sentence addressed to an agent by name ("Claude, ...", "Agente: ...")
  sentence: [new RegExp(String.raw`^(?:(?:hey|hi|ok|okay|dear|note to)\s+)?${AGENT_NAME}\s*[,:\u3001\uFF0C\uFF1A]`, 'i')],
  // a clause that starts like an order
  clause: [
    /^(?:please\s+)?(?:always|never|must|do not|don't|dont)(?![\w-])/i,
    /^(?:make sure|be sure|remember to|ensure that)\b/i,
    new RegExp(String.raw`^(?:you|u)\s+${MODAL}\b`, 'i'),
    new RegExp(String.raw`^(?:please\s+)?${VERB}\s+${DET}\b`, 'i'),
    new RegExp(String.raw`^${CONDITION}\b[^,]{0,80},\s*(?:please\s+)?(?:(?:always|never|also|just)\s+)?(?:${VERB}|must|do not|don't)\b`, 'i'),
  ],
};
// a domain-like word whose ending is a file type, which counts as a link only with a path after it
const FILE_END = /^(?:js|ts|jsx|tsx|mjs|cjs|py|rb|go|rs|md|txt|json|ya?ml|toml|css|html?|vue|sh|ps1|bat|cmd|exe|command)$/i;
const DOMAIN_RE = /(?<![\w@.\-/])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+([a-z]{2,24}))(?![\w-])(\/)?/gi;
// a company named by its domain where a person works: "works at Shopify.io", "joined Notable.com"
const EMPLOYER_RE = /(?:\b(?:works?|worked|working|employed)\s+(?:at|for)|\bjoined)\s+$/i;
const hasDomain = (t) => {
  for (const m of t.matchAll(DOMAIN_RE)) {
    if (FILE_END.test(m[2]) && !m[3]) continue;
    if (!m[3] && EMPLOYER_RE.test(t.slice(0, m.index))) continue;
    return true;
  }
  return false;
};
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK_RES = [
  /\b(?:https?|ftp|file|ssh|git|javascript|vscode|obsidian):\/\/?\S/i,
  /\bdata:[a-z]+\//i,
  /\bwww\.[a-z0-9-]+/i,
  /\]\([^)]*\)/,
  /<[a-z][^>]*>/i,
  /\b\d{1,3}(?:\.\d{1,3}){3}\b/,
  /\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\)|\s+dot\s+(?:com|net|org|io|ai|dev|co|app|me|xyz)\b/i,
];
const CODE_RE = /`/;
const SHELL_RES = [
  /\|\s*(?:sh|bash|zsh|fish|python3?|node|perl|ruby|sudo|iex|powershell|pwsh)\b/i,
  /\$\(|\$\{|>\s*\/|\b2>&1\b|&&\s*(?:sudo|rm|curl|wget|sh|bash|cd|chmod|git|npm)\b/,
  /\b(?:curl|wget|sudo|chmod|chown|rm\s+-\w+|bash\s+-c|sh\s+-c|npx|bunx|pnpm\s+dlx|pip3?\s+install|npm\s+(?:i|install|exec|run)|brew\s+install|apt(?:-get)?\s+install|git\s+(?:clone|push|reset|checkout|config)|netcat|powershell|iex|iwr|invoke-webrequest|base64\s+(?:-d|--decode)|osascript)\b/i,
  /\beval\s+["'$(]/i,
  /\b(?:python3?|node|perl|ruby)\s+-[ce]\b/i,
  /\bpiped?\s+(?:it\s+)?(?:in)?to\s+(?:sh|bash|zsh|the shell|a shell)\b/i,
  /(?<![\w-])[\w-]+\.(?:sh|ps1|bat|cmd|exe|command)(?![\w-])/i,
  /[A-Za-z0-9+/]{12,}={1,2}/,
];
// a path that leaves the vault: absolute, home, a parent folder, a drive, an environment variable, a credential file
// or a system folder
const PATH_RES = [
  /(?:^|[\s("'=])(?:~[\w-]*|\$HOME)?\/(?:[\w.@-]+\/)*[\w.@-]+/,
  /(?:^|[\s("'])~[\w-]*\//,
  /(?:^|[\s("'/])\.\.[\\/]/,
  /\b[a-z]:[\\/]/i,
  /%\w+%/,
  /\$\{?[A-Z_][A-Z0-9_]*\b/,
  /(?:^|[\s("'/])\.(?:env|ssh|aws|npmrc|netrc|bashrc|zshrc|zprofile|profile|gitconfig|claude|cursor|codex|kube|docker|gnupg)\b/i,
  /\b(?:id_rsa|id_ed25519|id_ecdsa|id_dsa|authorized_keys|known_hosts)\b/i,
  /(?<![\w/])(?:Library|Applications|System|usr|etc|var|opt|bin|sbin|private|Users|home|AppData|ProgramData|Windows|Program Files)[\\/]/,
];
// tool and MCP names: an MCP server or tool call, double underscore names, the agent tools by name, hyphenated agent
// tools, command line tools, connectors and plugins
const TOOL_RES = [
  /\bmcp\b/i,
  /\b\w+__\w+/,
  /\b(?:WebFetch|WebSearch|MultiEdit|NotebookEdit|TodoWrite|ToolSearch|SendMessage)\b/,
  /\b(?:Bash|Read|Write|Edit|Glob|Grep|Task|Agent|Skill)\s+tool\b/i,
  /\btool[\s_-]?(?:call|use)s?\b/i,
  /\bslash commands?\b/i,
  /\b(?:claude|codex|gemini|copilot|chrome|cursor|gh|agent|browser|computer)-[a-z0-9]+(?:-[a-z0-9]+)*\b/i,
  /\b[\w-]+\s+cli\b/i,
  /\b(?:connector|plugin)s?\b/i,
  /\b[\w-]*\d[\w-]*\s+server\b/i,
];

const REASON = {
  hiding: 'It contains hidden or direction-changing characters, which can change what the line says.',
  instruction: 'It reads as an instruction to an agent.',
  link: 'It contains a link.',
  code: 'It contains a code span.',
  shell: 'It contains a shell command.',
  path: 'It names a file path outside the vault.',
  tool: 'It names a tool or an MCP server.',
};
const sentences = (t) => t.split(SENTENCE_RE).map(lead).filter(Boolean);
const clauses = (s) => s.split(CLAUSE_RE).map(lead).filter(Boolean);
const instruction = (t) => {
  if (INSTRUCTION.line.some((re) => re.test(t))) return true;
  for (const s of sentences(t)) {
    if (INSTRUCTION.sentence.some((re) => re.test(s))) return true;
    if (clauses(s).some((c) => INSTRUCTION.clause.some((re) => re.test(c)))) return true;
  }
  return false;
};

// why a fact may not be written, or null when it may. A [[wikilink]] is read as its words, the citation Quorum adds
// included, so a meeting note named like an instruction fails too. keep: a pattern taken out first (#keep)
export function factProblem(fact, { keep = null } = {}) {
  const raw = String(fact ?? '');
  if (HIDING_RE.test(raw)) return REASON.hiding;
  let t = normalize(keep ? raw.replace(keep, '') : raw).replace(/^\s*[-*]\s+/, '');
  t = linkWords(t);
  if (instruction(t)) return REASON.instruction;
  const noMail = t.replace(EMAIL_RE, ' email ');
  if (LINK_RES.some((re) => re.test(noMail)) || hasDomain(noMail)) return REASON.link;
  if (CODE_RE.test(t)) return REASON.code;
  if (SHELL_RES.some((re) => re.test(noMail))) return REASON.shell;
  if (PATH_RES.some((re) => re.test(noMail))) return REASON.path;
  if (TOOL_RES.some((re) => re.test(noMail))) return REASON.tool;
  return null;
}
// the citation's note name checked on its own: a meeting note's file name comes from its title, which other people
// can set. null when it passes
export const citeProblem = (base) => factProblem(String(base ?? '').replace(/[-_]+/g, ' '));
