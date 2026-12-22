## Summary

<!-- What changes and why, in a few sentences. Link the issue if there is one. -->

## Test plan

<!-- How you checked it: tests added or run, manual steps, screenshots for UI. -->

## Security checklist

- [ ] No secrets, tokens or personal data in code, tests, logs or fixtures
- [ ] New input from the renderer, a request body, a webhook or another person's content is validated
- [ ] New relay routes check the caller's token, workspace membership and plan
- [ ] New tables have row level security and policies; new SECURITY DEFINER functions set `search_path`
- [ ] New migrations are marked not yet applied; the code owner applies them after merge
- [ ] New dependencies are needed, maintained, and pass dependency review
- [ ] Security-relevant actions write to the audit log where one exists
