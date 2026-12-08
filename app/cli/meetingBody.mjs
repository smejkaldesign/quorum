// A meeting note's body before its notetaker has written it. Notetakers file a meeting as soon as it ends and write
// the notes later: Granola files a stand-in line until its summary exists, Zoom an empty body until AI Companion is
// done, and private notes come through as "None". Those lines say nothing about the meeting, so the copy check
// (rules/meetingCopies.js) leaves them out, and a note whose body holds nothing else shows that its notes are still
// coming (main.js readNote, MeetingNote.tsx).
const PLACEHOLDER = [
  /^no ai summary has been generated\b/i,
  /^(the )?(summary|notes?) (is|are) (not ready|still being generated|being generated|pending)\b/i,
  /^(none|n\/a|no notes( yet)?)\.?$/i,
];
const HEADING = /^#{1,6}(\s|$)/;

// the lines of a note body that say something: no headings, no blank lines, no notetaker stand-ins
export function contentLines(body) {
  return String(body ?? '').split('\n').map((l) => l.trim().replace(/^[-*]\s+/, '')).filter((l) => l && !HEADING.test(l) && !PLACEHOLDER.some((re) => re.test(l)));
}

// true when a meeting note's body (frontmatter already removed) has no notes in it yet
export const notesPending = (body) => contentLines(body).length === 0;
