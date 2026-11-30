// The demo vault the development copy runs on (npm run dev:demo): a made-up founder's memory with people, projects,
// decisions, daily notes, meeting notes from Quorum and from Granola, a confidential note, links that point nowhere and
// a fact two notes disagree on, so Memory, Memory health, guardrails and the memory check all have something to show.
// Every name, company and address is made up. Dates count back from `now`, so the demo always reads as recent.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { folderName, plan, writeStarter } from '../starter.js';

export const DEMO_NAME = 'Demo memory';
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
const at = (now, back, hour) => `${day(now, back)}T${String(hour).padStart(2, '0')}:00:00-08:00`;

// a meeting note the way Quorum writes one
const quorumMeeting = (now, back, title, people, body) => [
  '---', `quorum_id: demo-${back}-${title.length}`, `title: "${title}"`, `date: ${at(now, back, 10)}`, 'duration_minutes: 30', 'participants:',
  '  - You (recorder)', ...people.map((p) => `  - ${p}`), `participant_count: ${people.length + 1}`, 'source: quorum', 'platform: Zoom', '---', '',
  `# ${title}`, '', body, '',
].join('\n');
// a meeting note the way the Granola import writes one
const granolaMeeting = (now, back, title, body) => [
  '---', `granola_id: demo-g${back}`, `source_id: demo-g${back}`, `title: "${title}"`, `date: ${at(now, back, 14)}`, 'source: granola', '---', '',
  `# ${title}`, '', body, '',
].join('\n');

// the files of the demo vault, by path inside it
export function demoFiles(now = Date.now()) {
  const p = plan({ name: DEMO_NAME, answers: ANSWERS });
  const files = { ...p.files };
  const put = (rel, text) => { files[rel] = text; };
  const meet = `${f('meetings')}`;
  put(`${f('projects')}/atlas-launch.md`, `---\ntype: project\nstatus: active\nowner: Ada Park\n---\n# Atlas launch\n\n## Goal\n\nShip Atlas, the shared meeting memory, to the first ten paying teams.\n\n## Status\n\n- Beta runs with 14 teams.\n- Launch is planned for the first week of next month.\n- The database is Postgres. See [[2026-atlas-database]].\n- Open: the onboarding checklist from [[Atlas Roadmap]].\n\n## Decisions\n\n- [[2026-atlas-database]]\n\n## Related\n\n[[ada-park]] [[ben-ortiz]] [[pricing-v2]]\n`);
  put(`${f('projects')}/pricing-v2.md`, `---\ntype: project\nstatus: active\nowner: Chen Li\n---\n# Pricing v2\n\n## Goal\n\nOne plan per seat, with a free tier for teams of three.\n\n## Status\n\n- Draft price is $12 per seat per month.\n- Chen is checking how three other note apps price their team plans.\n\n## Related\n\n[[chen-li]] [[atlas-launch]]\n`);
  put(`${f('projects')}/hiring-a-designer.md`, `---\ntype: project\nstatus: active\n---\n# Hiring a designer\n\n## Goal\n\nHire a product designer before the launch.\n\n## Status\n\n- Dana runs the loop. Two candidates are in the final round.\n- The portfolio review rubric lives in [[Design Rubric]].\n\n## Related\n\n[[dana-wolfe]]\n`);
  put(`${f('people')}/ada-park.md`, `---\ntype: person\nemail: ada@example.com\n---\n# Ada Park\n\n## Who\n\nEngineering lead. Owns the Atlas launch.\n\n## Working together\n\nWeekly 1:1 on Tuesdays. Prefers a written agenda.\n\n## Meetings\n\n`);
  put(`${f('people')}/ben-ortiz.md`, `---\ntype: person\nemail: ben@example.com\n---\n# Ben Ortiz\n\n## Who\n\nBackend engineer on Atlas.\n\n## Working together\n\nOwns the sync service and the database migration.\n\n## Meetings\n\n`);
  put(`${f('people')}/chen-li.md`, `---\ntype: person\nemail: chen@example.com\n---\n# Chen Li\n\n## Who\n\nRuns growth and pricing.\n\n## Working together\n\nSends a pricing summary every Friday.\n\n## Meetings\n\n`);
  put(`${f('people')}/dana-wolfe.md`, `---\ntype: person\nemail: dana@example.com\n---\n# Dana Wolfe\n\n## Who\n\nHead of people. Runs hiring.\n\n## Meetings\n\n`);
  put(`${f('people')}/eli-moss.md`, `---\ntype: person\nemail: eli@example.com\n---\n# Eli Moss\n\n## Who\n\nAdvisor. Former head of product at a notes company.\n\n## Meetings\n\n`);
  put(`decisions/2026-atlas-database.md`, `---\ntype: decision\ndate: ${day(now, 40)}\n---\n# Atlas database\n\n**Context** Atlas needs one store for notes and the shared graph.\n**Options** Postgres, SQLite on each device.\n**Choice** SQLite on each device, synced through the server.\n**Outcome** Revisit after the beta.\n`);
  put(`${f('company')}/plan.md`, `---\ntype: company\n---\n# Plan\n\n- Next quarter: launch Atlas, ten paying teams, hire a designer.\n- Runway: 14 months.\n`);
  put(`${f('customers')}/globex.md`, `---\ntype: customer\n---\n# Globex\n\nBeta team of 12. Asked for a Slack summary after each meeting.\n`);
  put(`${f('knowledge')}/writing-meeting-notes.md`, `# Writing meeting notes\n\n- Decisions first, then actions with owners, then context.\n- Link the people and projects a note is about.\n`);
  put(`${f('knowledge')}/personal-finances.md`, `---\nconfidential: personal\n---\n# Personal finances\n\nMade-up numbers for testing the read guard: savings target $20,000 by June.\n`);
  put(`${f('inbox')}/idea-slack-summary.md`, `# Idea: Slack summary\n\nPost a three-line summary to the meeting's Slack channel when the call ends. Globex asked for it.\n`);
  for (let i = 0; i < 6; i++) put(`${f('daily')}/${day(now, i)}.md`, `# ${day(now, i)}\n\n- ${['Reviewed the Atlas launch checklist with Ada.', 'Pricing call with Chen; $12 per seat holds for now.', 'Two designer candidates in the final round.', 'Ben moved the sync service to the new queue.', 'Globex asked for Slack summaries.', 'Wrote the Q1 plan.'][i]}\n`);
  put(`${meet}/quorum/${day(now, 1)} Atlas launch sync.md`, quorumMeeting(now, 1, 'Atlas launch sync', ['Ada Park', 'Ben Ortiz'], '## Decisions\n\n- Launch moves to the first week of next month.\n- Ben owns the database migration to Postgres.\n\n## Actions\n\n- [ ] Ada: send the launch checklist to [[chen-li]]\n- [ ] Ben: finish the migration plan\n'));
  put(`${meet}/quorum/${day(now, 3)} Pricing review.md`, quorumMeeting(now, 3, 'Pricing review', ['Chen Li'], '## Decisions\n\n- Keep $12 per seat for the launch.\n\n## Actions\n\n- [ ] Chen: write the pricing page copy\n'));
  put(`${meet}/quorum/${day(now, 6)} Designer final round.md`, quorumMeeting(now, 6, 'Designer final round', ['Dana Wolfe'], '## Notes\n\n- Both candidates showed strong systems work.\n- Dana sends the offer letter after references.\n'));
  put(`${meet}/granola/${day(now, 2)} Advisor check-in.md`, granolaMeeting(now, 2, 'Advisor check-in', '## Notes\n\n- Eli suggests a free tier for teams of three.\n- Talk to five beta teams before changing the price.\n'));
  put(`${meet}/granola/${day(now, 9)} Globex beta feedback.md`, granolaMeeting(now, 9, 'Globex beta feedback', '## Notes\n\n- Globex wants Slack summaries.\n- Search feels slow on large notes.\n'));
  return { files, meetings: p.meetings };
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
