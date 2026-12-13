# Access control policy

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Make sure only the right people and services can reach production systems and customer data, with strong authentication, and that this is checked on a schedule.

## Scope

Production vendor accounts (GitHub, Supabase, Railway, Stripe, Apple Developer, Google Cloud and Google Workspace, Resend, Anthropic, AssemblyAI, Deepgram, domain registrar and DNS), the platform-owner role inside Quorum Cloud, and customer access inside the product.

## Policy

### Production access

- The Security Owner is the only person with production access. AI coding agents work in local worktrees and hold no stored production credentials; when a command needs a key, the secret runner injects it into that one process.
- Service credentials (Supabase service-role key, Stripe secret key, provider API keys) live only in Railway service variables, GitHub Actions secrets or the local secret runner. They are never committed, printed or pasted into chat.
- On the Security Owner's Mac, scripts and agents read keys only through the secret runner (`secret-run NAME -- command`), which injects the value into one process without showing it.

### Multi-factor authentication

- MFA is required on every production vendor account listed in the scope. Passkeys or hardware security keys are the first choice; an authenticator app is acceptable; SMS is used only where a vendor offers nothing else.
- GitHub: 2FA on the owner account. Google Workspace: 2-step verification must be enforced for the domain (Owner action, see the checklist).
- Recovery codes are stored offline or in the password manager, never in the repository or email.

### Platform owner inside Quorum Cloud

- Platform-owner actions (admin app, report screenshots, plan changes) require a row in `platform_owners` and a live passkey session (`supabase/migrations/0017_platform_passkeys.sql`, `relay/passkeys.js`).
- Owner sessions expire after 12 hours (`SESSION_HOURS` in `relay/passkeys.js`); session tokens are stored only as SHA-256 hashes. WebAuthn requires user verification and checks origin and relying party id.
- Every platform-owner write inserts a row in `platform_audit` (`supabase/migrations/0008_platform_owner.sql`).

### Owner passkey recovery

The first passkey for a platform owner is enrolled after an email one-time code. Later passkeys need a live passkey session. If every owner passkey is lost:

1. Sign in to the Supabase dashboard with the owner's account (MFA required).
2. In the SQL editor, delete the owner's rows from `platform_passkeys` and `platform_sessions`. Insert a `platform_audit` row describing the recovery.
3. Sign in to the Cloud app with the email code and enroll a new passkey, then add a second passkey on a separate device (for example an iPhone and a hardware key).
4. Record the recovery in the access review log and check the email account for any sign of compromise.

Because the email account can recover the owner passkey, it must have its own MFA and recovery codes stored offline.

### Customer access in the product

- Customers sign in with an email one-time code (Supabase Auth). The app does not use passwords.
- Workspace roles are owner, admin and member. Row level security on every table limits each user to their workspaces (`supabase/migrations/0001_init.sql` and later). The relay checks the Supabase session, then membership and plan, before every non-public route (`relay/lib/auth.js`).
- New memberships are created only through workspace creation, the invite flow and domain join. Direct inserts and `user_id` or `workspace_id` rewrites on `members` are blocked by `supabase/migrations/0055_members_insert_lock.sql` (PR #290, in review; applied by the Security Owner after merge).

## Procedures

### Granting and removing access

1. Grant: create the account with the lowest role that works, turn on MFA before first use, add the account to the inventory below.
2. Remove: disable or delete the account the same day the need ends, rotate any shared secret it could read, note it in the next review.

### Quarterly access review

Every quarter (January, April, July, October):

1. For each system in the inventory, export or screenshot the list of users, roles, API keys and tokens.
2. Confirm each one is still needed and has MFA. Remove anything unused. Rotate keys older than 12 months where the vendor allows.
3. List `platform_owners` and recent `platform_audit` rows in Supabase; confirm every row is expected.
4. Check GitHub deploy keys, OAuth apps, fine-grained tokens and Actions secrets.
5. Fill in the record below and store it with the screenshots.

### Access inventory

| System | Accounts with access | Required auth (confirm in checklist) | Notes |
|---|---|---|---|
| GitHub (`smejkaldesign/quorum`) | Owner account | 2FA | Actions secrets for release and site deploy |
| Supabase (Quorum project) | Owner account | MFA | Service-role key in Railway only |
| Railway (relay, site) | Owner account | MFA | Project token in GitHub secret `RAILWAY_TOKEN` |
| Stripe | Owner account | MFA | Secret and webhook keys in Railway |
| Apple Developer | Owner account | 2FA | Developer ID cert and App Store Connect key in GitHub secrets |
| Google Cloud / Workspace | Owner account | 2SV | OAuth clients for Calendar and Drive |
| Resend, Anthropic, AssemblyAI, Deepgram | Owner account | MFA | API keys in Railway |
| Domain registrar and DNS | Owner account | MFA | quorum.watch |

### Review record template

```
Quarter:            2027-Q1
Reviewer:           Security Owner (founder)
Date completed:
Systems reviewed:   GitHub, Supabase, Railway, Stripe, Apple, Google, Resend, Anthropic, AssemblyAI, Deepgram, DNS
Accounts found:     (count per system)
MFA confirmed:      yes / no (list exceptions)
Removed or rotated: (account or key, system, reason)
platform_owners:    (rows listed, all expected yes / no)
Exceptions:         (link to risk register row)
Evidence location:
```

## Evidence

Completed review records and screenshots; `platform_audit` rows; `relay/passkeys.js`; `relay/lib/auth.js`; RLS tests in `supabase/tests/`.

## Review

Reviewed yearly, and whenever a person or vendor is added or removed.
