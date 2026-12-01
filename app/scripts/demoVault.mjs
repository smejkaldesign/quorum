// The demo vault the development copy runs on (npm run dev:demo): about five months of a made-up founder's memory at
// Acme Notes, about a thousand notes, with people, customers, projects, decisions, daily notes, meeting notes from Quorum and from Granola, a
// confidential note, links that point nowhere and a fact two notes disagree on, so Memory, Memory health, guardrails
// and the memory check all have something to show. demoCalendar adds upcoming meetings for today and the next work
// days, and demoPreps the prep notes Quorum would have written for the first ones. Every name, company and address is
// made up. Dates count back from `now`, so the demo always reads as recent.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { folderName, plan, writeStarter } from '../starter.js';
import { prepRel, renderPrep } from '../meetingPrep.js';
import { PLATFORM_NAMES } from '../meetingPrepRun.js';
import { PEOPLE, buildMeetings, buildNotes, granolaMeeting, quorumMeeting } from './demoNotes.mjs';
import { SPAN, buildBulk } from './demoBulk.mjs';

export const DEMO_NAME = 'Demo memory';
// bump when the generated vault changes, so npm run dev:demo rebuilds a demo vault an older version wrote
export const DEMO_VERSION = 4;
const ANSWERS = {
  template: 'founder',
  role: 'Founder of Acme Notes, a small team building a meeting notes app',
  goals: 'Launch Atlas in the first week of next month and sign the first ten paying teams',
  projects: ['Atlas launch', 'Pricing v2', 'Hiring a designer'],
  people: ['Ada Park', 'Ben Ortiz', 'Chen Li', 'Dana Wolfe', 'Eli Moss'],
  organize: 'areas',
};
const f = (k) => folderName(k, ANSWERS.organize);
const day = (now, back) => new Date(now - back * 86400000).toISOString().slice(0, 10);
const base = (rel) => rel.split('/').pop().replace(/\.md$/, '');
const heading = (text) => (String(text).match(/^# (.+)$/m) ?? [])[1] ?? '';

// the catalog Quorum reads first: one line per note, by folder
function indexNote(files) {
  const groups = new Map();
  // inbox scraps are not filed yet, so the index leaves them out; folder READMEs share a name, so they go by path
  for (const rel of Object.keys(files).filter((r) => r.endsWith('.md') && r !== 'index.md' && !(r.startsWith(`${f('inbox')}/`) && !r.endsWith('README.md'))).sort()) {
    const top = rel.includes('/') ? rel.split('/')[0] : 'Top level';
    const target = base(rel) === 'README' && rel.includes('/') ? rel.replace(/\.md$/, '') : base(rel);
    (groups.get(top) ?? groups.set(top, []).get(top)).push(`- [[${target}]] - ${heading(files[rel]) || base(rel)}`);
  }
  return `# Index\n\nOne line per note. Quorum starts here when it looks for an answer.\n\n${[...groups].map(([g, lines]) => `## ${g}\n\n${lines.join('\n')}`).join('\n\n')}\n`;
}

// the files of the demo vault, by path inside it
export function demoFiles(now = Date.now()) {
  const p = plan({ name: DEMO_NAME, answers: ANSWERS });
  const meetingList = buildMeetings(now, f('meetings'));
  const files = { ...p.files, ...buildNotes(now, f, meetingList) };
  for (const m of meetingList) files[m.rel] = m.app === 'quorum' ? quorumMeeting(m) : granolaMeeting(m);
  Object.assign(files, buildBulk(now, f, files, meetingList));
  files['index.md'] = indexNote(files);
  // the vault was set up just before its oldest notes
  const setup = '.quorum/setup.json';
  files[setup] = `${JSON.stringify({ ...JSON.parse(files[setup]), demoVersion: DEMO_VERSION, createdAt: new Date(now - (SPAN + 5) * 86400000).toISOString() }, null, 2)}\n`;
  return { files, meetings: p.meetings, meetingList };
}

// the updates the demo plants, so the note update review has something to show. pending waits for approval; the
// others count as approved and show the "new update" notice once. before null is a note an update made
export function demoUpdates(now = Date.now()) {
  return [
    {
      rel: `${f('projects')}/atlas-launch.md`, who: 'keeper', reason: 'Facts from Atlas launch sync', pending: false,
      before: (t) => t.replace('- Launch is planned for the first week of next month.\n', '- Launch is planned for the end of this month.\n').replace('- Beta runs with 14 teams.', '- Beta runs with 11 teams.'),
    },
    {
      rel: `${f('people')}/chen-li.md`, who: 'agent', reason: 'Added the pricing owner from Pricing review', pending: true,
      before: (t) => t.replace('Runs growth and pricing.', 'Runs growth.'),
    },
    { rel: `${f('inbox')}/follow-up-globex.md`, who: 'agent', reason: 'Follow-up from Globex beta feedback', pending: false, before: null, text: `# Follow up with Globex\n\n- Send the Slack summary mockup.\n- Ask which meetings they want summarized. Due ${day(now, -3)}.\n` },
  ];
}

// writes the vault into dir, which must be empty or missing, and returns the planted updates with their texts
export function writeDemoVault(dir, now = Date.now()) {
  const { files, meetings } = demoFiles(now);
  mkdirSync(dir, { recursive: true });
  writeStarter(dir, { files, meetings });
  return demoUpdates(now).map((u) => {
    const abs = path.join(dir, u.rel);
    const after = u.text ?? files[u.rel];
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, after);
    return { ...u, before: typeof u.before === 'function' ? u.before(after) : u.before, after };
  });
}

// Upcoming meetings, in local time: two later today, the rest on the next four work days. Today's two sit at 10:00
// and 14:30 while those are still ahead; later in the day they move to one and three hours from now, and in the last
// hours before midnight they share what is left of the day
const ME = { name: 'You', email: 'you@example.com', self: true };
const who = (...names) => [ME, ...names.map((n) => ({ name: n, email: PEOPLE[n]?.email ?? `${n.split(' ')[0].toLowerCase()}@example.com` }))];
const UPCOMING = [
  { title: 'Ada 1:1', with: ['Ada Park'], recurring: true, notes: 'Weekly 1:1. Agenda in the meeting note.' },
  { title: 'Globex weekly check-in', with: ['Mara Quinn', 'Ben Ortiz'], recurring: true, notes: 'Weekly beta check-in with Globex. Single sign-on timeline and the Slack summary.' },
  { title: 'Atlas launch planning', with: ['Ada Park', 'Ben Ortiz', 'Chen Li', 'Dana Wolfe'], work: 1, at: [9, 30], minutes: 60, notes: 'Go through the launch checklist and agree the launch week plan.' },
  { title: 'Intro call with Iris Kade', with: ['Iris Kade'], work: 1, at: [13, 0], notes: 'Iris runs operations at Fieldstone Clinics and asked for a demo after reading the waitlist page.' },
  { title: 'Investor update: seed extension', with: ['Owen Hart', 'Eli Moss'], work: 2, at: [11, 0], minutes: 45, recurring: true, notes: 'Monthly update. Numbers, the launch date, and the seed extension.' },
  { title: 'Hiring sync', with: ['Dana Wolfe'], work: 2, at: [15, 0], location: 'Office, room 2', notes: 'Designer offer and the backend role.' },
  { title: 'Pricing review', with: ['Chen Li'], work: 3, at: [10, 0], minutes: 45, recurring: true, notes: 'Every two weeks. Pricing page copy and the annual discount.' },
  { title: 'Designer candidate debrief', with: ['Dana Wolfe', 'Ada Park'], work: 4, at: [14, 0], notes: 'References for Jo Ellison and the offer.' },
];
const MIN = 60000;
export function demoCalendar(now = Date.now()) {
  const t = new Date(now);
  const on = (offset, h, m) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + offset, h, m).getTime();
  const midnight = on(1, 0, 0);
  let today = [[on(0, 10, 0), 30 * MIN], [on(0, 14, 30), 30 * MIN]];
  if (today[0][0] < now + 15 * MIN) {
    const left = midnight - now;
    const up = (x) => Math.ceil(x / (5 * MIN)) * 5 * MIN;
    const share = (k) => now + Math.ceil((left * k) / MIN) * MIN;
    today = left >= 4.5 * 3600000 ? [[up(now + 3600000), 30 * MIN], [up(now + 3 * 3600000), 30 * MIN]]
      : [[share(0.2), Math.floor((left * 0.25) / MIN) * MIN], [share(0.55), Math.floor((left * 0.25) / MIN) * MIN]];
  }
  // days from today to the n-th work day after it
  const workDay = (n) => { let off = 0; for (let k = 0; k < n;) { off += 1; const w = new Date(on(off, 12, 0)).getDay(); if (w !== 0 && w !== 6) k += 1; } return off; };
  return UPCOMING.map((u, i) => {
    const [start, length] = u.work ? [on(workDay(u.work), u.at[0], u.at[1]), (u.minutes ?? 30) * MIN] : today[i];
    const iso = new Date(start).toISOString();
    const key = createHash('sha256').update(`${u.title}|${iso.slice(0, 10)}`).digest('hex');
    const zoom = u.location ? '' : `https://example.zoom.us/j/9${String(parseInt(key.slice(0, 8), 16) % 1e9).padStart(9, '0')}`;
    return {
      id: `demo:${key.slice(0, 16)}`, title: u.title, start: iso, end: new Date(start + length).toISOString(), calendar: 'google-calendar',
      attendees: who(...u.with), organizer: ME.email, organizerName: ME.name, item: null, link: null, recurring: !!u.recurring,
      location: u.location ?? '', url: zoom, notes: u.notes, source: 'demo-calendar',
    };
  });
}

// The prep notes for the first five upcoming meetings, as Quorum would have written them. Each source is a demo note,
// named by its file name or a meeting's key in demoNotes.mjs, so every link in a prep note resolves
const PREPS = {
  'Ada 1:1': {
    people: { 'Ada Park': { sources: ['ada-park', 'ada0', 'sync0'], last: 'sync0', said: ['Engineering lead who owns the Atlas launch date. In the last 1:1 she raised on-call coverage for launch week and asked for a second backend engineer in Q1.', 'ada-park', 'ada0'] } },
    history: ['sync0', 'q1plan', 'ada0', 'ada1', 'ada2'],
    tasks: [['ada0', 'Ada: draft the on-call rota for launch week'], ['ada1', 'Ben: benchmark chunking on the Globex sample vault'], ['q1plan', 'Ada: estimate the single sign-on work for Globex']],
    talking: [
      ['Check the on-call rota for launch week. Fay takes first-line support and pages Ada only for sync or data issues.', 'ada0'],
      ['Ask where search timing stands on the Globex sample vault. The target is under 800 ms at p95.', 'ada1', 'search-latency'],
      ['Confirm the launch date in the first week of next month still holds.', 'sync0'],
      ['Agree on the single sign-on estimate before the Globex check-in.', 'q1plan', 'globex0'],
    ],
    watch: [['Ada and Ben are the only two people who know the sync service.', 'ada0']],
  },
  'Globex weekly check-in': {
    people: {
      'Mara Quinn': { sources: ['mara-quinn', 'globex0', 'globex'], last: 'globex0', said: ['Operations lead at Globex and the main contact for the beta. Last week she asked for a single sign-on date before the finance team joins.', 'mara-quinn', 'globex0'] },
      'Ben Ortiz': { sources: ['ben-ortiz', 'globex0', 'sync0'], last: 'sync0', said: ['Backend engineer who owns the sync service. He owes Mara the single sign-on timeline.', 'ben-ortiz', 'globex0'] },
    },
    history: ['sync0', 'globex0', 'globexfb', 'globex1', 'globex2', 'globex3'],
    tasks: [['globex0', 'Ben: send the single sign-on timeline to Mara'], ['globex0', 'Ask Mara if Globex will be a launch reference'], ['globex1', 'Ben: report search timings on the Globex sample vault'], ['globex2', 'Ben: check how hide-from-space works with sync']],
    talking: [
      ['Give Mara the single sign-on timeline she needs for her IT review.', 'globex0'],
      ['Ask whether Globex will be a launch reference with a short quote.', 'globex0', 'globex'],
      ["Share the Slack summary spec. Mara wants the summary posted in the meeting's own channel.", 'globex0', 'slack-summary-spec'],
      ['Report search timings on long notes after the chunking fix.', 'globex1', 'search-latency'],
    ],
    watch: [['Globex has 60 people and shared spaces cap at 25 editors at launch, so Globex needs two spaces.', 'editor-cap-25', 'globex']],
  },
  'Atlas launch planning': {
    people: {
      'Ada Park': { sources: ['ada-park', 'sync0', 'ada0'], last: 'sync0', said: ['Owns the launch date and the risk register.', 'ada-park'] },
      'Ben Ortiz': { sources: ['ben-ortiz', 'sync0', 'sync-service-migration'], last: 'sync0', said: ['Owns the sync service migration and the move to Postgres.', 'sync0', 'sync-service-migration'] },
      'Chen Li': { sources: ['chen-li', 'sync1', 'launch-comms-plan'], last: 'sync0', said: ['Owns the launch emails and the release notes.', 'chen-li', 'sync1'] },
      'Dana Wolfe': { sources: ['dana-wolfe', 'q1plan', 'hire0'], last: 'q1plan', said: ['Runs hiring. In Q1 planning she said two hires in one quarter is the most she can run.', 'dana-wolfe', 'q1plan'] },
    },
    history: ['sync0', 'q1plan', 'sync1', 'sync2', 'sync3'],
    tasks: [['sync0', 'Ben: finish the migration plan'], ['sync1', 'Chen: second draft of the release notes'], ['q1plan', 'Chen: list what a first sales hire would own']],
    talking: [
      ['Walk the launch checklist. Search speed, the Slack summary and launch support are still open.', 'launch-checklist'],
      ["Confirm Ben's plan for moving the beta spaces to the new store.", 'sync0', 'sync-service-migration'],
      ['Agree the dates for the three launch emails.', 'sync1', 'launch-comms-plan'],
      ['Review the top risk: sync conflicts in large shared spaces.', 'risk-register', 'sync2'],
    ],
    watch: [['The project note says the database is Postgres, and the written decision from September says SQLite on each device.', 'atlas-launch', '2026-atlas-database']],
  },
  'Intro call with Iris Kade': { people: { 'Iris Kade': { sources: [] } }, history: [], tasks: [], talking: [], watch: [] },
  'Investor update: seed extension': {
    people: {
      'Owen Hart': { sources: ['owen-hart', 'inv0', 'inv1'], last: 'inv0', said: ['Partner at Larkspur Ventures and the lead seed investor. In October he said he is open to leading the extension if launch numbers hold for one month.', 'owen-hart', 'inv0'] },
      'Eli Moss': { sources: ['eli-moss', 'adv0', 'inv0'], last: 'adv0', said: ['Advisor who reviews investor updates before they go out. He offered to review this one.', 'eli-moss', 'adv0'] },
    },
    history: ['adv0', 'inv0', 'adv1', 'inv1'],
    tasks: [['inv0', 'Send Owen the metric definitions'], ['november-investor-update', 'Eli to review before sending']],
    talking: [
      ['Share the November numbers: 14 beta teams, 3 committed to pay, burn of $71k per month.', 'november-investor-update'],
      ['Send the weekly active team definition Owen asked for in October.', 'inv0', 'metrics-definitions'],
      ['Explain why the launch moved to the first week of next month.', 'launch-date-moved'],
      ['Ask Owen which launch numbers he needs to lead the $1.5M extension.', 'inv0', 'seed-extension'],
    ],
    watch: [['Runway went from 14 months in October to 13 months in the November draft.', 'inv0', 'november-investor-update']],
  },
};

// { event, rel, text } for each prep note, written as renderPrep writes them
export function demoPreps(now = Date.now()) {
  const { files, meetingList } = demoFiles(now);
  const byKey = Object.fromEntries(meetingList.map((m) => [m.key, m.rel]));
  const rels = Object.keys(files);
  const relOf = (name) => {
    const rel = byKey[name] ?? rels.find((r) => base(r) === name);
    if (!rel) throw new Error(`demo prep source ${name} is not a demo note`);
    return rel;
  };
  const dateOf = (rel) => (files[rel].match(/^date:\s*(\d{4}-\d{2}-\d{2})/m) ?? rel.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? null;
  return demoCalendar(now).filter((e) => PREPS[e.title]).map((e) => {
    const spec = PREPS[e.title];
    const sources = [];
    const id = (name) => {
      const rel = relOf(name);
      let s = sources.find((x) => x.rel === rel);
      if (!s) { s = { id: sources.length + 1, rel, title: heading(files[rel]) || base(rel), date: dateOf(rel), excerpt: '' }; sources.push(s); }
      return s.id;
    };
    const people = Object.entries(spec.people).map(([name, x]) => ({
      name, email: e.attendees.find((a) => a.name === name)?.email ?? '', sources: x.sources.map(id), last: x.last ? { id: id(x.last), date: dateOf(relOf(x.last)) } : null,
    }));
    const history = spec.history.map((k) => ({ id: id(k), date: dateOf(relOf(k)) }));
    const tasks = spec.tasks.map(([k, text]) => ({ text, id: id(k) }));
    const item = ([text, ...refs]) => ({ text, refs: refs.map(id) });
    const parsed = {
      people: Object.entries(spec.people).filter(([, x]) => x.said).map(([name, x]) => ({ name, ...item(x.said) })),
      talking: spec.talking.map(item), watch: spec.watch.map(item),
    };
    const at = new Date(e.start);
    const when = `${at.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}, ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const text = renderPrep({ event: e, gathered: { people, history, tasks, sources }, parsed, join: e.url || null, platformName: e.url ? PLATFORM_NAMES.zoom : null, when, now: new Date(now) });
    return { event: e, rel: prepRel({ daily: f('daily'), meetings: f('meetings'), event: e }), text };
  });
}
