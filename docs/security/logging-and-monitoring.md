# Logging and monitoring

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Record the events needed to detect and investigate security problems and outages, without logging customer content or secrets, and state plainly where monitoring is missing.

## Scope

The relay, the Supabase project, GitHub, the desktop app's local logs, and uptime of the public endpoints.

## Policy

- Logs carry event names and non-sensitive fields. They never carry tokens, keys, audio, transcript or note text. Email addresses are reduced to their domain. Error and issue reports replace the install id with an HMAC keyed by `ERROR_REPORT_SALT` before storage. Beta install records keep the email and machine id for 12 months after the last report (see data-classification-and-retention.md).
- Security-relevant administrative actions leave a durable record.
- Failures of security jobs (purges, token storage, webhook handling) are logged as `*_failed` events.

## What is logged today

### Relay JSON logs

`relay/lib/log.js` writes one JSON line per event to stdout; Railway stores it. Events include:

- Access and sign-in: `access_requested`, `code_sent`, `code_mail_refused`, `beta_admitted`, `beta_refused`, `passkey_registered`, `passkey_signed_in`.
- Transcription: `session_start`, `session_end`, `session_refused`, `engine_error`, `usage_write_failed`, `notes_done`, `notes_failed`.
- Connectors and OAuth: `oauth_token`, `oauth_token_refused`, `oauth_revoke`, `connect_callback`, `connect_token`, `connect_token_refused`, `connect_webhook`, `connect_account_removed`.
- Billing: `checkout_started`, `webhook_applied`, `webhook_ignored`, `packs_set`.
- Knowledge base sync: `kb_sync_attach`, `kb_sync_attach_refused`, `kb_sync_run`, `kb_sync_failed`, `kb_sync_revoke`, `kb_sync_token_store_failed`.
- Retention jobs: `connect_events_purged`, `errors_purged`, `reports_purged`, `kb_files_cleanup`; failures log `connect_events_purge_failed`, `errors_purge_failed`, `reports_purge_failed` and `kb_files_cleanup_failed`. The beta install purge (PR #290) adds its own events at merge.
- Reports: `error_reported`, `issue_reported`, `reports_global_cap`.

### Database audit table

`platform_audit` (`supabase/migrations/0008_platform_owner.sql`) records every platform-owner action with actor, action, target workspace, detail and time. Only platform owners with a live passkey session can read it; nobody can update or delete rows through the API.

### Desktop app (on the customer's Mac)

- `DATA_DIR/audit.jsonl` (`app/auditLog.js`, PR #291, in review): append-only, mode 0600, rotated at 5 MB. Records time, actor (ui, cli, mcp, agent), action and target id, with no secrets or note text, for sign-in and sign-out, account deletion, connector connect and disconnect, access mode and "Let AI tools change memory" changes, AI tool writes, control socket writes, export, data reset, vault connect and disconnect.
- `views.jsonl` and `guard-denials.jsonl`: what the in-app agent read and what the read guard refused.
- An in-memory tail of 400 log lines, included in issue reports only after the user reviews each line; paths, emails, tokens and note names are masked.

### GitHub

GitHub audit log for the account and repository; Actions run history (CI, release, uptime); secret scanning, Dependabot and CodeQL alerts.

### Uptime

`.github/workflows/uptime.yml` (PR #288, in review) probes `https://relay.quorum.watch/healthz` and `https://quorum.watch/` every 15 minutes. A failure opens an issue labelled `uptime`, or comments on the open one, so the alert reaches the repository's watchers. The run history and those issues are the availability record.

## What is not logged or monitored

- Supabase Auth, API and database logs are kept only for the Supabase plan's window and are not exported.
- Relay logs are kept only as long as Railway's plan allows; the privacy policy promises deletion within 30 days, which needs confirming.
- No alert fires on `*_failed` events, repeated `session_refused` or `oauth_token_refused`, `platform_audit` writes, or spikes in 401 or 429 responses.
- No central log store, so events across Railway, Supabase and GitHub cannot be searched together.
- Customer workspace admins have no audit log view of their own workspace.

## Gaps to close (Owner action)

1. Confirm Railway log retention, or add a log drain (for example Better Stack or Axiom) with 30-day retention to match the privacy policy.
2. Route uptime failures to a phone alert (an uptime service, or GitHub mobile notifications for failed workflows).
3. Set alerts in the log tool for `*_failed` events, `passkey_signed_in` and any `platform_audit` insert.
4. Turn on Supabase log drains if the plan supports them, or export Auth logs monthly.
5. Review GitHub security alerts weekly ([vulnerability-management.md](vulnerability-management.md)).

## Procedures

- **Weekly:** scan relay logs for `*_failed` events and refusals; review GitHub alerts.
- **Monthly:** read `platform_audit` for the month and confirm each row was expected.
- **During an incident:** export the relevant logs before they expire and keep them with the incident log.

## Evidence

`relay/lib/log.js`; Railway log screenshots; `platform_audit` exports; uptime workflow history; GitHub audit log exports.

## Review

Reviewed yearly and when logging or monitoring tools change.
