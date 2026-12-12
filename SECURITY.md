# Security

## Supported versions

Only the latest published release of Quorum (both the Local and Cloud editions) receives security fixes. Installed apps update themselves from GitHub Releases; if you are on an older version, update before reporting. The hosted relay deploys from `main`; database migrations are applied after each change merges.

## Reporting a vulnerability

Email security@quorum.watch. Include the version, steps to reproduce, and the impact you see.

Please do not file public issues or pull requests for vulnerabilities. Use email so a fix can ship before the details are public.

## What to expect

- A first response within 5 business days.
- Our target for a fix or mitigation, from when we confirm the issue: critical 7 days, high 30 days, medium 90 days, low in the next planned release. These match our [vulnerability management policy](docs/security/vulnerability-management.md).
- Updates while we work on it, and credit in the release notes if you want it.

## Safe harbor

We will not take legal action against anyone who reports a vulnerability in good faith, stays within the scope below, avoids privacy violations, data destruction and service disruption, and gives us reasonable time to fix the issue before disclosing it.

## Scope

- The desktop app (`app/`), including the main process, renderer, CLI and MCP server
- The helper (`helper/`): audio capture, transcription, Accessibility access
- The Cloud schema and policies (`supabase/`)
- The Cloud relay (`relay/`): managed transcription, connector sign-in and webhooks, billing routes

Reports about third-party services the app connects to (Supabase, Claude Code, meeting providers) should go to those vendors.

## Security program

Our security policies, subprocessor list, risk register and control matrix are in [docs/security/](docs/security/README.md).
