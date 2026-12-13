# Risk register

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-03 (quarterly), full reassessment 2027-12.

## Purpose

List every known risk to Quorum's security, availability and confidentiality, how likely and damaging each is, and what is being done about it.

## Scope

Findings from the 2026-12-12 server and SOC 2 audit (S), desktop app audit (E) and performance audit (P), accepted risks from vulnerability management (V), and program gaps (R). Add incidents, pentest findings and new vendor gaps as they arise.

## Method

- **Likelihood:** Low (needs unusual conditions or insider access), Medium (plausible for a motivated attacker or common failure), High (expected without action).
- **Impact:** Low (minor, no customer data), Medium (limited data, entitlement or availability effect), High (customer data exposed, release integrity, extended outage).
- **Treatment:** Mitigate, Accept, Transfer or Avoid.
- **Status:** Open, Planned (work is scheduled but no pull request is final yet), Fix in review (a pull request exists; becomes Closed when merged and, for migrations, applied), Partial fix in review, Closed, Accepted.

Owner for every row is the Security Owner (founder) unless stated.

## Security and SOC 2 findings (server, database, CI)

| Id | Description | Likelihood | Impact | Treatment | Status |
|---|---|---|---|---|---|
| S1 | SSRF through the `openai_compatible` connector base URL: relay POSTs to any http(s) host, including private and metadata addresses, with the connector secret | Low | Medium | Mitigate: SSRF guard `relay/lib/safeUrl.js` (https only, public addresses only, no redirects) | Fix in review (PR #290; apply migration 0054 after merge) |
| S2 | Stripe webhook applies subscription snapshots without ordering, so a late retried event can restore a cancelled plan | Medium | Medium | Mitigate: re-fetch the subscription from Stripe on each `customer.subscription.*` event | Fix in review (PR #290) |
| S3 | Anonymous account-existence check through `access_code_needed`, outside relay rate limits | Medium | Low | Mitigate: move behind a rate-limited relay route and revoke anon execute, or return the same answer for both cases | Open (product decision pending: the app uses this call to decide whether to ask for an access code) |
| S4 | Workspace owner can insert any user as a member or rewrite `user_id` directly | Low | Medium | Mitigate: members lock migration (no direct insert; trigger forbids changing `user_id` or `workspace_id`) | Fix in review (PR #290; apply migration 0055 after merge) |
| S5 | KB sync attach reads a workspace's OAuth client secret before checking the caller's membership; error text reveals whether a client exists | Low | Low | Mitigate: check `can_admin_kb_as` right after loading the KB, same 404 text | Fix in review (PR #290) |
| S6 | Relay sends no security headers (HSTS, nosniff, frame denial, CSP) | Medium | Low | Mitigate: header wrapper in `relay/server.js` | Fix in review (PR #290) |
| S7 | Rate limits and passkey challenges are in memory per instance; they reset on deploy and break with more than one replica; some authenticated routes have no limit | Medium | Low | Accept with condition: the relay runs as exactly one replica. Before adding a replica, move counters and challenges to Postgres or Redis. Add edge rate limiting when available. | Accepted |
| S8 | Library error text reflected to callers in passkey and connector errors | Low | Low | Mitigate: log the detail, return a fixed sentence | Fix in review (PR #290) |
| S9 | Public `/healthz` reveals which providers and features are configured | Low | Low | Accept: keep the detail; revisit if it ever includes versions or secrets | Accepted (the admin app and the self-hosting docs read the detail from `/healthz`; the detail names configured features and no secrets) |
| S10 | Contact form posts personal data to FormSubmit and exposes the owner's mailbox in public JS | Low | Low | Mitigate: route through the relay mail path; until then FormSubmit is listed as a subprocessor | Open |
| S11 | Container base image tag not pinned by digest; production `npm ci` runs install scripts | Low | Medium | Mitigate: pin `node:22-alpine@sha256:...`, add `--ignore-scripts`, Dependabot bumps the digest | Fix in review (PR #288) |
| S12 | Two relay deploy definitions (`railway.json` Dockerfile build and `relay/railway.json` Nixpacks as root) | Low | Low | Mitigate: confirm which one production uses, delete the other | Open (Owner action to confirm) |
| S13 | No dependency, SAST or SBOM automation | Medium | Medium | Mitigate: Dependabot, CodeQL, dependency review, npm audit, SBOM on release | Fix in review (PR #288; dependency graph, Dependabot alerts and security updates are Owner action) |
| S14 | No CODEOWNERS or required review on `main` | Medium | Medium | Mitigate: CODEOWNERS and PR template (in review); branch rule requiring CI and no force push (Owner action) | Fix in review (PR #288; branch rule is Owner action) |
| S15 | Release signing secrets are repository-level and any `v*` tag can use them | Low | High | Mitigate: release job runs in the `release` environment (in review); add a required reviewer, tag rule, and move secrets into it (Owner action) | Fix in review (PR #288 adds the environment; required reviewer and moving the secrets are Owner action) |
| S16 | Hosted Supabase Auth settings are not evidenced (OTP expiry, session limits, password provider, leaked password protection, MFA) | Medium | Medium | Mitigate: set and screenshot production values; mirror them in `supabase/config.toml` | Open (Owner action) |
| S17 | OAuth token proxy is open to anyone without Quorum sign-in, by design for the free edition | Low | Low | Accept: redirect URIs allowlisted, PKCE for GitHub, fixed loopback bounce, per-IP and per-provider limits, stateless | Accepted |
| S18 | First platform owner passkey enrollment rests on the email one-time code | Low | High | Accept: later enrollments need a live passkey session; the owner passkey exists; recovery procedure in the access-control policy; email account has MFA | Accepted |

## Desktop app findings

| Id | Description | Likelihood | Impact | Treatment | Status |
|---|---|---|---|---|---|
| E1 | `RunAsNode` fuse is on in the signed app, so any same-user process can run code under Quorum's identity and inherit its Microphone, Accessibility and Apple Events grants | Medium | High | Mitigate. Plan: (1) bundle a separately signed helper runtime (Node single executable application or bundled `node`) in Resources with its own bundle identifier and no TCC grants; (2) point the CLI and MCP servers at it instead of `process.execPath` with `ELECTRON_RUN_AS_NODE`; (3) set `RunAsNode: false` in `app/after-pack.cjs`; (4) load CLI scripts from inside the asar or check a hash manifest (closes E10); (5) test MCP and CLI on a clean Mac before release | Open |
| E2 | Cloud session refresh token stored in plaintext `auth.json` | Medium | Medium | Mitigate: move into the safeStorage secrets store and migrate the file | Fix in review (PR #291) |
| E3 | In-app agent read guard allows reads outside the vault unless the name looks like a secret | Medium | Medium | Mitigate: deny reads whose realpath is outside the vault root and allowed folders; always deny the data folder | Fix in review (PR #291) |
| E4 | No permission handler; the remote sign-in window can get microphone and other permissions, open windows and navigate freely | Low | High | Mitigate: deny-by-default permission handlers on every session; window open and navigation limits on the sign-in window | Fix in review (PR #291) |
| E5 | No persistent audit log of security-relevant actions | Medium | Medium | Mitigate: `DATA_DIR/audit.jsonl` | Fix in review (PR #291) |
| E6 | Control socket has no caller authentication; any agent with shell access can turn on auto-listen or start recording | Medium | Medium | Mitigate: remove recording settings from the socket or require in-app confirmation | Fix in review (PR #291: the CLI can turn automatic listening off but not on) |
| E7 | Team knowledge source row not revalidated on each member's Mac; `git clone` has no `--` separator | Low | Medium | Mitigate: validate in `shapeSource`, add `--` and protocol allowlist | Fix in review (PR #291) |
| E8 | `stage-file` and `open-note` IPC trust renderer-supplied absolute paths | Low | Medium | Mitigate: opaque ids from the file picker; resolve note paths inside the vault | Fix in review (PR #291) |
| E9 | Renderer runs from `file://` with a CSP whose `'self'` covers every local file | Low | Medium | Mitigate: privileged custom scheme; add `base-uri`, `form-action`, `object-src 'none'` | Partial fix in review (PR #291 adds `object-src`, `base-uri` and `form-action` 'none'; the custom scheme remains Open) |
| E10 | CLI scripts copied outside `app.asar` escape ASAR integrity checks | Low | Medium | Mitigate: load from asar or verify a hash manifest (part of the E1 plan) | Open |
| E11 | Entitlements grant unsigned executable memory; Cloud update URL not required to be https at build; error report scrubber misses short tokens | Low | Low | Mitigate: remove the entitlement and test; refuse non-https feed URL; add key-value masking | Partial fix in review (PR #291 masks short credentials and requires an https feed; the entitlement removal remains Open) |

## Performance findings

Availability risks (A1). Likelihood reflects how often users hit the slow path; impact is responsiveness, with no data exposure.

| Id | Description | Likelihood | Impact | Treatment | Status |
|---|---|---|---|---|---|
| P1 | Login shell spawned synchronously before the first window, delaying launch up to 5 s | High | Medium | Mitigate: async PATH lookup | Fix in review (PR #292) |
| P2 | Every note edit forces a full vector-matrix reload on the next search | High | Medium | Mitigate: tombstone and append in place | Fix in review (PR #292) |
| P3 | A one-file change re-resolves every link in the vault | High | Low | Mitigate: re-resolve only changed notes when the file set is unchanged | Fix in review (PR #292) |
| P4 | Chats re-read and parsed from disk on every call, four times per history change | High | Medium | Mitigate: in-memory chat cache | Fix in review (PR #292) |
| P5 | `meetingIndex()` rescans every meeting folder on each of 16 call sites | High | Low | Mitigate: cache invalidated by watcher paths | Fix in review (PR #292) |
| P6 | Renderer refetches on every `vault-changed` event without filtering or debounce | High | Low | Mitigate: filter by path, debounce | Fix in review (PR #292) |
| P7 | `vault-graph` recomputes the whole graph per call | Medium | Low | Mitigate: memoize by index generation | Fix in review (PR #292) |
| P8 | Cloud full push reads and hashes every note without yielding; re-upserts every meeting | Medium | Medium | Mitigate: skip unchanged files on stat, yield, hash meeting rows | Planned |
| P9 | Team knowledge list reads full text of every note per call | Medium | Low | Mitigate: read heads only, cache by mtime | Planned |
| P10 | RLS policies call security definer functions once per row | Medium | Medium | Mitigate: set-returning helpers evaluated once; needs a migration and RLS tests | Planned |
| P11 | Sources and Connectors sheets shell out synchronously | Medium | Low | Mitigate: async `execFile`, persist icons | Fix in review (PR #292) |
| P12 | First KB sync writes notes one round trip at a time on the relay | Medium | Low | Mitigate: batch inserts and removals | Planned |
| P13 | Sequential `loadEE()` imports before the window in the Cloud build | High | Low | Mitigate: parallel imports | Planned |
| P14 | Graph canvas runs `requestAnimationFrame` forever while mounted | Medium | Low | Mitigate: stop when idle | Fix in review (PR #292) |
| P15 | Per-file caches never drop deleted or renamed paths | Low | Low | Mitigate: prune on removal | Fix in review (PR #292) |

## Vulnerability management and program gaps

| Id | Description | Likelihood | Impact | Treatment | Status |
|---|---|---|---|---|---|
| V1 | electron-builder 26 build-time advisories (`glob`, `minimatch`, `tar`, `temp`), fixed only in 27 alpha | Low | Low | Accept until a stable 27 release or 2027-03-31; see vulnerability-management.md | Accepted |
| V2 | `ws` and `eslint` advisories in the dependency tree | Medium | Low | Mitigate: patched versions | Fix in review (PR #288) |
| R-RET1 | Privacy policy promises 12-month retention for beta install records (email, machine id); no purge job exists on `main` | Medium | Low | Mitigate: daily purge `createBetaInstallsPurge` in `relay/beta.js`, started from `relay/server.js` | Fix in review (PR #290) |
| R-RET2 | Relay log retention of 30 days depends on Railway settings that are not evidenced | Medium | Low | Mitigate: confirm or add a log drain with 30-day expiry | Open (Owner action) |
| R-BCK1 | No PITR and no tested restore | Low | High | Mitigate: enable PITR, run and record a restore test | Open (Owner action) |
| R-MON1 | No alerting on failure events or audit writes | Medium | Medium | Mitigate: log drain with alerts | Open (Owner action) |
| R-PPL1 | Single person holds every production role (key person risk) | Medium | High | Mitigate: outside advisor slot in the incident plan, offline recovery codes, documented runbooks in this folder | Open |
| R-DSAR1 | No self-service export of Cloud workspace data | Low | Low | Mitigate: add Cloud data export; handle requests manually until then | Open |

## Procedures

- Add a row for every new finding rated Medium or higher, every accepted risk and every incident root cause.
- Review quarterly with the access review: update statuses, move merged fixes to Closed, check accepted risk end dates.
- Reassess likelihood and impact for every row once a year and sign the review in the git history.

## Evidence

This file and its git history; linked pull requests; audit reports.

## Review

Quarterly status review; full reassessment yearly.
