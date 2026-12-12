# Encryption standard

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Set the minimum encryption for Quorum data in transit and at rest, and say where each kind of secret is stored.

## Scope

Quorum Cloud (Supabase, relay, site), the desktop app, the release pipeline, and administrator devices.

## Policy

### In transit

- Every public endpoint uses HTTPS or WSS with TLS 1.2 or later: `relay.quorum.watch` (Railway), `quorum.watch` (Railway), the Supabase API, and every vendor API the relay calls. TLS certificates are issued and renewed by the hosting providers.
- HSTS: the site sends it from `site/serve.json`; the relay sends `strict-transport-security: max-age=31536000; includeSubDomains` on every response (PR #290, in review).
- Connector base URLs must use `https://` and resolve to public addresses (SSRF guard in `relay/lib/safeUrl.js`, PR #290, in review). Plain `http://` is refused so connector secrets never travel in cleartext.
- OAuth callbacks to the desktop app use the loopback address `127.0.0.1` with a `state` check, and PKCE where the provider supports it; that traffic stays on the Mac.
- The app downloads updates over HTTPS from GitHub Releases. macOS checks the Developer ID signature and notarization; `SHA256SUMS.txt` is published with each release.

### At rest: Quorum Cloud

- Supabase encrypts the database and Storage at rest with AES-256, managed by Supabase and its cloud provider (confirm in the Supabase security documentation and SOC 2 report).
- Third-party secrets (organization connector keys, knowledge base sync OAuth tokens) are stored in Supabase Vault, which encrypts them with a key held outside the database. Tables keep only the Vault `secret_id` (`supabase/migrations/0006_workspace_connectors.sql`, `kb_sync_attach`).
- Platform owner session tokens are stored only as SHA-256 hashes (`relay/passkeys.js`). Install ids in error reports are HMAC-hashed.
- Storage buckets (`attachments`, `kb-files`, `issue-reports`) are private. Knowledge base files are downloaded through short-lived signed URLs; issue report screenshots are read only by the relay with the service role and shown to the platform owner through 5-minute signed links.

### At rest: desktop app

- Source tokens, OAuth client registrations and provider keys are encrypted with Electron `safeStorage`, whose key is held in the macOS Keychain, and written with mode 0600 through an atomic rename (`app/secrets.js`, `app/sources/tokens.js`). Secrets are never passed on a command line.
- The Cloud account session (refresh token) moves into the same encrypted store; an existing plaintext `auth.json` is migrated and deleted on first read (PR #291, in review).
- The data folder is mode 0700. Electron cookie encryption is on (`app/after-pack.cjs`).
- Notes, transcripts and audio are the customer's files. Protection at rest relies on macOS FileVault, which customers control.

### Administrator devices and keys

- FileVault must be on for every Mac used to administer production; evidence comes from MDM once it is set up (Owner action).
- The Developer ID certificate and App Store Connect key are stored as GitHub Actions secrets (encrypted by GitHub). They move into the `release` environment once it has a required reviewer (Owner action, risk S15). An encrypted offline backup is planned (Owner action).

## Procedures

### Key rotation

| Secret | Rotate |
|---|---|
| Supabase service-role key, Stripe secret and webhook keys, provider API keys, Resend key, OAuth client secrets | On exposure; otherwise every 12 months during the access review |
| `ERROR_REPORT_SALT` | Only on exposure (rotating it splits error groups) |
| Developer ID certificate | Before expiry, or on exposure (revoke through Apple) |
| App Store Connect API key | Every 12 months or on exposure |

Rotation steps: create the new key in the vendor console, update Railway variables or GitHub secrets, redeploy, confirm `/healthz` and the affected flow, then revoke the old key. Record the date in the access review.

## Evidence

`site/serve.json`; relay security header code and tests; `relay/lib/safeUrl.js`; `app/secrets.js`; `app/after-pack.cjs`; Vault usage in migrations; vendor SOC 2 reports for encryption at rest; MDM FileVault report.

## Review

Reviewed yearly and when a new data store or vendor is added.
