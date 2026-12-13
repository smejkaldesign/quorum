# Quorum security program

This folder holds the policies, procedures and records that describe how Quorum is built and run securely. It is the starting point for a SOC 2 readiness review and for customer security questionnaires.

| | |
|---|---|
| Organization | Smejkal Design (one-person studio) |
| Products in scope | Quorum desktop app for macOS (Local and Cloud editions), Quorum Cloud (Supabase Postgres, Storage and Auth; the relay on Railway), the quorum.watch site |
| Policy owner | Security Owner (founder). This person is the only one with production access today. |
| Security contact | security@quorum.watch |
| Review cadence | Every document is reviewed at least once a year and after any Sev 1 incident, new subprocessor or change to the hosting setup. Each document records its last review date. |
| Last full review | 2026-12-12 |

## How to use this folder for SOC 2

1. Read the [information security policy](information-security-policy.md) first. It sets the scope, the roles and the rules every other document follows.
2. The control matrix below maps each Trust Services Criteria (TSC) area to the policy that covers it and to the evidence in this repository. An auditor or compliance platform can follow the evidence paths directly.
3. Work through the [action checklist](owner-action-checklist.md). It lists every control that lives in a vendor console or account setting and so cannot be proven from the repository. Save a screenshot or export for each item as evidence and note the date.
4. Keep the [risk register](risk-register.md) current. Every audit finding, accepted risk and incident gets a row.
5. Record the recurring reviews (quarterly access review, annual risk review, restore test, tabletop exercise) with the templates in the relevant policy. Store completed records in a private location (the compliance platform, or a private folder), because they can name vendors' account details.

Status values used below:

- **In place**: the control exists and evidence is in the repository or a merged change.
- **Partial**: some of the control exists; the gap is named.
- **Planned**: the control is written down but the code or process does not exist yet.
- **Owner action**: the control lives outside the repository and needs the Security Owner (founder) to change a setting, buy a service or sign a document. See the action checklist.

## Documents

| Document | Covers |
|---|---|
| [information-security-policy.md](information-security-policy.md) | Scope, roles, rules for staff and contractors, policy exceptions |
| [access-control-policy.md](access-control-policy.md) | Production access, MFA, owner passkey recovery, quarterly access review |
| [change-management-policy.md](change-management-policy.md) | Pull requests, CI, CODEOWNERS, migrations, emergency changes, releases |
| [incident-response-plan.md](incident-response-plan.md) | Severity levels, roles, response steps, customer notice, postmortem template |
| [vendor-management.md](vendor-management.md) | Vendor review procedure and the subprocessor list |
| [data-classification-and-retention.md](data-classification-and-retention.md) | Data classes and the retention windows enforced in code |
| [backup-and-disaster-recovery.md](backup-and-disaster-recovery.md) | Backups, RPO and RTO targets, restore steps, restore test record |
| [vulnerability-management.md](vulnerability-management.md) | Finding sources, fix deadlines, accepted risks |
| [secure-development-policy.md](secure-development-policy.md) | Threat modelling for relay routes, review checklist, secrets, tests |
| [logging-and-monitoring.md](logging-and-monitoring.md) | What is logged, what is not, alerting gaps |
| [encryption-standard.md](encryption-standard.md) | Encryption in transit and at rest, secret storage |
| [risk-register.md](risk-register.md) | Every known risk with its treatment and status |
| [owner-action-checklist.md](owner-action-checklist.md) | Settings and purchases outside the repository |

## Control matrix

| TSC | Control area | Policy | Evidence in repo | Status |
|---|---|---|---|---|
| CC1.1-1.5 | Control environment, roles, conduct | information-security-policy.md | `docs/security/`, `CONTRIBUTING.md`, `CLA.md` | Partial: policies written; signed approval and training record are Owner action |
| CC2.1-2.3 | Internal and external communication | information-security-policy.md, incident-response-plan.md | `SECURITY.md`, `site/legal/privacy/index.html`, `site/legal/terms/index.html` | Partial: security@ monitoring and a status page are Owner action |
| CC3.1-3.4 | Risk assessment | risk-register.md | `docs/security/risk-register.md` | In place (annual review sign-off is Owner action) |
| CC4.1-4.2 | Monitoring of controls | information-security-policy.md, vulnerability-management.md | `.github/workflows/ci.yml` (database security tests), `supabase/tests/advisor_hardening.sql` | Partial: quarterly self-check and compliance platform are Owner action |
| CC5.1-5.3 | Control activities and policies | All policies | `docs/security/` | In place |
| CC6.1 | Logical access and authentication | access-control-policy.md | `relay/lib/auth.js`, `relay/passkeys.js`, `supabase/migrations/0017_platform_passkeys.sql`, RLS in `supabase/migrations/0001_init.sql` | In place (app); Owner action for vendor MFA evidence |
| CC6.2-6.3 | Provisioning, removal, least privilege | access-control-policy.md | `supabase/migrations/0001_init.sql` member policies, `supabase/migrations/0055_members_insert_lock.sql` (PR #290, in review) | Partial: members lock in PR #290 (in review); access reviews start next quarter |
| CC6.6 | Boundary protection | secure-development-policy.md | `relay/platform.js` (CORS, rate limits), `relay/lib/stripe.js`, `relay/connect.js` (webhook HMAC), `relay/lib/safeUrl.js` (SSRF guard), relay security headers, `site/serve.json` | Partial: SSRF guard and headers in PR #290 (in review); edge rate limiting is Owner action |
| CC6.7 | Data in transit | encryption-standard.md | `site/serve.json` (HSTS), relay HSTS header, `relay/lib/safeUrl.js` (https only for connectors) | Partial: relay changes in PR #290 (in review) |
| CC6.8 | Malicious and unauthorized software | secure-development-policy.md, vulnerability-management.md | SHA-pinned actions in `.github/workflows/`, `npm ci --ignore-scripts`, gitleaks job in `ci.yml`, `app/after-pack.cjs` fuses | Partial: MDM and endpoint protection are Owner action |
| CC7.1 | Vulnerability detection | vulnerability-management.md | `.github/dependabot.yml`, `.github/workflows/codeql.yml`, dependency review, relay `npm audit` and `app/scripts/audit-gate.mjs` in CI (PR #288); GitHub secret scanning and push protection on | Partial: CodeQL and the audit gates are in PR #288 (in review); dependency graph, Dependabot alerts and security updates are Owner action, and dependency review is advisory until then |
| CC7.2 | Logging and monitoring | logging-and-monitoring.md | `relay/lib/log.js`, `platform_audit` in `supabase/migrations/0008_platform_owner.sql`, app `DATA_DIR/audit.jsonl` (PR #291), `.github/workflows/uptime.yml` (PR #288) | Partial: alerting and log retention are Owner action |
| CC7.3-7.5 | Incident response and recovery | incident-response-plan.md | `docs/security/incident-response-plan.md`, `SECURITY.md` | In place (tabletop exercise is Owner action) |
| CC8.1 | Change management | change-management-policy.md | `.github/workflows/ci.yml`, `.github/CODEOWNERS`, `.github/pull_request_template.md`, `release` environment in `.github/workflows/release.yml`, `docs/release-checklist.md` | Partial: CODEOWNERS, PR template, release environment and SBOM are in PR #288 (in review); branch rules, required reviewer and the move of signing secrets are Owner action |
| CC9.1 | Business continuity | backup-and-disaster-recovery.md | `railway.json` (restart policy, health check) | Partial: PITR and restore test are Owner action |
| CC9.2 | Vendor management | vendor-management.md | Subprocessor table in `vendor-management.md`, privacy policy vendor list | Partial: vendor SOC 2 reports and DPAs are Owner action; Railway is not yet named in the privacy policy (Owner action) |
| A1.1-1.3 | Availability | backup-and-disaster-recovery.md, logging-and-monitoring.md | `/healthz` in `relay/server.js`, `railway.json` | Partial: uptime monitor and PITR are Owner action |
| C1.1-1.2 | Confidentiality | data-classification-and-retention.md, encryption-standard.md | Purge jobs in `relay/server.js`, `relay/connect.js`, `relay/reports.js`; Vault use in `supabase/migrations/0006_workspace_connectors.sql`; `app/secrets.js` | In place (app); retention gaps named in the retention document |
| P1-P8 | Privacy | data-classification-and-retention.md | `site/legal/privacy/index.html`, `supabase/migrations/0039_account_delete.sql`, `supabase/migrations/0047_delete_my_data.sql`, `app/exportNotes.js` | Partial: Cloud data export and DPA template are Planned; legal review is Owner action |

## Related

- [SECURITY.md](../../SECURITY.md)
- [Release checklist](../release-checklist.md)
- [Self-hosting](../self-hosting.md)
