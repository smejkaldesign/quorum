# Security Owner action checklist

Owner: Security Owner (founder). Last reviewed: 2026-12-12.

These controls live in vendor consoles, account settings, devices or contracts, so the repository cannot prove them. For each item: make the change, save a dated screenshot or export as evidence, and tick the box in a commit. Items already confirmed are listed at the end.

## GitHub (`smejkaldesign/quorum`)

- [ ] **Branch rule on `main`**: Settings, Rules, Rulesets, new branch ruleset targeting `main`: require a pull request, require status checks (the `ci.yml` jobs: build, services, database, gitleaks, plus CodeQL and dependency review once merged), block force pushes, block deletion, require code owner review once a second reviewer exists. *Why:* CC8.1 needs evidence that every change is reviewed and tested before production.
- [ ] **Dependency graph and Dependabot alerts**: Settings, Code security, Dependency graph: Enable; then Dependabot alerts: Enable. Both are off today, so the dependency-review CI job runs with `continue-on-error` and cannot block a pull request. Follow-up: then delete the `continue-on-error` line from the dependency-review job in `.github/workflows/ci.yml`. *Why:* CC7.1; dependency review only enforces its high-severity and license rules once the dependency graph exists.
- [ ] **Dependabot security updates**: Settings, Code security, Dependabot security updates: Enable. *Why:* CC7.1 vulnerability detection; today this is off.
- [ ] **`release` environment**: Settings, Environments, `release`: add yourself as required reviewer, add a deployment rule limited to tags `v*`, then move `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, `QUORUM_GOOGLE_CLIENT_SECRET` and `QUORUM_GOOGLE_PICKER_API_KEY` from repository secrets into the environment and delete the repository copies. *Why:* CC8.1 and CC6.1; signing keys used only after an approval (risk S15).
- [ ] **Tag protection**: Rulesets, new tag ruleset for `v*`: restrict creation to the owner. *Why:* a tag starts a signed release.
- [ ] **Confirm release secrets are set** so releases are signed and notarized, never ad hoc (`gh secret list`). *Why:* release integrity and update signature checks.
- [ ] **2FA on the owner account with a passkey or hardware key**; store recovery codes offline. *Why:* CC6.1.
- [ ] **Export the GitHub audit log** quarterly with the access review. *Why:* CC7.2 evidence.

## Supabase (Quorum project)

- [ ] **Apply the migrations from the relay hardening PR (#290)** after it merges: `0054_connector_https_only.sql` (S1) and `0055_members_insert_lock.sql` (S4), then check Advisors and update each migration header. *Why:* the control is only active once applied (CC6.2).
- [ ] **Leaked password protection**: Authentication, Sign In / Providers (Email), turn on "Prevent use of leaked passwords". *Why:* clears the Supabase advisor warning and is an auditor check (S16).
- [ ] **Auth connection percentage**: Project Settings, Database (or Auth), Auth connection pool: switch from an absolute number of connections to a percentage. *Why:* clears the advisor warning and keeps Auth available when the instance is resized (A1).
- [ ] **Auth hardening** (S16): turn off the password provider if unused (the app signs in with email codes only); OTP expiry 600 to 900 seconds; session time-box 7 to 30 days and inactivity timeout; screenshot the page. *Why:* CC6.1 evidence for production settings.
- [ ] **MFA on the Supabase account** and on the organization (require MFA for members). *Why:* CC6.1.
- [ ] **Point-in-time recovery**: Database, Backups, enable the PITR add-on. *Why:* CC9.1 and A1; lowers the RPO from 24 hours to minutes.
- [ ] **Restore test** into a new project using backup-and-disaster-recovery.md, and fill in the record. *Why:* A1.3 requires tested recovery.
- [ ] **Run Advisors monthly** (Security and Performance) and save the result. *Why:* CC4.1 and CC7.1.
- [ ] **Confirm encryption at rest and region** in the Supabase SOC 2 report; download the report. *Why:* C1 and CC9.2.
- [ ] **Log retention or drain**: export Auth logs monthly, or set a log drain if the plan allows. *Why:* CC7.2.

## Railway

- [ ] **Confirm which config production uses** (`railway.json` Dockerfile build or `relay/railway.json` Nixpacks), tell the repository so the other file can be deleted (S12). *Why:* one documented deploy path for CC8.1.
- [ ] **Wait for CI**: in the relay service, Settings, enable "Wait for CI"; for the site, make `.github/workflows/site.yml` deploy only after CI passes. *Why:* untested commits never deploy.
- [ ] **Log retention**: confirm the plan's log retention or add a log drain with 30-day expiry and alerts on `*_failed` events (R-RET2, R-MON1). *Why:* the privacy policy promises 30 days; CC7.2.
- [ ] **Single replica**: confirm the relay runs one replica and record it (S7). *Why:* the accepted risk depends on it.
- [ ] **Record the region** of the relay service in vendor-management.md. *Why:* subprocessor locations for customers.
- [ ] **Edge rate limiting** if Railway or a CDN in front offers it. *Why:* CC6.6 boundary protection.
- [ ] **MFA on the Railway account**; review project tokens quarterly. *Why:* CC6.1.

## Google Workspace and Google Cloud

- [ ] **Enforce 2-step verification** for the domain: Admin console, Security, Authentication, 2-step verification, Enforcement on. *Why:* CC6.1; the email account can recover the owner passkey.
- [ ] **Admin alerts**: Admin console, Rules: turn on alerts for suspicious login, government-backed attack and password change. *Why:* CC7.2.
- [ ] **Confirm security@quorum.watch delivers and is checked** at least every business day. *Why:* CC2.3; the SECURITY.md response promise.
- [ ] **Restrict the Google OAuth clients**: in Google Cloud Console, keep the Desktop client to `calendar.readonly`, `drive.file`, `openid`, `email` and the loopback redirect; restrict the Picker API key to the Picker API. *Why:* the client secret and Picker key ship in the app.

## Apple

- [ ] **2FA on the Apple Developer account**; confirm the Developer ID certificate expiry date and set a renewal reminder. *Why:* release integrity.
- [ ] **Encrypted offline backup** of the Developer ID `.p12` and the App Store Connect `.p8`. *Why:* CC9.1 recovery of the release pipeline.

## Stripe

- [ ] **MFA on the Stripe account**; review team members and API keys; use a restricted key for the relay if the needed scopes allow it. *Why:* CC6.1 least privilege.
- [ ] **Webhook endpoint check**: confirm only the relay endpoint is registered and the signing secret matches Railway. *Why:* CC6.6.

## Other vendors

- [ ] **MFA** on Resend, Anthropic, AssemblyAI, Deepgram, the domain registrar and DNS. *Why:* CC6.1.
- [ ] **Download SOC 2 reports and sign DPAs** for every subprocessor in vendor-management.md; fill in the "to confirm" locations. *Why:* CC9.2.

## Devices and MDM

- [ ] **MDM on every Mac used for production** (for example Kandji, Jamf or Fleet), reporting FileVault on, screen lock 5 minutes or less, automatic updates, firewall on. *Why:* CC6.8 and auditors ask for device evidence.
- [ ] **Endpoint protection** through the MDM or macOS built-in protections with evidence. *Why:* CC6.8.
- [ ] **Password manager** for every vendor account, with its own MFA. *Why:* CC6.1.

## Compliance platform and audit

- [ ] **Choose a compliance platform** (for example Drata or Secureframe) and connect GitHub, Supabase, Google Workspace and MDM. Import the policies in `docs/security/`. *Why:* CC4.1 continuous monitoring and evidence collection.
- [ ] **Approve the policies**: read and accept each policy in the platform or by a signed, dated note. *Why:* CC1 and CC5.
- [ ] **Security awareness training** completed and recorded. *Why:* CC1.4 and CC2.2.
- [ ] **Choose an auditor** and plan SOC 2 Type I, then a Type II observation window.
- [ ] **Annual penetration test** of the relay, Cloud API and desktop app. *Why:* CC4.1 and CC7.1.
- [ ] **First quarterly access review** in January 2027 using the template in access-control-policy.md.
- [ ] **First tabletop exercise** using incident-response-plan.md.
- [ ] **Uptime alert to phone**: route failed `uptime.yml` runs or an uptime service to a phone notification. *Why:* A1 and CC7.2.

## Legal

- [ ] **Name an outside advisor** (security consultant or breach counsel) in the incident response plan. *Why:* CC7.4; covers the one-person team.
- [ ] **Legal review of the privacy policy and terms.** Decide whether to publish the 72-hour customer breach notice that incident-response-plan.md sets as an internal target; the privacy policy today says only that customers are notified "as the law requires". *Why:* P criteria and CC2.3.
- [ ] **Legal review: add Railway to the privacy policy subprocessors.** It carries call audio in transit and holds relay logs; the policy now refers only to "our relay's host". *Why:* CC9.2 and the vendor-management policy.
- [ ] **DPA template for customers** and a process to sign it. *Why:* enterprise buyers and P criteria.
- [ ] **Background check and confidentiality agreement policy** for the first hire or contractor. *Why:* CC1.4.

## Already in place (confirmed 2026-12-12)

- [x] GitHub secret scanning: enabled.
- [x] GitHub secret scanning push protection: enabled.
- [x] Repository is public, with `SECURITY.md` and a private reporting address.

## Related

- [README.md](README.md)
- [risk-register.md](risk-register.md)
