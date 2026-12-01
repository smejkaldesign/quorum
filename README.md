<p align="center">
  <img alt="Quorum" src="app/assets/icon.png" width="112">
</p>

<h1 align="center">Quorum</h1>

<p align="center">
  <strong>One memory for your notes, your meeting notes and your team&rsquo;s knowledge, kept current for you and your AI agents.</strong>
</p>

<p align="center">
  <a href="https://github.com/smejkaldesign/quorum/releases/latest">Download for Mac</a> ·
  <a href="#quickstart">Build from source</a> ·
  <a href="docs/self-hosting.md">Self-host</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="https://quorum.watch">Quorum Cloud</a>
</p>

> **Beta.** Quorum is in a closed beta. Every install, the open-source edition included, asks for an access code on first launch and does nothing until it has one. Request a code at [quorum.watch](https://quorum.watch); it arrives by email once your signup is approved. The open-source edition stays Apache-2.0; the code gate is a setting for the beta period and goes away when the beta does.

<p align="center">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-2f6feb"></a>
  <a href="https://github.com/smejkaldesign/quorum/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/smejkaldesign/quorum/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/smejkaldesign/quorum/releases"><img alt="Release" src="https://img.shields.io/github/v/release/smejkaldesign/quorum?include_prereleases&color=2f6feb"></a>
  <img alt="macOS 26, Apple silicon" src="https://img.shields.io/badge/macOS-26%20%C2%B7%20Apple%20silicon-111111">
</p>

---

## What it is

Quorum combines the knowledge you already have into one memory and keeps it current. It connects to where you work: meeting notes from Granola, Zoom cloud recordings in Quorum Cloud, your calendar, and the folder of notes that Claude Code, Cursor and other agents already read (your Agent OS). Everything is filed as plain markdown in that folder. Nothing is locked in an app database. Questions run through your own Claude Code sign-in, so there is no Quorum model bill.

Quorum also connects your local knowledge to your team's. In Quorum Cloud a team picks a shared folder or git repository as its knowledge base, and you choose which of your notes go into it.

Quorum does not take meeting notes itself. Tools such as Granola already do that, and Quorum imports what they write. Each note lands next to your other notes, links to them, shows who and which agents have read it, and the same folder answers questions a week later.

<table>
  <tr>
    <td width="50%"><img alt="Home: upcoming meetings, recent notes and chats, and the ask bar" src="docs/images/home.png"></td>
    <td width="50%"><img alt="A meeting note imported from Granola, with the source chip and the views count" src="docs/images/meeting-note.png"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Home.</strong> Up next from your calendar, recent meetings, notes and chats, and one place to ask.</sub></td>
    <td align="center"><sub><strong>A meeting note.</strong> Where it came from, who was there, and how many people and agents have read it.</sub></td>
  </tr>
  <tr>
    <td><img alt="Connectors: Granola, the Calendar app, Zoom, Google Meet and Claude Code connected" src="docs/images/connectors.png"></td>
    <td><img alt="Memory: the folder tree and the link graph of the Agent OS" src="docs/images/knowledge.png"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Connectors.</strong> Meeting notes apps, calendars, meeting apps and AI tools, each tagged with where things came from.</sub></td>
    <td align="center"><sub><strong>Memory.</strong> The folder and the link graph of every note, searchable, with the agent's read guard in place.</sub></td>
  </tr>
</table>

<sub>Screenshots show sample data from the app's preview build (<code>app/site-preview/</code>).</sub>

## Features

<table>
  <tr>
    <td width="33%" valign="top"><strong>Connects to where you work</strong><br>Granola meeting notes, the Calendar app and Google Calendar, your notes folder, and Zoom cloud recordings in Quorum Cloud.</td>
    <td width="33%" valign="top"><strong>Keeps itself current</strong><br>Imported notes are filed, linked to related notes, and the notes they touch are updated with what changed.</td>
    <td width="33%" valign="top"><strong>Notes you own</strong><br>Markdown with frontmatter, written into your own folder, with the recording's source and participants recorded.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Team knowledge</strong><br>In Quorum Cloud, a team connects a shared folder or git repository as its knowledge base. Members read it in the Knowledge tab and propose notes through a review queue.</td>
    <td valign="top"><strong>Ask anything</strong><br>Today or a month later, questions run through Claude Code on your Mac with the whole Agent OS as context.</td>
    <td valign="top"><strong>Memory</strong><br>The folder tree, wikilinks, backlinks and a link graph of every note, with link health checks and relinking tools.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Listen</strong><br>For notes of your own, start listening in Quorum. Transcription runs on the Mac. Claude Code gets a <code>quorum</code> MCP server in one click.</td>
    <td valign="top"><strong>Who read it</strong><br>Every note shows how many people and which agents have read it, counted by the read guard and the MCP server.</td>
    <td valign="top"><strong>Guardrails</strong><br>One list of what the agent may not read or say: built-in rules, guards found in your folder that you choose to include, your own rules, and your workspace's. Every rule only denies.</td>
  </tr>
</table>

## Editions

One repository, two editions. The Local edition is the default build and costs nothing to run. The Cloud edition adds the parts that need a server.

| | Local (open source) | Cloud |
|---|---|---|
| License and price | Apache-2.0, free | One paid plan, per seat |
| Manual listening with on-device transcription | Yes | Yes |
| Agent OS: connect a notes folder, the Memory graph, search, read guard, views | Yes | Yes |
| Connectors: Granola, the Calendar app, Claude Code MCP | Yes | Yes |
| Model access | Your Claude Code sign-in, or your own API key in Keychain | Same |
| Managed transcription (cloud speech engine, summary and notes on Quorum's keys) | No | 20 hours a month per seat, more in packs |
| Account, workspaces, members, sync across Macs | No | Yes |
| Zoom cloud recordings and transcripts imported automatically | No | Yes |
| Team knowledge: the Knowledge tab over a shared folder or repository, shared notes, roles, review queue | No | Yes |

The rule behind the split: the open-source edition is the same app with the same features, running on your Mac with your own accounts and keys. Anything that needs a server, a company key or a company account is Cloud. Full table and reasoning in `docs/open-source-strategy.md`.

### Behind feature flags

Quorum used to detect calls and take its own meeting notes. Those features are switched off and their code remains, so they can come back without a rewrite. Flags are read from the relay at `/v1/flags` (global, set in the admin app) and fall back to these defaults:

| Flag | Default | What it turns on |
|---|---|---|
| `meeting-capture` | off | Detecting Zoom, Google Meet and Teams calls, the "meeting detected" prompt, listening automatically, the notice posted in the call chat with STOP and GO, the never-listen list |
| `live-assist` | off | Suggestions and speaker naming during a session |
| `manual-listen` | on | Start listening, the live transcript and the note a session writes, with the running summary |
| `screen-context` | on | While listening, reading names and product words from the front window to help the transcript and the running summary |
| `dictation` | off | Voice typing in the composer (the dictate button and ⌘⇧D) and the Voice typing settings. Needs `manual-listen`. With it off, Settings keeps the Dictionary page, which transcripts use too |

`QUORUM_FLAGS` overrides any of them for a development copy.

## Quickstart

**Download.** Get the DMG from the [latest release](https://github.com/smejkaldesign/quorum/releases/latest): `Quorum-<version>-arm64.dmg` is the free, open-source edition, and `Quorum-Cloud-arm64.dmg` is Quorum Cloud. Drag Quorum to Applications and open it. Quorum checks for updates on its own and shows an Update button when a new version is ready. On first launch Quorum asks for Microphone, Screen and System Audio Recording, Accessibility and Calendar access, then creates `~/Documents/Quorum` or connects a folder you already have.

**Build from source.** You need macOS 26 on Apple silicon, Node 22 or newer, Python 3, the Xcode command line tools, and Claude Code installed and signed in.

```sh
git clone https://github.com/smejkaldesign/quorum.git && cd quorum
cd helper && swift build -c release
cd ../app && npm ci && npm run start
```

`npm run start` builds the renderer and launches a development copy named "Quorum Dev" with a green icon. It runs beside the installed app and keeps out of its folders; `npm run dev:demo` gives it a demo vault (docs/self-hosting.md, Development). The terminal you launch from needs the same permissions as the app in System Settings, Privacy and Security. To try a flagged feature in the dev copy, set `QUORUM_FLAGS`, for example `QUORUM_FLAGS="meeting-capture=1" npm run start`.

| Command | What it does |
|---|---|
| `npm run start` | Local edition from source. No account, no server. |
| `npm run start:cloud` | Cloud edition against your own Supabase project (`docs/self-hosting.md`). |
| `npm run dev:watch`, `npm run dev:watch:cloud` | The same, with the window reloading on every saved renderer edit. Main-process edits still need a restart. |
| `npm run package` | Signed DMG and zip of the Local edition in `app/release/`. |
| `npm run typecheck`, `npm run lint`, `npm test` | The checks CI runs. |

## The Agent OS

Quorum writes into a folder, and the folder is the product. On first launch it creates `~/Documents/Quorum` with starter files, or connects a folder you already have: an Obsidian vault, or a repository with a `CLAUDE.md`.

```
~/Documents/Quorum/
├── CLAUDE.md                 how agents work in here (marks the folder as an agent root)
├── index.md                  one line per note; Quorum reads it first
├── README.md                 what the folder is
├── 00-inbox/                 quick captures
├── 01-daily/                 one note per day
└── 08-meetings/
    ├── quorum/               notes from a listening session you start (source: quorum)
    │   └── 2026-11-09-roadmap-planning.md
    ├── granola/              imported from Granola (source: granola)
    │   └── transcripts/      full transcripts, when "Also import transcripts" is on
    └── zoom/                 Zoom cloud recordings and transcripts (Cloud edition)
```

Quorum finds the folder's layout by two markers: `CLAUDE.md` or `AGENTS.md` marks the agent root, and `.obsidian` marks the vault. Without them Quorum uses the folder you picked. Chat answers by reading your notes with Claude Code's Read, Grep and Glob tools and Quorum's own settings. It does not load the folder's CLAUDE.md, skills, agents or MCP servers, and it does not run the folder's search script. Guard hooks you include on the Guardrails page do run on each read. Live meeting suggestions search Quorum's own index of your notes.

Three things make the folder safe to hand to an agent:

- **Guardrails.** A Claude Code `PreToolUse` hook, shipped with the app, denies reads of secret-looking files, private folders and any note with `confidential:` in its frontmatter. Settings, Guardrails lists these built-in rules, offers the guard hooks and opt-out lists found in your folder for you to include, takes your own rules, and shows every denial. In Cloud, workspace admins add rules that reach every member.
- **Views.** Each note counts the people who opened it in Quorum and the agents that read it through the guard or the MCP server, with the token estimate.
- **Sync is off by default.** In the Local edition nothing leaves the Mac. In Cloud, hidden paths, private folders and confidential notes are skipped even when sync is on.

Session data (recordings' transcripts, chats) lives in `~/Library/Application Support/Quorum/`, outside the folder, and settings in `settings.json` there.

## Connectors

Connectors bring notes in and let agents out. Each note carries its source in frontmatter and shows it as a chip.

**Live today**

| Connector | Category | What it does |
|---|---|---|
| Granola | Meeting notes | Signs in to your Granola account over MCP and imports every meeting note into `08-meetings/granola/`, with transcripts as an option. Syncs every 30 minutes while Quorum runs. |
| Zoom | Meeting apps | Cloud recordings and their transcripts, imported through Quorum Cloud into `08-meetings/zoom/`. |
| Calendar app | Calendar | Reads the Mac's calendars so Home shows what is up next. |
| Google Calendar | Calendar | Reads the calendars you have selected in Google Calendar with your own Google account (read-only scope, PKCE, tokens in Keychain). A build needs a Google OAuth client; `docs/self-hosting.md` says where it goes. |
| Claude Code | AI | One click registers the `quorum` MCP server and CLI on Quorum's own Node runtime. Its tools are listed under [For AI agents](#for-ai-agents). |

**Next**

Wispr Notetaker, Fireflies and Read AI over MCP; Otter, Fathom and tl;dv by API key; Outlook; Codex and Cursor as MCP clients. The library in `app/connectors/library.js` lists every planned connector with its status, and the adapter contract for meeting sources is in `docs/specs/meeting-sources.md`.

## For AI agents

An agent connected to the `quorum` MCP server reads this in the server's instructions, and the `about` tool returns it as JSON (`app/cli/about.mjs`), with what every listed tool returns and when to use it.

- **Data.** Meeting notes are markdown files in the vault's meetings folder, and the files are the source of truth. After filing a note, Quorum appends link lines to the index, the daily note and each people and project note the meeting concerns, in the files Quorum made; a note the person made, `CLAUDE.md` and `AGENTS.md` are never written. Learned facts are a marked list in `learned-facts.md` in one Quorum folder in the vault (`Quorum` unless the person picks or already has another), which the vault can link to. Chats, settings, Memory health findings, the review decision log, the fix journal and the keeper's state and changelog stay in Quorum's data folder on the Mac. The Cloud edition syncs notes both ways with a hosted Postgres database, where knowledge bases live.
- **Memory index.** Quorum derives a knowledge graph and a search index from the vault, in one SQLite database per vault in its data folder on the Mac. It is rebuilt from the vault at any time and updates as notes change. No note text leaves the Mac. `memory_status` says how far the build is.
- **Graph.** Typed nodes (note, person, project, company, meeting, decision, topic, tag, folder) and typed edges (`links_to`, `embeds`, `mentions`, `attended`, `works_on`, `member_of`, `decided_in`, `decision_about`, `about`, `tagged`, `in_folder`, `contradicts`, `supersedes`). Every edge has a provenance (explicit, rule, model or person), its source path and line, and the dates it held. A newer fact supersedes an older one, which stays as history; tools return current facts unless `current` is false. A name that matches several nodes returns the candidates.
- **Search.** `search` is hybrid over the whole vault: keyword (BM25 over SQLite FTS5), local embeddings (bge-small-en-v1.5, on the Mac) and nearness in the graph, merged by reciprocal rank fusion. `search_meetings` is a case-insensitive text match over meeting notes, where every word must appear. `kb_search` is Postgres full-text search with English stemming. Learned facts, chat answers and memory checks use your own model source; Quorum hosts no model.
- **Topics.** Quorum groups the graph into communities with no model (Louvain modularity, each community kept connected, weighted by edge kind and provenance) and names each from its strongest member, shared tags and folder, or with your own model when you turn that on in Settings, Memory. `communities` lists them and `hubs` the most connected nodes; `explain` and `entity` show a node's community. A topic summary is offered in Needs review and written on Approve as a note in the Quorum folder marked `quorum: generated`.
- **Decisions about project X.** One call: `decisions` with `about` X. Each line gives the decision, its date, the note and line it was decided in, and whether a later decision replaced it.
- **Budgets.** `search`, `graph_query`, `graph_path`, `explain`, `entity`, `decisions`, `communities` and `hubs` take `budget` in tokens (default 1,500), return the strongest items first, one line each with its source path and line, and end with a line that says what was left out and the budget that would return everything.
- **Use something else for** the web, calendars and upcoming meetings, and writing to Slack, Notion or GitHub (those tools only read). The memory tools only read; fixes go through Needs review. Notes and lines naming an opted-out customer are withheld.

| Tool | Returns | Use it when |
|---|---|---|
| `entity` | A person, project or company with its meetings, decisions, notes and people | First, for anything about one of them |
| `decisions` | Decisions newest first, with date, source line and what replaced them | Every decision about a project, person or topic |
| `search` | Passages from any note, best first, with path and lines | Any question about the vault, before reading files |
| `graph_query`, `graph_path`, `explain` | Nodes and typed edges with provenance and dates | Who or what connects to something, and why |
| `communities`, `hubs` | Topics in the vault with their hubs and members; the most connected nodes with counts | What the vault is about, and where to start reading |
| `memory_status` | Setup progress, index counts, open gaps | Before trusting the index |
| `search_meetings` | Meeting notes containing every word, best first, with a matching line | An exact word in meeting notes |
| `get_meeting` | One meeting note in full, with any transcript | Reading a hit from search or list |
| `list_meetings` | Filed meeting notes, newest first | Browsing recent meetings or one source |
| `learned_facts` | Model-written fact lines, each citing its meeting | A quick summary of roles and commitments |
| `granola_search` | Granola meetings or transcript passages, live | Your Granola MCP fails, or a meeting is not filed yet |
| `kb_search`, `kb_read`, `kb_list` | Quorum Cloud knowledge base notes | Workspace or team knowledge |
| `about` | This section as JSON, with every tool | Choosing a tool |

Chats (`list_chats`, `get_chat`), the live call (`live_transcript`), `import_meeting`, Memory health (`review_*`, `fix_*`, `memory_check_*`) and the connected Slack, Notion and GitHub read tools are described in `about`. In Terminal, `quorum memory search|graph|path|explain|entity|decisions|communities|hubs|status` runs the same memory tools.

## How it fits together

```mermaid
flowchart LR
  subgraph mac["Your Mac"]
    helper["QuorumHelper (Swift)<br/>listening and dictation, on-device transcription,<br/>calendar"]
    app["Quorum (Electron)<br/>Home, Memory, Knowledge, Connectors"]
    folder[("Agent OS folder<br/>plain markdown")]
    cc["Claude Code<br/>your own sign-in"]
    mcp["quorum MCP server and CLI"]
    helper -- "JSON lines" --> app
    app -- "writes notes" --> folder
    app -- "asks" --> cc
    cc -- "reads through the read guard" --> folder
    mcp --> folder
  end
  subgraph cloud["Quorum Cloud (optional)"]
    db[("Supabase<br/>accounts, workspaces, sync")]
    relay["Relay<br/>managed transcription, Zoom recordings, billing"]
  end
  app -. "Cloud edition" .-> db
  app -. "Cloud edition" .-> relay
```

- `helper/`: the Swift CLI. Audio capture for listening and dictation, transcription, calendar read, and the meeting watcher kept for the flagged meeting-capture feature. It speaks JSON lines over stdin and stdout.
- `app/`: the Electron main process (`main.js`), the React window (`src/`), vault index and link tools, the storage boundary (`store/`), the read guard (`guards/`), the CLI and MCP server (`cli/quorum.mjs`), and the connector library (`connectors/`, `sources/`).
- `app/ee/`: Cloud-only client code (account, sync, members, platform connections). Loaded only when the build sets `QUORUM_EDITION=cloud`; `npm run check:edition` fails the build if anything else imports it.
- `relay/`: the Cloud edition's server. Managed transcription over a websocket, the Zoom connection routes, Stripe billing.
- `supabase/`: migrations for the Cloud schema; also runs as a local stack for development.

## Self-hosting the Cloud edition

The Cloud edition runs against a Supabase project you own, with the relay on any Node host. `docs/self-hosting.md` walks through the project, the migrations, the auth mail template, the relay's environment and the build. The Local edition needs none of it.

## Contributing

Read `CONTRIBUTING.md` for setup, the checks CI runs and the commit style. Contributions need a signed [contributor license agreement](CLA.md); a bot asks on your first pull request. Vulnerabilities go to the address in `SECURITY.md`, never to a public issue.

## License

Quorum is open core.

- Everything outside `app/ee/` is licensed under the [Apache License 2.0](LICENSE). See `NOTICE`.
- Files under `app/ee/` are licensed under the [Quorum Enterprise License](app/ee/LICENSE). They are the Cloud edition's client. You may run them for development and testing; production use needs a Quorum Cloud subscription.

<p align="center">
  <br>
  <a href="https://smejkal.design">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/smejkal-design-dark.svg">
      <img alt="Smejkal Design" src="docs/images/smejkal-design-light.svg" width="56">
    </picture>
  </a>
  <br>
  <sub>Made by Smejkal Design in Portland, Oregon.</sub>
</p>
