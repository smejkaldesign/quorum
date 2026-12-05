# Workspace connectors and team knowledge bases

Status: decided by Eric, 2026-11-12. Extends `team-knowledge.md` and replaces its single "company knowledge source" (migration 0020) with knowledge bases.

## Problem

Quorum no longer takes its own meeting notes. Its value is the knowledge it combines from other tools and keeps current. Today the connectors page lists 48 entries, mixes local automatic detection (Zoom, Meet, Teams) with imports, and has no notion of a team approving a connector. Team knowledge has one source per workspace (sync, a folder, or a git repo), which cannot hold several bodies of knowledge or pull from Google Drive.

## Two connector modes

**Individual.** Every user, solo or on a team, has personal connectors. The page shows the full library of connectors Quorum supports. Connecting is a quick OAuth from the Mac (or an MCP sign-in, as Granola works today). Quorum registers one OAuth app per provider and both editions use it. Tokens stay in the Mac's Keychain. Content lands in the person's own Agent OS folder. No admin is involved.

**Workspace.** A team admin opens Admin > Workspace > Connectors and enables the connectors the organization approves. Enabling one means filling a configuration form: the organization's own OAuth client id and secret, or an API key, plus scope choices. The secret is stored in Supabase Vault, the same way 0006 stores provider keys. Once enabled, the connector appears in every member's list under "From your workspace", and each member runs their own OAuth to reach the content they already have access to. A workspace connector can also be used by a knowledge base admin to attach folders (below).

**Solo users.** A solo user is the owner of a one-person workspace. They never see the workspace form. They see the full library and connect directly. If they later invite a teammate, nothing they connected changes; the Workspace section appears for them as owner.

**On a team, what a member sees:** the individual library minus anything the admin turns off with a "Members may only use approved connectors" switch (on by default for teams). With the switch on, the list shows only workspace-enabled connectors.

### By edition

| | Free (local) | Cloud |
|---|---|---|
| Individual connectors from the Mac (Granola, Calendar, Agent OS folder, Claude Code) | Yes | Yes |
| Individual OAuth connectors (Google, Microsoft, Slack, Notion, Zoom) | Yes, through Quorum's registered apps; tokens stay on the Mac and sync runs on the Mac | Yes; tokens can also be held server-side for background sync |
| Workspace connectors, Admin > Workspace | No | Yes |
| Team knowledge bases | No | Yes |

The free edition keeps its $0 rule. Registering OAuth apps with providers is free. For providers whose token exchange needs a server-held secret (Notion, Slack), the relay performs a stateless code exchange: it swaps the code for tokens, returns them to the Mac and stores nothing. Self-hosters may replace Quorum's client ids with their own.

## The individual Connections page

The first four groups shipped in PR 18. A "From your workspace" group is added for team members once workspace connectors exist.

1. **Your notes**: the Agent OS folder. Connected or Choose folder.
2. **Calendar**: Apple Calendar or Google Calendar.
3. **Meeting notes**: Granola; Zoom cloud recordings with a Cloud badge.
4. **AI**: Claude Code, which powers answers. Required.
5. **From your workspace** (team members only): each enabled workspace connector with Connect for the member's own OAuth.
6. A "More coming" line that opens the full roadmap list.

Removed: Zoom, Google Meet and Teams as local entries (they only existed for call detection, now behind `meeting-capture`), the "Found in your Agent OS" automatic scan as a connector, and any connector that turns on without the person choosing it. Each row has one status: Connected, Not connected, or Needs attention.

## Team knowledge bases

**Structure.** The Knowledge tab holds a tree. Each top-level folder is one knowledge base (KB) with its own admins and readers. Inside, folders nest without limit, the same way Google Drive does.

**Filling a KB in the MVP.** A KB is created empty, from a GitHub repository URL, or from an uploaded zip. Quorum-hosted storage for KBs is a later Cloud option. Connector attachments come after the MVP.

**Hosted by Quorum (Cloud).** Built in migration 0034 and `app/ee/kbHosted.js`. An owner or admin creates a KB as "Hosted by Quorum" in Settings, Admin, Knowledge; its source reads `{ kind: hosted }` and it has no upstream. Roles are reader, editor and admin: editors and admins create, edit, rename, move and delete notes and folders in the Knowledge tab with the note editor, and attach images and PDFs; editors do not change access or delete the KB. The editor role exists on hosted KBs only. A save goes straight to Supabase with the hash the editor opened; when someone saved in between, nothing is written and the newer version comes back with a three-way merge when the two edits touch different lines, and the person picks the merge, keeps their text, or takes the newer version. Notes live nowhere else first: pull sync writes every hosted note, the author's own included, to the workspace folder, and a trigger refuses any other write to them. Hosted notes have no review-queue row, so a deleted note keeps its KB and every reader's pull receives the deletion; deleting an account hands its hosted notes to the workspace's owner. A note's path follows its KB, folders and title, and renaming the KB or a folder, or moving or deleting a folder, moves its notes in the same transaction; two notes of one folder cannot share a title. Files sit in the private `kb-files` bucket at `<workspace>/<kb>/<note>/<file id>.<ext>` (the name people see stays in `kb_files`), linked from the note as `quorum://kb-file/<file id>`: a picture shows inline in the preview, and a PDF opens through a five-minute signed URL and downloads on demand. Each file is up to 25 MB; a workspace stores 2 GB per seat on a paid plan (100 GB on internal), counted by the size Storage reports. Objects of removed files pass through `kb_files_trash`; the app deletes them at once and the relay's sweep (`relay/kbFilesCleanup.js`) deletes what is left, with uploads that never finished after a day. On the free plan a hosted KB is read-only: nothing in it is written or deleted, renaming it and changing its readers stay open, and a workspace owner or admin may still delete it after a confirm. No connector folder syncs into a hosted KB. A hosted KB can belong to a team once teams exist (0035).

**Sources inside a KB.** A KB folder can hold:
- Notes written in Quorum or contributed by members (today's review queue applies).
- **Attachments from a connector.** A KB admin picks a workspace connector (for example Google Drive), then a remote folder or individual files, and attaches them to a KB folder. Quorum syncs them as markdown with a source line on each note. Attaching a folder brings that folder only. Attaching a file brings that file only. Nothing else from the admin's account is attached.
- **Meeting notes.** A KB can be marked as a meetings KB for a team. Meeting notes from members' meeting-notes connectors (Granola today) are saved into it automatically, one folder per month. Each note has a "keep private" toggle that keeps it out of the team KB. Built in migration 0029 and `app/ee/meetingsKb.js`: a workspace has one team, so it has one meetings KB, made when the team switch turns on and readable by the whole workspace until an admin narrows it. A note recorded in Quorum (Record, Start listening, a call) is shared by default unless it is confidential or the person turned off "Save meeting notes to the team's meetings knowledge base" (Settings, Meetings). A meeting-notes connector account can hold another organization's meetings, so each source account (each Granola account, Zoom) is asked once per workspace whether to share; until the person answers, its notes stay private. The choice per source is editable on Settings, Meetings, with a one-time "Share past meeting notes from this source". Notes from before a default started are left as they were.

**Maintenance.** An attached file inherits agent maintenance: Quorum's maintenance runner can update links, summaries and the index for it. Changes made in the source tool keep flowing in on the next sync. Quorum never writes back to the source tool in v1; agent edits apply to Quorum's copy and are marked as such, and the next upstream change wins with the agent edit kept as a suggestion. Built in migration 0031 and `app/ee/kbUpstream.js`: every sync records the upstream base (the text it wrote from the source) in `kb_note_upstream`, written in the same database call as the note. A row is read only by the admins of the KB its note is in now, and is removed when the note is deleted, made private or taken out of its KB. A note whose text differs from its base, apart from the keys sync sets on its own, was edited in Quorum (by Quorum or by the person; v1 does not tell the two apart). On the next sync, an edited note stays as it is while the source is unchanged; when the source changed, the source's text becomes the note and the edit is merged three ways onto it. An edit that still fits is a ready suggestion that an admin can apply to Quorum's copy from the note view; one that clashes with the source change is kept as a stale suggestion with the older version it was made to, and can be dismissed. A note can hold several suggestions; each is merged again when the source changes, and one is dropped only when the source already holds its change.

**Links between KBs.** Notes can link across KBs with ordinary wiki links. A KB's readers can follow a link only into KBs they can read; otherwise the link shows as restricted.

**Access.** Readers per KB: the whole workspace, chosen teams, or chosen people. A team's meetings KB defaults to that team only; its admin can grant read access to other teams so they can look up decisions. Built in migration 0035 (`app/ee/teams.js`, Settings > Admin > Teams): `teams` and `team_members` (lead or member; a person can be in many teams, and leaving the workspace removes their memberships). A KB with a `team_id` is team-owned: its team always reads it and its leads are its admins, with the workspace owners and admins. A team grant in `kb_access` carries any role (admin, editor, reader). Each team gets a meetings KB readable by that team; a member's meeting notes go to the meetings KB of their meeting team (their only team, the one they pick in Settings > Meetings when they are in several, else the one they joined first), and a member in no team uses the workspace's. Deleting a team turns its KBs into workspace KBs (its meetings KB becomes general) and removes it from every access list. A workspace without teams works as before.

**Use.** Quorum chat answers from every KB the asker can read, with sources cited (the Glean-style experience). The Quorum MCP server and CLI expose the same search and read tools to Claude Code and Codex, under the same permissions.

## Data model

- `workspace_integrations` (new; the 0006 `workspace_connectors` table stays for model provider keys): id, workspace_id, provider (google_drive, google_docs, notion, slack, ...), config jsonb (scopes, domain), secret_id into Vault, enabled, created_by, timestamps. RLS: members read the non-secret columns of enabled rows; owners and admins write through security definer RPCs; secrets never return to a client.
- `member_integrations`: user_id, integration_id, status, last_sync. The member's OAuth tokens for Cloud-side sync are stored in Vault and referenced here. RLS: the user sees their own rows.
- Built in migration 0030 (`app/ee/integrations.js`, `app/ee/src/WorkspaceIntegrations.tsx`, `app/connectors/approval.js`). Each row has a mode: org (one shared identity; an API key or the organization's OAuth client secret in Vault, with an accountable owner and custom scopes in config; members get no personal Connect for it, and a blank secret keeps the stored one only under the same auth method) or personal (each member signs in through the personal OAuth flow). The config has a `mock` key reserved for a later mock mode; no screen offers it yet. Admins read secret status as set or not set and the last four characters. `member_integrations` holds status and last sync only; tokens arrive with the sync worker. `workspaces.approved_connectors_only` starts on and applies while the team switch is on; it governs connectors that reach an outside account (Zoom's cloud import with meeting capture on or off), and leaves the Calendar app permission, Claude Code and listening on the Mac alone. The main process refuses a blocked or org-mode connector on every connect channel (`app/connectors/connectGuard.js`). Connection counts include only current members and enabled personal connectors; turning a connector off, switching it to org, or a member leaving marks the rows disconnected.
- `knowledge_bases`: id, workspace_id, name, kind (general, meetings), team_id null, created_by. `kb_access`: kb_id, principal (workspace, team, user), role (admin, reader).
- `kb_folders`: id, kb_id, parent_id, name, position.
- `kb_attachments`: id, folder_id, integration_id, remote_id, remote_kind (folder, file), attached_by, last_synced_at, cursor. Built in migration 0032 with kb_id, provider (google-drive, github), options (a GitHub branch and folder), status (pending, active, paused, error, needs_auth), error and note_count, which KB admins read; the cursor and the lease stay with the worker. The attaching admin's refresh token sits in Vault behind `kb_sync_grants`, a table no client role can read. The app sends the token to the relay once (`POST /v1/kb-sync/attach`); the relay checks it with the provider and stores it. Disconnecting the provider, removing the last attachment on a grant, or leaving the workspace ends the grant: its Vault secret is deleted, and the worker revokes it with the provider first. A Google grant the admin's Mac shares is never revoked by the relay; the Mac's own Disconnect revokes it when no other Google connector uses it. The worker plans each note with `app/ee/kbUpstream.js` and writes it through the 0031 functions, so an edit Quorum made to a worker-synced note is kept as a suggestion. A workspace whose plan ends has its attachments paused ("The workspace's plan ended") until the plan is active again. The worker is `relay/kbSync/`. Migration 0033 makes an attach idempotent (an attach id the app makes, which the relay answers with the attachment it already made) and lists the relay's own grants for the person who holds them: a GitHub sign-in for synced folders shows on Settings, Connections as "GitHub (synced folders)" with Disconnect, which pauses or removes its synced folders. One note holds each file: a file a synced folder brings in is not added again from the Mac, and the worker does not write a file another admin added.
- Notes gain `kb_id` and `folder_id` (nullable for personal notes). Note RLS becomes "can read the KB" for KB notes.

**Migration from 0020.** `workspaces.team_source` becomes the default KB: kind sync maps to a KB named after the workspace; folder and git sources stay as Mac-side sources attached to that KB. The 0020 RPC stays for one release and then is removed. From 0.4.0 the app reads the source from the default KB in `kb_list` and writes it with `kb_default_source_set(workspace_id, source)` (migration 0036, owners and admins), which also writes `workspaces.team_source` so a 0.3.x app reading the column agrees. 0036 also makes `workspace_team_source_set` call it (same arguments and return value for 0.3.x), gives a default KB to a workspace whose column holds a folder or git source and has none, and refuses to replace an import source (github, zip) on the default KB, which its admins change under Settings › Admin › Knowledge. The app reads the default KB row directly (no default KB reads as Quorum sync) and saves through `kb_default_source_set` only, so a self-hosted database needs 0036. `kb_source_set` (0026) keeps only the import sources. Migration 0052 copies any `team_source` the default KB lacks, stops `kb_ensure_default` and `kb_default_source_set` touching the column, and drops the 0020 RPC and column. Apply it once every Mac runs 0.4.0 or later.

## Where sync runs

- **Individual connectors:** on the Mac, as Granola does today. Free edition and Cloud alike.
- **KB attachments:** on the relay, in a worker on Railway, using the organization's OAuth client and the attaching admin's grant. A KB must keep syncing when no member's Mac is open, so this runs server-side. The worker writes markdown notes into Supabase; members' Macs receive them through the existing pull sync.
- Cost to Eric: Railway CPU and Supabase storage, covered by the $8 seat. No model tokens: summaries and maintenance run on members' Macs with their own model source, as decided for v1.

## Google verification cost

Reading a person's whole Drive needs a restricted Google scope, which requires Google's verification and an annual paid CASA security assessment. Quorum avoids it: Google Drive uses the Google Picker with the `drive.file` scope, so a person picks individual files or folders and Quorum reads only those. `drive.file` is not a restricted scope and needs no CASA assessment. This is all the MVP needs. Google Calendar uses a sensitive scope that needs Google's free verification, which takes a few weeks. Organizations that want broader Drive access later can register their own internal OAuth client in a workspace connector.

## Phased plan

**MVP:**
1. Knowledge bases as custom folders (`knowledge_bases`, `kb_folders`, `kb_access`): each top-level folder is a KB with nested folders; create empty, from a GitHub repository URL, or from an uploaded zip.
2. Admin > Workspace > Knowledge to create KBs, manage folders and readers.
3. A meetings KB per team, filled automatically, with a per-note "keep private" toggle.
4. Migrate the 0020 team source into a default KB.
5. Chat and the Quorum MCP server and CLI answer from readable KBs.
6. Quorum-registered OAuth apps for personal connectors in both editions, with the relay's stateless code exchange.
7. Google Picker with `drive.file` to attach individual Drive files.
8. Submit Google Calendar for sensitive-scope verification.

--- MVP line ---

**Later:** workspace connectors with a configuration form and two identity modes per connector (org shared identity with an API key, accountable owner and custom scopes; personal, where each member authorizes their own account); "approved connectors only" on by default for teams; server-side token storage and relay sync workers for Cloud; connector folder sync into KBs; agent edits kept as suggestions on upstream change; Quorum-hosted KB storage; cross-team KB permissions; removal of the 0020 RPC one release after the migration.

## Decisions (Eric, 2026-11-12)

1. **KBs in the MVP** are custom folders only, filled from a GitHub repository URL or a zip. No connectors in the MVP. Quorum-hosted storage is a later Cloud option.
2. **Personal connectors** use Quorum-registered OAuth apps in both editions. Free users connect with one click; no user builds their own connector. Google Drive uses the Picker with `drive.file`.
3. **"Approved connectors only"** is on by default for teams.
4. **Meeting notes** save automatically into the team's meetings KB, with a per-note "keep private" toggle.
5. **Agent edits to synced files** change Quorum's copy only; an upstream change after that keeps the agent edit as a suggestion.
6. **The 0020 single team source** is migrated into a default KB and its RPC removed one release later.
