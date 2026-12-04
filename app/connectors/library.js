// The connector library: every tool Quorum connects to or plans to, grouped the way Settings › Connectors shows them.
// Shared by the renderer (the library sheet and the connectors list) and the main process (icons). A connector that
// is not built yet is listed with status 'soon' so people can see where Quorum is going; it never offers an action.
//
// kind says what Connect does when it is available:
//   mcp-source   a meeting-notes source over its MCP server (sources/*.js)
//   macos        a permission on this Mac (Calendar)
//   quorum-mcp   registers Quorum's own MCP server in a coding tool (the quorum CLI)
//   oauth        an OAuth app Quorum registers once and every user authorizes; account: true marks the personal
//                connectors in connectors/oauthApps.js (sources/accounts.js), which connect an account before their
//                features ship
export const CATEGORIES = [
  { id: 'meeting-notes', name: 'Meeting notes', blurb: 'Tools that already record your meetings. Their notes land in your meeting notes folder, tagged with where they came from.' },
  { id: 'calendar', name: 'Calendar', blurb: 'Upcoming meetings on Home, a reminder before each one, and the right title and people on every note.' },
  { id: 'meetings', name: 'Meeting apps', blurb: 'Cloud recordings and transcripts from the apps your calls run in.' },
  { id: 'communication', name: 'Communication', blurb: 'Share notes where your team talks and draft follow-ups where you write.' },
  { id: 'crm', name: 'Customers', blurb: 'Send meeting notes to the matching people, companies and deals.' },
  { id: 'tasks', name: 'Project management', blurb: 'Turn action items into tasks and issues.' },
  { id: 'docs', name: 'Docs and storage', blurb: 'Save notes where your documents live.' },
  { id: 'ai', name: 'AI and automation', blurb: 'Give your AI tools your meeting notes, and send notes anywhere with automations.' },
];

// The areas Settings › Connectors groups connectors into, in order: the page lists the ones a person connected under
// these headings, and the library (Add connector) lists every connector the same way
export const AREAS = [
  { id: 'meeting-notes', name: 'Meeting notes', blurb: 'Where your meetings are recorded and summarized.' },
  { id: 'calendar', name: 'Calendar', blurb: 'Upcoming meetings, with the right title and people on every note.' },
  { id: 'files', name: 'Files', blurb: 'Documents and repositories, for your memory and knowledge bases.' },
  { id: 'work', name: 'Work', blurb: 'Where your team talks, tracks work and keeps customers.' },
  { id: 'ai', name: 'AI', blurb: 'AI tools that read your notes through Quorum.' },
];
const AREA_OF_CATEGORY = { 'meeting-notes': 'meeting-notes', meetings: 'meeting-notes', calendar: 'calendar', docs: 'files', communication: 'work', crm: 'work', tasks: 'work', ai: 'ai' };
// GitHub sits with files: Quorum reads repositories into knowledge bases
const AREA_OVERRIDE = { github: 'files' };
export const areaOf = (x) => AREA_OVERRIDE[x.id] ?? AREA_OF_CATEGORY[x.category] ?? 'work';
// the area a library category belongs to, for links that name a category (openConnectors({ library }))
export const areaOfCategory = (cat) => AREA_OF_CATEGORY[cat] ?? (AREAS.some((a) => a.id === cat) ? cat : null);

const c = (id, name, category, domain, description, status = 'soon', kind = 'oauth', extra = {}) => ({ id, name, category, domain, description, status, kind, ...extra });

export const CONNECTORS = [
  // meeting notes
  c('granola', 'Granola', 'meeting-notes', 'granola.ai', 'Notes and summaries from your Granola meetings, kept in sync while Quorum runs.', 'available', 'mcp-source', { source: 'granola', app: 'granola' }),
  // Zoom's My Notes through the person's own agent: the Local edition has no Zoom sign-in, so the agent's Zoom connector reads
  // them (sources/catalog.js, zoom). Connect turns the import on
  c('zoom-notes', 'Zoom My Notes', 'meeting-notes', 'zoom.us', 'Your Zoom My Notes and AI Companion summaries, filed soon after each Zoom call through your agent\'s Zoom connector.', 'available', 'mcp-source', { source: 'zoom', via: 'agent', logo: 'zoom' }),
  c('wispr', 'Wispr Notetaker', 'meeting-notes', 'wisprflow.ai', 'Notes, summaries and transcripts from Wispr Notetaker meetings.', 'soon', 'mcp-source'),
  c('fireflies', 'Fireflies', 'meeting-notes', 'fireflies.ai', 'Notes and transcripts from Fireflies meetings.', 'soon', 'mcp-source'),
  c('read-ai', 'Read AI', 'meeting-notes', 'read.ai', 'Notes and transcripts from Read AI meetings.', 'soon', 'mcp-source'),
  c('otter', 'Otter', 'meeting-notes', 'otter.ai', 'Notes and transcripts from Otter meetings.'),
  c('fathom', 'Fathom', 'meeting-notes', 'fathom.video', 'Notes and transcripts from Fathom meetings.'),
  c('tldv', 'tl;dv', 'meeting-notes', 'tldv.io', 'Notes and transcripts from tl;dv meetings.'),
  // calendar
  c('apple-calendar', 'Calendar app', 'calendar', 'apple.com', 'Reads the calendars you already have in the Calendar app. Upcoming meetings show on Home.', 'available', 'macos'),
  c('google-calendar', 'Google Calendar', 'calendar', 'calendar.google.com', 'Reads the calendars you have selected in Google Calendar, with your own Google account. Upcoming meetings show on Home.', 'available', 'oauth', { account: true }),
  c('outlook', 'Outlook', 'calendar', 'outlook.com', 'See your upcoming meetings, get a reminder before each one, and give every note the right context.'),
  // meeting apps
  c('zoom', 'Zoom', 'meetings', 'zoom.us', 'Quorum listens to your Zoom calls on this Mac and writes the note live. Cloud recordings come next.', 'available', 'meeting-app', { app: 'zoom' }),
  c('google-meet', 'Google Meet', 'meetings', 'meet.google.com', 'Quorum listens to your Meet calls in the browser on this Mac and writes the note live. Cloud recordings come next.', 'available', 'meeting-app', { app: 'meet' }),
  c('teams', 'Microsoft Teams', 'meetings', 'teams.microsoft.com', 'Quorum listens to your Teams calls on this Mac and writes the note live. Cloud transcripts come next.', 'available', 'meeting-app', { app: 'teams' }),
  // communication
  c('slack', 'Slack', 'communication', 'slack.com', 'Connect your Slack account with one sign-in. Sharing meeting notes to a channel comes next.', 'available', 'oauth', { account: true }),
  c('gmail', 'Gmail', 'communication', 'gmail.com', 'Follow-up emails drafted after your meetings, ready to review and send.'),
  // crm
  c('affinity', 'Affinity', 'crm', 'affinity.co', 'Send meeting notes to the matching Affinity records.'),
  c('attio', 'Attio', 'crm', 'attio.com', 'Send meeting notes to the matching Attio people, companies and deals.'),
  c('gainsight', 'Gainsight', 'crm', 'gainsight.com', 'Send meeting notes to Gainsight.'),
  c('hubspot', 'HubSpot', 'crm', 'hubspot.com', 'Send meeting notes to the right HubSpot contact, company or deal.'),
  c('mailchimp', 'Mailchimp', 'crm', 'mailchimp.com', 'Send meeting notes to Mailchimp.'),
  c('pipedrive', 'Pipedrive', 'crm', 'pipedrive.com', 'Send meeting notes to Pipedrive.'),
  c('salesforce', 'Salesforce', 'crm', 'salesforce.com', 'Send meeting notes to Salesforce as Opportunities, Contacts and Tasks.'),
  // project management
  c('asana', 'Asana', 'tasks', 'asana.com', 'Turn action items into Asana tasks.'),
  c('clickup', 'ClickUp', 'tasks', 'clickup.com', 'Turn action items into ClickUp tasks.'),
  c('github', 'GitHub', 'tasks', 'github.com', 'Connect your GitHub account with one sign-in. Quorum gets read-only access to the repositories you choose, for knowledge base imports.', 'available', 'oauth', { account: true }),
  c('jira', 'Jira', 'tasks', 'atlassian.com', 'Turn action items into Jira issues.'),
  c('linear', 'Linear', 'tasks', 'linear.app', 'Turn action items into Linear issues.'),
  c('monday', 'monday.com', 'tasks', 'monday.com', 'Turn action items into monday.com items.'),
  c('trello', 'Trello', 'tasks', 'trello.com', 'Turn action items into Trello cards.'),
  // docs
  c('google-docs', 'Google Docs', 'docs', 'docs.google.com', 'Save meeting notes to Google Docs.'),
  c('google-drive', 'Google Drive', 'docs', 'drive.google.com', 'Connect your Google Drive with one sign-in. Quorum sees only the files it creates or you open with it.', 'available', 'oauth', { account: true }),
  c('notion', 'Notion', 'docs', 'notion.so', 'Connect your Notion workspace with one sign-in. Sending meeting notes to a Notion database comes next.', 'available', 'oauth', { account: true }),
  c('onedrive', 'OneDrive', 'docs', 'onedrive.live.com', 'Save meeting notes to OneDrive.'),
  c('onenote', 'OneNote', 'docs', 'onenote.com', 'Save meeting notes to OneNote.'),
  // ai and automation
  c('claude-code', 'Claude Code', 'ai', 'claude.com', 'Ask about your meetings and write specs, PRs and bug reports from what was said, through the quorum MCP server.', 'available', 'quorum-mcp'),
  c('codex', 'Codex', 'ai', 'openai.com', 'Search your notes, meetings and knowledge bases from Codex through the quorum MCP server. Codex can also run your summaries and notes on your ChatGPT sign-in.', 'available', 'quorum-mcp'),
  c('cursor', 'Cursor', 'ai', 'cursor.com', 'Bring your meeting notes into Cursor through the quorum MCP server.', 'soon', 'quorum-mcp'),
  c('claude', 'Claude', 'ai', 'claude.ai', 'Ask Claude about your meetings: search notes, pull out action items, answer from your history.'),
  c('chatgpt', 'ChatGPT', 'ai', 'chatgpt.com', 'Ask ChatGPT about your meetings: search notes, pull out action items, answer from your history.'),
  c('gemini', 'Gemini', 'ai', 'gemini.google.com', 'Run your summaries and notes on Gemini, with your Antigravity sign-in or a Google API key. Set it up in Settings, AI tools.', 'available', 'ai-tool'),
  c('copilot', 'Microsoft 365 Copilot', 'ai', 'microsoft.com', 'Bring your meeting notes into Microsoft 365 Copilot.'),
  c('figma', 'Figma', 'ai', 'figma.com', 'Bring your meeting notes into Figma.'),
  c('lovable', 'Lovable', 'ai', 'lovable.dev', 'Bring your meeting notes into Lovable.'),
  c('manus', 'Manus', 'ai', 'manus.im', 'Bring your meeting notes into Manus.'),
  c('replit', 'Replit', 'ai', 'replit.com', 'Bring your meeting notes into Replit.'),
  c('v0', 'v0', 'ai', 'v0.dev', 'Bring your meeting notes into v0.'),
  c('grok', 'Grok', 'ai', 'x.ai', 'Bring your meeting notes into Grok.'),
  c('zapier', 'Zapier', 'ai', 'zapier.com', 'Send your meeting notes to thousands of apps with Zapier automations.'),
];

// What connecting a tool enables, as plain statements. Most tools in a category enable the same things; the overrides
// name what is specific. Shown behind the "Enables N features" badge on every tile and row.
const BY_CATEGORY = {
  'meeting-notes': (n) => [`Imports ${n} notes and summaries into your meeting notes folder, tagged source: ${n.toLowerCase()}`, `Keeps importing new ${n} meetings while Quorum runs`, `Uses ${n}'s own recording and AI; Quorum is the knowledge store`, `Lets ${n} keep running as its own system while Quorum stays in sync`],
  calendar: (n) => [`Shows upcoming meetings from ${n} on Home`, 'Gives each note the meeting title and the people in it', 'Reminds you before each meeting'],
  meetings: (n) => [`Listens to ${n} calls on this Mac and writes the meeting note live`, 'Transcribes on this Mac, or with the transcription you chose', `Soon: imports cloud recordings and transcripts from ${n}, covering calls Quorum did not hear`],
  communication: (n) => [`Shares a meeting note to ${n}`],
  crm: (n) => [`Sends meeting notes to the matching people, companies and deals in ${n}`, `Logs the meeting on the ${n} record`],
  tasks: (n) => [`Turns action items into ${n} tasks`, 'Links each task back to the meeting note'],
  docs: (n) => [`Saves meeting notes to ${n}`, 'Keeps a copy where your documents already live'],
  ai: (n) => [`Lets ${n} search your meeting notes and answer from them`, `Pulls action items and decisions into ${n}`],
};
const OVERRIDES = {
  'zoom-notes': () => ['Files your Zoom My Notes and AI Companion summaries as meeting notes', 'Runs soon after each Zoom call on your calendar ends', 'Uses the Zoom connector your agent already has; imports count toward your agent\'s usage', 'Keeps opted-out companies and your never-listen list out'],
  zoom: () => ['Listens to Zoom calls on this Mac and writes the meeting note live', 'Posts Quorum\'s notice in the Zoom chat when it starts listening', 'Transcribes on this Mac, or with the transcription you chose', 'Imports your Zoom AI Companion summaries and My Notes, covering calls Quorum did not hear (Quorum Cloud; the Local edition imports them under Zoom My Notes)'],
  'apple-calendar': () => ['Shows upcoming meetings from the Calendar app on Home', 'Gives each note the meeting title and the people in it', 'Reads on this Mac; nothing leaves it'],
  slack: () => ['Connects your Slack account; the token stays in this Mac\'s Keychain', 'Soon: shares a meeting note to any Slack channel', 'Soon: posts notes from a folder on their own'],
  gmail: () => ['Drafts a follow-up email after each meeting, ready to review and send'],
  'claude-code': () => ['Lets Claude Code search your notes and meetings through the quorum MCP server', 'Writes specs, PRs and bug reports from what was said', 'Runs on this Mac; no server in between'],
  codex: () => ['Lets Codex search your notes, meetings and knowledge bases through the quorum MCP server', 'Runs summaries and notes on your ChatGPT sign-in', 'Runs on this Mac; no server in between'],
  gemini: () => ['Runs summaries and notes on Gemini models', 'Uses your Antigravity sign-in or your own Google API key, kept in this Mac\'s Keychain'],
  cursor: () => ['Lets Cursor search your notes and meetings through the quorum MCP server', 'Writes specs and issues from what was said'],
  zapier: () => ['Sends a meeting note to thousands of apps through a Zap', 'Starts an automation when a note is saved'],
  github: () => ['Connects your GitHub account; the token stays in this Mac\'s Keychain', 'Reads only the repositories where you install the Quorum GitHub App, and never writes to them', 'Soon: imports a private repository as a knowledge base', 'Soon: turns action items into GitHub issues'],
  jira: () => ['Turns action items into Jira issues', 'Links each issue back to the meeting note'],
  linear: () => ['Turns action items into Linear issues', 'Links each issue back to the meeting note'],
  trello: () => ['Turns action items into Trello cards', 'Links each card back to the meeting note'],
  notion: () => ['Connects your Notion workspace; the token stays in this Mac\'s Keychain', 'Soon: sends meeting notes to a Notion database you can sort, filter and build on', 'Soon: keeps the Notion page up to date with the note'],
  'google-drive': () => ['Connects your Google Drive; the token stays in this Mac\'s Keychain', 'Reaches only the files Quorum creates or you open with it', 'Soon: saves meeting notes to Google Drive'],
};
// the lede on a connector's page: what it is and what Quorum does with it, in two short sentences
const ABOUT = {
  'zoom-notes': 'Zoom My Notes holds the notes you and AI Companion take in each meeting. Your agent reads them through its own Zoom connector, and Quorum files each one in your notes folder.',
  granola: 'Granola records and summarizes your meetings. Quorum reads those notes over Granola\'s MCP server and keeps your notes folder in sync every 30 minutes.',
  'apple-calendar': 'Reads the calendars already in the Calendar app. Upcoming meetings show on Home and every note gets its title and people; nothing leaves this Mac.',
  'claude-code': 'Claude Code reads your notes through the quorum MCP server. Ask about meetings and write specs and bug reports from what was said, all on this Mac.',
};
const ABOUT_BY_CATEGORY = {
  'meeting-notes': (n) => `${n} records and summarizes your meetings. Quorum imports those notes into your notes folder, tagged with their source, and keeps them in sync.`,
  calendar: (n) => `${n} holds your schedule. Upcoming meetings show on Home and every note gets its title and people.`,
  meetings: (n) => `Quorum listens to your ${n} calls on this Mac and writes the note live, no account needed. Quorum Cloud also imports ${n}'s cloud recordings and transcripts.`,
  communication: (n) => `${n} is where your team talks. Share a meeting note there in one step and draft follow-ups from what was said.`,
  crm: (n) => `${n} holds your customers and deals. Meeting notes land on the matching people, companies and deals.`,
  tasks: (n) => `${n} tracks your work. Action items from meetings become ${n} tasks, each linked back to its note.`,
  docs: (n) => `${n} stores your documents. Meeting notes save there too, so a copy lives where your team already looks.`,
  ai: (n) => `${n} can search your meeting notes, answer from them, and pull out action items and decisions.`,
};
export const aboutOf = (x) => ABOUT[x.id] ?? (ABOUT_BY_CATEGORY[x.category] ?? (() => x.description))(x.name);

export const featuresOf = (x) => (OVERRIDES[x.id] ?? BY_CATEGORY[x.category] ?? (() => []))(x.name);

// what a person loses while a connector is not connected, shown on its page so leaving one off is an informed choice
const WITHOUT = {
  'zoom-notes': 'Zoom calls Quorum did not hear are not filed. Your agent can still read My Notes through its Zoom connector, but Quorum does not file, link or tidy them, and meeting prep, search and memory in Quorum do not see them.',
  granola: 'New Granola meetings stop reaching your vault. Your agent can still read Granola through its own MCP server, but Quorum does not file, link or tidy those notes, and meeting prep, search and memory in Quorum do not see them.',
  zoom: 'Zoom meetings Quorum did not hear on this Mac are not filed: no AI Companion summaries, no My Notes and no cloud recording transcripts. Quorum also cannot check that My Notes is on before you join a Zoom call.',
  'apple-calendar': 'Home shows no upcoming meetings, notes get no title or attendee list from the invite, meeting prep has nothing to prepare, and the never-listen list cannot match people by the email on the invite.',
  'google-calendar': 'Home shows no upcoming Google Calendar meetings, notes get no title or attendee list from the invite, meeting prep has nothing to prepare, and the never-listen list cannot match people by the email on the invite.',
  'claude-code': 'Claude Code cannot search your meetings, notes or knowledge bases through Quorum. It can still read the vault files directly, without Quorum\'s search, guardrails or opt-out filtering.',
  codex: 'Codex cannot search your meetings, notes or knowledge bases through Quorum, and cannot run summaries on your ChatGPT sign-in.',
};
const WITHOUT_BY_CATEGORY = {
  'meeting-notes': (n) => `New ${n} meetings do not reach your vault, so Quorum's search, meeting prep and memory do not see them.`,
  calendar: (n) => `Upcoming ${n} meetings do not show on Home, and notes get no title or attendee list from the invite.`,
};
// null for a connector whose absence costs nothing yet (one that is not built)
export const withoutOf = (x) => (x.status === 'soon' ? null : WITHOUT[x.id] ?? WITHOUT_BY_CATEGORY[x.category]?.(x.name) ?? null);

export const CONNECTOR_BY_ID = Object.fromEntries(CONNECTORS.map((x) => [x.id, x]));
export const byCategory = (categoryId) => CONNECTORS.filter((x) => x.category === categoryId);

// With meeting capture off (the meeting-capture feature flag, app/notetaker.js) Quorum does not listen to Zoom, Meet
// or Teams calls. Their rows then describe what is left: Zoom's cloud recordings through Quorum Cloud, and the cloud
// imports for Meet and Teams, which are not built yet. The rows above keep the listening copy for when the flag is on.
const CLOUD_ONLY = {
  zoom: { description: 'Imports your Zoom AI Companion summaries, your My Notes and, if you turn it on, transcripts into your notes folder, through your own Zoom account (Quorum Cloud).', status: 'available' },
  'google-meet': { description: 'Will import the transcripts of your Google Meet recordings into your notes folder.', status: 'soon' },
  teams: { description: 'Will import the transcripts of your Teams meetings into your notes folder.', status: 'soon' },
};
const CLOUD_FEATURES = {
  zoom: () => ['Imports your Zoom AI Companion summaries and My Notes as meeting notes (Quorum Cloud)', 'Files transcripts too, only if you turn that on', 'Uses your own Zoom account; everything downloads straight to this Mac', 'New notes arrive when Zoom finishes them'],
};
const CLOUD_ABOUT = (n) => `${n} records your meetings in the cloud. Quorum imports those transcripts into your notes folder through your own ${n} account.`;

// the library as this copy shows it: listening copy with meeting capture on, cloud-import copy with it off
export function connectorsFor({ meetingCapture = false } = {}) {
  if (meetingCapture) return CONNECTORS;
  return CONNECTORS.map((x) => (x.kind === 'meeting-app' && CLOUD_ONLY[x.id] ? { ...x, ...CLOUD_ONLY[x.id], listen: false } : x));
}
export const aboutFor = (x, { meetingCapture = false } = {}) => (x.kind === 'meeting-app' && !meetingCapture ? CLOUD_ABOUT(x.name) : aboutOf(x));
export const featuresFor = (x, { meetingCapture = false } = {}) => (x.kind === 'meeting-app' && !meetingCapture ? (CLOUD_FEATURES[x.id] ?? ((n) => [`Soon: imports ${n} recordings and transcripts`]))(x.name) : featuresOf(x));

// Whether a connector is connected, from what the main process reports: sources (sourcesList), the meeting apps on
// this Mac (meetingProviders), cloud platform accounts (platformsList), the calendar settings and the quorum MCP
// registration. Settings › Connectors and the Up next strip both read it. A meeting app counts as listening once it is
// on, installed and readable; with explicit set it also has to have been turned on by the person (an app that is only
// installed is on by default), and a copy with meeting capture off (listen: false) counts only its cloud account.
export function isConnected(x, live, { explicit = false } = {}) {
  if (x.kind === 'mcp-source') return !!x.source && !!live.sources?.find((s) => s.id === x.source)?.connected;
  if (x.kind === 'meeting-app') {
    if (!x.app) return false;
    const cloud = !!live.platforms?.find((p) => p.id === x.app)?.connected;
    if (x.listen === false) return cloud;
    const p = live.providers?.find((q) => q.id === x.app);
    const listening = !!p && p.enabled && p.installed && p.access !== false && (!explicit || live.added?.[x.app]?.enabled === true);
    return listening || cloud;
  }
  if (x.id === 'apple-calendar') return !!live.cal?.enabled && live.cal.status === 'granted';
  // the personal OAuth connectors (sources/accounts.js); Google Calendar falls back to the calendar status for callers
  // that do not load the account list
  if (x.account) { const a = live.accounts?.find((y) => y.id === x.id); if (a) return !!a.connected; }
  if (x.id === 'google-calendar') return !!live.cal?.google?.connected;
  if (x.id === 'claude-code') return !!live.mcp?.added;
  if (x.id === 'codex') return !!live.codex?.added && !live.codex.error;
  if (x.id === 'gemini') return !!live.gemini;
  return false;
}

// the library categories that let you start a note: meeting apps (Zoom, Meet, Teams) and meeting notes apps (Granola,
// Wispr Notetaker and the rest)
export const NEW_NOTE_CATEGORIES = ['meetings', 'meeting-notes'];

// + New in Up next: at least one of those connectors is signed in, added as a source, or turned on by the person
export const canNewNote = (live, list = CONNECTORS) => list.some((x) => NEW_NOTE_CATEGORIES.includes(x.category) && isConnected(x, live, { explicit: true }));

// the renderer event Settings › Connectors sends after a connect, disconnect or other action, so Up next reloads
export const CONNECTORS_CHANGED = 'quorum:connectors-changed';

// What each path gives when the person's agent also has the provider's own MCP server (connectors/mcpOverlap.js finds
// it): the Quorum connector, and the provider MCP the agent calls. One row per thing a person weighs, with a plain
// answer for each path. A connector that brings notes into the vault (ingest) gets the meeting-memory wording; an
// account connector gets the wording for Quorum's own features. Shown on the connector's row and page in Settings >
// Connections and in the Agent OS step of onboarding.
export const MCP_PATH_ROWS = {
  writes: 'Writes notes into the vault',
  transcripts: 'Full transcripts',
  linked: 'Linked to people, projects and daily notes',
  optouts: 'Opted-out customers withheld',
  home: 'Upcoming meetings on Home',
  features: 'Quorum features',
  live: 'Live lookups',
};
const MCP_PATHS = {
  granola: { ingest: true, rows: { writes: ['Yes (summaries)', 'No'], transcripts: ['Off by default', 'Yes'], linked: ['Yes, by the keeper', 'No'], optouts: ['Yes', 'No'], live: ['No', 'Yes: search, participant filters, screenshots'] } },
  zoom: { ingest: true, rows: { writes: ['Yes (cloud recordings, Quorum Cloud)', 'No'], transcripts: ['Yes', 'Yes'], linked: ['Yes, by the keeper', 'No'], optouts: ['Yes', 'No'], live: ['No', 'Yes'] } },
  'google-calendar': { rows: { home: ['Yes', 'No'], features: ['Meeting titles and people on each note', 'None'], live: ['No', 'Yes'] } },
  notion: { rows: { writes: ['No', 'No'], features: ['Soon: sends meeting notes to a Notion database', 'None'], live: ['No', 'Yes: search and read pages'] } },
  slack: { rows: { writes: ['No', 'No'], features: ['Soon: shares meeting notes to a channel', 'None'], live: ['No', 'Yes: search and read messages'] } },
  'google-drive': { rows: { writes: ['No', 'No'], features: ['Soon: saves meeting notes to Drive', 'None'], live: ['No', 'Yes: search and read files'] } },
  github: { rows: { writes: ['Soon: repositories as knowledge bases', 'No'], features: ['Read-only access to the repositories you choose', 'None'], live: ['No', 'Yes: issues, pull requests and code'] } },
  linear: { rows: { writes: ['No', 'No'], features: ['Soon: turns action items into issues', 'None'], live: ['No', 'Yes: search and change issues'] } },
};
export const MCP_EXPLAIN_INGEST = 'Quorum keeps your meeting memory local. It brings notes from each connector into your vault, then files, links and tidies them so your agent recalls quickly. Your agent uses the provider\'s MCP only when it needs a transcript or a live lookup. Switching note apps means signing in to the new one here; your vault and your agent stay the same.';
export const MCP_RECOMMEND_INGEST = 'Recommended: keep the connector on for ingestion and upkeep, and keep the provider MCP for depth.';
export const MCP_ALONE = 'With no provider MCP, the connector covers both.';
const MCP_EXPLAIN_ACCOUNT = (n) => `Quorum's ${n} connection runs Quorum's own features; your agent uses ${n}'s MCP for live lookups.`;
const MCP_RECOMMEND_ACCOUNT = 'Recommended: keep both on.';

// the table and the copy for one connector, or null when Quorum has no comparison for it
export function mcpPathsOf(x) {
  const p = x && MCP_PATHS[x.id];
  if (!p) return null;
  const rows = Object.entries(p.rows).map(([id, [connector, mcp]]) => ({ id, label: MCP_PATH_ROWS[id], connector, mcp }));
  return {
    title: `Your agent also has ${x.name}'s MCP`,
    ingest: !!p.ingest,
    rows,
    explain: p.ingest ? MCP_EXPLAIN_INGEST : MCP_EXPLAIN_ACCOUNT(x.name),
    recommend: p.ingest ? MCP_RECOMMEND_INGEST : MCP_RECOMMEND_ACCOUNT,
    alone: p.ingest ? MCP_ALONE : null,
  };
}
