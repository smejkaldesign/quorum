// Granola over its MCP server: list meetings, fetch notes, write markdown in the same shape the vault already holds
// for Granola notes (granola_id, participants, source: granola, granola_url) plus the generic source_id.
import { oneLine } from '../frontmatter.js';

const ATTR = /(\w+)="([^"]*)"/g;
export const decode = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const attrs = (tag) => { const o = {}; for (const m of tag.matchAll(ATTR)) o[m[1]] = decode(m[2]); return o; };
const inner = (block, tag) => { const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block); return m ? m[1] : null; };
// Granola's answer when the signed-in identity has no Granola account
export const NO_ACCOUNT = /not created a Granola account|mcp-signup/i;
// who attended as Granola wrote it (companies and emails included), and how many attendees it left out of the list
const attendees = (block) => {
  const tag = /<known_participants\b([^>]*)>/.exec(block);
  return { participantsText: decode(inner(block, 'known_participants') ?? ''), omitted: tag ? Number(attrs(tag[1]).omitted ?? 0) || 0 : 0 };
};
const selfClosed = (block, tag) => new RegExp(`<${tag}\\b[^>]*/>`).test(block);

// "Alex Rivera (note creator) from Acme (alex@example.com), Dana Lee from Globex (dana@example.com)"
export function parseParticipants(text) {
  return decode(text ?? '').replace(/\s+/g, ' ').trim().split(/,\s+(?=[A-Z][^,]*?(?: from | \(|$))/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const recorder = /\(note creator\)/.test(p);
    const name = p.replace(/\s*\(note creator\)/, '').replace(/\s+from\s+.*$/, '').replace(/\s*\([^)]*@[^)]*\)\s*$/, '').trim();
    return { name, recorder };
  }).filter((p) => p.name);
}

export function parseMeetingList(text) {
  const pag = /<pagination\b([^>]*)\/?>/.exec(text);
  const p = pag ? attrs(pag[1]) : {};
  const meetings = [];
  for (const m of String(text).matchAll(/<meeting\b([^>]*)>([\s\S]*?)<\/meeting>/g)) {
    const a = attrs(m[1]);
    if (!a.id) continue;
    meetings.push({ id: a.id, title: a.title ?? '', meetingAt: a.meeting_at ?? null, url: a.url ?? null, participants: parseParticipants(inner(m[2], 'known_participants')), ...attendees(m[2]) });
  }
  return { meetings, hasMore: p.has_more === 'true' && !!p.next_cursor, cursor: p.next_cursor ?? null, totalCount: p.total_count ? Number(p.total_count) : null };
}

export function parseMeetingDetails(text) {
  const out = [];
  for (const m of String(text).matchAll(/<meeting\b([^>]*)>([\s\S]*?)<\/meeting>/g)) {
    const a = attrs(m[1]);
    if (!a.id) continue;
    const body = m[2];
    const privateNotes = selfClosed(body, 'private_notes') ? '' : decode(inner(body, 'private_notes') ?? '').trim();
    out.push({
      id: a.id, title: a.title ?? '', meetingAt: a.meeting_at ?? a.created_at ?? null, createdAt: a.created_at ?? null, updatedAt: a.updated_at ?? null, url: a.url ?? null,
      participants: parseParticipants(inner(body, 'known_participants')), ...attendees(body),
      privateNotes, summary: decode(inner(body, 'summary') ?? '').trim(),
      folders: (inner(body, 'folders') ?? '').split(/\s*,\s*|\n/).map((s) => decode(s).trim()).filter(Boolean),
    });
  }
  return out;
}

// one page of get_meeting_transcript: JSON with a meetings array; a page covers up to max_chars characters
export function parseTranscript(text) {
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  const m = Array.isArray(j?.meetings) ? j.meetings[0] : j;
  if (!m || typeof m !== 'object') return null;
  const unavailable = m.transcript_unavailable ?? null;
  return {
    id: m.meeting_id ?? m.id ?? null,
    text: typeof m.transcript === 'string' ? m.transcript : null,
    truncated: !!m.truncated,
    nextOffset: typeof m.next_offset === 'number' ? m.next_offset : null,
    totalChars: typeof m.total_chars === 'number' ? m.total_chars : null,
    unavailable: unavailable ? String(typeof unavailable === 'object' ? unavailable.reason ?? 'unavailable' : unavailable) : null,
    recorder: m.recording_context?.recorder?.name ?? null,
  };
}

// the whole transcript for one meeting, page by page from the offset Granola hands back
export async function transcript(mcp, id, { pageChars = 80000, maxPages = 60 } = {}) {
  let offset = 0, out = '', recorder = null, pages = 0;
  for (;;) {
    const r = parseTranscript((await mcp.call('get_meeting_transcript', { meeting_ids: [id], max_chars: pageChars, include_timestamps: true, offset })).text);
    if (!r) throw new Error('Granola returned a transcript Quorum could not read.');
    if (r.text === null) return { text: null, unavailable: /pending|not_happened/i.test(r.unavailable ?? '') ? 'pending' : 'final' };
    recorder ??= r.recorder;
    out += r.text;
    pages += 1;
    if (!r.truncated || r.nextOffset === null || r.nextOffset <= offset || pages >= maxPages) break;
    offset = r.nextOffset;
  }
  return { text: out, recorder };
}

// right after sign-in: does this identity have a Granola account? A plain error when it does not
export async function verify(mcp) {
  try { await mcp.call('get_account_info', {}); return { ok: true }; }
  catch (err) {
    if (NO_ACCOUNT.test(err.message)) throw new Error('No Granola account for this sign-in. Use the account your Granola app is signed in with.', { cause: err });
    throw err;
  }
}

const yamlStr = (s) => JSON.stringify(String(s));
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'meeting';

// the markdown for one meeting; the first eight characters of the id tie the file to the meeting when titles repeat
export function noteMarkdown(m) {
  const lines = [
    '---',
    `granola_id: ${oneLine(m.id)}`,
    `source_id: ${oneLine(m.id)}`,
    `title: ${yamlStr(m.title || 'Untitled meeting')}`,
    `date: ${oneLine(m.meetingAt ?? new Date().toISOString())}`,
    'participants:',
    ...m.participants.map((p) => `  - ${oneLine(p.name)}${p.recorder ? ' (recorder)' : ''}`),
    `participant_count: ${m.participants.length}`,
    'source: granola',
    'visibility: private',
    ...(m.url ? [`granola_url: ${oneLine(m.url)}`] : []),
    ...(m.folders?.length ? ['folders:', ...m.folders.map((f) => `  - ${yamlStr(f)}`)] : []),
    '---',
    '',
    `# ${m.title || 'Untitled meeting'}`,
    '',
  ];
  if (m.privateNotes) lines.push('## Private notes', '', m.privateNotes, '');
  if (m.summary) lines.push('## Summary', '', m.summary, '');
  return lines.join('\n');
}

export const fileNameFor = (m) => `${String(m.meetingAt ?? '').slice(0, 10) || 'undated'}-${slug(m.title || 'meeting')}.md`;

// lists everything since `since`, skips what the vault has, fetches the rest ten at a time and writes each note.
// write(fileName, text, meeting) returns the path it wrote, or null when the note was already as written; existing is a Set of meeting ids already in the vault;
// elsewhere(meeting) is true when another source already filed the same calendar event (sameMeeting.mjs)
export async function sync({ mcp, existing, since = '2015-01-01', write, progress = () => {}, batch = 10, elsewhere = () => false }) {
  const listed = [];
  let cursor = null;
  let totalCount = null;
  do {
    const args = { from_date: since, limit: 100, max_participants: 50 };
    if (cursor) args.cursor = cursor;
    let r;
    try { r = await mcp.call('search_meetings', args); }
    catch (err) {
      if (NO_ACCOUNT.test(err.message)) throw new Error('No Granola account for this sign-in. Reconnect with your Granola email.', { cause: err });
      throw err;
    }
    const page = parseMeetingList(r.text);
    listed.push(...page.meetings);
    totalCount ??= page.totalCount;
    // Granola pages on while next_cursor is present; a cursor handed back twice ends the listing
    cursor = page.cursor && page.cursor !== args.cursor ? page.cursor : null;
    progress({ phase: 'list', message: totalCount ? `Found ${listed.length} of ${totalCount} meetings` : `Found ${listed.length} meetings`, done: listed.length, total: totalCount });
  } while (cursor);
  // a page boundary can repeat a meeting; one entry per id
  const unique = [...new Map(listed.map((m) => [m.id, m])).values()];
  const todo = unique.filter((m) => !existing.has(m.id) && !elsewhere(m));
  const failed = [];
  let done = 0, imported = 0;
  progress({ phase: 'import', phaseStartedAt: Date.now(), total: todo.length, done: 0, message: todo.length ? `Importing ${todo.length} new of ${unique.length} meetings` : 'Nothing new' });
  for (let i = 0; i < todo.length; i += batch) {
    const ids = todo.slice(i, i + batch).map((m) => m.id);
    let details;
    try { details = parseMeetingDetails((await mcp.call('get_meetings', { meeting_ids: ids, attachments: 'none' })).text); }
    catch (err) { for (const id of ids) failed.push({ id, title: todo.find((m) => m.id === id)?.title ?? '', error: err.message }); done += ids.length; progress({ done }); continue; }
    for (const id of ids) {
      const m = details.find((d) => d.id === id);
      if (!m) { failed.push({ id, title: todo.find((x) => x.id === id)?.title ?? '', error: 'Granola did not return this meeting.' }); done += 1; continue; }
      try { if (await write(fileNameFor(m), noteMarkdown(m), m)) imported += 1; existing.add(id); }
      catch (err) { failed.push({ id, title: m.title, error: err.message }); }
      done += 1;
    }
    progress({ done, message: `Imported ${imported} of ${todo.length}` });
  }
  return { listed: unique.length, imported, skipped: unique.length - todo.length, failed };
}
