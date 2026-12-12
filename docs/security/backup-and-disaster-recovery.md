# Backup and disaster recovery

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12. Last restore test: none yet (Owner action).

## Purpose

Make sure Quorum Cloud and the release pipeline can be restored after data loss, a vendor outage or an account compromise, within stated targets.

## Scope

The Supabase project (database, Storage, Auth, Vault), the relay and site on Railway, the GitHub repository and releases, signing material, and vendor configuration. Local edition data on customers' Macs is the customer's responsibility; the app keeps notes as plain markdown files the customer can back up with Time Machine or any file backup.

## Targets

These are targets to confirm once PITR is on and a restore test has been timed.

| System | RPO (data loss) target | RTO (downtime) target |
|---|---|---|
| Supabase database | 24 hours today (daily backups); 5 minutes with PITR | 8 hours |
| Supabase Storage (attachments, KB files, issue reports) | 24 hours (to confirm what Supabase backups cover for Storage) | 24 hours |
| Relay | No state to lose (rate limits and passkey challenges are in memory) | 2 hours |
| Site | None (built from `main`) | 4 hours |
| Desktop app releases | None (on GitHub Releases, reproducible from tags) | 24 hours |

## Policy

- Database backups are taken by Supabase on the paid plan. Point-in-time recovery (PITR) should be turned on before SOC 2 Type I (Owner action).
- A restore test runs at least once a year and after any major schema change, into a separate project, never over production.
- The repository is the source of truth for schema (`supabase/migrations/`), relay code and infrastructure config (`railway.json`, `Dockerfile`). Production must be rebuildable from `main` plus secrets.
- Secrets can be reissued from each vendor. The Developer ID certificate `.p12` and the App Store Connect `.p8` key must also be kept in an encrypted offline backup (Owner action).
- The relay runs as a single replica. A second replica would break passkey sign-in and rate limits (risk S7), so recovery means restarting or redeploying that one service.

## Procedures

### Restore the database

1. Declare an incident ([incident-response-plan.md](incident-response-plan.md)) and pause writes: scale the Railway relay to zero.
2. In the Supabase dashboard, Database, Backups: pick the restore point (PITR time, or the latest daily backup before the problem).
3. Prefer restoring into a new project first, check row counts on `workspaces`, `members`, `notes`, `meetings`, then either switch the relay and app config to it or restore in place.
4. If switching projects: apply any migrations newer than the backup, set `SUPABASE_URL` and keys on Railway, update the `QUORUM_SUPABASE_URL` and `QUORUM_SUPABASE_ANON_KEY` repository variables, and ship a release (installed Cloud apps carry the URL).
5. Re-check Vault secrets for connectors; ask workspace admins to reconnect any connector whose secret is missing.
6. Scale the relay back up, check `/healthz`, sign in, sync a note, and record the times for the RTO.

### Rebuild the relay

1. In Railway, redeploy the last good deployment, or create a new service from `main` using the root `Dockerfile` and health check `/healthz`.
2. Set the variables listed in `relay/.env.example` from the vendor consoles.
3. Point `relay.quorum.watch` at the service and confirm TLS.

### Lost vendor account

Use the vendor's account recovery with the offline recovery codes. If GitHub is lost, any local clone holds the full history; push it to a new repository and re-add Actions secrets.

### Restore test record

```
Date:
Backup used:            daily / PITR at <time>
Target project:         <new project ref>
Steps followed:         this document, section "Restore the database"
Row counts checked:     workspaces, members, notes, meetings (source vs restored)
Time to usable restore: <minutes>   (compare with the RTO target)
Data gap:               <minutes>   (compare with the RPO target)
Problems found:
Actions:                <risk register id>
```

## Evidence

Supabase backup and PITR settings screenshot; restore test records; `railway.json`; `Dockerfile`; offline backup log (date only).

## Review

Reviewed yearly and after each restore test.
