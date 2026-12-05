// the packs a Quorum-built Agent OS is made of. Core is always installed: the memory protocol, a sessions folder,
// AGENTS.md and five routines. Add-ons each bring an area folder, its routines and a starter note or two. A template is
// a preset of add-ons. Everything here is pure (no fs), so the window can list the add-ons and starter.js can render the
// files. A pack's version goes up when its files change; files the person has not edited then update on the next sync
export const AREA = {
  inbox: { n: '00', plain: 'inbox', title: 'Inbox', desc: 'Quick captures. Sort them into real notes later.' },
  daily: { n: '01', plain: 'daily', title: 'Daily', desc: 'One note per day, named `YYYY-MM-DD.md`.' },
  people: { n: '02', plain: 'people', title: 'People', desc: 'One note per person: who they are, what you work on together, links to the meetings they were in.' },
  projects: { n: '03', plain: 'projects', title: 'Projects', desc: 'One note per project: goal, status, decisions, links to the meetings about it.' },
  company: { n: '04', plain: 'company', title: 'Company', desc: 'How the company runs: plans, metrics, operating notes.' },
  knowledge: { n: '05', plain: 'knowledge', title: 'Knowledge', desc: 'Things learned that stay true: patterns, references, how-tos.' },
  customers: { n: '06', plain: 'customers', title: 'Customers', desc: 'One note per customer or account.' },
  oneOnOnes: { n: '07', plain: 'one-on-ones', title: 'One-on-ones', desc: 'Prep and follow-ups per report, one file per person.' },
  meetings: { n: '08', plain: 'meetings', title: 'Meetings', desc: 'Meeting notes by app. Quorum saves into `quorum/`.' },
  career: { n: '09', plain: 'career', title: 'Career', desc: 'Your job search: applications, companies, interview prep and the stories you tell.' },
  content: { n: '10', plain: 'content', title: 'Content', desc: 'Ideas, drafts and published pieces.' },
  learning: { n: '11', plain: 'learning', title: 'Learning', desc: 'One note per book, course, article or video: what it says and how it applies to you.' },
  life: { n: '12', plain: 'life', title: 'Life', desc: 'Personal life: health, home, money, goals. Add `confidential: personal` to the frontmatter of every note here.' },
  decisions: { n: null, plain: 'decisions', title: 'Decisions', desc: 'One entry per decision: Context, Options, Choice, Outcome.' },
  sessions: { n: null, plain: 'sessions', title: 'Sessions', desc: 'One log per day of work with your AI: what was done, decided and left open.' },
  reviews: { n: null, plain: 'reviews', title: 'Reviews', desc: 'One weekly review per week, named `YYYY-Www.md`.' },
};

export function folderName(key, organize) {
  const a = AREA[key];
  return organize === 'plain' || !a.n ? a.plain : `${a.n}-${a.plain}`;
}

const skill = (name, description, body) => `---\nname: ${name}\ndescription: ${description}\n---\n\n${body.trim()}\n`;

// the Quorum tools, named once so every routine says the same thing
const TOOLS = 'If the Quorum tools are available (`search`, `entity`, `decisions`, `search_meetings`, `get_meeting`), use them first: they search notes, meetings and the knowledge graph at once. Otherwise read `index.md` and search the files.';

// routines: each is a skill file at .claude/skills/<id>/SKILL.md, listed in CLAUDE.md and AGENTS.md
const ROUTINES = {
  'start-day': {
    summary: 'start the day: today\'s note, what was left open, and prep for today\'s meetings',
    file: (f) => skill('start-day', 'Start the day. Opens or creates today\'s daily note, brings forward what was left open, and lists today\'s meetings with a line of prep for each. Use when the person says good morning, start my day, or asks what is on today.', `
# Start the day

1. Open \`${f('daily')}/YYYY-MM-DD.md\` for today. Create it from the template below when it does not exist.
2. Read the newest log in \`${f('sessions')}/\` and the last daily note. Copy anything still open into **Carried over**, with a link to where it came from.
3. List today's meetings under **Meetings**. Take them from a calendar tool when one is connected, else ask the person. For each one with a person or project note, add one line: what you last discussed and what is still open (use \`entity\` when the Quorum tools are available).
4. Ask for the one or two things that matter most today and write them under **Focus**.
5. Answer with the Focus, the meetings and the carried-over items. Keep it under 15 lines.

## Template

\`\`\`
# YYYY-MM-DD

## Focus

## Carried over

## Meetings

## Notes
\`\`\`

Quorum adds a line under **Meetings** for every meeting note it saves that day. Leave those lines as they are.
`),
  },
  'save-session': {
    summary: 'save what this session did, decided and left open, and file what was learned',
    file: (f, has) => skill('save-session', 'Save the session to memory. Writes what was done, decided and left open to today\'s session log, files facts into the right notes and updates index.md. Use when the person says save, wrap up, flush or we are done, and before a long session ends.', `
# Save the session

1. Append a section to \`${f('sessions')}/YYYY-MM-DD.md\` (create it with \`# YYYY-MM-DD\` when missing):

   \`\`\`
   ## HH:MM <topic in a few words>

   **Done**
   - ...

   **Decided**
   - ...

   **Open**
   - ...
   \`\`\`

2. In today's daily note (\`${f('daily')}/YYYY-MM-DD.md\`), add one line under **Notes** linking the session log, and mark finished **Focus** items done.
3. File what was learned where it belongs. A fact about a person goes in their note in \`${f('people')}/\`, a project's status or next step in its note in \`${f('projects')}/\`, anything that stays true in \`${f('knowledge')}/\`. Edit the existing note; create one only when none exists.
${has('decisions') ? `4. Record each real decision with the log-decision routine (\`.claude/skills/log-decision/SKILL.md\`).\n5.` : '4.'} Add one line to \`index.md\` for every note you created: \`- [[note-name]] - what it is\`.
${has('decisions') ? '6.' : '5.'} Answer with the list of files you changed. Never write secrets, passwords or keys into any note.
`),
  },
  recall: {
    summary: 'answer a question from memory, with links to the notes it came from',
    file: () => skill('recall', 'Answer a question from the person\'s memory: notes, meetings, decisions and people. Use when the person asks what we know, what was decided, when they last talked to someone, or anything about their own past work.', `
# Recall

1. ${TOOLS}
2. For a person, project or company, start with \`entity\`. For what was decided, use \`decisions\` with \`about\`. For a meeting, \`search_meetings\` and then \`get_meeting\`.
3. Answer in a few lines and link every fact to its note as \`[[note-name]]\`. Give the date of anything that may have changed since.
4. When memory does not hold the answer, say so plainly. Do not fill the gap from general knowledge without saying that is what you did.
`),
  },
  'sort-inbox': {
    summary: 'sort the inbox into the right notes and folders',
    file: (f) => skill('sort-inbox', 'Sort the inbox. Moves each capture into the right folder or merges it into an existing note, links it and lists it in index.md. Use when the person asks to sort, clean up or process the inbox.', `
# Sort the inbox

For each file in \`${f('inbox')}/\` other than README.md:

1. Read it and decide where it belongs: merged into an existing person, project or knowledge note, or moved as its own note into the folder that fits (CLAUDE.md lists the folders).
2. Before you create a note, search for one that already covers it. Merging beats a near-duplicate.
3. Give a moved note a short, plain file name, a \`## Related\` section with 2 to 8 \`[[links]]\`, and one line in \`index.md\`.
4. When you cannot tell where something goes, leave it in the inbox and ask.
5. Never delete a capture. After merging one, move the original to \`${f('inbox')}/done/\`.

Answer with a short table: capture, where it went.
`),
  },
  capture: {
    summary: 'write a thought, link or task to the inbox to sort later',
    file: (f) => skill('capture', 'Capture something quickly. Writes a thought, link, idea or task to the inbox with the date and where it came from. Use when the person says note this, remember this, capture or jot down.', `
# Capture

1. Write \`${f('inbox')}/YYYY-MM-DD-<short-name>.md\`:

   \`\`\`
   ---
   captured: YYYY-MM-DD
   source: where it came from (a meeting, a link, a conversation)
   ---
   # <one line>

   <the capture in the person's words>
   \`\`\`

2. Keep the person's wording. Do not sort or merge it now; the sort-inbox routine does that later.
3. Answer with one line naming the file.
`),
  },
  'follow-up-meeting': {
    summary: 'turn a finished meeting into action items, decisions and updated notes',
    file: (f, has) => skill('follow-up-meeting', 'Follow up on a meeting that just ended. Moves its action items, decisions and new facts into the right notes. Use when the person says follow up, process this meeting, or asks what came out of a meeting.', `
# Follow up a meeting

1. Read the meeting note (\`get_meeting\` when the Quorum tools are available, else the note in \`${f('meetings')}/\`).
2. Put each action item in the note of the project or person it belongs to, with the owner and a date when one was said.
3. ${has('decisions') ? 'Record each decision with the log-decision routine.' : 'Add each decision under `## Decisions` in its project note.'}
4. Add new facts about people to their notes in \`${f('people')}/\`.
5. Add the person's own open items to today's daily note under **Focus** or **Carried over**.
6. Answer with the action items by owner. Do not edit the meeting note itself.
`),
  },
  'prep-meeting': {
    summary: 'prepare for a meeting or a conversation with someone',
    file: (f) => skill('prep-meeting', 'Prepare for a meeting or a conversation. Gathers the last meetings, open items and decisions for the people and projects involved. Use when the person asks to prep for a meeting, a call or a one-on-one.', `
# Prep a meeting

1. Work out who and what the meeting is about. Ask when it is not clear.
2. ${TOOLS}
3. For each person and project, use \`entity\` (or their notes in \`${f('people')}/\` and \`${f('projects')}/\`): the last two or three meetings, what was promised, what is still open, recent decisions.
4. Write the prep under the meeting's line in the daily note for the meeting's day (\`${f('daily')}/YYYY-MM-DD.md\`). Create the note or the meeting line when it is missing:

   \`\`\`
   - Last time: ...
   - Open: ...
   - Ask: ...
   \`\`\`

5. Answer with the same lines. Keep it under 12 lines per meeting.
`),
  },
  'log-decision': {
    summary: 'record a decision with its context, options and choice',
    file: (f) => skill('log-decision', 'Record a decision. Writes an entry with its context, the options weighed and the choice, and links it from the project it belongs to. Use when the person decides something worth remembering or says log this decision.', `
# Log a decision

1. Create \`${f('decisions')}/YYYY-MM-DD-<short-name>.md\`:

   \`\`\`
   ---
   type: decision
   date: YYYY-MM-DD
   status: decided
   ---
   # <the decision in one line>

   **Context** why it came up
   **Options** what was weighed
   **Choice** what was chosen and why
   **Outcome** filled in later, when the result is known

   ## Related
   \`\`\`

2. Link it from the project or person note it belongs to, under \`## Decisions\`.
3. Add one line to \`index.md\`.
4. When a later decision replaces this one, set \`status: replaced\` here and link the new entry.
`),
  },
  'weekly-review': {
    summary: 'review the week and set the top three for next week',
    file: (f) => skill('weekly-review', 'Run the weekly review. Reads the week\'s daily notes, session logs and meetings, then writes what moved, what is stuck and the top three for next week. Use when the person asks for a weekly review, a week recap or to plan next week.', `
# Weekly review

1. Read this week's notes in \`${f('daily')}/\` and \`${f('sessions')}/\`. ${TOOLS} Use \`search_meetings\` for this week's meetings.
2. Write \`${f('reviews')}/YYYY-Www.md\` (ISO week):

   \`\`\`
   # Week YYYY-Www

   ## What moved
   ## Wins
   ## Stuck or slipping
   ## Decisions to revisit
   ## Top three for next week
   \`\`\`

3. Link every item to the note it came from. Keep each section to five lines or fewer.
4. Ask the person to confirm the top three, then copy them into next Monday's daily note under **Focus**. Create that note when it is missing.
`),
  },
  'account-brief': {
    summary: 'brief on a customer: people, open asks, risks and next step',
    file: (f) => skill('account-brief', 'Brief on a customer or account. Gathers its people, meetings, open asks, risks and next step, and updates its note. Use when the person asks about a customer, an account or prepares for a customer call.', `
# Account brief

1. Find the customer's note in \`${f('customers')}/\`. Create it from the template below when none exists.
2. ${TOOLS} Use \`entity\` on the customer and on each of its people.
3. Update the note: people and their roles, the last three meetings, open asks, risks, next step with a date.
4. Answer with the brief in under 12 lines.

## Template

\`\`\`
---
type: customer
status: active
---
# <customer>

## People
## Open asks
## Risks
## Next step
## Meetings
## Related
\`\`\`
`),
  },
  'prep-one-on-one': {
    summary: 'prepare and record a one-on-one with a report',
    file: (f) => skill('prep-one-on-one', 'Prepare or record a one-on-one. Keeps a running agenda per report and carries open items forward. Use when the person preps for or finishes a one-on-one.', `
# One-on-one

Each report has one file: \`${f('oneOnOnes')}/<name>.md\`, newest meeting at the top.

**Before**
1. Read the file and the report's note in \`${f('people')}/\`. ${TOOLS}
2. Add a dated section at the top with: open items from last time, their projects' status, feedback to give, questions to ask.

**After**
1. Under the same section, record what was discussed, what each person committed to, and anything to follow up.
2. Add \`confidential: people\` to the frontmatter of this file before it holds anything personal or sensitive.
`),
  },
  'track-application': {
    summary: 'add or update a job application in the tracker',
    file: (f) => skill('track-application', 'Track a job application. Adds or updates a row in the applications table and keeps a note per company. Use when the person applies somewhere, hears back, or asks where their search stands.', `
# Track an application

1. Update the table in \`${f('career')}/applications.md\`: one row per role, with company, role, stage, next step and the date of the last change.
2. Keep a note per company in \`${f('career')}/\` with what you know: people met, what they care about, links to related meetings.
3. When asked where things stand, answer from the table: active roles by stage, and anything with no change for 10 days or more.
`),
  },
  'interview-prep': {
    summary: 'prepare for an interview with stories that fit the role',
    file: (f) => skill('interview-prep', 'Prepare for an interview. Matches the role to the person\'s stories and past work and drafts questions to ask. Use when the person has an interview coming up.', `
# Interview prep

1. Read the company note and the role in \`${f('career')}/applications.md\`.
2. Read \`${f('career')}/stories.md\`. Pick the three to five stories that best fit the role and say why each fits.
3. ${TOOLS} Look for past projects and decisions that back each story with specifics.
4. Draft five questions to ask the interviewer.
5. Write the prep into the company note under a dated heading.
`),
  },
  'draft-post': {
    summary: 'draft a post or article from an idea and the notes behind it',
    file: (f) => skill('draft-post', 'Draft a post or article. Turns an idea from the ideas list into a draft, using the person\'s own notes as the source. Use when the person asks to write, draft or turn something into a post.', `
# Draft a post

1. Pick the idea from \`${f('content')}/ideas.md\`, or take the one the person names.
2. ${TOOLS} Gather the notes, meetings and decisions that back it. Use only what the notes support.
3. Write the draft to \`${f('content')}/drafts/<short-name>.md\` with frontmatter \`status: draft\` and the channel it is for.
4. Match the person's voice from earlier pieces in \`${f('content')}/\` when there are any.
5. Mark the idea in ideas.md as drafted, with a link to the draft.
`),
  },
  'capture-source': {
    summary: 'capture a book, article, course or video as a note',
    file: (f) => skill('capture-source', 'Capture a source. Writes a note for a book, article, course or video with what it says and how it applies to the person\'s work. Use when the person shares a link or finishes reading or watching something.', `
# Capture a source

1. Create \`${f('learning')}/<short-title>.md\`:

   \`\`\`
   ---
   type: source
   kind: book | article | course | video
   url:
   ---
   # <title>

   ## In one line
   ## Key ideas
   ## How it applies
   ## Related
   \`\`\`

2. Under **How it applies**, link the projects and notes it touches.
3. Add one line to \`index.md\`.
`),
  },
};

// the add-ons, in the order the setup form lists them. Each lists its areas, its routines, the confidential tags its
// notes use and starter notes written once (never updated, they are the person's to fill)
export const PACKS = {
  core: {
    name: 'Core', always: true, version: 1,
    desc: 'Inbox, daily notes, people, projects, knowledge, meetings and session logs, with routines to start the day, capture, recall, sort the inbox, prep and follow up meetings, and save a session.',
    areas: ['inbox', 'daily', 'people', 'projects', 'knowledge', 'meetings', 'sessions'],
    routines: ['start-day', 'save-session', 'capture', 'recall', 'sort-inbox', 'prep-meeting', 'follow-up-meeting'],
    confidential: ['personal'],
  },
  decisions: { name: 'Decisions log', version: 1, desc: 'Log decisions and their outcomes', areas: ['decisions'], routines: ['log-decision'] },
  'weekly-review': { name: 'Weekly review', version: 1, desc: 'A weekly recap and next week\'s top three', areas: ['reviews'], routines: ['weekly-review'] },
  company: {
    name: 'Company', version: 1, desc: 'A company plan: goals, metrics, bets', areas: ['company'], routines: [], confidential: ['finance'],
    starters: (f) => ({ [`${f('company')}/plan.md`]: '---\ntype: plan\n---\n# Company plan\n\n## Goals this quarter\n\n## Metrics\n\n## Bets\n\n## Related\n' }),
  },
  customers: { name: 'Customers', version: 1, desc: 'A note and a brief per customer', areas: ['customers'], routines: ['account-brief'] },
  'one-on-ones': { name: 'One-on-ones', version: 1, desc: 'A running agenda per report', areas: ['oneOnOnes'], routines: ['prep-one-on-one'], confidential: ['people'] },
  'job-search': {
    name: 'Job search', version: 1, desc: 'Applications, stories and interview prep', areas: ['career'], routines: ['track-application', 'interview-prep'],
    starters: (f) => ({
      [`${f('career')}/applications.md`]: '# Applications\n\n| Company | Role | Stage | Next step | Updated |\n|---|---|---|---|---|\n',
      [`${f('career')}/stories.md`]: '# Stories\n\nOne story per heading: the situation, what you did, the result, with numbers when you have them.\n',
    }),
  },
  content: {
    name: 'Writing and content', version: 1, desc: 'Ideas, drafts and posts from your notes', areas: ['content'], routines: ['draft-post'],
    starters: (f) => ({ [`${f('content')}/ideas.md`]: '# Ideas\n\nOne line per idea. Add a link to the draft once there is one.\n\n' }),
  },
  learning: { name: 'Learning', version: 1, desc: 'A note per book, course or article', areas: ['learning'], routines: ['capture-source'] },
  life: {
    name: 'Personal life', version: 1, desc: 'A private area for health, home and money', areas: ['life'], routines: [],
    starters: (f) => ({ [`${f('life')}/goals.md`]: '---\nconfidential: personal\n---\n# Personal goals\n\n## This year\n\n## This quarter\n' }),
  },
};

export const ADDONS = Object.keys(PACKS).filter((id) => !PACKS[id].always);

export const TEMPLATES = {
  personal: { name: 'Personal', desc: 'Adds decisions, a weekly review, learning and a private life area.', packs: ['decisions', 'weekly-review', 'learning', 'life'] },
  founder: { name: 'Founder', desc: 'Adds a company area, customers, decisions and a weekly review.', packs: ['company', 'customers', 'decisions', 'weekly-review'] },
  'team-lead': { name: 'Team lead', desc: 'Adds one-on-ones, decisions and a weekly review.', packs: ['one-on-ones', 'decisions', 'weekly-review'] },
};

// the installed packs, core first and in catalog order; unknown ids are dropped
export const packsOf = (addons) => ['core', ...ADDONS.filter((id) => (addons ?? []).includes(id))];
export const areasOf = (packs) => Object.keys(AREA).filter((k) => packs.some((p) => PACKS[p]?.areas.includes(k)));
export const routinesOf = (packs) => packs.flatMap((p) => PACKS[p]?.routines ?? []);
export const confidentialOf = (packs) => [...new Set(packs.flatMap((p) => PACKS[p]?.confidential ?? []))];

export const routinePath = (id) => `.claude/skills/${id}/SKILL.md`;

// the files each pack manages, as { rel: { body, pack } }. Starters are left out: they are written once, as notes
export function packFiles(packs, f, { name }) {
  const has = (id) => packs.includes(id);
  const out = {};
  for (const p of packs) {
    for (const k of PACKS[p].areas) out[`${f(k)}/README.md`] = { pack: p, body: `# ${AREA[k].title}\n\n${AREA[k].desc}\n${k === 'decisions' ? '\nUse the log-decision routine to add an entry.\n' : ''}` };
    for (const r of PACKS[p].routines) out[routinePath(r)] = { pack: p, body: ROUTINES[r].file(f, has) };
  }
  out['AGENTS.md'] = { pack: 'core', body: agentsFile(packs, name) };
  return out;
}

export function starterFiles(packs, f) {
  return Object.assign({}, ...packs.map((p) => PACKS[p].starters?.(f) ?? {}));
}

// lines for CLAUDE.md and AGENTS.md: each routine with its file and what it is for
export const routineLines = (packs) => routinesOf(packs).map((r) => `- **${r}**: ${ROUTINES[r].summary}. Steps in \`${routinePath(r)}\`.`);

function agentsFile(packs, name) {
  return [`# ${name}`, '', 'Instructions for any AI agent working in this folder are in `CLAUDE.md`. Read it first: it applies to every agent, Claude or not.', '',
    '## Routines', '', 'Each routine is a file of steps. When the person asks for one by name, read its file and follow it.', '', ...routineLines(packs), ''].join('\n');
}
