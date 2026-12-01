// The generated part of the demo vault (demoVault.mjs). The hand-written notes in demoNotes.mjs give the demo its
// stories; these add about 850 more notes around them so the vault has the size and shape of a real one: project
// documents, decisions, meetings, daily notes, knowledge and inbox scraps over about five months. Each note has a home
// workstream with its own small cast, and most of its links stay there, so the graph has neighborhoods the way a team's
// notes do; a few links reach the company-wide notes and the workstreams next door. Many notes link nowhere, and some
// links point at notes nobody wrote. A seeded generator picks the words, so the same `now` always gives the same vault. Every person,
// company and number is made up, and every email ends in @example.com.
import { slug } from '../starter.js';
import { PEOPLE, dates, granolaMeeting, quorumMeeting } from './demoNotes.mjs';

const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// how far back the generated notes reach, in days
export const SPAN = 165;

// mulberry32: a small seeded generator, so the vault is the same every time
function generator(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const chance = (p) => r() < p;
  const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const sample = (a, n) => shuffle(a).slice(0, n);
  return { r, int, pick, chance, shuffle, sample };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const first = (name) => name.split(' ')[0];
const fm = (o) => ['---', ...Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? [`${k}:`, ...v.map((x) => `  - ${x}`)] : [`${k}: ${v}`])), '---', ''].join('\n');

// the people the generated notes add to the cast in demoNotes.mjs
const CAST = {
  'Hugo Varga': { role: 'Frontend engineer. Builds the desktop app and the editor.', bg: 'Joined in May from an agency where he built booking sites. Wrote most of the editor and the keyboard shortcuts. Prefers small pull requests and reviews them the same day.', threads: ['Editor speed on long notes', 'Dark mode estimate'], internal: true },
  'Lena Brook': { role: 'Data analyst, part-time since August. Owns the weekly metrics.', bg: 'Works three days a week. Came from a retail analytics team. Built the weekly metrics query and the cohort tables, and checks every number before it reaches an investor update.', threads: ['Activation definition', 'Cohort table for the November update'], internal: true },
  'Rafi Osei': { role: 'Mobile engineer on contract. Built the mobile capture prototype.', bg: 'Contractor for two days a week since July. Built the phone prototype in six weeks. His contract pauses while mobile capture is paused.', threads: ['Handover notes for the prototype'], internal: true },
  'Tess Moreau': { role: 'Content writer on contract. Writes the blog, the newsletter and help articles.', bg: 'Writes for three small software companies. Works from a brief and asks for one round of comments. Keeps a style sheet that Fay also uses for the help center.', threads: ['Launch blog post draft', 'Newsletter for the waitlist'], internal: true },
  'Wen Zhao': { role: 'Infrastructure engineer, part-time. Runs deploys, backups and on-call tooling.', bg: 'Works two days a week and was on the platform team at a payroll company before. Set up the deploy pipeline and the nightly backups. Writes a runbook for every alert.', threads: ['Restore test for the backups', 'Hosting cost review'], internal: true },
  'Sam Ito': { role: 'Customer success. Joined in October. Runs onboarding calls for new teams.', bg: 'Joined in October after four years in customer success at a scheduling company. Runs every onboarding call and writes a short note after each one.', threads: ['Health score draft', 'Beta exit survey'], internal: true },
  'Pia Lindqvist': { role: 'Operations manager at Bramble Foods.', bg: 'Runs the weekly supplier calls at Bramble Foods and set up their space. Reads the weekly summary email every Monday.', threads: ['Company plan question'], org: 'bramble-foods' },
  'Abel Tran': { role: 'CTO at Corvid Labs.', bg: 'Leads a team of 18 engineers at Corvid Labs. Found Atlas through the waitlist. Asks detailed questions about sync and data storage.', threads: ['Data storage questions'], org: 'corvid-labs' },
  'Yara Benn': { role: 'Founder of Quillfield Agency.', bg: 'Runs a content agency of 11 people with clients in three time zones. Wants one shared note per client meeting.', threads: ['Client sharing request'], org: 'quillfield-agency' },
  'Remy Fox': { role: 'Studio lead at Saltmarsh Studio.', bg: 'Runs a product design studio of 8 people. Tried two other note tools this year and stopped both after a month.', threads: ['Trial extension request'], org: 'saltmarsh-studio' },
  'Ivo Petrov': { role: 'IT lead at Ironbark Freight.', bg: 'Owns software purchasing at Ironbark Freight. Sends a security questionnaire before every new tool.', threads: ['Security questionnaire answers'], org: 'ironbark-freight' },
  'Cleo Vance': { role: 'Director of programs at Lumen Tutors.', bg: 'Runs a tutoring program with 40 part-time tutors. Interested in the education discount.', threads: ['Education discount answer'], org: 'lumen-tutors' },
  'Hal Whitby': { role: 'Office manager at Copperline Legal.', bg: 'Runs operations for a law office of 15 people. Asked how long deleted notes are kept.', threads: ['Data retention answer'], org: 'copperline-legal' },
  'Mila Okafor': { role: 'Billing engineer. Owns checkout, invoices and the seat counts.', bg: 'Joined in August from a payments company. Rebuilt the seat counting after the double-count bug. Writes a test for every billing case before fixing it.', threads: ['Invoice email fixes', 'Seat count audit'], internal: true },
  'Ines Duarte': { role: 'Recruiting coordinator, part-time. Runs scheduling and the candidate pipeline.', bg: 'Works with Dana three days a week. Keeps the pipeline sheet and sends every candidate a written update within two days.', threads: ['Backend pipeline update', 'Interview training dates'], internal: true },
  'Omar Velez': { role: 'Support specialist. Joined in November for launch.', bg: 'Joined for the launch on a six-month contract. Answers the billing and calendar tickets and keeps the known issues list.', threads: ['Known issues list', 'Calendar ticket saved replies'], internal: true },
  'Kit Lam': { role: 'Web designer on contract. Owns the website and the docs site design.', bg: 'Works two days a week. Designed the waitlist page and the new pricing page. Hands over designs with written notes for each state.', threads: ['Docs site layout', 'Pricing page on phones'], internal: true },
  'Nina Sato': { role: 'Associate at Larkspur Ventures. Works with Owen on the seed extension.', bg: 'Joined Larkspur in the spring. Builds the models for Owen and asked for the monthly metrics export.', threads: ['Metrics export for the extension'] },
  'Theo Grant': { role: 'Independent security consultant. Reviews the security questionnaire answers.', bg: 'Works with small software companies on security reviews. Charges by the day. Reviewed the first questionnaire for Ironbark in two days.', threads: ['Review of the access policy'] },
};
const email = (name) => PEOPLE[name]?.email ?? `${first(name).toLowerCase()}@example.com`;
// the workstream each new teammate spends most of their time on
const HOME = { 'Omar Velez': 'support', 'Kit Lam': 'website', 'Mila Okafor': 'pricing', 'Ines Duarte': 'hiring', 'Nina Sato': 'fund', 'Hugo Varga': 'atlas', 'Lena Brook': 'analytics', 'Rafi Osei': 'mobile', 'Tess Moreau': 'growth', 'Wen Zhao': 'infra', 'Sam Ito': 'success', 'Theo Grant': 'security' };
const TEAM = ['Ada Park', 'Ben Ortiz', 'Chen Li', 'Dana Wolfe', 'Fay Lund', 'Hugo Varga', 'Lena Brook', 'Rafi Osei', 'Tess Moreau', 'Wen Zhao', 'Sam Ito', 'Mila Okafor', 'Ines Duarte', 'Omar Velez', 'Kit Lam'];

const CUSTOMERS = {
  globex: { name: 'Globex', contact: 'Mara Quinn' },
  'tallgrass-logistics': { name: 'Tallgrass Logistics', contact: 'Noor Haddad' },
  'harbor-and-pine': { name: 'Harbor and Pine', contact: 'Gus Brandt' },
  'bramble-foods': { name: 'Bramble Foods', contact: 'Pia Lindqvist' },
  'corvid-labs': { name: 'Corvid Labs', contact: 'Abel Tran', seats: 18, status: 'beta', what: 'Software company. The engineering team uses Atlas for design reviews and incident calls.' },
  'quillfield-agency': { name: 'Quillfield Agency', contact: 'Yara Benn', seats: 11, status: 'beta', what: 'Content agency. Keeps one shared note per client meeting and sends the summary to the client.' },
  'saltmarsh-studio': { name: 'Saltmarsh Studio', contact: 'Remy Fox', seats: 8, status: 'trial', what: 'Product design studio. Trying Atlas for client workshops and weekly studio meetings.' },
  'ironbark-freight': { name: 'Ironbark Freight', contact: 'Ivo Petrov', seats: 45, status: 'evaluating', what: 'Freight broker. Evaluating Atlas for dispatch and account calls. Security review in progress.' },
  'lumen-tutors': { name: 'Lumen Tutors', contact: 'Cleo Vance', seats: 40, status: 'waitlist', what: 'Tutoring program. Wants notes for tutor check-ins and parent calls.' },
  'copperline-legal': { name: 'Copperline Legal', contact: 'Hal Whitby', seats: 15, status: 'beta', what: 'Law office. Uses Atlas for internal case meetings. Careful about what is kept and for how long.' },
};
const CUST = Object.keys(CUSTOMERS);

// Each workstream: its hub note, its folder, who works on it, what its documents are about, and the words its
// sentences draw on. ph is how often one of its notes links to the hub
const CLUSTERS = [
  {
    key: 'atlas', hub: 'atlas-launch', dir: 'atlas', ph: 0.08, people: ['Hugo Varga', 'Hugo Varga', 'Ada Park', 'Ada Park'],
    customers: ['globex', 'globex', 'corvid-labs', 'quillfield-agency', 'harbor-and-pine', 'copperline-legal'],
    topics: ['offline mode', 'calendar sync', 'shared spaces', 'search index', 'note templates', 'action item extraction', 'transcript cleanup', 'speaker labels', 'permissions model', 'audit log', 'data export', 'keyboard shortcuts', 'notifications', 'weekly summary email', 'single sign-on', 'admin console', 'space invites', 'attachment storage', 'desktop updater', 'crash reporting', 'accessibility pass', 'dark mode', 'time zone handling', 'recurring meeting detection', 'Zoom integration', 'Teams integration', 'Google Meet integration', 'editor performance'],
    kinds: ['spec', 'notes', 'plan', 'tests', 'retro', 'research', 'questions', 'options', 'numbers'],
    metrics: [['p95 search time', (g) => `${g.int(9, 24) * 100} ms`, '800 ms'], ['sync conflicts per 1,000 edits', (g) => `${g.int(3, 14)}`, 'under 5'], ['crash-free sessions', (g) => `${g.int(960, 994) / 10} percent`, '99.5 percent'], ['calendar connection rate in week one', (g) => `${g.int(48, 71)} percent`, '75 percent'], ['notes saved per team per week', (g) => `${g.int(9, 31)}`, '25']],
    issues: ['a duplicate note after reconnecting', 'a blank preview for notes with tables', 'a sync retry loop on a slow network', 'the wrong time zone on recurring meetings', 'a missing speaker name in the summary', 'the cursor jumping on long notes', 'an invite email that landed in spam', 'a stale search result after a rename'],
    devices: ['an older laptop', 'the Globex sample vault', 'a space with 25 editors', 'a hotel network', 'a note with 80 pages', 'a fresh account'],
    cuts: ['bulk editing', 'custom fields', 'the PDF layout options', 'per-note permissions', 'the second import format'],
  },
  {
    key: 'pricing', hub: 'pricing-v2', dir: 'pricing', ph: 0.55, people: ['Mila Okafor', 'Mila Okafor', 'Mila Okafor', 'Chen Li'],
    customers: ['globex', 'bramble-foods', 'lumen-tutors', 'ironbark-freight', 'quillfield-agency'],
    topics: ['annual plans', 'seat counting', 'invoice emails', 'trial length', 'upgrade prompts', 'billing emails', 'refund handling', 'sales tax', 'plan comparison table', 'education discount', 'nonprofit discount', 'volume discount', 'failed payments', 'procurement questions', 'quote template', 'usage reporting', 'checkout flow', 'plan limits', 'price change notice', 'billing admin role', 'currency support', 'reseller requests'],
    kinds: ['spec', 'notes', 'research', 'options', 'faq', 'numbers', 'plan'],
    metrics: [['trial-to-paid rate', (g) => `${g.int(11, 29)} percent`, '25 percent'], ['average seats per paying team', (g) => `${g.int(48, 112) / 10}`, '8'], ['failed payment rate', (g) => `${g.int(12, 48) / 10} percent`, 'under 2 percent'], ['upgrade prompt click rate', (g) => `${g.int(2, 9)} percent`, '6 percent']],
    issues: ['a seat counted twice after an invite was resent', 'an invoice with the wrong company name', 'a tax line on a plan that has none', 'a trial that ended a day early', 'a refund that took nine days'],
    devices: ['the billing test account', 'a team of 60 seats', 'a team that changed plans mid-month', 'a card from outside the US'],
    cuts: ['quarterly billing', 'custom contracts under 50 seats', 'currencies other than US dollars', 'a usage-based add-on'],
  },
  {
    key: 'infra', hub: 'infrastructure', title: 'Infrastructure', owner: 'Wen Zhao', dir: 'infrastructure', ph: 0.4, people: ['Wen Zhao', 'Wen Zhao', 'Wen Zhao', 'Ben Ortiz'],
    customers: ['ironbark-freight', 'tallgrass-logistics', 'corvid-labs'],
    goal: 'Keep the service up, backed up and affordable through launch and the first 50 paying teams.',
    topics: ['nightly backups', 'on-call rota', 'Postgres migration', 'US data region', 'monitoring alerts', 'deploy pipeline', 'secrets rotation', 'load testing', 'hosting costs', 'log retention', 'database indexes', 'queue workers', 'staging environment', 'disaster recovery', 'uptime reporting', 'dependency updates'],
    kinds: ['plan', 'notes', 'retro', 'checklist', 'review', 'numbers', 'questions'],
    metrics: [['monthly hosting cost', (g) => `$${g.int(28, 64) * 100}`, '$4,000'], ['restore time from backup', (g) => `${g.int(18, 95)} minutes`, '30 minutes'], ['deploy time', (g) => `${g.int(6, 31)} minutes`, '10 minutes'], ['uptime', (g) => `${g.int(9950, 9998) / 100} percent`, '99.9 percent'], ['alerts per week', (g) => `${g.int(6, 41)}`, 'under 10']],
    issues: ['a backup job that ran twice', 'an alert that fired every five minutes for an hour', 'a queue that stopped after a deploy', 'a disk at 91 percent on the database host', 'an expired certificate on staging'],
    devices: ['staging', 'a copy of the production database', 'the load test rig', 'the backup bucket'],
    cuts: ['a second region', 'automatic failover', 'per-customer databases'],
  },
  {
    key: 'support', hub: 'support-operations', title: 'Support operations', owner: 'Fay Lund', dir: 'support', ph: 0.5, people: ['Fay Lund', 'Fay Lund', 'Omar Velez'],
    customers: ['harbor-and-pine', 'bramble-foods', 'copperline-legal', 'saltmarsh-studio', 'globex'],
    goal: 'Answer every ticket within four business hours and turn repeated questions into help articles.',
    topics: ['ticket tags', 'help center', 'escalation path', 'response time targets', 'saved reply review', 'weekly support report', 'bug triage', 'feature request log', 'support inbox', 'refund requests', 'calendar connection tickets', 'status updates', 'support tooling'],
    kinds: ['plan', 'notes', 'review', 'numbers', 'faq', 'checklist'],
    metrics: [['median first response', (g) => `${g.int(35, 290)} minutes`, '4 hours'], ['tickets per week', (g) => `${g.int(22, 96)}`, 'under 60'], ['tickets solved with a help article', (g) => `${g.int(18, 44)} percent`, '40 percent'], ['reopened tickets', (g) => `${g.int(3, 14)} percent`, 'under 5 percent']],
    issues: ['a ticket answered twice by two people', 'a saved reply with an old screenshot', 'an escalation that waited over a weekend', 'a help article that linked to a removed page'],
    devices: ['the support inbox', 'the help center search', 'a new team in its first week'],
    cuts: ['chat support', 'phone support', 'a community forum'],
  },
  {
    key: 'growth', hub: 'launch-marketing', title: 'Launch marketing', owner: 'Chen Li', dir: 'marketing', ph: 0.45, people: ['Tess Moreau'],
    customers: ['globex', 'quillfield-agency', 'harbor-and-pine'],
    goal: 'Turn the waitlist and the beta teams into the first ten paying teams in launch month.',
    topics: ['launch blog post', 'newsletter', 'launch webinar', 'launch video', 'comparison pages', 'waitlist emails', 'social posts', 'app directory listings', 'analytics events', 'customer stories', 'referral program', 'press list', 'landing page tests', 'product tour'],
    kinds: ['plan', 'notes', 'draft', 'review', 'numbers', 'checklist'],
    metrics: [['waitlist size', (g) => `${g.int(1800, 4600)}`, '5,000'], ['newsletter open rate', (g) => `${g.int(31, 58)} percent`, '45 percent'], ['landing page signup rate', (g) => `${g.int(18, 61) / 10} percent`, '5 percent'], ['webinar signups', (g) => `${g.int(60, 340)}`, '300']],
    issues: ['a broken link in the waitlist email', 'a signup form that dropped the company field', 'a screenshot from the old editor', 'a page that loaded in six seconds on a phone'],
    devices: ['a phone', 'the waitlist segment', 'the staging site'],
    cuts: ['paid ads', 'a second webinar', 'translated pages'],
  },
  {
    key: 'security', hub: 'security-review', title: 'Security review', owner: 'Ada Park', dir: 'security', ph: 0.5, people: ['Theo Grant'],
    customers: ['ironbark-freight', 'copperline-legal', 'globex'],
    goal: 'Answer customer security questionnaires in under a week, with answers that match how the system works.',
    topics: ['vendor questionnaire', 'penetration test', 'access reviews', 'data retention', 'privacy policy update', 'data processing terms', 'laptop setup', 'incident response plan', 'encryption at rest', 'subprocessor list'],
    kinds: ['plan', 'notes', 'checklist', 'review', 'questions'],
    metrics: [['open questionnaire items', (g) => `${g.int(4, 38)}`, '0'], ['days to answer a questionnaire', (g) => `${g.int(4, 19)}`, '5'], ['accounts with admin access', (g) => `${g.int(5, 12)}`, '4']],
    issues: ['an answer that did not match the backup schedule', 'a former contractor with access to staging', 'a shared password in a document', 'a retention answer that said 60 days'],
    devices: ['the questionnaire from Ironbark', 'the access list', 'the staging account list'],
    cuts: ['a formal audit this year', 'customer-managed keys'],
  },
  {
    key: 'hiring', hub: 'hiring-backend-engineer', title: 'Hiring a backend engineer', owner: 'Dana Wolfe', dir: 'hiring', ph: 0.5, people: ['Dana Wolfe', 'Ines Duarte'],
    customers: [],
    goal: 'Hire a second backend engineer in Q1 so the sync service has two owners.',
    topics: ['backend role', 'interview scorecard', 'take-home exercise', 'sourcing list', 'referral bonus', 'onboarding plan', 'salary bands', 'reference questions', 'candidate pipeline', 'interview training'],
    kinds: ['plan', 'notes', 'draft', 'checklist', 'review'],
    metrics: [['candidates in the pipeline', (g) => `${g.int(6, 31)}`, '20'], ['days from first call to offer', (g) => `${g.int(16, 44)}`, '21'], ['interview hours per week', (g) => `${g.int(4, 15)}`, 'under 8']],
    issues: ['a candidate who got two different exercise briefs', 'a scorecard with no written notes', 'an interview that ran 30 minutes over'],
    devices: ['the pipeline sheet', 'the job post'],
    cuts: ['a second take-home', 'a panel interview'],
  },
  {
    key: 'success', hub: 'customer-success', title: 'Customer success', owner: 'Sam Ito', dir: 'success', ph: 0.45, people: ['Sam Ito', 'Sam Ito'],
    customers: ['globex', 'tallgrass-logistics', 'harbor-and-pine', 'bramble-foods', 'corvid-labs', 'quillfield-agency', 'copperline-legal'],
    goal: 'Every beta team converts to paid at launch, and someone notices within a week when a team stops saving notes.',
    topics: ['health scores', 'quarterly reviews', 'renewal plan', 'case study drafts', 'reference program', 'beta exit survey', 'champion map', 'expansion plays', 'onboarding checklist', 'usage reports'],
    kinds: ['plan', 'notes', 'review', 'numbers', 'draft'],
    metrics: [['teams with a healthy score', (g) => `${g.int(8, 13)} of 14`, '12 of 14'], ['teams with no saved note in 10 days', (g) => `${g.int(1, 4)}`, '0'], ['onboarding calls per week', (g) => `${g.int(2, 9)}`, '6']],
    issues: ['a team whose admin left the company', 'a usage report sent to the wrong person', 'a renewal date missing from the sheet'],
    devices: ['the health score sheet', 'the beta team list'],
    cuts: ['automated health emails', 'a customer portal'],
  },
  {
    key: 'analytics', hub: 'analytics', title: 'Analytics', owner: 'Lena Brook', dir: 'analytics', ph: 0.5, people: ['Lena Brook'],
    customers: [],
    goal: 'One set of numbers that the team, the board and the investor updates all read the same way.',
    topics: ['event tracking plan', 'weekly metrics dashboard', 'retention cohorts', 'activation definition', 'funnel report', 'data warehouse', 'survey results', 'north star metric'],
    kinds: ['spec', 'notes', 'review', 'numbers', 'questions'],
    metrics: [['weekly active teams', (g) => `${g.int(9, 14)} of 14`, '13 of 14'], ['events with a missing property', (g) => `${g.int(2, 17)} percent`, 'under 2 percent'], ['week four retention', (g) => `${g.int(52, 81)} percent`, '70 percent']],
    issues: ['an event fired twice on page load', 'a cohort table that counted test accounts', 'a dashboard filter that hid two teams'],
    devices: ['the event log', 'the weekly query'],
    cuts: ['a second dashboard tool', 'real-time charts'],
  },
  {
    key: 'fund', hub: 'seed-extension', dir: 'fundraising', ph: 0.15, people: ['Nina Sato', 'Nina Sato', 'Owen Hart'],
    customers: [], topics: ['investor FAQ', 'metrics pack', 'intro list', 'pitch deck', 'cap table', 'board update', 'use of funds', 'reference calls'],
    kinds: ['draft', 'notes', 'checklist', 'review'],
    metrics: [['monthly burn', (g) => `$${g.int(61, 74)}k`, '$70k'], ['months of runway', (g) => `${g.int(12, 15)}`, '18 after the extension'], ['committed paying teams', (g) => `${g.int(2, 5)}`, '10 at launch']],
    issues: ['a number in the deck that did not match the metrics pack', 'an old logo on the first slide'], devices: ['the data room'], cuts: ['a second investor meeting round'],
  },
  {
    key: 'mobile', hub: 'mobile-capture', dir: 'mobile', ph: 0.15, people: ['Rafi Osei'], customers: ['tallgrass-logistics', 'harbor-and-pine'],
    topics: ['recording consent', 'audio upload', 'offline queue', 'phone prototype', 'battery tests'], kinds: ['research', 'notes', 'tests', 'plan'],
    metrics: [['battery used per hour of recording', (g) => `${g.int(6, 19)} percent`, 'under 10 percent'], ['upload time for one hour of audio', (g) => `${g.int(40, 240)} seconds`, '60 seconds']],
    issues: ['a recording that stopped when the screen locked', 'an upload that restarted from zero'], devices: ['an older phone', 'a weak signal in the warehouse'], cuts: ['video', 'live transcription on the phone'],
  },
  {
    key: 'cab', hub: 'customer-advisory-board', dir: 'cab', ph: 0.15, people: ['Eli Moss', 'Mara Quinn', 'Noor Haddad', 'Gus Brandt'], customers: ['globex', 'tallgrass-logistics', 'harbor-and-pine', 'bramble-foods'],
    topics: ['session notes', 'member list', 'roadmap preview', 'feedback log'], kinds: ['notes', 'plan', 'draft'],
    metrics: [['members who attended', (g) => `${g.int(3, 5)} of 5`, '5 of 5']], issues: ['a session that ran over by 20 minutes'], devices: ['the session agenda'], cuts: ['a second session per quarter'],
  },
  {
    key: 'planning', hub: 'q1-planning', dir: 'planning', ph: 0.15, people: ['Dana Wolfe', 'Ada Park'], customers: [],
    topics: ['Q1 budget', 'hiring plan', 'roadmap themes', 'team offsite', 'operating plan'], kinds: ['draft', 'notes', 'review'],
    metrics: [['planned Q1 spend', (g) => `$${g.int(190, 240)}k`, '$220k']], issues: ['two goals with the same owner'], devices: ['the planning sheet'], cuts: ['a fourth goal'],
  },
  {
    key: 'website', hub: 'website-refresh', dir: 'website', ph: 0.15, people: ['Kit Lam'], customers: [],
    topics: ['homepage copy', 'navigation', 'pricing page design', 'docs site', 'page speed'], kinds: ['draft', 'notes', 'review', 'plan'],
    metrics: [['homepage load time on a phone', (g) => `${g.int(18, 61) / 10} seconds`, '2 seconds']], issues: ['a menu that covered the signup button on a phone'], devices: ['a phone', 'the staging site'], cuts: ['a blog redesign'],
  },
];
const CL = Object.fromEntries(CLUSTERS.map((c) => [c.key, c]));
// the workstreams next to each one: a note that links outside its own workstream mostly links to one of these
const NEAR = { atlas: ['infra', 'website'], pricing: ['growth', 'success'], infra: ['atlas', 'security'], support: ['success', 'atlas'], growth: ['website', 'analytics'], security: ['infra'], hiring: ['planning'], success: ['support', 'cab'], analytics: ['growth', 'pricing'], fund: ['planning'], mobile: ['planning'], cab: ['success'], planning: ['hiring', 'fund'], website: ['growth', 'atlas'] };
// notes every part of the company links to
const BRIDGES = ['atlas-launch', 'team-directory'];

const KIND_TITLE = {
  spec: (t) => `${cap(t)} spec`, notes: (t) => `${cap(t)} notes`, plan: (t) => `${cap(t)} plan`, tests: (t) => `${cap(t)} test plan`,
  retro: (t) => `${cap(t)} retro`, research: (t) => `${cap(t)} research`, questions: (t) => `Open questions on ${t}`, options: (t) => `Options for ${t}`,
  numbers: (t) => `${cap(t)} numbers`, faq: (t) => `${cap(t)} FAQ`, checklist: (t) => `${cap(t)} checklist`, review: (t) => `${cap(t)} review`, draft: (t) => `${cap(t)} draft`,
};

// decisions: file name, title, what it is about, the options, the choice, cluster
const DECISIONS = [
  ['offline-mode-read-only', 'Offline mode is read-only at launch', 'offline mode', 'read and write offline, read-only offline, or no offline mode', 'read-only offline', 'atlas'],
  ['weekly-summary-monday', 'The weekly summary email goes out on Monday morning', 'the weekly summary email', 'Friday afternoon, Monday morning, or a day each team picks', 'Monday at 8:00 in the team time zone', 'atlas'],
  ['speaker-labels-opt-in', 'Speaker labels are opt-in per space', 'speaker labels', 'on for everyone, opt-in per space, or opt-in per person', 'opt-in per space, set by the space admin', 'atlas'],
  ['teams-integration-after-launch', 'The Teams integration waits until after launch', 'the Teams integration', 'build it now, build it after launch, or wait for three requests', 'after launch, once Zoom and Google Meet are stable', 'atlas'],
  ['audit-log-90-days', 'Keep the audit log for 90 days', 'the audit log', '30 days, 90 days, or one year', '90 days, with export for longer', 'atlas'],
  ['five-default-templates', 'Ship five default note templates', 'note templates', 'no templates, five defaults, or a template gallery', 'five defaults that admins can edit', 'atlas'],
  ['desktop-updates-weekly', 'Desktop app updates ship weekly', 'the desktop updater', 'daily, weekly, or every two weeks', 'weekly on Wednesday, with fixes any day', 'atlas'],
  ['mentions-email-when-closed', 'Mentions send an email only when the app is closed', 'mentions', 'always email, email when the app is closed, or never email', 'email only when the app is closed for an hour', 'atlas'],
  ['dark-mode-after-launch', 'Dark mode ships after launch', 'dark mode', 'before launch or after launch', 'after launch, in the first month', 'atlas'],
  ['export-markdown-first', 'Data export starts with Markdown files', 'data export', 'Markdown, PDF, or Word', 'Markdown first, PDF next', 'atlas'],
  ['annual-two-months-free', 'Annual plans get two months free', 'annual plans', '10 percent off, two months free, or 20 percent off', 'two months free', 'pricing'],
  ['trial-14-days', 'Trials last 14 days', 'trial length', '7, 14 or 30 days', '14 days, with one extension on request', 'pricing'],
  ['viewers-are-free', 'Viewers are free and only editors count as seats', 'seat counting', 'count every member, count editors only, or a separate viewer price', 'editors only', 'pricing'],
  ['nonprofit-half-price', 'Nonprofits pay half price', 'the nonprofit discount', 'no discount, 30 percent, or half price', 'half price on any plan', 'pricing'],
  ['invoices-over-20-seats', 'Teams over 20 seats can pay by invoice', 'invoice billing', 'cards only, invoices over 20 seats, or invoices for anyone', 'invoices over 20 seats, 30-day terms', 'pricing'],
  ['seven-day-payment-grace', 'Seven days of grace after a failed payment', 'failed payments', 'lock at once, 7 days, or 14 days', '7 days, with three reminder emails', 'pricing'],
  ['prices-in-usd', 'Prices are in US dollars at launch', 'currency support', 'US dollars only, add euros and pounds, or local prices', 'US dollars only', 'pricing'],
  ['backups-every-six-hours', 'Back up the database every six hours', 'nightly backups', 'nightly, every six hours, or continuous', 'every six hours, kept for 30 days', 'infra'],
  ['one-us-region', 'Host in one US region at launch', 'the US data region', 'one US region, two regions, or one region per customer', 'one US region', 'infra'],
  ['weekly-on-call', 'On-call rotates weekly between three people', 'the on-call rota', 'Ben alone, a weekly rotation of three, or a paid service', 'a weekly rotation of Ben, Wen and Ada', 'infra'],
  ['staging-fake-data', 'Staging uses the production schema with fake data', 'the staging environment', 'a copy of production, fake data, or an empty database', 'the production schema with generated data', 'infra'],
  ['logs-30-days', 'Keep application logs for 30 days', 'log retention', '7, 30 or 90 days', '30 days', 'infra'],
  ['no-deploys-after-thursday', 'No deploys after Thursday noon', 'the deploy pipeline', 'deploy any day, no Friday deploys, or no deploys after Thursday noon', 'no deploys after Thursday noon, fixes excepted', 'infra'],
  ['first-response-four-hours', 'First response within four business hours', 'response time targets', 'one hour, four hours, or one business day', 'four business hours', 'support'],
  ['tag-bugs-by-area', 'Tag every bug ticket by product area', 'ticket tags', 'free tags, a fixed list of areas, or no tags', 'a fixed list of nine areas', 'support'],
  ['chen-approves-refunds', 'Chen approves every refund', 'refund handling', 'Fay decides, Chen approves, or a written rule', 'Chen approves until we have a written rule', 'support'],
  ['article-before-reply', 'Write the help article before the saved reply', 'the help center', 'saved reply first, article first, or both at once', 'article first, and the saved reply links to it', 'support'],
  ['weekend-support-launch-week', 'Weekend support only in launch week', 'launch week coverage', 'no weekend support, launch week only, or every weekend', 'launch week only', 'support'],
  ['one-launch-webinar', 'One launch webinar, recorded', 'the launch webinar', 'one live session, three sessions, or a recording only', 'one live session that we record', 'growth'],
  ['newsletter-every-two-weeks', 'The newsletter goes out every two weeks', 'the newsletter', 'weekly, every two weeks, or monthly', 'every two weeks on Thursday', 'growth'],
  ['no-paid-ads-before-50', 'No paid ads before 50 paying teams', 'paid ads', 'start ads at launch, after 50 teams, or never', 'after 50 paying teams', 'growth'],
  ['globex-first-story', 'Globex is the first customer story', 'customer stories', 'Globex, Harbor and Pine, or Quillfield', 'Globex, with Harbor and Pine second', 'growth'],
  ['referral-one-free-month', 'Referrals earn one free month', 'the referral program', 'cash, a free month, or nothing', 'one free month for both teams', 'growth'],
  ['sso-in-team-plan', 'Single sign-on is part of the team plan', 'single sign-on', 'a separate plan, an add-on, or part of the team plan', 'part of the team plan', 'security'],
  ['pen-test-after-launch', 'Book the penetration test for the month after launch', 'the penetration test', 'before launch, the month after, or next year', 'the month after launch', 'security'],
  ['delete-closed-spaces-30-days', 'Delete a closed space after 30 days', 'data retention', 'at once, after 30 days, or after 90 days', 'after 30 days, with an export link', 'security'],
  ['quarterly-access-review', 'Review admin access every quarter', 'access reviews', 'monthly, quarterly, or when someone leaves', 'quarterly, and when someone leaves', 'security'],
  ['backend-role-remote-us', 'The backend role is remote within US time zones', 'the backend role', 'office only, remote in US time zones, or remote anywhere', 'remote in US time zones', 'hiring'],
  ['paid-take-home', 'Pay candidates for the take-home exercise', 'the take-home exercise', 'unpaid, paid, or no take-home', 'paid at a flat $300', 'hiring'],
  ['two-interviewers-per-round', 'Two interviewers in every round', 'the interview scorecard', 'one interviewer, two, or a panel', 'two, who write notes before they talk', 'hiring'],
  ['publish-salary-bands', 'Publish the salary band in every job post', 'salary bands', 'publish, share on request, or keep private', 'publish', 'hiring'],
  ['health-score-three-signals', 'The health score uses three signals', 'health scores', 'one signal, three signals, or a weighted model', 'notes saved, members active, and calendar connected', 'success'],
  ['reviews-over-20-seats', 'Quarterly reviews for teams over 20 seats', 'quarterly reviews', 'every team, teams over 20 seats, or on request', 'teams over 20 seats, others on request', 'success'],
  ['beta-three-months-free', 'Beta teams get their first three months free', 'the renewal plan', 'one month, three months, or a lower price for a year', 'three months free from launch', 'success'],
  ['activation-shared-note', 'Activation means a shared note in week one', 'the activation definition', 'a saved note, a shared note, or a connected calendar', 'a note shared with a teammate in the first seven days', 'analytics'],
  ['metrics-monday-noon', 'Weekly metrics are ready by Monday noon', 'the weekly metrics dashboard', 'Friday, Monday noon, or live', 'Monday noon, from the Sunday night export', 'analytics'],
  ['close-extension-q1', 'Close the extension by the end of Q1', 'the seed extension timeline', 'before launch, end of Q1, or after 50 teams', 'end of Q1', 'fund'],
  ['nina-data-room-access', 'Nina gets access to the data room', 'the data room', 'Owen only, Owen and Nina, or the whole partnership', 'Owen and Nina', 'fund'],
  ['mobile-consent-banner', 'Mobile recording shows a consent banner', 'recording consent', 'a banner, a spoken notice, or both', 'a banner on every phone in the meeting', 'mobile'],
  ['offsite-in-february', 'Hold the team offsite in February', 'the team offsite', 'January, February, or after Q1', 'the second week of February', 'planning'],
  ['docs-own-subdomain', 'The docs move to their own subdomain', 'the docs site', 'a path on the main site or a subdomain', 'a subdomain', 'website'],
];

// recurring meetings and one-off calls: key, app, title, file title, people, cluster, days back
function meetingPlan(d) {
  const S = [];
  const add = (key, app, title, people, cluster, back, hour, file = title) => S.push({ key, app, title, file, people, cluster, back, hour });
  for (let k = 8; k <= 17; k += 1) add(`gada${k}`, 'quorum', 'Ada 1:1', ['Ada Park'], 'atlas', 7 * k, 10, 'Ada 1-1');
  for (let k = 0; k < 15; k += 1) add(`gben${k}`, 'quorum', 'Ben 1:1', ['Ben Ortiz'], 'infra', d.wk(7 * k + 1), 15, 'Ben 1-1');
  for (let k = 0; k < 8; k += 1) add(`gchen${k}`, 'quorum', 'Chen 1:1', ['Chen Li'], 'pricing', d.wk(14 * k + 2), 16, 'Chen 1-1');
  for (let k = 0; k < 12; k += 1) add(`gsup${k}`, 'granola', 'Support weekly', ['Fay Lund', 'Omar Velez'], 'support', d.wk(7 * k + 3), 11);
  for (let k = 0; k < 12; k += 1) add(`geng${k}`, 'quorum', 'Engineering sync', ['Ada Park', 'Hugo Varga'], 'atlas', d.wk(7 * k + 2), 9);
  for (let k = 0; k < 6; k += 1) add(`gdes${k}`, 'quorum', 'Design review', ['Kit Lam'], 'website', d.wk(14 * k + 4), 14);
  for (let k = 0; k < 9; k += 1) add(`ggrow${k}`, 'granola', 'Growth weekly', ['Tess Moreau'], 'growth', d.wk(7 * k + 4), 13);
  for (let k = 0; k < 6; k += 1) add(`gmet${k}`, 'granola', 'Metrics review', ['Lena Brook'], 'analytics', d.wk(14 * k + 5), 10);
  const calls = [
    ['Corvid Labs intro', ['Abel Tran'], 'success', 96], ['Corvid Labs onboarding', ['Abel Tran', 'Sam Ito'], 'success', 61], ['Corvid Labs sync questions', ['Abel Tran', 'Ben Ortiz'], 'atlas', 33],
    ['Quillfield intro', ['Yara Benn'], 'success', 88], ['Quillfield onboarding', ['Yara Benn', 'Sam Ito'], 'success', 54], ['Quillfield feedback call', ['Yara Benn'], 'atlas', 19],
    ['Saltmarsh Studio demo', ['Remy Fox'], 'growth', 26], ['Ironbark Freight discovery', ['Ivo Petrov'], 'success', 40], ['Ironbark security questions', ['Ivo Petrov', 'Theo Grant'], 'security', 23],
    ['Lumen Tutors intro', ['Cleo Vance'], 'pricing', 30], ['Copperline Legal onboarding', ['Hal Whitby', 'Sam Ito'], 'success', 47], ['Copperline retention questions', ['Hal Whitby', 'Ada Park'], 'security', 12],
    ['Bramble Foods check-in', ['Pia Lindqvist'], 'success', 37], ['Harbor and Pine check-in', ['Gus Brandt', 'Sam Ito'], 'success', 29],
  ];
  calls.forEach(([title, people, cluster, back], i) => add(`gcall${i}`, i % 2 ? 'granola' : 'quorum', title, people, cluster, d.wk(back), 13 + (i % 3)));
  [['Security questionnaire review', ['Theo Grant'], 'security', 44], ['Security questionnaire review', ['Theo Grant'], 'security', 16], ['Access review', ['Theo Grant'], 'security', 58]]
    .forEach(([title, people, cluster, back], i) => add(`gsec${i}`, 'quorum', title, people, cluster, d.wk(back), 11));
  [['Backend candidate screen', 62], ['Backend candidate screen', 55], ['Backend take-home review', 41], ['Backend final round', 34], ['Hiring plan check-in', 75]]
    .forEach(([title, back], i) => add(`ghire${i}`, 'quorum', title, i === 3 ? ['Dana Wolfe', 'Ines Duarte', 'Ben Ortiz'] : ['Dana Wolfe', 'Ines Duarte'], 'hiring', d.wk(back), 15));
  [['Investor update', 85, ['Owen Hart', 'Eli Moss']], ['Investor update', 113, ['Owen Hart', 'Nina Sato']], ['Board prep with Eli', 71, ['Eli Moss']], ['Data room review', 49, ['Nina Sato', 'Lena Brook']]]
    .forEach(([title, back, people], i) => add(`gfund${i}`, 'granola', title, people, 'fund', d.wk(back), 16));
  [['Mobile prototype demo', 104], ['Mobile capture wrap-up', 78]].forEach(([title, back], i) => add(`gmob${i}`, 'quorum', title, ['Rafi Osei', 'Ada Park'], 'mobile', d.wk(back), 12));
  return S;
}

const PHANTOMS = ['Launch retro', 'Q2 planning', 'Support SLA v2', 'Billing migration', 'Team handbook', 'API docs', 'Onboarding v3', 'Mobile roadmap', 'Partner program', 'Hiring plan 2027', 'Brand guidelines', 'Data model', 'Search v2', 'Customer journey map', 'Sales playbook', 'Security FAQ', 'Pricing experiments', 'Weekly review template', 'Interview rubric', 'Release calendar', 'Churn analysis', 'Desktop v2', 'Status page runbook', 'Board deck', 'Usage alerts', 'Enterprise plan', 'Help center style guide', 'Design system', 'Engineering principles', 'Globex rollout plan', 'Sync service v2', 'Launch day runbook', 'Q1 OKRs final', 'Offer letter template', 'Investor CRM', 'Competitor teardown', 'Admin guide', 'Retention dashboard', 'Waitlist survey', 'Space limits'];

// knowledge: area, the nouns its notes are about
const KNOWLEDGE = {
  security: ['password policies', 'phishing drills', 'access requests', 'backup restores', 'audit trails', 'incident drills', 'device encryption', 'two-factor setup', 'security training', 'vendor risk reviews'],
  engineering: ['code reviews', 'migration plans', 'flaky tests', 'deploy checklists', 'rollback plans', 'API versioning', 'error messages', 'logging levels', 'background jobs', 'cache invalidation', 'schema changes', 'dependency upgrades', 'load tests', 'performance budgets', 'pull request size', 'on-call handoffs', 'postmortems', 'technical debt lists', 'local development setup', 'test data', 'sync protocols', 'database backups', 'code ownership', 'release branches', 'monitoring dashboards', 'secrets handling', 'build times', 'naming conventions'],
  product: ['product briefs', 'problem statements', 'roadmap reviews', 'feature requests', 'beta programs', 'success metrics', 'scope cuts', 'user stories', 'prioritization', 'launch tiers', 'product principles', 'changelogs', 'opportunity sizing', 'experiment design', 'feedback loops', 'deprecations', 'settings pages', 'empty states', 'onboarding checklists', 'release planning', 'beta feedback', 'pricing pages', 'competitive analysis', 'jobs to be done', 'roadmap themes', 'customer advisory boards'],
  design: ['design reviews', 'interface copy', 'prototypes', 'usability tests', 'design tokens', 'icon sets', 'form layouts', 'error states', 'loading states', 'color contrast', 'type scale', 'spacing rules', 'handoff notes', 'user flows', 'journey maps', 'information architecture', 'design debt', 'motion guidelines', 'accessibility reviews', 'mobile layouts', 'dark themes', 'illustration style', 'design critiques', 'component naming'],
  sales: ['discovery calls', 'demo scripts', 'follow-up emails', 'objection notes', 'pilot proposals', 'procurement steps', 'buyer security reviews', 'champions', 'deal reviews', 'pricing conversations', 'mutual action plans', 'lost deal notes', 'renewal calls', 'reference calls', 'trial follow-ups', 'expansion calls', 'quote approvals', 'sales notes', 'handoffs to success', 'pipeline reviews'],
  support: ['ticket triage', 'saved replies', 'help articles', 'customer bug reports', 'escalations', 'support tone', 'support metrics', 'refund conversations', 'known issues lists', 'incident updates', 'feature request replies', 'onboarding calls', 'support handoffs', 'weekend coverage', 'ticket tags', 'help center search', 'customer surveys', 'apology emails'],
  finance: ['monthly close', 'burn rate', 'runway math', 'budget reviews', 'vendor contracts', 'expense reports', 'software spend', 'payroll calendar', 'revenue recognition', 'customer invoices', 'tax deadlines', 'unit economics', 'cash forecasts', 'board budgets', 'contractor payments', 'pricing math', 'card spend', 'grant applications'],
  people: ['one-on-ones', 'feedback conversations', 'performance reviews', 'new hire onboarding', 'job descriptions', 'interview debriefs', 'offer calls', 'team rituals', 'remote work norms', 'meeting load', 'career ladders', 'time off planning', 'manager handoffs', 'team agreements', 'hiring scorecards', 'reference checks', 'contractor onboarding', 'compensation reviews'],
  writing: ['memos', 'meeting agendas', 'decision records', 'status updates', 'blog drafts', 'email newsletters', 'help center style', 'headlines', 'summaries', 'editing passes', 'plain language', 'release announcements', 'customer emails', 'press notes', 'internal FAQs', 'case studies', 'job posts'],
  operations: ['weekly planning', 'quarterly goals', 'vendor reviews', 'tool audits', 'access lists', 'offboarding', 'file naming', 'document templates', 'calendar hygiene', 'internal surveys', 'office setup', 'team calendars', 'meeting rooms', 'travel booking', 'equipment lists', 'shared inboxes', 'password managers', 'purchase approvals'],
  data: ['metric definitions', 'dashboards', 'cohort tables', 'survey design', 'event naming', 'sample sizes', 'data quality checks', 'SQL style', 'retention curves', 'funnel analysis', 'test readouts', 'weekly reports', 'event schemas', 'chart choices', 'data dictionaries', 'outlier checks', 'query reviews', 'metric changes'],
};
const AREA_CLUSTER = { security: 'security', engineering: 'infra', product: 'planning', design: 'website', sales: 'pricing', support: 'support', finance: 'fund', people: 'hiring', writing: 'growth', operations: 'planning', data: 'analytics' };
const SOURCE_KINDS = ['Book', 'Article', 'Talk', 'Podcast', 'Essay', 'Newsletter'];
const SOURCE_SUBJECTS = ['pricing for small teams', 'the first hundred customers', 'writing for busy readers', 'running remote teams', 'hiring the first engineers', 'shipping weekly', 'customer interviews', 'churn in the first year', 'calm companies', 'founder-led sales', 'onboarding that sticks', 'saying no to features', 'meeting culture', 'small launches', 'software for operations teams', 'measuring retention', 'building trust with buyers', 'sync engines', 'local-first software', 'search relevance', 'support as a product', 'the cost of meetings', 'written decision logs', 'budgeting at seed stage', 'small boards', 'design critique', 'plain product copy', 'on-call without burnout', 'security reviews for startups', 'annual contracts'];
const SOURCE_FOR = ['', ' at seed stage', ' for small teams', ' in practice', ' for founders', ' after launch'];

// sentence pools. Each one is a function of the note's context, so the same pattern reads differently in each note
const CONTEXT = [
  (c) => `${c.P()} asked for a written plan for ${c.t} after the ${c.mo} review.`,
  (c) => `${c.C()} raised ${c.t} on their last call, and ${c.g.int(2, 6)} other beta teams mentioned it in the survey.`,
  (c) => `This note collects what we know about ${c.t} before anyone builds more of it.`,
  (c) => `${cap(c.t)} came up in ${c.g.int(4, 23)} support tickets over the last ${c.g.int(3, 6)} weeks.`,
  (c) => `The first version of ${c.t} went out in ${c.mo} with very little testing.`,
  (c) => { const [a, b] = c.pair(); return `${a} owns ${c.t} for now, and ${b} reviews changes to it.`; },
  (c) => `We need an answer on ${c.t} before ${c.when()}.`,
  (c) => `Nobody has looked at ${c.t} since ${c.mo}, and the notes from then are out of date.`,
  (c) => `The open question for ${c.t} is how much of it has to be ready at launch.`,
  (c) => { const [a, b] = c.pair(); return `${a} wrote the first draft of this on ${c.dow()}, and ${b} added the numbers.`; },
  (c) => `${c.C()} and ${c.C()} both depend on ${c.t} working the way it does today.`,
  (c) => `${cap(c.t)} is on the list for the ${c.hubTitle} work because ${c.reason()}.`,
  (c) => `${c.P()} spent ${c.g.int(2, 5)} days on ${c.t} in ${c.mo} and wrote down what was left.`,
  (c) => `This replaces the notes on ${c.t} from the ${c.mo} planning session.`,
];
const REASONS = ['three beta teams asked for it in the same week', 'support spends time on it every day', 'it blocks the Globex rollout', 'the current version breaks on large spaces', 'it came up in every pricing interview', 'Owen asked about it in the last investor update', 'it is the most common reason a new team stops in week one', 'the launch checklist lists it as open', 'Ada flagged it in the risk register'];
const FINDING = [
  (c) => { const [m, v, goal] = c.metric(); return `${cap(m)} is ${v(c.g)} today. The target is ${goal}.`; },
  (c) => `${c.g.int(3, 12)} of ${c.g.int(13, 14)} beta teams use ${c.t} at least once a week.`,
  (c) => `${c.P()} tested ${c.t} on ${c.g.pick(c.cl.devices)} and found ${c.g.pick(c.cl.issues)}.`,
  (c) => `${c.C()} has ${c.g.int(4, 40)} people who would use ${c.t} every day.`,
  (c) => `Support logged ${c.g.int(3, 19)} tickets about ${c.t} in ${c.mo}, most of them from teams in their first month.`,
  (c) => `The current approach to ${c.t} costs about ${c.g.int(2, 9)} hours of ${c.g.pick(['engineering', 'support', 'my', 'review'])} time each week.`,
  (c) => `${c.g.int(18, 64)} percent of the teams in the last survey put ${c.t} in their top three requests.`,
  (c) => `${c.P()} estimates ${c.g.int(2, 12)} days of work for a first version of ${c.t}.`,
  (c) => `The error rate for ${c.t} was ${c.g.int(2, 40) / 10} percent last week, up from ${c.g.int(1, 9) / 10} percent the week before.`,
  (c) => `We compared ${c.g.int(3, 6)} other tools on ${c.t}, and ${c.g.int(1, 3)} of them leave it to the space admin.`,
  (c) => `On ${c.g.pick(c.cl.devices)}, the worst case for ${c.t} was ${c.g.pick(c.cl.issues)}.`,
  (c) => `${c.P()} read through ${c.g.int(12, 60)} notes from the beta and found ${c.t} mentioned in ${c.g.int(4, 11)} of them.`,
  (c) => `The ${c.mo} numbers for ${c.t} were better than the plan by ${c.g.int(3, 20)} percent, mostly because of ${c.C()}.`,
  (c) => `Nothing about ${c.t} has changed since ${c.mo}, apart from the copy.`,
];
const PROPOSAL = [
  (c) => `Ship ${c.t} behind a setting, off by default, for the first ${c.g.int(2, 6)} weeks.`,
  (c) => `Start ${c.t} with ${c.C()} and ${c.C()}, then open it to every beta team.`,
  (c) => `Keep the current ${c.t} behaviour for existing spaces and use the new one for new spaces.`,
  (c) => `${c.P()} writes the ${c.t} ${c.g.pick(['outline', 'spec', 'one-pager', 'test list', 'rollout steps'])} by ${c.when()}.`,
  (c) => `Leave ${c.g.pick(c.cl.cuts)} out of the first version of ${c.t}.`,
  (c) => `Measure ${c.metric()[0]} for two weeks before and after the ${c.t} change.`,
  (c) => `Ask ${c.P()} to read the ${c.t} copy before it goes live.`,
  (c) => `Write the help article for ${c.t} at the same time as the build.`,
  (c) => `Add ${c.t} to the ${c.g.pick(['launch checklist', 'Q1 plan', 'risk register', 'weekly status'])} so it gets an owner and a date.`,
  (c) => `Run the ${c.t} change on the internal vault for ${c.g.int(3, 10)} days first.`,
  (c) => `Give ${c.t} a limit of ${c.g.int(2, 8) * 5} per space at first and raise it with data.`,
  (c) => { const [a, b] = c.pair(); return `Pair ${a} and ${b} on ${c.t} for the first ${c.g.int(2, 4)} days.`; },
  (c) => `Put ${c.t} on the agenda for the next ${c.series()}.`,
];
const QUESTION = [
  (c) => `What happens to ${c.t} when a space has more than ${c.g.int(3, 12) * 10} members?`,
  (c) => `Who decides when ${c.t} is good enough to ship?`,
  (c) => `Does ${c.C()} need ${c.t} before their trial ends in ${c.moNext}?`,
  (c) => `Is ${c.g.int(3, 10)} days a realistic estimate for ${c.t}, given the other launch work?`,
  (c) => `${c.P()} worries that ${c.t} adds to the support load in launch week.`,
  (c) => `How should the pricing page describe ${c.t}, if it mentions it at all?`,
  (c) => `Should teams on the free tier get ${c.t}?`,
  (c) => `What does ${c.P()} need from us to finish the ${c.t} review?`,
  (c) => `Can ${c.t} wait until ${c.moNext} without hurting the Globex rollout?`,
  (c) => `Which numbers would tell us ${c.t} is working, a month after launch?`,
];
const TASK = [
  (c) => `${c.F()}: write up the ${c.t} findings`,
  (c) => `${c.F()}: benchmark ${c.t} on ${c.g.pick(c.cl.devices)}`,
  (c) => { const [a, b] = c.pair(); return `${first(a)}: send the ${c.t} ${c.g.pick(['draft', 'numbers', 'plan', 'questions'])} to ${first(b)}`; },
  (c) => `${c.F()}: review the ${c.t} ${c.g.pick(['copy', 'spec', 'test list', 'help article'])}`,
  (c) => `${c.F()}: check ${c.t} with ${c.C()}`,
  (c) => `${c.F()}: estimate ${c.t} for the ${c.g.pick(['launch', 'Q1 plan', 'next sprint'])}`,
  (c) => `${c.F()}: list the open ${c.t} bugs`,
  (c) => `${c.F()}: update the ${c.hubTitle} note with the ${c.t} status`,
  (c) => `Ask ${c.F()} about ${c.t} in the next ${c.series()}`,
  (c) => `${c.F()}: draft the ${c.t} announcement for the newsletter`,
  (c) => `${c.F()}: export the ${c.metric()[0]} numbers for ${c.mo}`,
  (c) => `${c.F()}: book 30 minutes with ${c.C()} on ${c.t}`,
];
const DISCUSS = [
  (c) => { const [a, b] = c.pair(); return `${a} argued for ${c.optA}. ${b} preferred ${c.optB}, mostly because ${c.reason()}.`; },
  (c) => `${c.F()} had numbers from ${c.C()}: ${c.g.int(3, 30)} people, ${c.g.int(2, 9)} meetings a day, and ${c.g.int(1, 5)} complaints about ${c.t} in a month.`,
  (c) => `We spent most of the time on ${c.t} and had no time left for the rest of the agenda.`,
  (c) => `${c.F()} raised the cost of ${c.t}: about ${c.g.int(2, 12)} days now and some upkeep every month after.`,
  (c) => `The group agreed that ${c.t} needs a written owner before anything else happens.`,
  (c) => `${c.F()} asked whether ${c.C()} would notice if ${c.t} came two weeks later. Probably yes.`,
  (c) => `${c.F()} showed ${c.g.pick(c.cl.issues)} and explained how it was found.`,
  (c) => `Most of the disagreement on ${c.t} was about timing, and everyone agreed on the direction.`,
  (c) => `${c.F()} will check with ${c.C()} before we change ${c.t}.`,
  (c) => `We looked at the ${c.mo} numbers for ${c.t} together and ${c.F()} explained the drop in the second week.`,
  (c) => { const [a, b] = c.pair(); return `${first(a)} thinks ${c.t} is ${c.g.int(2, 5)} days of work. ${first(b)} thinks it is closer to ${c.g.int(6, 12)}.`; },
  (c) => `${c.F()} shared a short demo of ${c.t} on ${c.g.pick(c.cl.devices)}.`,
];
const OUTCOME = [
  (c) => `${c.F()} updated the ${c.t} ${c.g.pick(['spec', 'help article', 'settings page', 'checklist'])} the same week.`,
  (c) => `No team has complained about ${c.t} since the change.`,
  (c) => `${c.C()} asked about ${c.t} once more and accepted the answer.`,
  (c) => `We review ${c.t} again one month after launch, with the ${c.metric()[0]} numbers.`,
  (c) => `${c.F()} wrote a help article on ${c.t} so support can point to it.`,
  (c) => `The ${c.metric()[0]} numbers have not moved since the decision.`,
];
// knowledge rules: about one noun phrase, k
const RULE = [
  (c) => `Decide who owns ${c.k} before any work starts.`,
  (c) => `Keep ${c.k} to one page, since the longer versions of ${c.k} did not get read.`,
  (c) => `Review ${c.k} every ${c.g.pick(['month', 'quarter', 'six weeks', 'two weeks'])} and delete what nobody used.`,
  (c) => `Put a date on every change to ${c.k}.`,
  (c) => `Start ${c.k} from the last real example, then generalize.`,
  (c) => `Ask ${c.g.pick(['two', 'three'])} people to review ${c.k} before anything is shared.`,
  (c) => `Use the same template for ${c.k} every time so the results compare.`,
  (c) => `Link ${c.k} from the project note so people can find it.`,
  (c) => `Give ${c.k} ${c.g.int(2, 6) * 5} minutes at most.`,
  (c) => `If a round of ${c.k} goes badly twice, write down why before trying again.`,
  (c) => `Keep a short list of open questions at the top of ${c.k}.`,
  (c) => `Share ${c.k} in writing first, then meet to discuss.`,
  (c) => `Name one person who can say no on ${c.k}.`,
  (c) => `Write ${c.k} for someone who joined last week.`,
  (c) => `If the plan for ${c.k} changes more than ${c.g.int(3, 6)} times in a quarter, the first version was rushed.`,
];
const LEARNED = [
  (c) => `We first wrote this down in ${c.mo}, after ${c.P()} had the same problem with ${c.k} twice in one week.`,
  (c) => `${c.P()} keeps this note current. The last real change was in ${c.mo}.`,
  (c) => `Most of this comes from the ${c.hubTitle} work, where ${c.k} took more time than we planned.`,
  (c) => `Before this, ${c.k} lived in ${c.g.pick(['a shared document', 'one person\'s head', 'Slack threads', 'an old wiki'])}, and nobody could find the latest version.`,
  (c) => `The one rule that held every time is to write ${c.k} down on the day the work happens.`,
  (c) => `We tried a longer version of the ${c.k} note in ${c.mo}, and it went back to a short list after nobody read past the first screen.`,
  (c) => { const [a, b] = c.pair(); return `${a} and ${b} disagree on how strict to be with ${c.k}. For now the list above is the default.`; },
  (c) => `It takes about ${c.g.int(10, 45)} minutes the first time and less after that.`,
  (c) => `${c.C()} asked how we handle ${c.k}, and this note is what we sent them.`,
  (c) => `A good test: could someone new follow ${c.k} without asking a question? If not, it needs another pass.`,
  (c) => `We changed this twice in ${c.mo}. Both changes came from ${c.g.pick(['a support ticket', 'a launch sync', 'a 1:1 with Ada', 'a customer call', 'the beta survey'])}.`,
  (c) => `Use this as a starting point for ${c.k}; small changes for one project are fine when the project note says what changed.`,
];
const TAKEAWAY = [
  (c) => `The author argues that ${c.k} matters most in the first year, before habits set in.`,
  (c) => `Teams that review ${c.k} every month report fewer surprises at the end of the quarter.`,
  (c) => `The main example is a company of ${c.g.int(6, 40)} people that rewrote its approach to ${c.k} after losing two customers.`,
  (c) => `Measure ${c.k} with one number that everyone can repeat.`,
  (c) => `Write the decision about ${c.k} down the same day, with the reason.`,
  (c) => `The ${c.k} chapter gives ${c.g.pick(['three', 'four', 'two'])} examples of small teams that copied big-company habits too early.`,
  (c) => `The section on ${c.k} has a checklist of ${c.g.int(5, 12)} questions to ask before starting.`,
  (c) => `Most of the advice on ${c.k} comes down to doing less, more often.`,
  (c) => `The weakest part is the section on ${c.k}, which assumes a sales team of ten.`,
];
const APPLY = [
  (c) => `This is close to how we already handle ${c.k}, apart from the ${c.g.pick(['monthly review', 'written owner', 'one-number rule', 'short checklist', 'Friday check'])}.`,
  (c) => `${c.P()} recommended this in ${c.mo}. The part on ${c.k} changed how we run the ${c.series()}.`,
  (c) => `Worth reading again before the next planning cycle, mostly for ${c.k}.`,
  (c) => `I shared the ${c.k} section with ${c.P()}, who wants to try it on the ${c.hubTitle} work.`,
  (c) => `Some of it does not fit a team our size. The parts on ${c.k} do.`,
];

const LOG = [
  (c) => `Reviewed ${c.docRef()}.`,
  (c) => `Call with ${c.P()} about ${c.t}.`,
  (c) => `Answered ${c.g.int(3, 14)} emails from beta teams.`,
  (c) => `Read ${c.F()}'s notes on ${c.t}.`,
  (c) => `Updated the ${c.hubTitle} status.`,
  (c) => `Paired with ${c.F()} on ${c.t}.`,
  (c) => `Lunch with ${c.F()}.`,
  (c) => `Went through the support inbox with Fay. ${c.g.int(4, 19)} open tickets.`,
  (c) => `Wrote comments on ${c.docRef()}.`,
  () => `Planned the week.`,
  (c) => `Prepared for the ${c.series()}.`,
  (c) => `Short call with ${c.C()} about ${c.t}.`,
  () => `Cleared the inbox.`,
  (c) => `Looked at the ${c.metric()[0]} numbers with ${c.F()}.`,
  () => `Interview prep for the backend role.`,
  (c) => `Wrote the agenda for the ${c.series()}.`,
];
const EOD = [
  (c) => `${cap(c.t)} took longer than planned.`,
  (c) => `Good day. ${c.F()} finished the ${c.t} draft.`,
  () => `Too many meetings. Nothing written.`,
  (c) => `${c.C()} is the account I think about most this week.`,
  (c) => `Tired. ${cap(c.t)} is still open.`,
  () => `Closed more than I opened today.`,
  (c) => `The ${c.metric()[0]} number is the one I keep checking.`,
  () => `Keep tomorrow morning free for writing.`,
];
const SCRAP = [
  (c) => `Idea: ${c.t} for teams with more than one space`,
  (c) => `Ask ${c.F()} why ${c.t} behaves differently on ${c.g.pick(c.cl.devices)}`,
  (c) => `${c.C()} mentioned ${c.t} again`,
  (c) => `Could ${c.t} share code with the ${c.g.pick(['weekly summary', 'search index', 'admin console', 'help center'])}?`,
  (c) => `Check what ${c.g.int(2, 4)} other tools do for ${c.t}`,
  (c) => `${cap(c.t)}: someone should own this`,
  (c) => `Number to find: ${c.metric()[0]} for ${c.mo}`,
  (c) => `Remember to thank ${c.F()} for the ${c.t} work`,
];

// the generated notes, to add to the hand-written files. files are the notes so far, by path; meetings the
// hand-written meeting list from buildMeetings
export function buildBulk(now, f, files, meetings) {
  const g = generator(20261201);
  const d = dates(now);
  const out = {};
  const taken = new Set(Object.keys(files).map((r) => r.split('/').pop().replace(/\.md$/, '').toLowerCase()));
  const used = new Map();
  // sentences from a pool: each pattern once per list, and a sentence already in two other notes is drawn again
  const fill = (fn, c) => { for (let i = 0; i < 6; i += 1) { const s = fn(c); if ((used.get(s) ?? 0) < 2) return s; } return null; };
  const take = (s) => { used.set(s, (used.get(s) ?? 0) + 1); return s; };
  const says = (pool, c, n) => { const out = []; for (const fn of g.shuffle(pool)) { if (out.length >= n) break; const s = fill(fn, c); if (s) out.push(take(s)); } return out; };
  const say = (pool, c) => says(pool, c, 1)[0] ?? take(pool[0](c));
  const P = f('projects'), K = f('knowledge'), I = f('inbox');
  const monthOf = (back) => MONTHS[new Date(now - back * DAY).getUTCMonth()];
  const name = (base) => `[[${base}]]`;
  // two different people: the first from `a`, the second from `b`
  const pairOf = (a, b) => { const x = g.pick(a); const rest = b.filter((y) => y !== x); return [x, rest.length ? g.pick(rest) : 'Ada Park']; };

  // the catalog first, so notes can link to notes generated after them
  const docs = [];
  const add = (n) => { taken.add(n.base.toLowerCase()); docs.push(n); return n; };
  const fresh = (base) => !taken.has(base.toLowerCase());

  for (const cl of CLUSTERS) {
    if (cl.title) add({ type: 'hub', cl, base: cl.hub, title: cl.title, rel: `${P}/${cl.hub}.md`, back: g.int(90, SPAN) });
    for (const t of cl.topics) {
      const n = g.chance(0.55) ? 1 : g.chance(0.73) ? 2 : 3;
      for (const kind of g.sample(cl.kinds.filter((k) => !(k === 'tests' && /test/.test(t))), n)) {
        const title = KIND_TITLE[kind](t);
        const base = slug(title);
        if (fresh(base)) add({ type: 'doc', cl, kind, t, title, base, rel: `${P}/${cl.dir}/${base}.md`, back: g.int(2, SPAN - 5) });
      }
    }
  }
  for (const [base, title, t, options, choice, k] of DECISIONS) if (fresh(base)) add({ type: 'decision', cl: CL[k], base, title, t, options, choice, rel: `decisions/${base}.md` });
  for (const m of meetingPlan(d)) {
    const date = d.day(m.back);
    const rel = `${f('meetings')}/${m.app}/${date} ${m.file}.md`;
    if (files[rel] || out[rel] || docs.some((x) => x.rel === rel)) continue;
    add({ type: 'meeting', ...m, cl: CL[m.cluster], date, rel, base: `${date} ${m.file}`, t: g.pick(CL[m.cluster].topics) });
  }
  for (const [n, x] of Object.entries(CAST)) add({ type: 'person', name: n, ...x, base: slug(n), rel: `${f('people')}/${slug(n)}.md`, cl: CL[HOME[n] ?? (x.org ? 'success' : 'fund')] });
  for (const [base, x] of Object.entries(CUSTOMERS)) if (x.seats) add({ type: 'customer', base, ...x, rel: `${f('customers')}/${base}.md`, cl: CL.success });
  for (const [area, nouns] of Object.entries(KNOWLEDGE)) {
    for (const k of nouns) {
      const title = g.pick([cap(k), cap(k), `Notes on ${k}`, `How we do ${k}`, `${cap(k)}: what we learned`]);
      const base = slug(title);
      if (fresh(base)) add({ type: 'knowledge', area, k, title, base, rel: `${K}/${base}.md`, cl: CL[AREA_CLUSTER[area]], back: g.int(5, SPAN) });
    }
    const base = `${area}-notes`;
    if (fresh(base)) add({ type: 'moc', area, title: `${cap(area)} notes`, base, rel: `${K}/${base}.md`, cl: CL[AREA_CLUSTER[area]], back: g.int(5, 40) });
  }
  for (const [i, s] of g.sample(SOURCE_SUBJECTS.flatMap((s) => SOURCE_FOR.map((x) => s + x)), 70).entries()) {
    const kind = SOURCE_KINDS[i % SOURCE_KINDS.length];
    const base = `src-${slug(s)}`;
    if (fresh(base)) add({ type: 'source', kind, k: s.split(/[:]| at | for | in | after /)[0], title: `${kind}: ${s}`, base, rel: `${K}/${base}.md`, cl: g.pick(CLUSTERS.slice(0, 9)), back: g.int(5, SPAN) });
  }
  // a list note for each of the two biggest existing hubs, as people keep them
  // a list of documents for each workstream whose project note was written by hand, as people keep them
  for (const [k, what] of [['atlas', 'the Atlas launch'], ['pricing', 'Pricing v2'], ['fund', 'the seed extension'], ['mobile', 'mobile capture'], ['cab', 'the advisory board'], ['planning', 'Q1 planning'], ['website', 'the website refresh']]) {
    const base = `${CL[k].dir}-documents`;
    add({ type: 'list', cl: CL[k], what, title: `${cap(CL[k].dir)} documents`, base, rel: `${P}/${CL[k].dir}/${base}.md`, back: g.int(2, 12) });
  }
  add({ type: 'directory', cl: CL.planning, title: 'Team directory', base: 'team-directory', rel: `${f('company')}/team-directory.md`, back: 20 });
  for (const [base, title] of [['tools-we-use', 'Tools we use'], ['holiday-calendar', 'Holiday calendar'], ['expense-policy', 'Expense policy']]) add({ type: 'company', cl: CL.planning, title, base, rel: `${f('company')}/${base}.md`, back: g.int(30, SPAN) });
  const ARCHIVE = [['launch-plan-summer-draft', 'Launch plan (summer draft)', 'atlas'], ['beta-invite-email-v1', 'Beta invite email v1', 'growth'], ['pricing-survey-july', 'Pricing survey (July)', 'pricing'], ['hiring-plan-spring', 'Hiring plan (spring)', 'hiring'], ['website-copy-v1', 'Website copy v1', 'website'], ['offsite-agenda-june', 'Offsite agenda (June)', 'planning'], ['sync-service-design-v0', 'Sync service design v0', 'infra'], ['competitor-list-may', 'Competitor list (May)', 'pricing']];
  for (const [base, title, k] of ARCHIVE) if (fresh(base)) add({ type: 'archive', cl: CL[k], title, base, rel: `archive/${base}.md`, back: g.int(120, SPAN) });
  // daily notes on the work days that have none yet
  const dailyRels = new Set(Object.keys(files).filter((r) => r.startsWith(`${f('daily')}/`)));
  for (let back = 1; back <= SPAN; back += 1) {
    const w = d.dow(back);
    const rel = `${f('daily')}/${d.day(back)}.md`;
    if (w === 0 || w === 6 || dailyRels.has(rel)) continue;
    add({ type: 'daily', cl: g.pick(CLUSTERS.slice(0, 9)), base: d.day(back), rel, back, title: d.day(back) });
  }
  // inbox scraps: most are never filed or linked
  for (let i = 0; i < 44; i += 1) {
    const cl = g.pick(CLUSTERS.slice(0, 9));
    const t = g.pick(cl.topics);
    const title = g.pick([`Idea ${t}`, `Question on ${t}`, `Scratch ${t}`, `${cap(t)} thoughts`, `From Slack ${t}`, `Call scrap ${t}`]);
    const base = slug(title);
    if (fresh(base)) add({ type: 'inbox', cl, t, title, base, rel: `${I}/${base}.md`, back: g.int(1, 40), loose: i % 3 === 0 });
  }

  // who links where
  const byCluster = new Map();
  for (const n of docs) if (['doc', 'decision', 'meeting', 'hub'].includes(n.type)) (byCluster.get(n.cl.key) ?? byCluster.set(n.cl.key, []).get(n.cl.key)).push(n);
  // every note has a home workstream; most of its links stay there, the rest go to the company-wide notes, the shared
  // leads, a workstream next door, or a note nobody wrote
  const home = new Map();
  for (const n of docs) if (!['inbox', 'daily'].includes(n.type)) (home.get(n.cl.key) ?? home.set(n.cl.key, []).get(n.cl.key)).push(n.base);
  const targets = (n, count) => {
    const cl = n.cl;
    const set = new Set();
    if (count && g.chance(cl.ph)) set.add(cl.hub);
    for (let i = 0; set.size < count && i < count * 6; i += 1) {
      const x = g.r();
      let b;
      // the first links of a note are always to its own workstream, so a note with one or two links belongs there
      if (set.size < 2 || (x >= 0.03 && x < 0.86)) b = g.pick(home.get(cl.key));
      else if (x < 0.03) b = slug(g.pick(cl.people));
      else if (x < 0.868) b = g.pick(BRIDGES);
      else if (x < 0.905) b = g.pick(home.get(g.pick(NEAR[cl.key])));
      else b = g.pick(PHANTOMS);
      if (b && b !== n.base) set.add(b);
    }
    return [...set].map(name);
  };
  const linkCount = (zero, tail) => (g.chance(zero) ? 0 : g.pick(tail));

  // context for the sentence pools
  const ctx = (n, t) => {
    const cl = n.cl;
    const back = n.back ?? 10;
    const c = {
      g, cl, t, k: n.k ?? t, mo: monthOf(back + g.int(0, 25)), moNext: monthOf(Math.max(0, back - 30) - 25),
      hubTitle: cl.title ?? { atlas: 'Atlas launch', pricing: 'Pricing v2', fund: 'seed extension', mobile: 'mobile capture', cab: 'advisory board', planning: 'Q1 planning', website: 'website refresh' }[cl.key],
      P: () => g.pick(cl.people), F: () => first(g.pick(cl.people)), pair: () => pairOf(cl.people, cl.people), C: () => CUSTOMERS[g.pick(cl.customers.length ? cl.customers : CUST)].name,
      metric: () => g.pick(cl.metrics), when: () => g.pick(['the launch sync', 'the end of the month', 'the next pricing review', 'the Globex check-in', 'launch week', 'the Q1 planning meeting', `${WEEKDAYS[g.int(1, 5)]}`]),
      dow: () => WEEKDAYS[g.int(1, 5)], reason: () => g.pick(REASONS),
      series: () => g.pick(['launch sync', 'engineering sync', 'Ada 1:1', 'support weekly', 'growth weekly', 'pricing review', 'Ben 1:1']),
      docRef: () => { const x = g.pick(docs.filter((y) => y.type === 'doc')); return x.title.toLowerCase().startsWith('open') || x.title.startsWith('Options') ? x.title.toLowerCase() : `the ${x.title.charAt(0).toLowerCase()}${x.title.slice(1)}`; },
    };
    return c;
  };
  const bullets = (lines) => lines.map((l) => `- ${l}`).join('\n');
  // puts a few links inside the text and the rest under Related
  const placeLinks = (body, links, related) => {
    if (!links.length) return body;
    const lines = body.split('\n');
    const inline = related ? links.slice(0, g.int(0, Math.min(2, links.length))) : links;
    const rest = links.slice(inline.length);
    const spots = lines.map((l, i) => (/^- (?!\[)/.test(l) ? i : -1)).filter((i) => i >= 0);
    inline.forEach((l, j) => {
      const phrase = g.pick([`See ${l}.`, `More in ${l}.`, `Background in ${l}.`, `Notes in ${l}.`, `Mentioned in ${l}.`, `Tracked in ${l}.`, `Related to ${l}.`]);
      if (spots.length) { const i = spots[(j * 3 + g.int(0, 2)) % spots.length]; lines[i] = `${lines[i]} ${phrase}`; } else lines.push('', phrase);
    });
    let text = lines.join('\n').replace(/\n*$/, '\n');
    if (rest.length) text += `\n## Related\n\n${rest.join(' ')}\n`;
    return text;
  };

  const render = {
    hub(n) {
      const c = ctx(n, n.title.toLowerCase());
      const mine = (byCluster.get(n.cl.key) ?? []).filter((x) => x !== n);
      const list = (type) => mine.filter((x) => x.type === type).map((x) => `- ${name(x.base)}`).join('\n');
      const status = says(FINDING, { ...c, t: g.pick(n.cl.topics) }, 3);
      return `${fm({ type: 'project', status: 'active', owner: n.cl.owner, created: d.day(n.back), updated: d.day(g.int(1, 6)) })}# ${n.title}\n\n## Goal\n\n${n.cl.goal}\n\n## Status\n\n${bullets(status)}\n\n## Documents\n\n${list('doc')}\n\n## Decisions\n\n${list('decision') || '- None yet.'}\n\n## People\n\n${[...new Set(n.cl.people)].map((x) => name(slug(x))).join(' ')}\n\n## Related\n\n[[atlas-launch]]\n`;
    },
    list(n) {
      const mine = docs.filter((x) => ['doc', 'decision', 'meeting'].includes(x.type) && x.cl === n.cl);
      const groups = new Map();
      for (const x of mine) (groups.get(x.kind ?? `${x.type}s`) ?? groups.set(x.kind ?? `${x.type}s`, []).get(x.kind ?? `${x.type}s`)).push(`- ${name(x.base)}`);
      return `# ${n.title}\n\nEvery working document for ${n.what}, by kind. The project note is ${name(n.cl.hub)}.\n\n${[...groups].map(([k, l]) => `## ${cap(k)}\n\n${l.join('\n')}`).join('\n\n')}\n`;
    },
    doc(n) {
      const c = ctx(n, n.t);
      const ask = () => says(QUESTION, c, g.int(2, 3));
      const todo = () => says(TASK, c, g.int(1, 3)).map((x) => `- [${g.chance(0.2) ? 'x' : ' '}] ${x}`).join('\n');
      const status = g.pick(['draft', 'in review', 'agreed', 'in progress', 'done']);
      const parts = [];
      parts.push(says(CONTEXT, c, g.int(2, 3)).join(' '));
      if (['spec', 'options', 'plan', 'draft'].includes(n.kind)) {
        parts.push(`## ${n.kind === 'options' ? 'Options' : 'Proposal'}\n\n${bullets(says(PROPOSAL, c, g.int(3, 5)))}`);
        parts.push(`## What we know\n\n${bullets(says(FINDING, c, g.int(2, 3)))}`);
        parts.push(`## Open questions\n\n${bullets(ask())}`);
      } else if (['retro', 'review'].includes(n.kind)) {
        parts.push(`## What went well\n\n${bullets(says(FINDING, c, 2))}`);
        parts.push(`## What did not\n\n${bullets([say(FINDING, c), say(QUESTION, c)])}`);
        parts.push(`## Changes\n\n${bullets(says(PROPOSAL, c, g.int(2, 3)))}`);
      } else if (n.kind === 'numbers') {
        const [m, v, goal] = c.metric();
        const rows = Array.from({ length: g.int(4, 6) }, (_, i) => `| ${d.day(n.back + 7 * i)} | ${v(g)} |`).join('\n');
        parts.push(`## ${cap(m)}\n\nTarget: ${goal}.\n\n| Week of | Value |\n| --- | --- |\n${rows}`);
        parts.push(`## Reading the numbers\n\n${bullets(says(FINDING, c, g.int(2, 4)))}`);
      } else if (n.kind === 'faq') {
        const qa = says(QUESTION, c, g.int(3, 4)).map((q) => `**${q.endsWith('?') ? q : `${q.replace(/\.$/, '')}?`}**\n\n${say(PROPOSAL, c)}`);
        parts.push(`## Questions\n\n${qa.join('\n\n')}`);
      } else if (n.kind === 'checklist') {
        parts.push(`## Checklist\n\n${says(PROPOSAL, c, g.int(4, 6)).map((x) => `- [${g.chance(0.5) ? 'x' : ' '}] ${x.replace(/\.$/, '')}`).join('\n')}`);
        parts.push(`## Notes\n\n${says(FINDING, c, 2).join(' ')}`);
      } else if (n.kind === 'questions') {
        parts.push(`## Questions\n\n${bullets(says(QUESTION, c, g.int(4, 6)))}`);
        parts.push(`## What we know so far\n\n${bullets(says(FINDING, c, 2))}`);
      } else {
        parts.push(`## Findings\n\n${bullets(says(FINDING, c, g.int(3, 5)))}`);
        parts.push(`## Next\n\n${bullets(says(PROPOSAL, c, g.int(1, 3)))}`);
      }
      if (g.chance(0.8)) parts.push(`## Next steps\n\n${todo()}`);
      const links = targets(n, linkCount(0.37, [1, 2, 2, 3, 4, 6, 8, 10, 12, 15, 18, 24, 30, 36]));
      const head = g.chance(0.62) ? fm({ type: 'doc', project: c.hubTitle, owner: c.P(), status, updated: d.day(n.back) }) : '';
      const body = `# ${n.title}\n\n${head ? '' : `**Status:** ${status}. Last edited ${d.day(n.back)}.\n\n`}${parts.join('\n\n')}\n`;
      return head + placeLinks(body, links, g.chance(0.96));
    },
    decision(n) {
      const src = docs.filter((x) => x.type === 'meeting' && x.cl === n.cl);
      const m = src.length ? g.pick(src) : null;
      n.back = m ? m.back : g.int(10, 120);
      const c = { ...ctx(n, n.t), optA: n.options.split(', ')[0], optB: n.options.split(', ').slice(-1)[0].replace(/^or /, '') };
      const links = [...new Set([...(m ? [name(m.base)] : []), name(n.cl.hub), ...targets(n, g.int(1, 4))])];
      const since = g.chance(0.6) ? `\n## Since then\n\n${says(OUTCOME, c, 2).join(' ')}\n` : '';
      return `${fm({ type: 'decision', date: d.day(n.back), source: m ? 'meeting' : 'discussion', owner: c.P() })}# ${n.title}\n\n**Context** ${say(CONTEXT, c)}\n**Options** ${cap(n.options)}.\n**Choice** ${cap(n.choice)}.\n**Outcome** ${say(OUTCOME, c)}\n\n## Discussion\n\n${says(DISCUSS, c, g.int(3, 4)).join(' ')}\n${since}\n## Related\n\n${links.join(' ')}\n`;
    },
    meeting(n) {
      const c = { ...ctx(n, n.t), P: () => g.pick(n.people), F: () => first(g.pick(n.people)), pair: () => pairOf(n.people, [...n.people, ...n.cl.people]), optA: `a smaller first version of ${n.t}`, optB: `the full ${n.t} work in one go` };
      const t2 = g.pick(n.cl.topics);
      const c2 = { ...c, t: t2 };
      const decided = g.chance(0.3) ? `## Decisions\n\n- ${say(PROPOSAL, c).replace(/\.$/, '')}, agreed.\n\n` : '';
      const actions = [...says(TASK, c, g.int(1, 3)), ...says(TASK, c2, g.int(1, 2))].map((x) => `- [${g.chance(0.35) ? 'x' : ' '}] ${x}`).join('\n');
      const body = `## Summary\n\n${say(DISCUSS, c)} ${g.chance(0.5) ? say(CONTEXT, c2) : ''}\n\n## Discussion\n\n${says(DISCUSS, c, 2).join(' ')} ${say(DISCUSS, c2)}\n\n## Notes\n\n${bullets([...says(FINDING, c, g.int(1, 2)), say(FINDING, c2), say(QUESTION, c)])}\n\n${decided}## Actions\n\n${actions}\n`;
      const people = n.people.filter(() => n.people.length === 1 || g.chance(0.45)).map((x) => name(slug(x)));
      const links = [...new Set([...people, ...(g.chance(0.2) ? [name(n.cl.hub)] : []), ...targets(n, g.int(1, 6))])];
      return { body: placeLinks(body, links.length ? links : [name(slug(n.people[0]))], true), at: d.at(n.back, n.hour) };
    },
    person(n) {
      const c = { ...ctx(n, g.pick(n.cl.topics)), P: () => n.name, F: () => first(n.name), pair: () => pairOf([n.name], n.cl.people) };
      const theirs = docs.filter((x) => x.type === 'meeting' && x.people.includes(n.name)).slice(0, 6).map((x) => `- ${name(x.base)}`);
      const org = n.org ? `\n\nWorks at ${name(n.org)}.` : '';
      return `${fm({ type: 'person', email: email(n.name), ...(n.internal ? { team: 'Acme Notes' } : {}) })}# ${n.name}\n\n## Who\n\n${n.role}${org}\n\n## Background\n\n${n.bg}\n\n## Working together\n\n${says(n.internal ? DISCUSS : CONTEXT, c, 2).join(' ')}\n\n## Open threads\n\n${n.threads.map((x) => `- [ ] ${x}`).join('\n')}\n${theirs.length ? `\n## Meetings\n\n${theirs.join('\n')}\n` : ''}\n## Related\n\n${[name(n.internal ? 'team-directory' : n.org ?? 'seed-extension'), ...targets(n, g.int(1, 3))].join(' ')}\n`;
    },
    customer(n) {
      const c = { ...ctx(n, g.pick(CL.success.topics)), C: () => n.name };
      const calls = docs.filter((x) => x.type === 'meeting' && x.people.includes(n.contact)).map((x) => `- ${name(x.base)}`);
      return `${fm({ type: 'customer', status: n.status, seats: n.seats, contact: n.contact })}# ${n.name}\n\n${n.what}\n\n## Contacts\n\n- ${name(slug(n.contact))}, ${CAST[n.contact].role.replace(/\.$/, '')}\n\n## Notes\n\n${bullets(says(FINDING, { ...c, cl: CL.success }, 3))}\n\n## Open items\n\n${says(TASK, c, 2).map((x) => `- [ ] ${x}`).join('\n')}\n${calls.length ? `\n## Calls\n\n${calls.join('\n')}\n` : ''}\n## Related\n\n[[customers-overview]] ${g.chance(0.5) ? '[[customer-success]] ' : ''}${targets(n, g.int(1, 3)).join(' ')}\n`;
    },
    knowledge(n) {
      const c = ctx(n, n.k);
      const rules = says(RULE, c, g.int(3, 5));
      const body = `# ${n.title}\n\n${bullets(rules)}\n\n## Notes\n\n${says(LEARNED, c, g.int(3, 5)).join(' ')}\n${g.chance(0.4) ? `\n## Example\n\n${say(FINDING, { ...c, t: g.pick(n.cl.topics) })} ${say(LEARNED, c)}\n` : ''}`;
      const links = targets(n, linkCount(0.52, [1, 1, 2, 2, 3, 4, 5, 6, 8, 10]));
      const head = g.chance(0.45) ? fm({ type: 'reference', area: n.area, created: d.day(n.back) }) : '';
      return head + placeLinks(body, links, g.chance(0.95));
    },
    moc(n) {
      const mine = docs.filter((x) => (x.type === 'knowledge' && x.area === n.area));
      return `# ${n.title}\n\nThe ${n.area} notes in one list. Newest at the top of each group.\n\n${bullets(g.shuffle(mine).map((x) => name(x.base)))}\n`;
    },
    source(n) {
      const c = ctx(n, n.k);
      const body = `# ${n.title}\n\nNotes from ${n.kind === 'Article' || n.kind === 'Essay' ? 'an' : 'a'} ${n.kind.toLowerCase()}${g.chance(0.5) ? `, sent by ${c.P()}` : ''}.\n\n${bullets(says(TAKEAWAY, c, g.int(3, 5)))}\n\n## Notes\n\n${says(APPLY, c, g.int(1, 2)).join(' ')} ${says(LEARNED, c, 2).join(' ')}\n`;
      const links = targets(n, linkCount(0.7, [2, 2, 3, 4]));
      return fm({ type: 'source', source: n.kind.toLowerCase(), date: d.day(n.back), created: d.day(n.back) }) + placeLinks(body, links, g.chance(0.8));
    },
    directory(n) {
      return `# ${n.title}\n\n| Person | Role |\n| --- | --- |\n${TEAM.map((x) => `| ${name(slug(x))} | ${(PEOPLE[x]?.role ?? CAST[x].role).split('.')[0]} |`).join('\n')}\n\nAdvisor: ${name('eli-moss')}. Lead investor: ${name('owen-hart')}.\n\nEveryone is on the team calendar. Contractors work set days, listed in their notes.\n`;
    },
    company(n) {
      const c = ctx(n, n.title.toLowerCase());
      return `# ${n.title}\n\n${bullets(says(RULE, { ...c, k: n.title.toLowerCase() }, g.int(4, 6)))}\n\n${says(LEARNED, { ...c, k: n.title.toLowerCase() }, 3).join(' ')}\n`;
    },
    archive(n) {
      const c = ctx(n, g.pick(n.cl.topics));
      return `# ${n.title}\n\nKept for reference. Replaced in ${monthOf(g.int(40, 100))}.\n\n${bullets(says(PROPOSAL, c, g.int(3, 5)))}\n\n${says(CONTEXT, c, 2).join(' ')}\n`;
    },
    daily(n) {
      const c = ctx(n, g.pick(n.cl.topics));
      const other = () => ctx({ cl: g.pick(CLUSTERS.slice(0, 9)), back: n.back }, '');
      const recent = n.back <= 60;
      const onDay = [...meetings.filter((m) => m.date === n.base).map((m) => m.link), ...docs.filter((x) => x.type === 'meeting' && x.date === n.base).map((x) => name(x.base))];
      const parts = [`# ${n.base}`];
      if (onDay.length && g.chance(recent ? 0.5 : 0.2)) parts.push(`## Meetings\n\n${bullets(onDay)}`);
      parts.push(`## Notes\n\n${bullets([say(FINDING, c), ...Array.from({ length: g.int(1, recent ? 3 : 2) }, () => { const o = other(); return say(FINDING, { ...o, t: g.pick(o.cl.topics) }); })])}`);
      const times = Array.from({ length: g.int(3, 5) }, () => `${String(g.int(8, 17)).padStart(2, '0')}:${g.pick(['00', '15', '30', '45', '10', '50'])}`).sort();
      parts.push(`## Log\n\n${bullets(times.map((tm) => { const o = other(); return `${tm} ${say(LOG, { ...o, t: g.pick(o.cl.topics) })}`; }))}`);
      parts.push(`## Tasks\n\n${says(TASK, c, g.int(1, 3)).map((x) => `- [${g.chance(n.back > 14 ? 0.55 : 0.25) ? 'x' : ' '}] ${x}`).join('\n')}`);
      if (recent || g.chance(0.4)) parts.push(`## Plan for tomorrow\n\n${bullets(says(PROPOSAL, other(), g.int(2, 3)).map((x) => x))}`);
      if (g.chance(0.5)) parts.push(`## End of day\n\n${say(EOD, c)}`);
      let text = `${parts.join('\n\n')}\n`;
      if (g.chance(recent ? 0.6 : 0.3)) text = placeLinks(text, targets(n, g.int(2, 5)), true);
      return text;
    },
    inbox(n) {
      const c = ctx(n, n.t);
      const lines = says(SCRAP, c, g.int(2, 6));
      const text = `# ${n.title}\n\n${bullets(lines)}\n${g.chance(0.4) ? `\n${say(FINDING, c)}\n` : ''}`;
      return n.loose ? placeLinks(text, targets(n, g.int(1, 2)), false) : text;
    },
  };

  for (const n of docs) {
    if (n.type === 'meeting') {
      const { body, at } = render.meeting(n);
      out[n.rel] = (n.app === 'quorum' ? quorumMeeting : granolaMeeting)({ ...n, body, at });
    } else out[n.rel] = render[n.type](n);
    if (!out[n.rel].endsWith('\n')) out[n.rel] += '\n';
  }
  return out;
}
