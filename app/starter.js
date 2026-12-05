// the starter Agent OS, shaped around the person: packs (agentPacks.js: core plus the add-ons a template presets or the
// person picks) and the answers of a short interview become folders, routines for their AI, a people note and a project
// note per name, an index that lists them, AGENTS.md, and a CLAUDE.md whose generated part sits between markers so a
// re-run replaces it without touching what the person wrote around it.
// Answers, installed packs and a hash of every file a pack manages live in .quorum/setup.json inside the folder. A
// managed file the person has not edited is updated when its pack changes and removed with its add-on; an edited one is
// left as it is, and a deleted one is not written again
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ADDONS, AREA, PACKS, TEMPLATES, areasOf, confidentialOf, folderName, packFiles, packsOf, routineLines, starterFiles } from './agentPacks.js';

export { TEMPLATES, folderName };
export const SETUP_VERSION = 2;
export const SETUP_FILE = path.join('.quorum', 'setup.json');
export const MARK_OPEN = '<!-- quorum:setup -->';
export const MARK_CLOSE = '<!-- /quorum:setup -->';

const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,\n;]+/)).map((s) => String(s).trim()).filter(Boolean).slice(0, 24);
const text = (v, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// what the interview produces, cleaned; unknown templates fall back to Personal and unknown organize values to areas.
// Add-ons default to the template's preset, so an answers file from before add-ons reads as that template
export function normalizeAnswers(a = {}) {
  const template = TEMPLATES[a.template] ? a.template : 'personal';
  return {
    template,
    role: text(a.role, 160),
    goals: text(a.goals),
    projects: list(a.projects),
    people: list(a.people),
    organize: a.organize === 'plain' ? 'plain' : 'areas',
    packs: Array.isArray(a.packs) ? ADDONS.filter((id) => a.packs.includes(id)) : [...TEMPLATES[template].packs],
    autoPeople: a.autoPeople !== false,
  };
}

export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'note';

export const hashOf = (body) => createHash('sha256').update(String(body)).digest('hex').slice(0, 16);

const today = () => new Date().toISOString().slice(0, 10);

export const personStub = (name) => `---\ntype: person\n---\n# ${name}\n\n## Who\n\n## Working together\n\n## Meetings\n\n`;
export const projectStub = (name) => `---\ntype: project\nstatus: active\n---\n# ${name}\n\n## Goal\n\n## Status\n\n## Decisions\n\n## Meetings\n\n## Related\n\n`;

// the generated section of CLAUDE.md: who the person is, the layout, how to work in the folder, the routines, the names
// that matter and the rules. `areas` lists what the folder holds; a re-run passes the folders already on disk plus the
// packs', so the layout stays true after a change of add-ons
export function setupSection(answers, areas = null) {
  const t = TEMPLATES[answers.template];
  const packs = packsOf(answers.packs);
  const shown = areas ?? areasOf(packs);
  const f = (k) => folderName(k, answers.organize);
  const lines = [MARK_OPEN, `## About ${answers.role ? 'you' : 'this folder'}`, ''];
  if (answers.role) lines.push(`- Role: ${answers.role}`);
  if (answers.goals) lines.push(`- Working toward: ${answers.goals}`);
  lines.push(`- Template: ${t.name}${packs.length > 1 ? ` with ${packs.slice(1).map((p) => PACKS[p].name).join(', ')}` : ''}. Set up on ${today()}; change it from Quorum, Settings, Memory, Set up again.`, '', '## Layout', '');
  for (const k of Object.keys(AREA).filter((k) => shown.includes(k))) lines.push(`- \`${f(k)}/\` ${AREA[k].desc}${k === 'meetings' ? ' Quorum writes `source: quorum` in the frontmatter.' : ''}`);
  lines.push('- `index.md` the catalog: one line per note. Add a line for every new note.');
  lines.push('', '## How to work in here', '',
    `- At the start of a session, read \`index.md\` and the newest log in \`${f('sessions')}/\`.`,
    '- To find something, use the Quorum tools first when they are available (`search`, `entity`, `decisions`, `search_meetings`), then `index.md`, then the files.',
    '- Edit the note that already covers a topic before creating a new one. A new note gets one line in `index.md` and a `## Related` section with 2 to 8 `[[links]]`.',
    `- Facts about a person go in their note, a project's status in its note, lasting lessons in \`${f('knowledge')}/\`.`,
    '- At the end of a session, run the save-session routine.');
  lines.push('', '## Routines', '', 'When the person asks for one by name, read its file and follow the steps.', '', ...routineLines(packs));
  if (answers.projects.length) {
    lines.push('', '## Projects', '');
    for (const p of answers.projects) lines.push(`- [[${slug(p)}]] ${p}`);
  }
  if (answers.people.length) {
    lines.push('', '## People', '');
    for (const p of answers.people) lines.push(`- [[${slug(p)}]] ${p}`);
  }
  lines.push('', '## Rules', '',
    '- Keep notes short and literal. Link related notes in a `## Related` section.',
    '- Never write secrets, passwords or keys here.',
    `- Frontmatter \`confidential: ${confidentialOf(packs).join('` or `confidential: ')}\` keeps a note out of anything shared and out of every agent read that is not yours.`,
    '- Meeting notes are written by Quorum; link to them, do not rewrite them.',
    '- Quorum keeps the part of a person or project note between `<!-- quorum:seed -->` markers up to date from your meetings, in notes it made and in any note where you add the pair `<!-- quorum:seed --><!-- /quorum:seed -->`. Write outside the markers.',
    MARK_CLOSE);
  return lines.join('\n');
}

// the full file set for a fresh folder; existing files are never overwritten by writeStarter. managed names the files a
// pack keeps up to date, with the pack each belongs to
export function plan({ name = 'My memory', answers: raw }) {
  const answers = normalizeAnswers(raw);
  const packs = packsOf(answers.packs);
  const f = (k) => folderName(k, answers.organize);
  const files = {};
  const managed = {};
  const index = [];
  const add = (rel, body, line) => { files[rel] = body; if (line) index.push(line); };
  add('README.md', `# ${name}\n\nThis folder is your Agent OS: plain markdown notes that Quorum and your AI read and write.\n\n- \`index.md\` lists every note with one line each. Quorum reads it first.\n- \`CLAUDE.md\` tells your AI how to work in here; \`AGENTS.md\` points other agents to it.\n- \`.claude/skills/\` holds the routines your AI can run, such as start-day and save-session.\n- \`${f('meetings')}/quorum/\` holds the meeting notes Quorum saves.\n\nLink notes with [[wikilinks]]. Nothing here leaves your Mac unless you turn sync on in Quorum.\n`, '- [[README]] - what this folder is and how it is organized');
  managed['README.md'] = 'core';
  for (const [rel, { body, pack }] of Object.entries(packFiles(packs, f, { name }))) { add(rel, body); managed[rel] = pack; }
  index.push('- [[AGENTS]] - where other AI agents find their instructions');
  for (const [rel, body] of Object.entries(starterFiles(packs, f))) add(rel, body, `- [[${path.posix.basename(rel, '.md')}]] - ${body.match(/^#\s+(.+)$/m)?.[1] ?? 'note'}`);
  for (const p of answers.projects) add(`${f('projects')}/${slug(p)}.md`, projectStub(p), `- [[${slug(p)}]] - project: ${p}`);
  for (const p of answers.people) add(`${f('people')}/${slug(p)}.md`, personStub(p), `- [[${slug(p)}]] - person: ${p}`);
  add('index.md', `# Index\n\nOne line per note. Quorum starts here when it looks for an answer.\n\n${index.join('\n')}\n`);
  add('CLAUDE.md', `# ${name}\n\nThis folder is an Agent OS managed with Quorum. Notes are plain markdown with [[wikilinks]] and YAML frontmatter.\n\n${setupSection(answers)}\n`);
  add('.obsidian/app.json', '{}\n');
  add(SETUP_FILE, record({ name, answers, packs, managed: hashes(files, managed) }));
  return { answers, packs, files, managed, meetings: `${f('meetings')}/quorum` };
}

const hashes = (files, managed) => Object.fromEntries(Object.entries(managed).map(([rel, pack]) => [rel, { pack, hash: hashOf(files[rel]) }]));
const record = ({ name, answers, packs, managed, createdAt = new Date().toISOString(), updatedAt, autoMade }) => JSON.stringify({
  version: SETUP_VERSION, name, answers, packs,
  versions: Object.fromEntries(packs.map((p) => [p, PACKS[p].version])),
  managed, ...(autoMade?.length ? { autoMade } : {}), createdAt, ...(updatedAt ? { updatedAt } : {}),
}, null, 2) + '\n';

// writes every planned file that does not exist yet. The setup record claims only the managed files it wrote, so a file
// that was already there stays the person's
export function writeStarter(dir, p) {
  mkdirSync(path.join(dir, p.meetings), { recursive: true });
  const written = [];
  for (const [rel, body] of Object.entries(p.files)) {
    if (rel === SETUP_FILE) continue;
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    if (!existsSync(file)) { writeFileSync(file, body); written.push(rel); }
  }
  const setup = path.join(dir, SETUP_FILE);
  if (!existsSync(setup)) {
    const rec = JSON.parse(p.files[SETUP_FILE]);
    rec.managed = Object.fromEntries(Object.entries(rec.managed ?? {}).filter(([rel]) => written.includes(rel)));
    mkdirSync(path.dirname(setup), { recursive: true });
    writeFileSync(setup, JSON.stringify(rec, null, 2) + '\n');
    written.push(SETUP_FILE);
  }
  return written;
}

// replace the generated section, or append it when the file has none; everything outside the markers is kept as is.
// A damaged pair (one marker missing, or out of order) is cleared of its stray marker lines before the append, so a
// later run never has two blocks to choose between
export function applySection(existing, section) {
  const a = existing.indexOf(MARK_OPEN);
  const b = existing.indexOf(MARK_CLOSE);
  if (a >= 0 && b > a) return existing.slice(0, a) + section + existing.slice(b + MARK_CLOSE.length);
  const clean = existing.split('\n').filter((l) => l.trim() !== MARK_OPEN && l.trim() !== MARK_CLOSE).join('\n');
  return clean.replace(/\s*$/, '') + '\n\n' + section + '\n';
}

// the saved record, its answers normalized, so a hand-edited or older file still gives the app a valid shape. A record
// from before packs (version 1) has no managed files and packs null
export function readSetup(dir) {
  try {
    const j = JSON.parse(readFileSync(path.join(dir, SETUP_FILE), 'utf8'));
    if (!j || typeof j !== 'object') return null;
    const managed = Object.fromEntries(Object.entries(j.managed && typeof j.managed === 'object' ? j.managed : {}).filter(([rel, v]) => safeRel(rel) && v && typeof v === 'object'));
    return { ...j, answers: normalizeAnswers(j.answers ?? {}), packs: Array.isArray(j.packs) ? packsOf(j.packs) : null, managed };
  } catch { return null; }
}

// which areas have a folder on disk already, under either naming
export function areasOnDisk(dir, organize) {
  return Object.keys(AREA).filter((k) => existsSync(path.join(dir, folderName(k, organize))));
}

// a managed path as the record holds it: relative, inside the folder, no step up. A record copied from elsewhere or
// edited by hand can name anything, so every path is checked before a write or a removal
const safeRel = (rel) => typeof rel === 'string' && rel.length > 0 && !path.isAbsolute(rel) && !rel.split(/[\\/]/).includes('..');
// the file's real place stays inside the folder: a symlinked .claude pointing at the global one is not followed
const inside = (dir, file) => {
  let d = path.dirname(file);
  while (!existsSync(d) && d.startsWith(dir)) d = path.dirname(d);
  try { const root = realpathSync(dir); const real = realpathSync(d); return real === root || real.startsWith(root + path.sep); } catch { return false; }
};
// what the starter wrote before packs (setup version 1), for files whose text changed since: a folder set up again
// from that version updates these instead of reporting them as edited
const V1 = {
  'README.md': (name, f) => `# ${name}\n\nThis folder is your Agent OS: plain markdown notes that Quorum and your AI read and write.\n\n- \`index.md\` lists every note with one line each. Quorum reads it first.\n- \`CLAUDE.md\` tells your AI how to work in here.\n- \`${f('meetings')}/quorum/\` holds the meeting notes Quorum saves.\n\nLink notes with [[wikilinks]]. Nothing here leaves your Mac unless you turn sync on in Quorum.\n`,
  'decisions/README.md': () => '# Decisions\n\nOne entry per decision: Context, Options, Choice, Outcome.\n\n## Entry format\n\n```\n# <decision>\n\n**Context**\n**Options**\n**Choice**\n**Outcome** (filled in later)\n```\n',
};

const readOr = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
// a folder a removed file leaves empty goes too, up to the Agent OS folder itself
const rmdirEmpty = (dir, stop) => {
  for (let d = dir; d.startsWith(stop + path.sep); d = path.dirname(d)) {
    try { if (readdirSync(d).length) return; rmdirSync(d); } catch { return; }
  }
};

// the managed files brought in line with the packs planned in p: a missing file is written unless the person deleted it
// (it was managed before), an unedited one is updated when its text changed, and an unedited file of a pack no longer
// installed is removed with any folder it leaves empty. A file the person deleted or edited stays in the record without
// a hash, so no later pass writes or overwrites it; kept lists the edited ones
function applyManaged(dir, p, prev, { remove = unlinkSync, name = 'My memory' } = {}) {
  const was = prev?.managed ?? {};
  const legacy = !prev?.packs && prev?.answers ? (rel) => { const v = V1[rel]; return v ? hashOf(v(name, (k) => folderName(k, prev.answers.organize))) : null; } : () => null;
  const managed = {};
  const out = { written: [], updated: [], removed: [], kept: [] };
  for (const [rel, pack] of Object.entries(p.managed)) {
    const file = path.join(dir, rel);
    if (!safeRel(rel) || !inside(dir, file)) continue;
    const body = p.files[rel];
    const cur = readOr(file);
    const before = was[rel] ? was[rel].hash : legacy(rel);
    if (cur == null) {
      if (was[rel]) { managed[rel] = { pack, hash: null }; continue; }
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body);
      out.written.push(rel);
      managed[rel] = { pack, hash: hashOf(body) };
    } else if (cur === body) {
      managed[rel] = { pack, hash: hashOf(body) };
    } else if (before && hashOf(cur) === before) {
      writeFileSync(file, body);
      out.updated.push(rel);
      managed[rel] = { pack, hash: hashOf(body) };
    } else {
      // a file that was there before Quorum managed it is the person's; one Quorum managed and they changed is kept
      if (was[rel] || prev?.packs) out.kept.push(rel);
      managed[rel] = { pack, hash: null };
    }
  }
  for (const [rel, rec] of Object.entries(was)) {
    if (p.managed[rel]) continue;
    const file = path.join(dir, rel);
    if (!safeRel(rel) || !inside(dir, file)) continue;
    const cur = readOr(file);
    if (cur == null || !rec.hash) continue;
    if (hashOf(cur) === rec.hash) {
      try { remove(file); out.removed.push(rel); rmdirEmpty(path.dirname(file), dir); } catch { managed[rel] = rec; }
    } else out.kept.push(rel);
  }
  return { managed, ...out };
}

function writeRecord(dir, { name, answers, packs, managed, prev }) {
  const file = path.join(dir, SETUP_FILE);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, record({ name, answers, packs, managed, createdAt: prev?.createdAt, updatedAt: new Date().toISOString(), autoMade: prev?.autoMade }));
}

// the interview again on a folder that exists: new folders, notes and routines are added, managed files follow the
// packs (applyManaged), nothing the person wrote is rewritten, the generated CLAUDE.md section is replaced, missing index
// lines are appended, and the record is updated. The folder naming is the one the folder was built with
export function rerunSetup(dir, { name, answers }, opts = {}) {
  const prev = readSetup(dir);
  const organize = prev?.answers?.organize ?? normalizeAnswers(answers).organize;
  const p = plan({ name, answers: { ...answers, organize } });
  const m = applyManaged(dir, p, prev, { name, ...opts });
  // the notes a pack starts with and the people and project notes: written when missing
  const written = [...m.written];
  for (const [rel, body] of Object.entries(p.files)) {
    if (p.managed[rel] || rel === 'index.md' || rel === 'CLAUDE.md' || rel === SETUP_FILE) continue;
    const file = path.join(dir, rel);
    if (existsSync(file)) continue;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body);
    written.push(rel);
  }
  mkdirSync(path.join(dir, p.meetings), { recursive: true });
  const areas = [...new Set([...areasOnDisk(dir, organize), ...areasOf(p.packs)])];
  const claude = path.join(dir, 'CLAUDE.md');
  writeFileSync(claude, applySection(readOr(claude) ?? `# ${name}\n`, setupSection(p.answers, areas)));
  const indexFile = path.join(dir, 'index.md');
  let index = readOr(indexFile) ?? '# Index\n\n';
  const missing = p.files['index.md'].split('\n').filter((l) => l.startsWith('- [[') && !index.includes(l));
  if (missing.length) index = index.replace(/\s*$/, '') + '\n' + missing.join('\n') + '\n';
  writeFileSync(indexFile, index);
  writeRecord(dir, { name, answers: p.answers, packs: p.packs, managed: m.managed, prev });
  return { written, updated: m.updated, removed: m.removed, kept: m.kept, answers: p.answers, packs: p.packs };
}

// on launch: the managed files of the installed packs brought up to date after an app update, and the generated
// CLAUDE.md section with them. Only a folder set up with packs; one from before packs waits for Set up again. Returns
// null when there is nothing to sync, else what changed
export function syncPacks(dir, opts = {}) {
  const prev = readSetup(dir);
  if (!prev?.packs) return null;
  const name = prev.name || 'My memory';
  const p = plan({ name, answers: { ...prev.answers, packs: prev.packs.filter((x) => x !== 'core') } });
  const m = applyManaged(dir, p, prev, { name, ...opts });
  const claude = path.join(dir, 'CLAUDE.md');
  const cur = readOr(claude);
  let section = false;
  if (cur != null && cur.includes(MARK_OPEN) && cur.includes(MARK_CLOSE)) {
    const areas = [...new Set([...areasOnDisk(dir, prev.answers.organize), ...areasOf(p.packs)])];
    // the set-up date stays the one already written, so a sync with nothing new leaves the file as it is
    const was = cur.match(/Set up on (\d{4}-\d{2}-\d{2})/)?.[1] ?? today();
    const next = applySection(cur, setupSection(p.answers, areas).replace(/Set up on \d{4}-\d{2}-\d{2}/, `Set up on ${was}`));
    if (next !== cur) { writeFileSync(claude, next); section = true; }
  }
  const changed = m.written.length || m.updated.length || m.removed.length || JSON.stringify(m.managed) !== JSON.stringify(prev.managed)
    || p.packs.some((k) => prev.versions?.[k] !== PACKS[k].version);
  if (changed) writeRecord(dir, { name, answers: prev.answers, packs: p.packs, managed: m.managed, prev });
  return { written: m.written, updated: m.updated, kept: m.kept, section };
}

// person notes Quorum made on its own (seed.js), remembered so a note the person deleted is not made again
export function rememberAutoMade(dir, slugs) {
  const file = path.join(dir, SETUP_FILE);
  let j;
  try { j = JSON.parse(readFileSync(file, 'utf8')); } catch { return; }
  j.autoMade = [...new Set([...(Array.isArray(j.autoMade) ? j.autoMade : []), ...slugs])].slice(-2000);
  writeFileSync(file, JSON.stringify(j, null, 2) + '\n');
}

// what the person's own AI already knows about them, as prefill for the interview. The prompt asks for JSON only and
// allows empty fields. It goes to the chosen model source with the person's name and profile line, once per app run
export const SUGGEST_SYSTEM = 'You help set up a personal notes folder. Answer with one JSON object and nothing else.';
export const suggestPrompt = ({ owner = '', about = '' } = {}) => [
  `From what you already know about ${owner || 'the person you work with on this Mac'} (your memory, instructions and prior context${about ? `; also: ${about}` : ''}), fill this JSON. Leave a field empty when you do not know; never invent names.`,
  '{"role": "their job in a few words", "goals": "what they are working toward, one sentence", "projects": ["up to 6 project names"], "people": ["up to 8 names of people they work with"], "template": "personal | founder | team-lead"}',
].join('\n');

export function parseSuggestion(textOut) {
  const s = String(textOut ?? '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(s.slice(a, b + 1));
    const n = normalizeAnswers(j);
    const any = n.role || n.goals || n.projects.length || n.people.length;
    return any ? n : null;
  } catch { return null; }
}
