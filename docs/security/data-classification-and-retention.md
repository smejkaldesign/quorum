# Data classification and retention

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Name the kinds of data Quorum handles, set how each must be protected, and record how long each is kept. The retention windows below are the ones the code enforces today, with the file that enforces each.

## Scope

Data in Quorum Cloud (Supabase, relay), data the relay receives in transit, data on the quorum.watch site, and data the desktop app keeps on the customer's Mac.

## Classes

| Class | Definition | Examples | Handling |
|---|---|---|---|
| Restricted | Secrets and data that would allow access to other data | Service-role key, Stripe keys, provider API keys, signing certificate, OAuth refresh tokens, connector secrets, session tokens | Vault, Keychain or vendor secret stores only; never logged; rotated on exposure |
| Confidential | Customer content and personal data | Notes, transcripts, call audio, chats, attachments, knowledge bases, email addresses, workspace membership, beta install records (email, machine id, app version) | Encrypted in transit and at rest; RLS; minimum access; deleted on request |
| Internal | Operational data with no customer content | Relay logs (emails reduced to domain), error and issue reports after scrubbing (install ids HMAC-hashed), usage counts | Access limited to the Security Owner; retention windows below |
| Public | Published on purpose | Source code, site, docs, release binaries, Supabase anon key | Integrity protected (signing, CI) |

## Policy

- Collect only what a feature needs. The relay strips platform webhook events to routing fields, reduces emails to their domain in logs and stores no audio.
- Keep data only for the windows below. A new data store needs a retention rule before it ships.
- Local edition notes, audio and transcripts stay on the Mac. They leave it only when the customer turns on sync, chooses their own cloud provider or connects a service.
- Customers can delete their data: account deletion (`supabase/migrations/0039_account_delete.sql`) and Delete my data (`supabase/migrations/0047_delete_my_data.sql`) remove Cloud data; the privacy policy promises deletion within 30 days of an email request, except records billing and tax law require.

## Retention windows

### Enforced in code

| Data | Window | Enforced by |
|---|---|---|
| Platform webhook events (Zoom) | Deleted once delivered, or after 7 days if never delivered; hourly sweep | `supabase/migrations/0048_connect_events_retention.sql` (`connect_events_purge`), `relay/connect.js`, `relay/server.js` |
| Error reports | Events older than 90 days and groups not seen for 90 days are deleted; fixed or ignored groups keep counts only; runs on every report and hourly | `supabase/migrations/0045_client_errors.sql` (`error_reports_purge`), `relay/errors.js`, `relay/server.js` |
| Issue reports and screenshots | Deleted within 90 days by an hourly sweep; screenshots with no row are deleted after 1 day | `supabase/migrations/0046_issue_reports.sql`, `relay/reports.js`, `relay/server.js` |
| Platform owner sessions | Expire after 12 hours; expired rows swept 1 day later | `relay/passkeys.js` (`SESSION_HOURS`), `supabase/migrations/0017_platform_passkeys.sql` |
| Unfinished knowledge base uploads | Moved to trash after 1 day; trash objects deleted by the relay sweep | `supabase/migrations/0039_account_delete.sql` (`kb_files_cleanup`), `relay/kbFilesCleanup.js` |
| Workspace invites | Expire after 14 days | `supabase/migrations/0002_accounts.sql` |
| Access codes | Expire after 30 days by default (1 to 365 allowed) | `supabase/migrations/0051_access_environments.sql` |
| Local note versions (on the Mac) | Newest 50 versions per file, none older than 365 days | `app/memoryReview.js` (`MAX_VERSIONS`, `MAX_AGE_DAYS`), `app/memoryVersions.js` |
| Local audit log (on the Mac) | Rotates at 5 MB (one previous file kept) | `DATA_DIR/audit.jsonl`, `app/auditLog.js` (PR #291, in review) |

### Promised in the privacy policy, not yet enforced in code

| Data | Promise | Gap and owner |
|---|---|---|
| Relay logs | Deleted within 30 days | Depends on Railway log retention. Confirm the plan's retention or set a log drain with 30-day expiry (Owner action). |
| Beta install records (email, machine id) | Kept 12 months after the last report | Daily purge in the relay hardening change (PR #290, in review): `relay/beta.js` (`createBetaInstallsPurge`), started from `relay/server.js`. Moves to "Enforced in code" at merge. Risk register R-RET1. |
| Cloud notes and account data | Kept while the account is active; deleted within 30 days of a request | Deletion flows exist; requests by email are handled manually. |
| Stripe records | Kept as billing and tax law require | Held by Stripe; we keep ids only. |

## Procedures

- **Deletion request.** On an email request, confirm the requester owns the account, run the account deletion or Delete my data flow, confirm Storage objects are gone, reply within 30 days and log the request.
- **New data store.** Add a row to the tables above in the same pull request that adds the store.
- **Annual check.** Query each table above for rows older than its window; any hit is a Sev 3 incident.

## Evidence

The cited files and their SQL tests (`supabase/tests/client_errors.sql`, `supabase/tests/delete_my_data.sql`, `supabase/tests/account_delete.sql`); relay purge log events (`connect_events_purged`, `errors_purged`, `reports_purged`, `kb_files_cleanup`); deletion request log.

## Review

Reviewed yearly and with any change to what data is stored.
