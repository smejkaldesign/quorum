# Information security policy

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Set the rules that protect the confidentiality, integrity and availability of Quorum and of the data customers trust it with. Every other document in `docs/security/` applies this policy to one area.

## Scope

- The Quorum desktop app (`app/`, `helper/`), both editions, and its release pipeline.
- Quorum Cloud: the hosted Supabase project (database, Auth, Storage, Vault), the relay (`relay/`) on Railway, and the quorum.watch site (`site/`).
- The vendor accounts that run them (see [vendor-management.md](vendor-management.md)) and the devices used to administer them.
- Every person with access to any of the above: today the founder; later any employee, contractor or outside advisor.

Out of scope: notes and recordings in the Local edition. They stay on the customer's Mac and are under the customer's control. The app still follows this policy in how it handles them.

## Roles

| Role | Held by | Responsibilities |
|---|---|---|
| Security Owner | Founder | Owns this program, holds production access, approves changes to production, applies migrations, runs reviews, leads incidents, signs vendor agreements |
| Contributor | Anyone who opens a pull request, including AI coding agents working for the Security Owner | Follows the secure development policy; never holds production credentials |
| Outside advisor | Open slot, named in the incident response plan when filled | Gives a second opinion in incidents and reviews; no standing production access |

Because one person holds every production role, separation of duties is replaced with compensating controls: every change goes through a pull request with CI, every production change leaves a record (git history, migration files, `platform_audit` rows, CI runs), and periodic reviews are written down so an auditor can check them later.

## Policy

1. **Least privilege.** Access is granted only for a current need and removed when the need ends ([access-control-policy.md](access-control-policy.md)).
2. **Strong authentication.** MFA is required on every production vendor account. Passkeys or hardware keys are preferred over SMS.
3. **Changes are reviewed and tested.** Production code and schema change only through the process in [change-management-policy.md](change-management-policy.md).
4. **Data is classified and kept only as long as needed** ([data-classification-and-retention.md](data-classification-and-retention.md)).
5. **Encryption** protects data in transit and at rest ([encryption-standard.md](encryption-standard.md)).
6. **Secrets never enter the repository.** Keys live in vendor secret stores, GitHub Actions secrets, Supabase Vault or the macOS Keychain. CI runs gitleaks on the commits in every push and pull request, and GitHub secret scanning with push protection is on.
7. **Vulnerabilities are fixed within set deadlines** ([vulnerability-management.md](vulnerability-management.md)).
8. **Incidents follow a written plan** ([incident-response-plan.md](incident-response-plan.md)).
9. **Vendors are reviewed** before they receive customer data ([vendor-management.md](vendor-management.md)).
10. **Devices** used to administer production must run a supported macOS version with FileVault on, automatic updates on, a screen lock of 5 minutes or less and a firewall on. Evidence comes from MDM once it is set up (Owner action).

## Procedures

- **New person.** Before any access: sign a confidentiality agreement, read and acknowledge these policies, complete security awareness training, and (for employees) pass a background check where law allows. Record the date of each step.
- **Leaving person.** Remove all access the same day using the vendor list in the access-control policy, and record the removal in the next access review.
- **Annual training.** The Security Owner completes security awareness training once a year and keeps the certificate or a dated note.
- **Exceptions.** Any exception to a policy is written in the risk register with a reason, a compensating control, an owner and an end date.
- **Annual review.** Once a year the Security Owner rereads every document in this folder, updates it, reviews the risk register and records the review date at the top of each file.

## Evidence

- This folder and its git history (each review is a commit).
- Acknowledgement, training and background check records (stored privately).
- `SECURITY.md` for the public reporting channel.

## Review

Reviewed yearly and after any Sev 1 incident or major change to the hosting setup.
