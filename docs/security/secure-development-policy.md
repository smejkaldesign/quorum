# Secure development policy

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Build security into each change: think about threats before writing a route, review against a fixed checklist, keep secrets out of code, and test the behavior that protects data.

## Scope

All code in the repository, written by the Security Owner, contributors or AI coding agents.

## Policy

- Follow the change process in [change-management-policy.md](change-management-policy.md).
- Every new relay route, RPC, IPC channel or MCP tool gets the threat modelling checklist below before merge.
- Every behavior change has a test. Tests check behavior with literal expected values, never values computed by the code under test.
- Secrets never appear in code, tests, logs, error messages, issue reports or chat. Tests use `@example.com` addresses and `/tmp` paths (the founder content guard checks tracked files).
- Errors returned to callers use fixed sentences. Internal error text goes to the log.
- Dependencies: install with `npm ci --ignore-scripts`; keep runtime dependencies few. Dependabot waits 7 days after a version is published before proposing it (`cooldown: default-days: 7` in `.github/dependabot.yml`, PR #288), and every Dependabot pull request passes the full CI suite.

## Threat modelling checklist for relay routes

Answer each in the pull request description for a new or changed route.

1. **Who can call it?** Public, any signed-in user, workspace member, admin or owner, platform owner. Is that checked with `relay/lib/auth.js` before any other work, including before reading another workspace's secrets?
2. **Rate limit.** Which `createLimiter` key (IP, user, install) and what limit? Remember limits are per instance and reset on deploy.
3. **Input.** Body size limit passed to `readJson`; every field validated and clamped; file types checked by magic bytes.
4. **Outbound requests.** Does the route fetch a URL that a user can influence? If yes, use the SSRF guard (`relay/lib/safeUrl.js`): https only, no private, loopback, link-local or `.internal` hosts, `redirect: 'error'`.
5. **Webhooks.** Signature verified with a timestamp tolerance and `timingSafeEqual`; state re-fetched from the source (as Stripe subscription events are) instead of trusting event order.
6. **Data returned.** Only the caller's own data; no internal error text; no configuration detail on public routes.
7. **Logging.** Event name plus non-sensitive fields; emails reduced to domain; no tokens, audio or note text.
8. **Database.** Service-role use is limited to what RLS cannot express; security definer functions set `search_path` and revoke anon and public execute.
9. **Headers and CORS.** Security headers applied by the server wrapper; origin on the CORS allowlist.
10. **Retention.** Any new stored data has a retention rule in [data-classification-and-retention.md](data-classification-and-retention.md).

For the desktop app, also check: IPC handlers accept only the app page as sender; paths stay inside the vault or data folder; `shell.openExternal` only for https; no `shell: true`; new windows set `contextIsolation`, `sandbox` and a deny-by-default permission handler.

## Review checklist

The pull request template (`.github/pull_request_template.md`, PR #288 in review) carries a short security checklist. Reviewers also check the full list below.

- [ ] Tests added or updated for each behavior change, and they pass locally.
- [ ] No secrets, personal data, home paths or real email addresses in the diff.
- [ ] Authorization checked before any side effect.
- [ ] Input size and shape validated.
- [ ] Errors to callers are generic; details are logged.
- [ ] New migration numbered after the highest file, with a header saying it is not yet applied, and an SQL test in `supabase/tests/` where the pattern fits.
- [ ] RLS enabled on any new table; new functions set `search_path` and revoke anon execute.
- [ ] New dependency justified, and its license is not GPL or AGPL.
- [ ] Docs in `docs/security/` updated if a control changed.

## Secrets handling

- Production secrets live in Railway variables, GitHub Actions secrets (release secrets move into the `release` environment once it has a required reviewer; Owner action), Supabase Vault and the macOS Keychain.
- On the Security Owner's Mac, scripts and agents run with keys injected by the secret runner (`secret-run NAME -- command`), which never prints the value. Nobody reads `.env` files or credential files into a terminal or chat.
- `gh secret set` reads values from a file or prompt, never `--body -`.
- Any secret that reaches a log, commit, chat or screenshot is rotated the same day and treated as an incident.

## Test requirements

- App: `npm run typecheck`, `npm run lint`, `npm test` (vitest), both edition builds with `check:edition`, `check:content`.
- Relay: `npm test` in `relay/`, plus `npm run check:image`.
- Database: SQL tests in `supabase/tests/`, run by CI against a fresh stack with every migration.
- Security-relevant behavior (authorization, RLS, purge jobs, guards) needs a test that fails without the fix.

## Evidence

Pull request descriptions and templates; CI runs; tests in `app/test/`, `relay/test/`, `supabase/tests/`; gitleaks and secret scanning history.

## Review

Reviewed yearly and when the tech stack changes.
