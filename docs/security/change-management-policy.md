# Change management policy

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Make every change to production code, schema and infrastructure traceable, reviewed and tested before it reaches customers.

## Scope

The `smejkaldesign/quorum` repository: the desktop app, helper, relay, Supabase migrations, site, CI and release workflows. Production configuration in Supabase, Railway and GitHub.

## Policy

1. **All changes go through a pull request into `main`.** Direct pushes and force pushes to `main` are not allowed (branch rule is an Owner action; see the checklist).
2. **CI must pass before merge.** `.github/workflows/ci.yml` runs on every pull request: helper build and tests, app typecheck, lint, unit tests, founder content guard, both edition builds with the edition boundary check, the site preview build, relay tests and image import check, database tests against a fresh Supabase stack with every migration (`supabase/tests/run.sh`), and gitleaks over the commits in each push and pull request. The CI change (PR #288, in review) adds `npm audit --omit=dev --audit-level=high` for the relay, `node app/scripts/audit-gate.mjs` for the whole app dependency tree (fails on high or critical, except the named electron-builder build tools accepted as V1), dependency review (set to fail on high severity and on GPL and AGPL licenses; advisory with `continue-on-error` until the dependency graph is on, Owner action) and CodeQL.
3. **Code owners.** `.github/CODEOWNERS` (PR #288, in review) assigns every path to the owner account `@smejkaldesign`, with explicit entries for `supabase/`, `relay/`, `.github/`, `Dockerfile`, `railway.json`, `app/after-pack.cjs`, `app/build/`, `app/guards/`, `docs/security/` and `SECURITY.md`.
4. **Pull request template.** `.github/pull_request_template.md` (PR #288, in review) asks for a summary, a test plan and a security checklist (see [secure-development-policy.md](secure-development-policy.md)).
5. **Self-review for a one-person team.** Until a second reviewer exists, the Security Owner reviews each pull request in the GitHub diff view after CI passes, and AI review tools may add a second read. The merge itself is the recorded approval.
6. **Migrations are applied only by the Security Owner.** Contributors and agents write new files in `supabase/migrations/`, numbered after the highest existing file, with a header comment saying whether and when it was applied. CI applies every migration to a fresh stack and runs the SQL tests. The Security Owner applies a migration to production only after its pull request merges, then updates the header in a follow-up commit.
7. **One deploy path per service.** The relay deploys from `main` on Railway. The duplicate definition (`railway.json` at the root and `relay/railway.json`) is tracked as risk S12 until the unused one is removed.

## Procedures

### Normal change

1. Branch from `main`, make the change, add or update tests.
2. Open a pull request using the template. Fill in the security checklist.
3. Wait for CI. Fix every failure; do not merge while any job fails.
4. Review the diff. Merge with a squash or merge commit.
5. Railway redeploys the relay from `main`; `.github/workflows/site.yml` deploys the site on pushes to `main`. Watch the deploy log and `/healthz` after the deploy.
6. If the pull request includes a migration, apply it to production (Supabase SQL editor or CLI), check the Supabase advisors, and commit the header update.

### Emergency change

Used only for a Sev 1 or Sev 2 incident ([incident-response-plan.md](incident-response-plan.md)).

1. Open a pull request with the fix and the label `emergency`. CI still runs; the database and relay jobs must pass.
2. If CI cannot run in time, the Security Owner may deploy from the branch through Railway, and must record why in the incident log.
3. Within 2 business days: merge the pull request (or a corrected one) to `main` so production matches `main`, and add the change to the incident postmortem.

### Release of the desktop app

From `docs/release-checklist.md`, "Every later release":

1. every CI job passes on `main` and the clean-clone checks pass.
2. Bump `app/package.json`, commit, tag `v<version>`, push the tag.
3. `.github/workflows/release.yml` builds both editions in the `release` GitHub environment, signs with the Developer ID certificate, notarizes with the App Store Connect key, writes `SHA256SUMS.txt`, attaches an SPDX JSON SBOM and creates a draft release. Without signing secrets the build is ad hoc signed and the draft must not be published. (The `release` environment and the SBOM job are in PR #288, in review.)
4. Download each DMG from the draft, test it on a clean Mac and confirm Gatekeeper reports a notarized Developer ID.
5. Publish the draft. Installed apps read `latest-mac.yml` or `cloud-mac.yml` from the latest published release.

The `release` environment needs a required reviewer and the signing secrets moved into it (Owner action).

## Evidence

Pull request history with CI runs; `.github/workflows/ci.yml`; `.github/workflows/release.yml`; `.github/CODEOWNERS`; `.github/pull_request_template.md`; migration headers in `supabase/migrations/`; GitHub branch rule screenshot; Railway deploy history.

## Review

Reviewed yearly and whenever CI, the release pipeline or the hosting setup changes.
