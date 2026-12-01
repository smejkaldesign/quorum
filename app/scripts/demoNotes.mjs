// The notes of the demo vault (demoVault.mjs): about ten weeks of one made-up company's working memory, built from
// `now` so every date reads as recent. Meetings come first because daily notes, decisions and people link to them.
// Every name, company and address is made up; every email ends in @example.com.
import { slug } from '../starter.js';

export const PEOPLE = {
  'Ada Park': { email: 'ada@example.com', role: 'Engineering lead. Owns the Atlas launch.' },
  'Ben Ortiz': { email: 'ben@example.com', role: 'Backend engineer on Atlas.' },
  'Chen Li': { email: 'chen@example.com', role: 'Runs growth and pricing.' },
  'Dana Wolfe': { email: 'dana@example.com', role: 'Head of people. Runs hiring.' },
  'Eli Moss': { email: 'eli@example.com', role: 'Advisor. Former head of product at a notes company.' },
  'Fay Lund': { email: 'fay@example.com', role: 'Support lead. Joined in September.' },
  'Owen Hart': { email: 'owen@example.com', role: 'Partner at Larkspur Ventures, the lead seed investor.' },
  'Mara Quinn': { email: 'mara@example.com', role: 'Operations lead at Globex and the main contact for the Globex beta.' },
  'Noor Haddad': { email: 'noor@example.com', role: 'Head of operations at Tallgrass Logistics.' },
  'Gus Brandt': { email: 'gus@example.com', role: 'Studio manager at Harbor and Pine.' },
  'Jo Ellison': { email: 'jo@example.com', role: 'Product designer, final-round candidate.' },
};
const p = (name) => `[[${slug(name)}]]`;

const DAY = 86400000;
// dates count back from now in whole days (UTC), and a meeting that would land on a weekend moves to the Friday before
export function dates(now) {
  const day = (back) => new Date(now - back * DAY).toISOString().slice(0, 10);
  const dow = (back) => new Date(now - back * DAY).getUTCDay();
  const wk = (back) => (dow(back) === 6 ? back + 1 : dow(back) === 0 ? back + 2 : back);
  const at = (back, hour) => `${day(back)}T${String(hour).padStart(2, '0')}:00:00-08:00`;
  return { day, dow, wk, at };
}

// key, app, days back, hour, title, file title, people, body. Weekly series sit on today's weekday so the calendar's
// next occurrence lines up with them
function meetingSpecs(d) {
  const { wk } = d;
  const S = [];
  const add = (key, app, back, hour, title, people, body, file = title) => S.push({ key, app, back, hour, title, file, people, body });

  // Ada 1:1, weekly
  const ada = [
    ['Launch week coverage', `## Notes\n\n- The launch checklist is at 31 of 40 items. The open ones are mostly comms and support.\n- Ada is concerned about on-call coverage in launch week. Ben and Ada are the only two who know the sync service.\n- We agreed Fay takes first-line support for launch week and pages Ada only for sync or data issues.\n- Ada wants a second backend engineer in Q1. She thinks the sync service needs two owners.\n\n## Actions\n\n- [ ] Ada: draft the on-call rota for launch week\n- [ ] Put the backend role in the [[q1-headcount-plan]]\n- [ ] Ask ${p('Fay Lund')} to write the launch support macros\n`],
    ['Search speed', `## Notes\n\n- The [[sync-service-migration]] is ahead of plan. Ben finished the dual-write step on Thursday.\n- Search on notes over 50 pages takes 1.8 seconds at p95. Target is under 800 ms. Details in [[search-latency]].\n- Ada proposed splitting long notes into chunks before indexing. Ben estimates three days.\n\n## Decisions\n\n- The search fix ships before launch, ahead of the PDF export request.\n\n## Actions\n\n- [x] Ada: write up the chunking approach\n- [ ] Ben: benchmark chunking on the Globex sample vault\n`],
    ['Growth and the interview loop', `## Notes\n\n- Ada wants to keep coding about 30 percent of her week. She does not want a pure management role yet.\n- Dana asked for an engineer on the designer interview panel. Ada will join the final rounds.\n- We talked about how the team reviews design work. Ada likes the written critique format in [[design-critique-format]].\n\n## Actions\n\n- [ ] Ada: join the final round with ${p('Jo Ellison')}\n- [ ] Block two afternoons a week with no meetings for Ada\n`],
    ['Beta growth and onboarding', `## Notes\n\n- The beta grew to 14 teams this week. List in [[beta-cohort]].\n- Onboarding analytics show 38 percent of new users stop at step 3, the calendar connection step. See [[onboarding-flow]].\n- Ada suggests making the calendar step skippable and asking again after the first meeting note.\n\n## Actions\n\n- [ ] Chen: pull the step 3 numbers per team\n- [ ] Ada: prototype the skip option\n`],
    ['Database choice', `## Notes\n\n- Ada prefers Postgres on the server for the shared graph. She worries about merge conflicts with SQLite on each device.\n- The written decision from September still says SQLite on each device. See [[2026-atlas-database]].\n- We agreed to revisit the choice after the beta, with numbers from the sync conflict log.\n\n## Actions\n\n- [ ] Ben: export a week of sync conflict counts\n`],
    ['Atlas PRD review', `## Notes\n\n- Walked through the [[atlas-prd]]. Ada wants weekly active teams as the success metric.\n- The PRD lists Slack summaries as a later item. Ada thinks Globex will push for it before launch.\n- Ada asked for a risk register before the next launch sync.\n\n## Actions\n\n- [x] Ada: start the [[risk-register]]\n- [ ] Update the PRD metric section\n`],
    ['New role expectations', `## Notes\n\n- First 1:1 since Ada took the Atlas lead role.\n- We agreed on three expectations: a written weekly status, one demo to the team every two weeks, and owning the launch date.\n- Ada asked for a clear line between her calls and mine on scope. Scope changes over two days of work come to me.\n\n## Actions\n\n- [x] Ada: send the first weekly status on Friday\n`],
  ];
  ada.forEach(([topic, body], i) => add(`ada${i}`, 'quorum', 7 * (i + 1), 10, 'Ada 1:1', ['Ada Park'], `Topic: ${topic}.\n\n${body}\n## Related\n\n${p('Ada Park')} [[atlas-launch]]\n`, 'Ada 1-1'));

  // Globex weekly check-in, weekly
  const globex = [
    `## Notes\n\n- Mara reports 40 of the 60 Globex staff use Atlas at least once a week.\n- Before the finance team joins, Globex needs single sign-on. Mara needs a date for her IT review.\n- Showed the Slack summary mockup from [[slack-summary-spec]]. Mara wants the summary posted in the meeting's own channel.\n\n## Actions\n\n- [ ] Ben: send the single sign-on timeline to Mara\n- [ ] Share the Slack summary spec with ${p('Mara Quinn')}\n- [ ] Ask Mara if Globex will be a launch reference\n`,
    `## Notes\n\n- Search is still slow on Globex's long project notes. Ben walked through the fix plan in [[search-latency]].\n- Mara asked about pricing for 60 seats. I said pricing is announced at launch and beta teams get the first three months free.\n- Globex sales team wants to join in two weeks.\n\n## Actions\n\n- [ ] Ben: report search timings on the Globex sample vault\n- [x] Send Mara the launch timeline\n`,
    `## Notes\n\n- Globex rolled Atlas out to its second team, customer success, with 12 people.\n- Two requests came in: export to PDF and a way to hide a meeting from the shared space.\n- Mara said the weekly summary email is the feature her managers read most.\n\n## Actions\n\n- [ ] Add PDF export to the [[launch-checklist]] as a stretch item\n- [ ] Ben: check how hide-from-space works with sync\n`,
    `## Notes\n\n- First weekly check-in. We agreed to meet each week until launch.\n- Goal from Mara: replace the shared notes document her team keeps for every customer call.\n- Goal from us: Globex as a reference customer at launch, with a short quote.\n\n## Actions\n\n- [x] Set up the weekly invite\n- [ ] Write the Globex success criteria into [[globex]]\n`,
  ];
  globex.forEach((body, i) => add(`globex${i}`, 'granola', 7 * (i + 1), 14, 'Globex weekly check-in', ['Mara Quinn', 'Ben Ortiz'], `${body}\n## Related\n\n[[globex]] ${p('Mara Quinn')} ${p('Ben Ortiz')} [[atlas-launch]]\n`));

  // Atlas launch sync, weekly with the team
  add('sync0', 'quorum', wk(1), 10, 'Atlas launch sync', ['Ada Park', 'Ben Ortiz', 'Chen Li'], `## Decisions\n\n- Launch moves to the first week of next month.\n- Ben owns the database migration to Postgres.\n\n## Actions\n\n- [ ] Ada: send the launch checklist to [[chen-li]]\n- [ ] Ben: finish the migration plan\n- [ ] Chen: confirm the launch email date with the [[launch-comms-plan]]\n\n## Related\n\n[[atlas-launch]] [[launch-checklist]] ${p('Ada Park')} ${p('Ben Ortiz')}\n`);
  add('sync1', 'quorum', wk(8), 10, 'Atlas launch sync', ['Ada Park', 'Ben Ortiz', 'Chen Li'], `## Notes\n\n- Checklist review: 27 of 40 items done.\n- Chen shared the first draft of the [[release-notes-draft]]. Ada wants fewer adjectives and a list of what changed.\n- The [[launch-comms-plan]] has three emails: beta teams, the waitlist, and the newsletter.\n\n## Actions\n\n- [ ] Chen: second draft of the release notes\n- [ ] Ada: list the known issues for the release notes\n\n## Related\n\n[[atlas-launch]] ${p('Chen Li')}\n`);
  add('sync2', 'quorum', wk(15), 10, 'Atlas launch sync', ['Ada Park', 'Ben Ortiz', 'Chen Li'], `## Notes\n\n- Went through the [[risk-register]]. The top risk is sync conflicts when two people edit one shared note.\n- Ben thinks conflicts stay rare below 20 editors per space. Globex has 60 people in one space.\n- Second risk: the support load in launch week with one support person.\n\n## Decisions\n\n- Shared spaces cap at 25 editors at launch.\n\n## Actions\n\n- [ ] Ben: add a conflict counter to the sync service\n- [ ] Write the editor cap into the [[atlas-prd]]\n\n## Related\n\n[[atlas-launch]] [[sync-service-migration]]\n`);
  add('sync3', 'quorum', wk(22), 10, 'Atlas launch sync', ['Ada Park', 'Ben Ortiz', 'Chen Li'], `## Notes\n\n- Chen presented the [[beta-feedback-synthesis]]. The three most requested items: faster search, Slack summaries, PDF export.\n- Teams that connect a calendar in the first week keep using Atlas at twice the rate of teams that do not.\n\n## Decisions\n\n- Slack summaries move into v1. See [[slack-summary-in-v1]].\n\n## Actions\n\n- [ ] Ada: size the Slack summary work\n- [x] Chen: share the synthesis with the whole team\n\n## Related\n\n[[atlas-launch]] [[slack-summary-spec]]\n`);

  // Pricing review, every two weeks
  add('price0', 'quorum', wk(3), 11, 'Pricing review', ['Chen Li'], `## Decisions\n\n- Keep $12 per seat for the launch. See [[pricing-12-per-seat]].\n\n## Actions\n\n- [ ] Chen: write the pricing page copy\n- [ ] Check the annual discount against the [[discount-policy]]\n\n## Related\n\n[[pricing-v2]] ${p('Chen Li')}\n`);
  add('price1', 'quorum', wk(17), 11, 'Pricing review', ['Chen Li'], `## Notes\n\n- Chen finished the [[competitor-pricing-scan]]. Three note apps with team plans charge between $8 and $15 per seat per month.\n- Two of the three have a free tier. Both cap the free tier by history length.\n- Five of the eight teams in [[pricing-interviews]] said $12 is fine if the Slack summary is included.\n\n## Actions\n\n- [ ] Chen: model revenue at $10, $12 and $15 per seat\n\n## Related\n\n[[pricing-v2]]\n`);
  add('price2', 'quorum', wk(31), 11, 'Pricing review', ['Chen Li'], `## Notes\n\n- Debate on free tier limits: three seats or five. Notes in [[free-tier-limits]].\n- Chen argues five seats covers most small agencies and turns them into paying teams later.\n- I prefer three seats because most beta teams that pay have between four and eight people.\n\n## Decisions\n\n- Free tier for teams of three. See [[free-tier-three-seats]].\n\n## Related\n\n[[pricing-v2]] ${p('Chen Li')}\n`);
  add('price3', 'quorum', wk(45), 11, 'Pricing review', ['Chen Li'], `## Notes\n\n- Kickoff for [[pricing-v2]]. The v1 price list is in [[pricing-v1]].\n- Plan: eight customer interviews, a scan of three competitors, then a draft price.\n\n## Actions\n\n- [x] Chen: book the eight interviews\n- [x] Chen: write the interview guide, based on [[customer-interview-guide]]\n`);

  // investor updates and the advisor
  add('inv0', 'granola', wk(29), 16, 'Investor update', ['Owen Hart', 'Eli Moss'], `## Notes\n\n- October numbers: 14 beta teams, 3 teams said they will pay at launch, burn $68k per month, 14 months of runway.\n- Owen asked for a written definition of a weekly active team. Draft in [[metrics-definitions]].\n- Discussed a seed extension of $1.5M to reach 50 paying teams. Notes in [[seed-extension]].\n- Owen is open to leading the extension if launch numbers hold for one month.\n\n## Actions\n\n- [ ] Send Owen the metric definitions\n- [ ] Draft the [[data-room-checklist]]\n\n## Related\n\n${p('Owen Hart')} ${p('Eli Moss')} [[seed-extension]]\n`);
  add('inv1', 'granola', wk(57), 16, 'Investor update', ['Owen Hart', 'Eli Moss'], `## Notes\n\n- September numbers: beta opened with 6 teams. Burn $61k per month.\n- Hiring plan: one product designer before launch.\n- Owen asked how we will price. I said per seat, with a decision by November.\n\n## Actions\n\n- [x] Start [[pricing-v2]]\n- [x] Open the designer role, see [[hiring-a-designer]]\n\n## Related\n\n${p('Owen Hart')} [[seed-extension]]\n`);
  add('adv0', 'granola', wk(2), 14, 'Advisor check-in', ['Eli Moss'], `## Notes\n\n- Eli suggests a free tier for teams of three.\n- Talk to five beta teams before changing the price.\n- Eli offered to review the investor update before it goes to Owen.\n\n## Actions\n\n- [ ] Send Eli the draft of the [[november-investor-update]]\n\n## Related\n\n${p('Eli Moss')} [[pricing-v2]]\n`);
  add('adv1', 'granola', wk(23), 14, 'Advisor check-in', ['Eli Moss'], `## Notes\n\n- Eli recommends a customer advisory board of five teams that meets every six weeks.\n- He has run one before. The first session should cover the roadmap. Pricing can wait for a later session.\n\n## Actions\n\n- [x] Draft the [[cab-charter]]\n- [ ] Ask Mara and Noor to join\n\n## Related\n\n${p('Eli Moss')} [[customer-advisory-board]]\n`);

  // hiring
  add('hire0', 'quorum', wk(6), 15, 'Designer final round', ['Dana Wolfe'], `## Notes\n\n- Both candidates showed strong systems work.\n- Dana sends the offer letter after references.\n- Jo Ellison scored highest on the [[portfolio-exercise]]. The other candidate was stronger on research.\n\n## Actions\n\n- [ ] Dana: check two references for Jo\n- [ ] Draft the offer with the [[offer-checklist]]\n\n## Related\n\n${p('Dana Wolfe')} ${p('Jo Ellison')} [[hiring-a-designer]]\n`);
  add('hire1', 'quorum', wk(12), 15, 'Designer interview: Jo Ellison', ['Dana Wolfe', 'Jo Ellison'], `## Notes\n\n- Jo walked through a redesign of a scheduling app. Clear about the trade-offs she made.\n- She asked how designers and engineers review work here. Pointed her to the [[design-critique-format]].\n- Jo is available from the second week of January.\n\n## Related\n\n${p('Jo Ellison')} [[interview-loop]]\n`, 'Designer interview Jo Ellison');
  add('hire2', 'quorum', wk(13), 15, 'Designer interview: Kai Moreno', ['Dana Wolfe', 'Kai Moreno'], `## Notes\n\n- Kai has six years of research-heavy work. Fewer shipped interfaces than Jo.\n- Notes on the exercise are in [[Kai Moreno exercise notes]].\n\n## Related\n\n[[Kai Moreno]] [[interview-loop]]\n`, 'Designer interview Kai Moreno');

  // customers and planning
  add('tall0', 'granola', wk(10), 13, 'Tallgrass discovery call', ['Noor Haddad'], `## Notes\n\n- Tallgrass runs 30 dispatch calls a day. Notes live in a shared spreadsheet today.\n- Noor wants a summary per driver route, sent to the route owner after each call.\n- They need data to stay in the United States.\n\n## Actions\n\n- [ ] Send Noor the beta invite\n- [ ] Check where the sync service stores data with ${p('Ben Ortiz')}\n\n## Related\n\n[[tallgrass-logistics]] ${p('Noor Haddad')}\n`);
  add('harb0', 'quorum', wk(16), 13, 'Harbor and Pine onboarding', ['Gus Brandt', 'Fay Lund'], `## Notes\n\n- Gus set up a space for the studio's 9 people.\n- The calendar step failed twice because the studio uses a shared calendar account. Logged in [[onboarding-flow]].\n- Fay walked Gus through tagging meetings by client.\n\n## Actions\n\n- [ ] Fay: write a help article on shared calendar accounts\n\n## Related\n\n[[harbor-and-pine]] ${p('Gus Brandt')} ${p('Fay Lund')}\n`);
  add('cab0', 'quorum', wk(19), 11, 'CAB kickoff planning', ['Eli Moss', 'Chen Li'], `## Notes\n\n- Five seats on the board: Globex, Tallgrass, Harbor and Pine, Bramble Foods, and one open seat.\n- Session length 60 minutes, every six weeks, with a written agenda sent three days before.\n- First session draft in [[cab-first-session-agenda]].\n\n## Related\n\n[[customer-advisory-board]] ${p('Eli Moss')} ${p('Chen Li')}\n`);
  add('q1plan', 'quorum', wk(4), 9, 'Q1 planning', ['Ada Park', 'Ben Ortiz', 'Chen Li', 'Dana Wolfe'], `## Notes\n\n- Three goals for Q1 drafted in [[q1-okr-draft]]: 50 paying teams, weekly active teams above 70 percent, and a second backend engineer hired.\n- Dana raised that two hires in one quarter is the most she can run alongside the designer start.\n- Chen wants a sales hire. We agreed to decide after the first month of launch numbers.\n\n## Actions\n\n- [ ] Dana: hiring plan for the backend role in the [[q1-headcount-plan]]\n- [ ] Chen: list what a first sales hire would own\n- [ ] Ada: estimate the single sign-on work for Globex\n\n## Related\n\n[[q1-planning]] [[atlas-launch]]\n`);
  add('globexfb', 'granola', wk(9), 14, 'Globex beta feedback', ['Mara Quinn'], `## Notes\n\n- Globex wants Slack summaries.\n- Search feels slow on large notes.\n\n## Related\n\n[[globex]]\n`);
  return S;
}

// what each series covers every time, and a line on what each meeting was about
const AGENDA = {
  ada: ['What is blocking Ada this week', 'Launch status in her words', 'Anything from me'],
  globex: ['Usage since last week', 'Open requests from Globex', 'What ships before launch'],
  sync: ['Launch checklist', 'Risks', 'Decisions needed this week'],
  price: ['New data since the last review', 'The open pricing question', 'Next steps'],
  inv: ['Numbers for the month', 'Highlights and one lowlight', 'Asks'],
  adv: ['What changed since last month', 'One question for Eli'],
};
const SUMMARY = {
  ada0: 'Most of the time went to launch week staffing. Ada is confident about the product and less confident about support coverage.',
  ada1: 'A short 1:1. The sync migration is ahead of plan and search speed on long notes is now the main open item.',
  ada2: 'A career conversation. Ada wants to stay hands-on and asked to join the designer final rounds.',
  ada3: 'Reviewed beta growth and the onboarding numbers Chen pulled on Monday.',
  ada4: 'Ada made the case for Postgres on the server. We left the written decision as it is until the beta ends.',
  ada5: 'Walked through the PRD section by section. Ada took the risk register as her next document.',
  ada6: 'Set expectations for the Atlas lead role.',
  globex0: 'Good usage numbers. Single sign-on is now the item that decides when the finance team joins.',
  globex1: 'Mara raised search speed again and asked about pricing for 60 seats.',
  globex2: 'Globex added a second team. Two new feature requests.',
  globex3: 'Kickoff of the weekly check-ins with Globex. Agreed goals on both sides.',
  globexfb: 'Short call with Mara on the first two weeks of the beta.',
  sync0: 'The team agreed to move the launch by one week to finish the search fix.',
  sync1: 'Comms and release notes. Most product items are done.',
  sync2: 'Risk review. The editor cap came out of the discussion on sync conflicts.',
  sync3: 'Chen presented the beta synthesis and the team pulled the Slack summary into v1.',
  price0: 'Short review. No new data changed the $12 price.',
  price1: 'Chen presented the competitor scan and the interview results.',
  price2: 'A real disagreement between Chen and me on the free tier size. We picked three seats.',
  price3: 'Kickoff of the pricing work with a plan for interviews and a scan.',
  inv0: 'Owen was positive about the beta numbers and asked for clearer metric definitions.',
  inv1: 'The first monthly update after the beta opened.',
  adv0: 'Eli reviewed the pricing plan and offered help with the investor update.',
  adv1: 'Eli explained how he ran an advisory board at his last company.',
  hire0: 'Final round with both designer candidates. Jo is ahead.',
  hire1: "Jo Ellison's exercise review.",
  hire2: "Kai Moreno's exercise review.",
  tall0: 'First call with Tallgrass. A good fit for the dispatch use case if data location works out.',
  harb0: 'Onboarding session with Harbor and Pine. Found a bug with shared calendar accounts.',
  cab0: 'Planned the customer advisory board with Eli and Chen.',
  q1plan: 'Drafted the Q1 goals with the leads. Hiring capacity limits what we can do.',
};

export function buildMeetings(now, folder) {
  const d = dates(now);
  return meetingSpecs(d).map((m) => {
    const agenda = AGENDA[m.key.replace(/\d+$/, '')];
    const head = `## Summary\n\n${SUMMARY[m.key] ?? ''}\n\n${agenda ? `## Agenda\n\n${agenda.map((a) => `- ${a}`).join('\n')}\n\n` : ''}`;
    return { ...m, body: head + m.body, date: d.day(m.back), rel: `${folder}/${m.app}/${d.day(m.back)} ${m.file}.md`, link: `[[${d.day(m.back)} ${m.file}]]`, at: d.at(m.back, m.hour) };
  });
}

// a meeting note the way Quorum writes one
export const quorumMeeting = (m) => [
  '---', `quorum_id: demo-${m.date}-${slug(m.file)}`, `title: "${m.title}"`, `date: ${m.at}`, 'duration_minutes: 30', 'participants:',
  '  - You (recorder)', ...m.people.map((x) => `  - ${x}`), `participant_count: ${m.people.length + 1}`, 'source: quorum', 'platform: Zoom', '---', '',
  `# ${m.title}`, '', m.body.trim(), '',
].join('\n');
// a meeting note the way the Granola import writes one
export const granolaMeeting = (m) => [
  '---', `granola_id: demo-g${m.date}-${slug(m.file)}`, `source_id: demo-g${m.date}-${slug(m.file)}`, `title: "${m.title}"`, `date: ${m.at}`, 'participants:',
  '  - You (creator)', ...m.people.map((x) => `  - ${x}`), `participant_count: ${m.people.length + 1}`, 'source: granola', '---', '',
  `# ${m.title}`, '', m.body.trim(), '',
].join('\n');

const fm = (o) => ['---', ...Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? [`${k}:`, ...v.map((x) => `  - ${x}`)] : [`${k}: ${v}`])), '---', ''].join('\n');
const related = (...links) => `\n## Related\n\n${links.join(' ')}\n`;

// a longer paragraph for knowledge notes, kept apart from the short rules above it
const KNOW_MORE = {
  'how-we-run-1-1s': 'I started writing 1:1 notes as meeting notes in Quorum in September. It made the next 1:1 easier because the open actions from last time were in front of both of us. The report owns the agenda so the meeting covers what they need. When there is nothing to discuss we end early, and that is fine.',
  'metrics-definitions': 'These definitions are the ones in the investor update and the weekly metrics note. A change to a definition gets a dated line at the bottom of this note, and the old numbers are not recomputed. Owen asked for the weekly active team definition in writing so his partners read the same number we do.',
  'customer-interview-guide': 'The order matters. Asking about the last real meeting gives facts; asking what they would want gives guesses. Showing the product too early turns the interview into a demo. Chen and I both use this guide, and we compare notes after every fifth interview.',
  'sync-conflict-patterns': 'These rules come from the sync service as Ben built it. Keeping both edits and marking the second one means nobody loses text, at the cost of a small clean-up for the person who sees the conflict. The conflict counter in the sync service reports how often each rule fires.',
  'postgres-vs-sqlite': 'We wrote this comparison before the beta. The September decision chose SQLite on each device. Since then, the team has mostly moved to Postgres on the server for the shared graph, and the Atlas project note says so. The decision note has not been updated yet.',
  'search-ranking-notes': 'We tried chunk sizes of 200, 400 and 800 words on the internal vault. 200 words split too many paragraphs in half. 800 words brought back the old problem of long notes scoring too high. 400 words was the best of the three on our test questions.',
  'writing-investor-updates': 'Owen and Eli both read the numbers first. Keeping the same numbers every month lets them see the trend without asking. The lowlight is there so the update reads as honest. The ask should be something a reader can act on in one email, such as an introduction.',
  'design-critique-format': 'Writing comments before talking keeps the loudest person from setting the direction. The designer deciding what to change keeps ownership clear. We used this format for the website refresh, and Jo asked about it in her interview.',
  'support-macros': 'Macros save time on the questions that come in every day. Each macro links to a help center article so the answer stays in one place. Fay reviews the list every Friday and removes any macro nobody used that week.',
  'churn-signals': 'We saw the first signal with two beta teams in October. Both stopped saving notes after the person who set up the space went on leave. Fay now emails a team when no notes are saved for 10 days, and asks if anything is wrong.',
  'onboarding-email-sequence': 'The day five email about the calendar moved earlier after the onboarding changes. Teams that connect a calendar in week one stay at twice the rate of the others, so the sequence pushes that step before the first weekly summary arrives.',
  'pricing-research-method': 'This is the method we used for Pricing v2. Eight interviews were enough to hear the same answers several times. The scan of three competitors set the range, and the interviews picked the point inside it. Testing on the next ten signups is still to come after launch.',
  'embedding-models-comparison': 'The test set was 60 questions from the internal vault with known answers. Local search runs on the device, so notes never leave it for search. The hosted model may come back as an option for teams that ask for it.',
  'cohort-retention-analysis': 'The beta cohorts are small, so these numbers move a lot with one team. The calendar result is the one that held across every cohort, which is why the onboarding work went first.',
  'src-small-team-rituals': 'We already do written weekly plans and demo days. The one shared document for decisions is what the decisions folder is for, and it only works when every decision gets a note on the day it is made.',
  'src-usage-based-pricing': 'This article is the reason viewers do not count as seats in Pricing v2. In the beta, about a third of members only read notes, and charging for them would have made the price per active person much higher than $12.',
  'src-founder-sales': 'This talk is why I run every sales call myself until we have 50 customers. The note after each call goes into the customer note the same day.',
  'src-meeting-notes-study': 'The survey numbers match what we heard in the beta interviews. Most teams keep notes in personal documents that nobody else opens. It is the main argument in the Atlas PRD for shared spaces.',
};

// why each decision went the way it did, as discussed in the meeting it came from
const DISCUSS = {
  'pricing-12-per-seat': 'Chen modeled $10, $12 and $15 per seat. At $10 we need 40 percent more teams to reach the same revenue by the end of Q1. At $15 two of the eight interview teams said they would wait. $12 sits in the middle of the competitor range, and five of eight teams accepted it if the Slack summary is included.',
  'free-tier-three-seats': 'Chen argued for five seats to win small agencies early. I argued for three because most teams that pay have four to eight people, so five free seats would cover many of them. We agreed to check the share of free teams two months after launch and change the limit if it is above 60 percent.',
  'launch-date-moved': 'Ada said the chunking fix for search needs three more days and a week of testing on beta spaces. Launching with a known slow search would hit Globex hardest, and Globex is the launch reference. Chen confirmed the emails can move by one week without changing the plan.',
  'slack-summary-in-v1': 'Eleven of fourteen beta teams asked for it. Ada estimated five days of work behind a setting. Shipping it off by default keeps the risk low and lets space admins choose the channel.',
  'editor-cap-25': 'Ben showed the conflict counts from internal spaces. Conflicts stayed under 5 per 1,000 edits below 20 editors and rose quickly above 30. A cap of 25 gives some room. Globex can use two spaces, one per team.',
  'pause-mobile-capture': 'Ada needed every engineer on launch work. The research showed demand from six beta teams, which is enough to come back to it. Recording consent needs its own design work before any build.',
  'seed-extension-size': 'Eli suggested raising only what gets us to 50 paying teams with six months of margin. $1M would leave us raising again in the summer. $2.5M would mean new terms and a longer process.',
};

// what each person note says beyond the role: a background paragraph, then the threads still open with them
const BACKGROUND = {
  'Ada Park': ['Joined as the second engineer in 2025. Built the first version of the sync service, then handed it to Ben. Took the Atlas lead role in September. Reads every support ticket that mentions sync.', 'On-call rota for launch week', 'Backend role in the Q1 plan', 'Single sign-on estimate for Globex'],
  'Ben Ortiz': ['Joined in early 2026 from a payments company, where he ran the ledger service. Careful with migrations and writes a plan before every one.', 'Single sign-on timeline for Mara', 'Search timings on the Globex sample vault', 'Data location answer for Tallgrass'],
  'Chen Li': ['Ran growth at a project management startup before joining. Owns the waitlist, the website and all customer emails. Prefers numbers in a table over a chart.', 'Pricing page copy', 'Company plan question from Bramble Foods', 'Sales hire outline for Q1'],
  'Dana Wolfe': ['Part-time head of people, three days a week. Has run hiring for two other small companies. Keeps every interview note in one place and sends a summary the same day.', 'References for Jo Ellison', 'Backend role description'],
  'Eli Moss': ['Was head of product at a notes company for six years. Advises three startups. Has equity in Acme Notes from the seed round. Answers email within a day.', 'Review the November investor update', 'Introduce two operations leads at logistics companies'],
  'Fay Lund': ['Ran support for a calendar app before joining. Writes most of the help center. Tracks every ticket by topic in a weekly sheet.', 'Launch support macros', 'Help article on shared calendar accounts'],
  'Owen Hart': ['Led the seed round in 2025. Invests in tools for small teams. Asks for the same five numbers every month and notices when one is missing.', 'Weekly active team definition', 'What launch numbers he needs to lead the extension'],
  'Mara Quinn': ['Runs operations for the Globex customer teams. Brought Atlas in to replace a shared notes document. Reports to the Globex chief operating officer, who signs the contract.', 'Single sign-on date', 'Launch quote', 'Two shared spaces because of the editor cap'],
  'Noor Haddad': ['Runs the dispatch team at Tallgrass Logistics, about 30 calls a day. Found Atlas through the waitlist page.', 'Beta invite', 'Data location in the United States'],
  'Gus Brandt': ['Manages a design studio of nine people. Set up Atlas himself and tagged meetings by client in the first week.', 'Help article on shared calendar accounts', 'Ask if the studio will join the advisory board'],
  'Jo Ellison': ['Six years of product design, the last three on a scheduling app. Strong on systems and clear in writing. Lives in the same time zone as the team.', 'Reference checks', 'Offer and start date'],
};

// every note other than the starter files and the meetings, by path. f maps an area key to its folder
export function buildNotes(now, f, meetings) {
  const { day, wk } = dates(now);
  const M = Object.fromEntries(meetings.map((m) => [m.key, m]));
  const files = {};
  const put = (rel, text) => { files[rel] = text.endsWith('\n') ? text : `${text}\n`; };
  const P = f('projects'), K = f('knowledge'), C = f('customers'), CO = f('company'), I = f('inbox');

  // projects: hub notes
  put(`${P}/atlas-launch.md`, `${fm({ type: 'project', status: 'active', owner: 'Ada Park', created: day(70), updated: day(1), tags: '[atlas, launch]' })}# Atlas launch\n\n## Goal\n\nShip Atlas, the shared meeting memory, to the first ten paying teams.\n\n## Status\n\n- Beta runs with 14 teams.\n- Launch is planned for the first week of next month.\n- The database is Postgres. See [[2026-atlas-database]].\n- Open: the onboarding checklist from [[Atlas Roadmap]].\n- Search on long notes is the main open bug. See [[search-latency]].\n- Weekly sync on ${new Date(now).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}s. Last one: ${M.sync0.link}.\n\n## Documents\n\n- [[atlas-prd]] the product requirements\n- [[launch-checklist]] what has to be true on launch day\n- [[risk-register]] the risks we track each week\n- [[beta-cohort]] and [[beta-feedback-synthesis]]\n- [[launch-comms-plan]] and [[release-notes-draft]]\n- [[sync-service-migration]], [[onboarding-flow]], [[slack-summary-spec]]\n\n## Decisions\n\n- [[2026-atlas-database]]\n- [[launch-date-moved]]\n- [[slack-summary-in-v1]]\n- [[editor-cap-25]]\n\n## Open\n\n- [ ] Confirm the launch date with Globex\n- [ ] Final pass on the release notes\n\n## Related\n\n[[ada-park]] [[ben-ortiz]] [[pricing-v2]] [[acme-notes]] [[globex]]\n`);
  put(`${P}/pricing-v2.md`, `${fm({ type: 'project', status: 'active', owner: 'Chen Li', created: day(wk(45)), updated: day(wk(3)) })}# Pricing v2\n\n## Goal\n\nOne plan per seat, with a free tier for teams of three.\n\n## Status\n\n- Draft price is $12 per seat per month.\n- Chen is checking how three other note apps price their team plans.\n- Interviews done: 8 of 8. Summary in [[pricing-interviews]].\n- Pricing page copy is in draft: [[pricing-page-copy]].\n\n## Documents\n\n- [[competitor-pricing-scan]]\n- [[free-tier-limits]]\n- [[seat-billing-spec]]\n- [[discount-policy]]\n\n## Decisions\n\n- [[pricing-12-per-seat]]\n- [[free-tier-three-seats]]\n\n## Meetings\n\n- ${M.price0.link}\n- ${M.price1.link}\n- ${M.price2.link}\n\n## Related\n\n[[chen-li]] [[atlas-launch]] [[acme-notes]]\n`);
  put(`${P}/hiring-a-designer.md`, `${fm({ type: 'project', status: 'active', owner: 'Dana Wolfe', created: day(wk(57)) })}# Hiring a designer\n\n## Goal\n\nHire a product designer before the launch.\n\n## Status\n\n- Dana runs the loop. Two candidates are in the final round.\n- The portfolio review rubric lives in [[Design Rubric]].\n- Jo Ellison leads after the final round on ${M.hire0.date}. References are in progress.\n\n## Documents\n\n- [[designer-role-description]]\n- [[interview-loop]]\n- [[portfolio-exercise]]\n- [[offer-checklist]]\n\n## Open\n\n- [ ] Decide on the offer by the end of the week\n- [ ] Plan the first two weeks for the new designer\n\n## Related\n\n[[dana-wolfe]] [[jo-ellison]] [[acme-notes]]\n`);
  put(`${P}/seed-extension.md`, `${fm({ type: 'project', status: 'active', owner: 'You', created: day(wk(29)), summary: '"Raise $1.5M on the seed terms to reach 50 paying teams"' })}# Seed extension\n\n## Goal\n\nRaise $1.5M on the same terms as the seed round, enough to reach 50 paying teams and 20 months of runway.\n\n## Status\n\n- Owen Hart at Larkspur Ventures is open to leading if launch numbers hold for one month.\n- Six other investors are listed in [[investor-list]].\n- Data room is about half done. See [[data-room-checklist]].\n- The November update is drafted: [[november-investor-update]].\n\n## Numbers to show\n\n- Paying teams in the first month after launch.\n- Weekly active teams, as defined in [[metrics-definitions]].\n- Burn per month and runway.\n\n## Open\n\n- [ ] Send the November update after Eli reviews it\n- [ ] Ask Owen which numbers his partners care about most\n\n## Related\n\n[[owen-hart]] [[eli-moss]] [[acme-notes]] [[seed-extension-size]]\n`);
  put(`${P}/customer-advisory-board.md`, `${fm({ type: 'project', status: 'planning', owner: 'Chen Li' })}# Customer advisory board\n\n## Goal\n\nFive customer teams who meet with us every six weeks and see the roadmap before anyone else.\n\n## Status\n\n- Charter written: [[cab-charter]].\n- Four of five seats have a team in mind: Globex, Tallgrass, Harbor and Pine, Bramble Foods.\n- First session planned for two weeks after launch. Draft agenda: [[cab-first-session-agenda]].\n\n## Open\n\n- [ ] Ask Mara Quinn and Noor Haddad to join\n- [ ] Pick a date for the first session\n\n## Related\n\n[[eli-moss]] [[chen-li]] [[globex]] [[tallgrass-logistics]]\n`);
  put(`${P}/mobile-capture.md`, `${fm({ type: 'project', status: 'paused', owner: 'Ada Park' })}# Mobile capture\n\n## Goal\n\nRecord in-person meetings from a phone and file the note into Atlas.\n\n## Status\n\n- Paused until after launch. See [[pause-mobile-capture]].\n- Research from October is in [[mobile-capture-research]].\n\n## Related\n\n[[atlas-launch]] [[ada-park]]\n`);
  put(`${P}/q1-planning.md`, `${fm({ type: 'project', status: 'active', owner: 'You', created: day(wk(4)) })}# Q1 planning\n\n## Goal\n\nA written plan for the first quarter after launch: goals, hires, and what we will not do.\n\n## Status\n\n- Draft goals in [[q1-okr-draft]].\n- Headcount plan in [[q1-headcount-plan]].\n- Planning meeting: ${M.q1plan.link}.\n\n## Open\n\n- [ ] Share the draft with Eli before the investor update\n- [ ] Decide on a sales hire after the first launch month\n\n## Related\n\n[[atlas-launch]] [[dana-wolfe]] [[acme-notes]]\n`);
  put(`${P}/website-refresh.md`, `${fm({ type: 'project', status: 'done', owner: 'Chen Li' })}# Website refresh\n\nNew home page and a pricing page placeholder, shipped in October. The pricing page goes live with [[pricing-page-copy]] at launch.\n\n## Related\n\n[[chen-li]] [[pricing-v2]]\n`);

  // projects: Atlas documents
  const A = `${P}/atlas`;
  put(`${A}/atlas-prd.md`, `${fm({ type: 'prd', project: 'Atlas launch', status: 'approved', owner: 'Ada Park', updated: day(wk(15)) })}# Atlas PRD\n\n## Problem\n\nSmall teams lose what was said in meetings. Notes sit in personal documents, and nobody can find the decision from three weeks ago.\n\n## Users\n\nTeams of 4 to 40 people who meet with customers every day: agencies, operations teams, customer success.\n\n## What v1 does\n\n1. Records or imports each meeting note into a shared space.\n2. Links the people, projects and customers a note names.\n3. Answers questions across every note in the space, with the source notes listed.\n4. Sends a weekly summary email per space.\n5. Posts a short summary to Slack after each meeting. Added after the beta feedback.\n\n## Success metric\n\nWeekly active teams: a team where at least half the members open Atlas in a week. Definition in [[metrics-definitions]].\n\n## Limits at launch\n\n- 25 editors per shared space.\n- English only.\n\n## Out of scope\n\n- Mobile recording. See [[mobile-capture]].\n- PDF export, unless time allows.\n\n- [ ] Add the single sign-on requirement from Globex\n${related('[[atlas-launch]]', '[[ada-park]]', '[[slack-summary-spec]]', '[[risk-register]]')}`);
  put(`${A}/launch-checklist.md`, `${fm({ type: 'guide', project: 'Atlas launch', owner: 'Ada Park', updated: day(1) })}# Launch checklist\n\n## Product\n\n- [x] Sync service on the new queue\n- [x] Onboarding with a skippable calendar step\n- [ ] Search under 800 ms at p95 on long notes\n- [ ] Slack summary behind a setting\n- [ ] PDF export (stretch)\n\n## Support\n\n- [x] Help center with 20 articles\n- [ ] Launch support macros\n- [ ] On-call rota for launch week\n\n## Comms\n\n- [ ] Release notes final\n- [ ] Three launch emails scheduled\n- [ ] Pricing page live\n\n## Business\n\n- [ ] Billing tested with three real cards\n- [ ] Globex quote approved\n${related('[[atlas-launch]]', '[[launch-comms-plan]]', '[[support-playbook]]', '[[pricing-page-copy]]')}`);
  put(`${A}/risk-register.md`, `${fm({ type: 'reference', project: 'Atlas launch', owner: 'Ada Park', updated: day(wk(15)) })}# Risk register\n\n| Risk | Likelihood | Impact | Owner | Plan |\n|---|---|---|---|---|\n| Sync conflicts in large shared spaces | Medium | High | Ben | Editor cap of 25, conflict counter |\n| Support load in launch week | High | Medium | Fay | Macros, on-call rota |\n| Search slow on long notes | High | Medium | Ada | Chunk notes before indexing |\n| Globex delays rollout over single sign-on | Medium | High | You | Share the timeline early |\n| Designer starts after launch | Medium | Low | Dana | Contract help for the launch pages |\n\nReviewed every week in the launch sync. Last review: ${M.sync2.link}.\n\n- [ ] Add a row for billing failures\n${related('[[atlas-launch]]', '[[sync-service-migration]]', '[[search-latency]]', '[[editor-cap-25]]')}`);
  put(`${A}/beta-cohort.md`, `${fm({ type: 'reference', project: 'Atlas launch', updated: day(wk(28)) })}# Beta cohort\n\n14 teams as of ${day(wk(28))}.\n\n| Team | Seats | Joined | Notes |\n|---|---|---|---|\n| Globex | 60 | week 1 | Two teams live, wants single sign-on |\n| Tallgrass Logistics | 8 | week 7 | Dispatch calls |\n| Harbor and Pine | 9 | week 5 | Shared calendar account |\n| Bramble Foods | 12 | week 3 | Weekly summary is the main use |\n| Ten smaller teams | 3 to 6 each | weeks 2 to 6 | Mostly agencies |\n\nThree teams said they will pay at launch: Globex, Bramble Foods and Harbor and Pine.\n${related('[[atlas-launch]]', '[[globex]]', '[[bramble-foods]]', '[[harbor-and-pine]]')}`);
  put(`${A}/beta-feedback-synthesis.md`, `${fm({ type: 'research', project: 'Atlas launch', owner: 'Chen Li', date: day(wk(22)) })}# Beta feedback synthesis\n\nFrom 31 interviews and 212 support messages over six weeks.\n\n## Most requested\n\n1. Faster search on long notes (19 teams)\n2. A meeting summary in Slack (11 teams)\n3. Export a note to PDF (7 teams)\n\n## What people value\n\n- The weekly summary email. Managers read it even when they do not open the app.\n- Finding the decision from a past meeting by asking a question.\n\n## Where people stop\n\n- The calendar connection step in onboarding.\n- Inviting the rest of the team. Most teams invite only two or three people in week one.\n\n## Retention\n\nTeams that connect a calendar in week one keep using Atlas at twice the rate of teams that do not.\n\nPresented in ${M.sync3.link}.\n${related('[[atlas-launch]]', '[[chen-li]]', '[[onboarding-flow]]', '[[slack-summary-spec]]')}`);
  put(`${A}/launch-comms-plan.md`, `${fm({ type: 'guide', project: 'Atlas launch', owner: 'Chen Li' })}# Launch comms plan\n\n## Emails\n\n1. Beta teams, launch day minus two: thank you, what changes, the price they will pay after three free months.\n2. Waitlist of 1,400 people, launch day: what Atlas does, with one short video.\n3. Newsletter, launch day plus two: the story of the beta with the Globex quote.\n\n## Other\n\n- Post in two founder communities.\n- Release notes on the website.\n\n- [ ] Chen: record the 90 second video\n- [ ] Ask Mara for the quote\n${related('[[atlas-launch]]', '[[release-notes-draft]]', '[[chen-li]]')}`);
  put(`${A}/release-notes-draft.md`, `# Release notes draft\n\nAtlas 1.0\n\n## New\n\n- Shared spaces for your team's meeting notes.\n- Ask a question across every note and see the notes the answer came from.\n- A weekly summary email for each space.\n- A short summary in Slack after each meeting.\n\n## Faster\n\n- Search on long notes. (Pending the fix in [[search-latency]].)\n\n## Known issues\n\n- Shared spaces are limited to 25 editors.\n- Calendar accounts shared by several people need a manual step.\n\n- [ ] Ada: confirm the known issues list\n`);
  put(`${A}/sync-service-migration.md`, `${fm({ type: 'project', project: 'Atlas launch', owner: 'Ben Ortiz', status: 'active', updated: day(wk(14)) })}# Sync service migration\n\nMove the sync service from the old job runner to the new queue, and the shared graph to Postgres.\n\n## Steps\n\n1. Dual-write to both stores. Done.\n2. Read from the new store for internal spaces. Done.\n3. Read from the new store for beta spaces. In progress.\n4. Remove the old store.\n\n## Numbers\n\n- Median sync time went from 2.4 s to 0.6 s on internal spaces.\n- 3 conflicts per 1,000 edits on spaces under 20 editors.\n\n- [ ] Ben: move the beta spaces\n- [ ] Ben: delete the old store a week after launch\n${related('[[atlas-launch]]', '[[ben-ortiz]]', '[[2026-atlas-database]]', '[[sync-conflict-patterns]]')}`);
  put(`${A}/onboarding-flow.md`, `${fm({ type: 'research', project: 'Atlas launch', owner: 'Ada Park' })}# Onboarding flow\n\n## Steps\n\n1. Create a space\n2. Invite teammates\n3. Connect a calendar\n4. Record or import the first meeting\n\n## Drop-off\n\n- 38 percent of new users stop at step 3.\n- Shared calendar accounts fail at step 3 (seen with Harbor and Pine).\n\n## Changes\n\n- Step 3 can be skipped. Atlas asks again after the first meeting note.\n- A help article for shared calendar accounts.\n\n- [ ] Measure step 3 again two weeks after the change\n${related('[[atlas-launch]]', '[[beta-feedback-synthesis]]', '[[harbor-and-pine]]')}`);
  put(`${A}/slack-summary-spec.md`, `${fm({ type: 'prd', project: 'Atlas launch', owner: 'Ada Park', status: 'draft' })}# Slack summary spec\n\n## What\n\nWhen a meeting note is saved, post a three-line summary to the Slack channel linked to the meeting's space.\n\n## Format\n\n- Line 1: the meeting title and who attended.\n- Line 2: decisions, one sentence.\n- Line 3: actions with owners.\n- A link to the full note in Atlas.\n\n## Settings\n\n- Off by default. A space admin turns it on and picks the channel.\n- A meeting marked private never posts.\n\n## Open questions\n\n- Should the summary wait for the note owner to approve it?\n\n- [ ] Ada: size the work\n- [ ] Show the mockup to Mara\n${related('[[atlas-launch]]', '[[slack-summary-in-v1]]', '[[globex]]', '[[idea-slack-summary]]')}`);
  put(`${A}/search-latency.md`, `${fm({ type: 'research', project: 'Atlas launch', owner: 'Ada Park', updated: day(wk(14)) })}# Search latency\n\n## Measured\n\n- p50 0.4 s, p95 1.8 s on notes over 50 pages.\n- Notes under 10 pages: p95 0.3 s.\n\n## Cause\n\nLong notes are indexed as one document, so every match scores the whole note.\n\n## Fix\n\nSplit notes into chunks of about 400 words before indexing, then group results by note.\n\n## Results\n\n- Internal vault: p95 went from 1.6 s to 0.5 s.\n- Globex sample: not measured yet.\n\n- [ ] Ben: run on the Globex sample vault\n${related('[[atlas-launch]]', '[[ada-park]]', '[[search-ranking-notes]]')}`);
  put(`${A}/support-playbook.md`, `${fm({ type: 'guide', project: 'Atlas launch', owner: 'Fay Lund' })}# Support playbook\n\n## Hours\n\nWeekdays 8:00 to 18:00 Pacific. Launch week adds weekend coverage from 10:00 to 14:00.\n\n## Triage\n\n- Sync or data loss: page Ada.\n- Billing: tag Chen.\n- Everything else: Fay answers within four hours.\n\n## Macros\n\nDraft list in [[support-macros]].\n\n- [ ] Fay: finish the macros\n${related('[[fay-lund]]', '[[atlas-launch]]', '[[launch-checklist]]')}`);
  put(`${A}/atlas-architecture.md`, `${fm({ type: 'reference', project: 'Atlas launch' })}# Atlas architecture\n\n- Desktop app writes notes locally and sends changes to the sync service.\n- Sync service: a queue and a worker pool. Owns conflict handling.\n- Shared graph: people, projects and customers each note names, stored on the server.\n- Search: chunked index per space.\n- Summaries: a job after each saved note, posted to email and Slack.\n${related('[[sync-service-migration]]', '[[search-latency]]', '[[2026-atlas-database]]')}`);

  // projects: pricing documents
  const PR = `${P}/pricing`;
  put(`${PR}/competitor-pricing-scan.md`, `${fm({ type: 'research', project: 'Pricing v2', owner: 'Chen Li', date: day(wk(17)) })}# Competitor pricing scan\n\nThree note apps with team plans, checked on their public pricing pages.\n\n| App | Team price per seat | Free tier |\n|---|---|---|\n| App A | $8 | Yes, 30 days of history |\n| App B | $12 | Yes, 3 meetings per week |\n| App C | $15 | No, 14-day trial |\n\n## Notes\n\n- All three discount annual plans by 15 to 20 percent.\n- None charges for viewers who never record.\n${related('[[pricing-v2]]', '[[chen-li]]', '[[pricing-12-per-seat]]')}`);
  put(`${PR}/free-tier-limits.md`, `${fm({ type: 'research', project: 'Pricing v2', owner: 'Chen Li' })}# Free tier limits\n\n## Options\n\n1. Three seats, full history.\n2. Five seats, 30 days of history.\n3. Unlimited seats, 5 meetings a week.\n\n## Beta data\n\n- 9 of 14 beta teams have between four and eight people.\n- Teams of three or fewer: 4 of 14.\n\n## Recommendation\n\nOption 1. Teams that grow past three people are the ones that pay.\n${related('[[pricing-v2]]', '[[free-tier-three-seats]]')}`);
  put(`${PR}/pricing-page-copy.md`, `# Pricing page copy\n\n## Free\n\nFor teams of up to three. Every feature, full history.\n\n## Team, $12 per seat per month\n\nFor teams of four or more. Billed monthly, or $120 per seat per year.\n\n## Questions\n\n- Do viewers count as seats? No. Only people who record or edit notes.\n- Can we try Team first? Yes, 14 days.\n\n- [ ] Chen: legal review of the annual terms\n- [ ] Chen: add the FAQ about data location for Tallgrass\n`);
  put(`${PR}/seat-billing-spec.md`, `${fm({ type: 'prd', project: 'Pricing v2', owner: 'Ben Ortiz', status: 'draft' })}# Seat billing spec\n\n- A seat is a member who recorded or edited a note in the billing month.\n- Billing runs on the first of the month for the month before.\n- A team that drops to three seats moves to Free at the next billing date.\n\n## Edge cases\n\n- A member removed mid-month is billed for that month if they edited anything.\n- Annual plans true up once a quarter.\n\n- [ ] Ben: test with three real cards before launch\n${related('[[pricing-v2]]', '[[ben-ortiz]]')}`);
  put(`${PR}/discount-policy.md`, `${fm({ type: 'reference', project: 'Pricing v2' })}# Discount policy\n\n- Annual plans: two months free.\n- Beta teams: first three months free, then the list price.\n- Nonprofits: 50 percent, on request.\n- Any other discount over 20 percent needs my approval.\n${related('[[pricing-v2]]', '[[pricing-12-per-seat]]')}`);
  put(`${PR}/pricing-interviews.md`, `${fm({ type: 'research', project: 'Pricing v2', owner: 'Chen Li', participant_count: 8 })}# Pricing interviews\n\nEight beta teams, 30 minutes each.\n\n## Findings\n\n- Five of eight said $12 per seat is fine if the Slack summary is included.\n- Two said they compare the price to the cost of the meeting time saved.\n- One team (Bramble Foods) asked for a single price for the whole company.\n- Nobody asked for a cheaper plan with fewer features.\n\n## Quotes\n\n- "We pay for the summary email. The app is a bonus." (operations manager, agency)\n\n- [ ] Chen: follow up with Bramble Foods on a company plan\n${related('[[pricing-v2]]', '[[bramble-foods]]', '[[customer-interview-guide]]')}`);

  // projects: hiring documents
  const H = `${P}/hiring`;
  put(`${H}/designer-role-description.md`, `${fm({ type: 'reference', project: 'Hiring a designer' })}# Product designer role\n\n## What you will do\n\n- Own the design of Atlas from onboarding to the weekly summary.\n- Run customer interviews with Chen.\n- Work with Ada and Ben on every release.\n\n## What we look for\n\n- Shipped product interfaces in the last two years.\n- Clear written reasoning about trade-offs.\n\nSalary range $140k to $165k plus equity.\n${related('[[hiring-a-designer]]', '[[dana-wolfe]]')}`);
  put(`${H}/interview-loop.md`, `${fm({ type: 'guide', project: 'Hiring a designer', owner: 'Dana Wolfe' })}# Interview loop\n\n1. Screen with Dana, 30 minutes.\n2. Portfolio review with me, 60 minutes.\n3. Take-home exercise, paid, four hours. See [[portfolio-exercise]].\n4. Final round: exercise review with Ada and me, then values with Dana.\n\nScores use the rubric in [[Design Rubric]].\n\n- [ ] Dana: move the rubric into this note\n${related('[[hiring-a-designer]]', '[[hiring-loop-design]]')}`);
  put(`${H}/portfolio-exercise.md`, `# Portfolio exercise\n\nRedesign the Atlas onboarding step that connects a calendar. Deliver one flow, the reasoning, and what you would measure.\n\nPaid at $400. Four hours maximum.\n\n- [ ] Update the brief now that the step can be skipped\n`);
  put(`${H}/offer-checklist.md`, `${fm({ type: 'guide', project: 'Hiring a designer' })}# Offer checklist\n\n- [ ] Two references checked\n- [ ] Salary and equity approved\n- [ ] Start date agreed\n- [ ] Laptop ordered\n- [ ] First two weeks planned\n${related('[[hiring-a-designer]]', '[[dana-wolfe]]')}`);

  // projects: fundraising, advisory board, planning, mobile
  const FR = `${P}/fundraising`;
  put(`${FR}/investor-list.md`, `${fm({ type: 'reference', project: 'Seed extension', confidential: 'finance' })}# Investor list\n\n| Investor | Stage | Next step |\n|---|---|---|\n| Larkspur Ventures (Owen Hart) | Open to lead | Launch numbers |\n| Two angels from the seed | Will follow | None |\n| Four new funds | First call booked | Send the update |\n\n- [ ] Book the four first calls for the week after launch\n${related('[[seed-extension]]', '[[owen-hart]]')}`);
  put(`${FR}/november-investor-update.md`, `${fm({ type: 'note', project: 'Seed extension', status: 'draft' })}# November investor update (draft)\n\n## Numbers\n\n- Beta teams: 14\n- Teams committed to pay at launch: 3\n- Burn: $71k per month. Runway: 13 months.\n\n## Highlights\n\n- Launch moved to the first week of next month to fix search on long notes.\n- Pricing set at $12 per seat with a free tier for teams of three.\n- Designer offer about to go out.\n\n## Asks\n\n- Introductions to operations leads at logistics companies.\n\n- [ ] Eli to review before sending\n${related('[[seed-extension]]', '[[owen-hart]]', '[[eli-moss]]')}`);
  put(`${FR}/data-room-checklist.md`, `# Data room checklist\n\n- [x] Incorporation documents\n- [x] Cap table\n- [ ] Monthly metrics since the beta opened\n- [ ] Customer list with seats\n- [ ] Product roadmap for 2027\n- [ ] Financial model\n`);
  put(`${P}/cab/cab-charter.md`, `${fm({ type: 'guide', project: 'Customer advisory board' })}# CAB charter\n\n- Five customer teams, one seat each.\n- Meets every six weeks, 60 minutes, video call.\n- Members see the roadmap first and vote on the top three items.\n- Members get Team free for a year.\n${related('[[customer-advisory-board]]', '[[eli-moss]]')}`);
  put(`${P}/cab/cab-first-session-agenda.md`, `# CAB first session agenda\n\n1. Introductions, 10 minutes\n2. What Atlas shipped at launch, 10 minutes\n3. Roadmap for Q1, 20 minutes\n4. Vote on the top three items, 15 minutes\n5. Next date, 5 minutes\n\n- [ ] Send three days before\n`);
  put(`${P}/planning/q1-okr-draft.md`, `${fm({ type: 'note', project: 'Q1 planning', status: 'draft' })}# Q1 goals draft\n\n## Goal 1: 50 paying teams\n\n- 20 from the beta and waitlist\n- 30 from new signups\n\n## Goal 2: weekly active teams above 70 percent\n\n- Fix the calendar step\n- Slack summary on by default for new spaces\n\n## Goal 3: hire a second backend engineer\n\n## Not this quarter\n\n- Mobile capture\n- A company-wide plan\n\n- [ ] Share with Eli\n${related('[[q1-planning]]', '[[q1-headcount-plan]]', '[[okr-writing]]')}`);
  put(`${P}/planning/q1-headcount-plan.md`, `${fm({ type: 'note', project: 'Q1 planning', confidential: 'finance' })}# Q1 headcount plan\n\n| Role | Start | Cost per year |\n|---|---|---|\n| Product designer | January | $155k |\n| Backend engineer | March | $175k |\n| Sales (to decide) | April | $120k plus commission |\n\n- [ ] Dana: write the backend role description\n${related('[[q1-planning]]', '[[dana-wolfe]]')}`);
  put(`${P}/mobile/mobile-capture-research.md`, `${fm({ type: 'research', project: 'Mobile capture' })}# Mobile capture research\n\n- 6 of 14 beta teams hold in-person meetings every week.\n- Most record with the phone's voice memo app and upload later.\n- Recording consent is the main concern for two teams.\n${related('[[mobile-capture]]')}`);

  // decisions
  const D = 'decisions';
  const decision = (rel, date, title, ctx, opts, choice, outcome, links) => put(`${D}/${rel}.md`, `${fm({ type: 'decision', date, source: 'meeting' })}# ${title}\n\n**Context** ${ctx}\n**Options** ${opts}\n**Choice** ${choice}\n**Outcome** ${outcome}\n\n## Discussion\n\n${DISCUSS[rel]}\n${related(...links)}`);
  put(`${D}/2026-atlas-database.md`, `${fm({ type: 'decision', date: day(40) })}# Atlas database\n\n**Context** Atlas needs one store for notes and the shared graph.\n**Options** Postgres, SQLite on each device.\n**Choice** SQLite on each device, synced through the server.\n**Outcome** Revisit after the beta.\n`);
  decision('pricing-12-per-seat', M.price0.date, 'Price Team at $12 per seat', 'Pricing v2 needed one list price for launch.', '$10, $12, $15 per seat per month.', '$12 per seat per month, $120 per year.', 'Pending launch numbers.', [M.price0.link, '[[pricing-v2]]', '[[competitor-pricing-scan]]']);
  decision('free-tier-three-seats', M.price2.date, 'Free tier for teams of three', 'Most paying beta teams have four to eight people.', 'Three seats, five seats, unlimited seats with a meeting limit.', 'Three seats with full history.', 'Chen to check the share of free teams after two months.', [M.price2.link, '[[free-tier-limits]]', '[[chen-li]]']);
  decision('launch-date-moved', M.sync0.date, 'Move the Atlas launch', 'Search on long notes is too slow for Globex.', 'Launch at the end of this month with a known issue, or move one week.', 'Move to the first week of next month.', 'Open.', [M.sync0.link, '[[atlas-launch]]', '[[search-latency]]']);
  decision('slack-summary-in-v1', M.sync3.date, 'Slack summaries in v1', '11 beta teams asked for a summary in Slack.', 'Ship in v1, ship one month after launch.', 'Ship in v1, off by default.', 'Spec in progress.', [M.sync3.link, '[[slack-summary-spec]]', '[[beta-feedback-synthesis]]']);
  decision('editor-cap-25', M.sync2.date, 'Cap shared spaces at 25 editors', 'Sync conflicts grow with the number of editors in one space.', 'No cap, 25, 50.', '25 editors at launch.', 'Globex needs two spaces. Mara agreed.', [M.sync2.link, '[[risk-register]]', '[[globex]]']);
  decision('pause-mobile-capture', day(wk(33)), 'Pause mobile capture', 'Launch needs the whole engineering team.', 'Keep one engineer on it, pause.', 'Pause until after launch.', 'Paused.', ['[[mobile-capture]]', '[[ada-park]]']);
  decision('seed-extension-size', M.inv0.date, 'Size the seed extension at $1.5M', 'The seed covers 14 months at the current burn.', '$1M, $1.5M, $2.5M.', '$1.5M on the seed terms.', 'Owen open to leading.', [M.inv0.link, '[[seed-extension]]', '[[owen-hart]]']);

  // people
  const meetingsWith = (name) => meetings.filter((m) => m.people.includes(name)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((m) => `- ${m.link}`).join('\n');
  const person = (name, extra, links, type = 'person', more = {}) => {
    const x = PEOPLE[name];
    const b = BACKGROUND[name];
    put(`${f('people')}/${slug(name)}.md`, `${fm({ type, email: x.email, ...more })}# ${name}\n\n## Who\n\n${x.role}\n\n## Background\n\n${b[0]}\n\n## Working together\n\n${extra}\n\n## Open threads\n\n${b.slice(1).map((t) => `- [ ] ${t}`).join('\n')}\n\n## Meetings\n\n${meetingsWith(name) || '- None yet'}\n${related(...links)}`);
  };
  person('Ada Park', 'Weekly 1:1. Prefers a written agenda. Sends a written status every Friday.\n\n- Wants to keep coding about 30 percent of her week.\n- Owns the launch date and the [[risk-register]].', ['[[atlas-launch]]', '[[ben-ortiz]]', '[[search-latency]]', '[[acme-notes]]']);
  person('Ben Ortiz', 'Owns the sync service and the database migration.\n\n- Joins the Globex check-ins for technical questions.\n- Prefers questions in writing, answered once a day.', ['[[sync-service-migration]]', '[[atlas-launch]]', '[[ada-park]]']);
  person('Chen Li', 'Sends a pricing summary every Friday.\n\n- Owns [[pricing-v2]] and the [[launch-comms-plan]].\n- Wants a sales hire in Q1.', ['[[pricing-v2]]', '[[customer-advisory-board]]', '[[acme-notes]]']);
  person('Dana Wolfe', 'Runs every hiring loop. Meets with me every other week.\n\n- Running the designer search and next the backend role.', ['[[hiring-a-designer]]', '[[q1-headcount-plan]]']);
  person('Eli Moss', 'Monthly check-in. Reviews investor updates before they go out.\n\n- Suggested the free tier for teams of three and the advisory board.', ['[[seed-extension]]', '[[customer-advisory-board]]', '[[pricing-v2]]']);
  person('Fay Lund', 'First-line support. Owns the help center and the [[support-playbook]].', ['[[support-playbook]]', '[[atlas-launch]]']);
  person('Owen Hart', 'Lead investor in the seed. Monthly update call with Eli.\n\n- Asked for a written weekly active team definition.\n- Open to leading the extension if launch numbers hold.', ['[[seed-extension]]', '[[investor-list]]', '[[acme-notes]]'], 'person', { company: 'Larkspur Ventures' });
  person('Mara Quinn', 'Weekly check-in during the beta. Wants single sign-on before the finance team joins.', ['[[globex]]', '[[slack-summary-spec]]', '[[atlas-launch]]'], 'person', { company: 'Globex' });
  person('Noor Haddad', 'Met once on a discovery call. Needs data stored in the United States.', ['[[tallgrass-logistics]]'], 'person', { company: 'Tallgrass Logistics' });
  person('Gus Brandt', 'Onboarded the studio in the beta. Uses one shared calendar account.', ['[[harbor-and-pine]]', '[[onboarding-flow]]'], 'person', { company: 'Harbor and Pine' });
  person('Jo Ellison', 'Final-round designer candidate. Available from the second week of January.', ['[[hiring-a-designer]]', '[[dana-wolfe]]'], 'person', { status: 'candidate' });

  // customers and company
  put(`${C}/globex.md`, `${fm({ type: 'customer', status: 'beta', seats: 60, owner: 'You' })}# Globex\n\nBeta team of 12, now 60 people across two teams. Asked for a Slack summary after each meeting.\n\n## Contacts\n\n- [[mara-quinn]], operations lead\n\n## Success criteria\n\n- Replace the shared notes document used for every customer call.\n- Reference customer at launch with a short quote.\n\n## Open requests\n\n- Single sign-on before the finance team joins.\n- PDF export.\n- Hide a meeting from the shared space.\n\n## Meetings\n\n${meetings.filter((m) => m.key.startsWith('globex')).map((m) => `- ${m.link}`).join('\n')}\n${related('[[atlas-launch]]', '[[beta-cohort]]', '[[editor-cap-25]]', '[[customers-overview]]')}`);
  put(`${C}/tallgrass-logistics.md`, `${fm({ type: 'customer', status: 'beta', seats: 8 })}# Tallgrass Logistics\n\nDispatch team of 8. Joined the beta after a discovery call: ${M.tall0.link}.\n\n- Data must stay in the United States.\n- Wants a summary per driver route.\n\n- [ ] Confirm the data location answer with Ben\n${related('[[noor-haddad]]', '[[customers-overview]]')}`);
  put(`${C}/harbor-and-pine.md`, `${fm({ type: 'customer', status: 'beta', seats: 9 })}# Harbor and Pine\n\nDesign studio of 9. Onboarded in ${M.harb0.link}. Said they will pay at launch.\n${related('[[gus-brandt]]', '[[onboarding-flow]]', '[[customers-overview]]')}`);
  put(`${C}/bramble-foods.md`, `${fm({ type: 'customer', status: 'beta', seats: 12 })}# Bramble Foods\n\nFood distributor, 12 seats. The weekly summary email is their main use. Asked for one price for the whole company.\n${related('[[pricing-interviews]]', '[[customers-overview]]')}`);
  put(`${C}/customers-overview.md`, `# Customers overview\n\n| Customer | Seats | Pays at launch |\n|---|---|---|\n| [[globex]] | 60 | Yes |\n| [[bramble-foods]] | 12 | Yes |\n| [[harbor-and-pine]] | 9 | Yes |\n| [[tallgrass-logistics]] | 8 | To confirm |\n\nThe other ten beta teams are listed in [[beta-cohort]].\n`);
  put(`${CO}/acme-notes.md`, `${fm({ type: 'company', founded: 2025, team: 6 })}# Acme Notes\n\nA small team building Atlas, a shared meeting memory for teams.\n\n## Team\n\n- [[ada-park]], engineering lead\n- [[ben-ortiz]], backend\n- [[chen-li]], growth and pricing\n- [[dana-wolfe]], people\n- [[fay-lund]], support\n- Advisor: [[eli-moss]]\n\n## Now\n\n- [[atlas-launch]]\n- [[pricing-v2]]\n- [[hiring-a-designer]]\n- [[seed-extension]]\n\n## How we run\n\n[[operating-cadence]] and [[metrics-weekly]].\n`);
  put(`${CO}/operating-cadence.md`, `${fm({ type: 'guide' })}# Operating cadence\n\n- Monday: written weekly plan from each person.\n- Weekly: Atlas launch sync, 1:1s.\n- Every two weeks: pricing review, demo day.\n- Monthly: investor update, advisor check-in.\n- Friday: written status from each lead.\n${related('[[acme-notes]]', '[[how-we-run-1-1s]]')}`);
  put(`${CO}/metrics-weekly.md`, `${fm({ type: 'reference', updated: day(wk(3)) })}# Weekly metrics\n\n| Week ending | Beta teams | Weekly active teams | Notes saved |\n|---|---|---|---|\n| ${day(wk(3))} | 14 | 11 | 1,240 |\n| ${day(wk(10))} | 14 | 10 | 1,105 |\n| ${day(wk(17))} | 12 | 9 | 930 |\n| ${day(wk(24))} | 10 | 7 | 610 |\n\nDefinitions in [[metrics-definitions]].\n`);

  // knowledge
  // a third of the knowledge notes are plain notes: no frontmatter and no links, the way quick reference notes get written
  const PLAIN = new Set(['incident-review-template', 'saas-metrics-glossary', 'accessibility-checklist', 'feature-flag-hygiene', 'board-meeting-prep', 'meeting-cost-math', 'negotiation-notes', 'okr-writing', 'release-process', 'hiring-loop-design']);
  const guide = (rel, type, title, text, links = []) => {
    const plain = PLAIN.has(rel);
    const more = KNOW_MORE[rel] ? `\n## Notes\n\n${KNOW_MORE[rel]}\n` : '';
    put(`${K}/${rel}.md`, `${type && !plain ? fm({ type, ...(type === 'source' ? { source: 'article', date: day(wk(20 + rel.length)) } : {}), created: day(wk(30 + (rel.length % 30))) }) : ''}# ${title}\n\n${text}\n${more}${links.length && !plain ? related(...links) : ''}`);
  };
  guide('how-we-run-1-1s', 'guide', 'How we run 1:1s', '- Weekly, 30 minutes, the report owns the agenda.\n- Start with what is blocking them, then growth, then anything from me.\n- Actions go into the meeting note with an owner.\n- Every sixth 1:1 is about career growth.', ['[[ada-park]]', '[[operating-cadence]]']);
  guide('metrics-definitions', 'reference', 'Metrics definitions', '- **Weekly active team**: a team where at least half the members opened Atlas in the last 7 days.\n- **Paying team**: a team on Team with a successful charge in the last 35 days.\n- **Notes saved**: meeting notes created or imported in the week. Edits do not count.\n- **Burn**: total cash out in the month minus revenue.\n\n- [ ] Send to Owen', ['[[seed-extension]]', '[[metrics-weekly]]']);
  guide('customer-interview-guide', 'guide', 'Customer interview guide', '1. Ask about the last meeting they had with a customer, step by step.\n2. Ask where the notes went afterwards.\n3. Ask who read them, and when.\n4. Only then show anything.\n\nRecord with permission. Write the note the same day.', ['[[pricing-interviews]]']);
  guide('sync-conflict-patterns', 'pattern', 'Sync conflict patterns', '- Two edits to the same line: keep both, mark the second as a conflict.\n- Edit and delete: keep the edit.\n- Rename and edit: apply both.\n\nConflicts per 1,000 edits stay under 5 when a space has fewer than 20 editors.', ['[[sync-service-migration]]']);
  guide('postgres-vs-sqlite', 'research', 'Postgres or SQLite for the shared graph', '## Postgres on the server\n\n- One source of truth, simpler conflict handling.\n- Needs a network round trip for every graph read.\n\n## SQLite on each device\n\n- Fast local reads, works offline.\n- Merging graphs from many devices is hard.\n\nSee the decision in [[2026-atlas-database]].', ['[[2026-atlas-database]]', '[[atlas-architecture]]']);
  guide('search-ranking-notes', 'research', 'Search ranking notes', '- Keyword scores favor long documents unless they are normalized by length.\n- Chunking at about 400 words gave the best results in our tests.\n- Group chunks by note and show the best chunk as the excerpt.', ['[[search-latency]]']);
  guide('writing-investor-updates', 'guide', 'Writing investor updates', '- Numbers first, the same ones every month.\n- Three highlights, one lowlight.\n- One specific ask.\n- Send on the same day each month.', ['[[november-investor-update]]', '[[seed-extension]]']);
  guide('hiring-loop-design', 'guide', 'Designing a hiring loop', '- Write what the role owns before writing questions.\n- Every stage tests one thing.\n- Pay for take-home work.\n- Decide within two days of the final round.', ['[[interview-loop]]']);
  guide('design-critique-format', 'guide', 'Design critique format', '1. The designer states the goal and the constraint, in writing.\n2. Reviewers write comments for 10 minutes before anyone speaks.\n3. Comments name the goal they relate to.\n4. The designer decides what to change.', ['[[hiring-a-designer]]']);
  guide('okr-writing', 'guide', 'Writing quarterly goals', '- Three goals at most.\n- Each goal has a number and a date.\n- Write what you will not do this quarter.', ['[[q1-okr-draft]]']);
  guide('release-process', 'guide', 'Release process', '1. Freeze on Tuesday.\n2. Test on the internal space Wednesday.\n3. Release Thursday morning, never on a Friday.\n4. Release notes the same day.', ['[[release-notes-draft]]']);
  guide('incident-review-template', 'guide', 'Incident review template', '- What happened, with times.\n- Who was affected and for how long.\n- What we changed.\n- What we will change next.\n\nNo names in the cause section.');
  guide('support-macros', 'reference', 'Support macros', '- Shared calendar account: the steps from the help article.\n- Slow search: the fix ships at launch.\n- Billing date: the first of each month.\n\n- [ ] Fay: add launch week macros', ['[[support-playbook]]']);
  guide('saas-metrics-glossary', 'reference', 'SaaS metrics glossary', '- **MRR**: monthly recurring revenue.\n- **Net revenue retention**: revenue this month from customers who paid a year ago, divided by their revenue then.\n- **Payback**: months of gross margin to recover what it cost to win a customer.');
  guide('churn-signals', 'pattern', 'Churn signals', '- No meeting notes saved for 10 days.\n- The person who set up the space stops opening it.\n- Weekly summary emails go unopened for three weeks.', ['[[metrics-definitions]]']);
  guide('onboarding-email-sequence', 'reference', 'Onboarding email sequence', '1. Day 0: how to record the first meeting.\n2. Day 2: invite your team.\n3. Day 5: connect your calendar.\n4. Day 9: your first weekly summary.', ['[[onboarding-flow]]']);
  guide('accessibility-checklist', 'reference', 'Accessibility checklist', '- Every control reachable by keyboard.\n- Text contrast at least 4.5 to 1.\n- Labels on every icon button.\n- Motion off when the system asks for reduced motion.');
  guide('feature-flag-hygiene', 'pattern', 'Feature flag hygiene', '- Every flag has an owner and a removal date.\n- Remove a flag within two weeks of full rollout.\n- Never nest flags more than one level.');
  guide('sales-call-structure', 'guide', 'Sales call structure', '1. Their goal for the call.\n2. How they work today.\n3. What it costs them.\n4. A short demo of the one thing that matters to them.\n5. Next step with a date.', ['[[customer-interview-guide]]']);
  guide('board-meeting-prep', 'guide', 'Board meeting prep', '- Send materials five days before.\n- One page of numbers, one page of decisions needed.\n- Leave half the time for discussion.');
  guide('pricing-research-method', 'guide', 'Pricing research method', '1. Interview eight to ten paying or near-paying teams.\n2. Ask what they compare the price to.\n3. Scan three competitors.\n4. Pick a price, then test it on the next ten signups.', ['[[pricing-v2]]', '[[pricing-interviews]]']);
  guide('embedding-models-comparison', 'research', 'Embedding models for search', '- Small local models answer in under 50 ms per query on a laptop.\n- Larger hosted models improved recall by about 6 percent in our test set.\n- We kept the local model for privacy and speed.', ['[[search-ranking-notes]]']);
  guide('meeting-cost-math', 'note', 'Meeting cost math', 'A one-hour meeting with six people at an average cost of $90 per hour costs $540. A team of 20 holds about 40 such meetings a week.');
  guide('negotiation-notes', null, 'Negotiation notes', '- Ask for their constraints before naming a number.\n- Offer a discount only in exchange for something, such as an annual term.\n- Write down what was agreed and send it the same day.');
  guide('cohort-retention-analysis', 'research', 'Cohort retention analysis', '- Beta cohort week 1: 6 of 6 teams active in week 8.\n- Cohorts from weeks 2 to 4: 5 of 8 active in week 6.\n- Teams that connected a calendar in week one: 90 percent active at week 6.', ['[[beta-feedback-synthesis]]', '[[churn-signals]]']);
  guide('src-small-team-rituals', 'source', 'Article: rituals that keep small teams aligned', 'Summary of an article on small team rituals.\n\n- Written weekly plans beat daily standups for teams under ten.\n- Demo days every two weeks keep work visible.\n- The author recommends one shared document for decisions.', ['[[operating-cadence]]']);
  guide('src-usage-based-pricing', 'source', 'Article: when seat pricing stops working', 'Summary of an article on seat and usage pricing.\n\n- Seat pricing works when every seat gets similar value.\n- Viewers who never create anything should not count as seats.', ['[[pricing-v2]]']);
  guide('src-founder-sales', 'source', 'Talk: founder-led sales for the first 50 customers', 'Notes from a recorded talk.\n\n- The founder runs every sales call until 50 customers.\n- Write a call note within an hour, always.\n- Hire sales after the pitch works without the founder in the room.', ['[[sales-call-structure]]']);
  guide('src-meeting-notes-study', 'source', 'Study: what happens to meeting notes', 'Notes on a survey of 400 office workers.\n\n- 62 percent said they could not find a decision from a past meeting in the last month.\n- Notes kept in personal documents were read by nobody else in most cases.', ['[[atlas-prd]]']);

  // inbox and archive
  put(`${I}/idea-slack-summary.md`, `# Idea: Slack summary\n\nPost a three-line summary to the meeting's Slack channel when the call ends. Globex asked for it.\n`);
  put(`${I}/idea-company-plan.md`, `# Idea: one price per company\n\nBramble Foods asked for it. Maybe for teams over 50 seats. Check with Chen after launch.\n`);
  put(`${I}/question-data-location.md`, `# Where is the data stored?\n\nTallgrass needs United States storage. Ask Ben which region the sync service uses.\n\n- [ ] Ask Ben\n`);
  put(`${I}/read-later.md`, `# Read later\n\n- An article on usage pricing that Eli sent\n- The onboarding teardown Chen shared\n- Notes on writing release notes\n`);
  put(`${I}/launch-video-ideas.md`, `# Launch video ideas\n\n- Show a question answered from three meetings at once.\n- Show the Slack summary arriving after a call.\n- Keep it under 90 seconds.\n`);
  put(`${I}/thoughts-on-sales-hire.md`, `# Sales hire thoughts\n\nNot before 30 paying teams. I should run every call until then. See [[src-founder-sales]].\n`);
  put('archive/pricing-v1.md', `${fm({ type: 'project', status: 'archived' })}# Pricing v1\n\nThe beta price list from the summer: $9 per seat, no free tier. Replaced by [[pricing-v2]].\n`);
  put('archive/beta-signup-form.md', `# Beta signup form\n\nQuestions we asked on the beta waitlist form: team size, meetings per week, current notes tool. Closed when the beta filled.\n`);
  put('archive/offsite-2026-q3.md', `${fm({ type: 'note', date: day(68) })}# Q3 offsite\n\n- Agreed to build Atlas as a team product first.\n- Decided to run a closed beta before pricing.\n- Notes from the second day are in [[Offsite day 2 notes]].\n`);
  put('archive/old-roadmap.md', `# Roadmap (summer)\n\n- Personal notes app\n- Team spaces\n- Mobile\n\nSuperseded by the [[atlas-prd]].\n`);

  // daily notes: recent work days, then a few older ones. Each day takes its own lines from the pools below, so no
  // two days read alike; links to notes that were never written are left in, as they are in a real vault
  const said = [
    'Spent the morning on the investor update draft. The numbers section is done; the highlights need one more pass.',
    'Chen sent the Friday pricing summary. No changes to the $12 price, and two more waitlist teams asked about annual billing.',
    'Wrote the first draft of the Q1 goals. Three goals fit on one page, which is the test I use.',
    'Reviewed the help center articles with Fay. Twelve of twenty are done; the calendar articles are the gap.',
    'Long call with Ben on the conflict counter. The numbers look fine below 20 editors, which supports the cap.',
    'Read the beta feedback synthesis again before the launch sync and marked the three items we have not answered.',
    'Answered three support tickets about the calendar step. All three were shared calendar accounts.',
    'Dana sent the reference questions for Jo. I added one about how she handles disagreement with engineers.',
    'Worked on the launch email copy with Chen. We cut the first email from 300 words to 140.',
    'Looked at the weekly metrics. Weekly active teams went up by one, from Harbor and Pine.',
    'Talked to two waitlist teams about their meeting volume. Both hold more than 30 customer calls a week.',
    'Cleaned up the inbox folder and filed four notes into projects.',
    'Went through the data room list. Cap table and incorporation documents are in; the metrics export is not.',
    'Ada shared the on-call rota draft. It covers launch week and the weekend after.',
    'Rewrote the pricing page FAQ so it answers the viewer question first.',
    'Tested the skippable calendar step on a fresh account. It took four minutes from signup to the first note.',
    'Reviewed the seat billing spec with Ben. The mid-month removal case needs one more test.',
    'Wrote down the editor cap decision for Mara so she can plan two spaces.',
    'Spent an hour on the Slack summary mockup and sent it to Ada for sizing.',
    'Planned the first advisory board session with Chen.',
  ];
  const log = [
    '08:30 Answered email, then wrote the weekly plan.', '09:15 Read the launch sync notes from the team.', '11:00 Two support tickets about billing dates.',
    '12:30 Lunch with Eli. He asked how the designer search is going.', '13:00 Rewrote the onboarding email for day five.', '14:00 Looked at search timings on the internal vault.',
    '15:30 Read [[Globex SSO requirements]] and replied to Mara.', '16:00 Wrote the weekly status for the team.', '16:45 Checked the [[help-center]] draft list with Fay.',
    '17:30 Planned tomorrow.', '09:00 Pricing numbers with Chen.', '10:30 Interview prep for the designer final round.', '11:45 Reviewed [[demo-day-notes]] from last Friday.',
    '13:30 Expense review for the month.', '14:45 Call with a waitlist team from a dental group.', '15:15 Wrote the [[backend-role-description]] outline for Dana.',
    '16:20 Read through [[launch-retro]] notes from the beta opening.', '10:00 Release notes, second pass.', '11:30 Sent the [[Q4 board deck]] outline to Eli.',
    '14:10 Fixed the broken link list in the help center.', '15:50 Reviewed the data room folder.', '17:05 Answered Noor about data location.',
  ];
  const close = [
    'Good day. The launch checklist moved by three items.', 'Slow day. Too many small meetings in the afternoon.', 'The pricing question feels settled now.',
    'I should stop adding launch scope to Ada\'s list.', 'Support volume is higher than the plan assumed.', 'Search speed is the one thing I worry about before launch.',
    'Hiring is on schedule if references come back this week.', 'Globex is the account that decides how the launch reads.', 'I should write fewer status messages and more decisions.',
    'The beta teams that pay all use the weekly summary.', 'Nothing blocked today.', 'Spent too long on email.',
  ];
  const todo = [
    'Send Owen the metric definitions', 'Reply to Noor about data location', 'Book the CAB first session', 'Finish the November investor update',
    'Ask Mara for the launch quote', 'Review the release notes draft', 'Confirm the designer offer numbers with Dana', 'Check the Globex search timings',
    'Write the backend role outline', 'Schedule the launch emails', 'Test billing with a real card', 'Read the Kai Moreno exercise notes',
    'Update the risk register', 'Pick a date for the Q1 planning follow-up', 'Thank Gus for the onboarding feedback', 'Draft the CAB invite',
    'Look at step 3 drop-off numbers', 'Approve the support macros', 'Send the Slack summary spec to Ada', 'Review the competitor scan',
  ];
  const backs = [...new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map(wk).concat([22, 27, 34, 41, 50, 62].map(wk)))].slice(0, 21);
  const linkFor = (txt) => (/investor update/i.test(txt) ? ' [[november-investor-update]]' : /Q1 goals/.test(txt) ? ' [[q1-okr-draft]]' : /advisory board/.test(txt) ? ' [[customer-advisory-board]]' : /pricing/i.test(txt) ? ' [[pricing-v2]]' : /calendar step/.test(txt) ? ' [[onboarding-flow]]' : /help center/.test(txt) ? ' [[support-playbook]]' : '');
  backs.forEach((back, i) => {
    const date = day(back);
    const met = meetings.filter((m) => m.date === date);
    const lines = [`# ${date}`, ''];
    if (met.length) lines.push('## Meetings', '', ...met.map((m) => `- ${m.link}`), '');
    lines.push('## Notes', '', `- ${said[i % said.length]}${linkFor(said[i % said.length])}`);
    if (i % 3 === 0) lines.push(`- ${said[(i + 7) % said.length]}${linkFor(said[(i + 7) % said.length])}`);
    if (i === 0) lines.push('- Two meetings with prep notes today. The prep notes are in the prep folder next to this note.');
    lines.push('', '## Log', '', ...[0, 1, 2, 3].map((k) => `- ${log[(i * 3 + k * 5) % log.length]}`));
    lines.push('', '## Tasks', '', `- [ ] ${todo[i % todo.length]}`);
    if (i % 2 === 0) lines.push(`- [ ] ${todo[(i + 9) % todo.length]}`);
    if (i > 4) lines.push(`- [x] ${todo[(i + 3) % todo.length]}`);
    lines.push('', '## End of day', '', close[i % close.length], '', `Related: [[atlas-launch]]${i % 4 === 1 ? ' [[pricing v2]]' : ''}`);
    put(`${f('daily')}/${date}.md`, lines.join('\n'));
  });
  // longer notes on the shorter project documents, placed before their Related section
  for (const [rel, text] of Object.entries(files)) {
    const more = MORE[rel.split('/').pop().replace(/\.md$/, '')];
    if (!more || !rel.startsWith(`${P}/`)) continue;
    const at = text.indexOf('\n## Related');
    files[rel] = at < 0 ? `${text}\n## Notes\n\n${more}\n` : `${text.slice(0, at)}\n## Notes\n\n${more}\n${text.slice(at)}`;
  }
  return files;
}

const MORE = {
  'atlas-architecture': 'Ben drew the first version of this on the whiteboard in August. The main change since then is the queue in front of the worker pool, which lets the sync service absorb bursts after a large meeting is saved. Summaries run as a separate job so a slow model reply never delays sync. Search indexes are built per space, which keeps one large customer from slowing down the others.',
  'discount-policy': 'The rule about approval for anything over 20 percent exists because two beta teams asked for 50 percent in the first week of pricing talks. A written policy makes the answer the same for every team. Chen keeps a list of every discount given, with the reason, in the billing notes.',
  'cab-charter': 'Eli recommended keeping the board small so every member speaks in every session. Members get Team free for a year as thanks for their time. Members agree to one written survey between sessions. We do not show unreleased pricing to the board.',
  'cab-first-session-agenda': 'The vote at the end matters most. Each member gets three votes across the roadmap items, and we publish the result to the board within a day. Chen runs the session and I take notes in Quorum.',
  'portfolio-exercise': 'The brief asks for one flow so candidates do not spend more than the four paid hours. We look for the reasoning first and the visuals second. Both final candidates handed in on time. Jo measured the step by time to first note; Kai proposed an interview study before any change.',
  'offer-checklist': 'Dana keeps this list for every hire. The first two weeks plan goes to the new person before their start date, so they know who they meet each day and what they ship in week two.',
  'q1-headcount-plan': 'Costs are salary plus benefits and taxes. The sales role stays in the plan as a placeholder until we decide after the first launch month. The backend role starts in March because Dana runs one loop at a time.',
  'mobile-capture-research': 'We talked to the six teams that hold in-person meetings. Four would record on a phone if the note filed itself into the right space. Two asked how consent works when a customer is in the room. Any build starts with the consent design.',
  'mobile-capture': 'The research stays useful for the Q2 plan. Ada thinks a first version needs about six weeks of one engineer. The open question is recording consent for in-person meetings with customers.',
  'website-refresh': 'The refresh replaced the summer landing page with one that leads with shared meeting memory for teams. Waitlist signups went from about 40 to about 90 a week after it shipped. The pricing page placeholder says pricing comes at launch.',
  'data-room-checklist': 'Owen asked for monthly metrics since the beta opened, so the export comes from the weekly metrics note. The customer list shows seats and whether each team pays at launch, with names only for teams that agreed.',
  'designer-role-description': 'The role is posted on our website and two design job boards. 64 people applied. Dana screened 12, I reviewed 7 portfolios, and 2 reached the final round.',
  'q1-okr-draft': 'Each goal has an owner: goal 1 is mine, goal 2 is Ada, goal 3 is Dana. The not-this-quarter list came from the Q1 planning meeting, where the team agreed mobile capture and a company plan wait until Q2.',
  'free-tier-limits': 'The beta data covers 14 teams, which is a small sample. We will check again two months after launch with real signups.',
  'seat-billing-spec': 'Ben wants the billing job to write one line per team per month to an audit log, so any question about a charge can be answered from the log.',
};
