# Incident response plan

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12. Last tabletop exercise: none yet (Owner action).

## Purpose

Detect, contain and recover from security incidents quickly, tell affected customers on time, and learn from each one.

## Scope

Any event that threatens the confidentiality, integrity or availability of Quorum Cloud, the release pipeline, the desktop app's update channel, vendor accounts or customer data. Examples: a leaked key, unauthorized access to Supabase or Railway, a vulnerability report to security@quorum.watch, a malicious release, a vendor breach notice, a relay outage.

## Severity levels

| Level | Definition | Examples | First response |
|---|---|---|---|
| Sev 1 | Confirmed or likely access to customer data, or a compromised release or signing key | Service-role key leaked; a tampered DMG published; RLS bypass in production | Target: within 1 hour of awareness, any day |
| Sev 2 | Serious vulnerability or outage with no confirmed data access | Exploitable bug reported, not yet used; relay down for more than 1 hour; vendor breach that may include our data | Within 4 hours |
| Sev 3 | Limited weakness or short disruption | Medium finding; failed purge job; short relay restart loop | Next business day |
| Sev 4 | Low risk or informational | Low finding; scanner false positive; suspicious but harmless traffic | Next planned work session |

## Roles

| Role | Held by | Duties |
|---|---|---|
| Incident lead | Security Owner (founder) | Declares the incident and its severity, makes decisions, does the technical work, writes the log |
| Communications | Security Owner (founder) | Customer, vendor and regulator notices |
| Outside advisor | Open slot. Fill with a named security consultant or breach counsel and record their contact here. | Second opinion on containment and on whether notice is required; legal advice on breach law |
| Vendors | Supabase, Railway, Stripe, GitHub, Apple support | Logs, account recovery, key revocation on their side |

Once the outside advisor slot is filled: if the Security Owner is unavailable for more than 24 hours during a Sev 1, the outside advisor contacts customers with the prepared notice and asks vendors to suspend the affected service. Until then this is a gap tracked as R-PPL1.

## Policy

- Every suspected incident is logged, even when it turns out to be harmless.
- Evidence is preserved before systems are changed where that does not extend harm.
- A confirmed breach of customer data is reported to affected customers **within 72 hours** of confirmation. If a contract or law sets a shorter deadline, that deadline applies. This is an internal target; the privacy policy currently promises notice "as the law requires".
- Every Sev 1 and Sev 2 gets a written postmortem within 10 business days.

## Procedures

1. **Detect and record.** Sources: security@quorum.watch, GitHub security alerts, CodeQL and Dependabot, uptime workflow failures, Railway and Supabase alerts, customer reports, vendor notices. Open a private incident log (date, time, source, first facts).
2. **Triage.** Assign a severity. For Sev 1 and Sev 2, contact the outside advisor.
3. **Contain.** Typical actions:
   - Rotate the exposed key in the vendor console, then update Railway variables or GitHub secrets.
   - Revoke Supabase sessions for affected users; remove a compromised `platform_owners` row; disable a connector.
   - Pause the Railway service or scale it to zero.
   - Unpublish or delete a bad GitHub release so the update feeds stop serving it.
   - Revoke the Developer ID certificate through Apple if signing material leaked.
4. **Investigate.** Read relay JSON logs in Railway, Supabase logs and `platform_audit`, GitHub audit log, Stripe events. Write down what data was reached, for which customers and when.
5. **Eradicate and recover.** Fix the cause through the emergency change path ([change-management-policy.md](change-management-policy.md)). Restore data from backup if needed ([backup-and-disaster-recovery.md](backup-and-disaster-recovery.md)). Confirm `/healthz` and core flows work.
6. **Notify.** For a confirmed breach of customer data: email each affected workspace owner within 72 hours with what happened, what data, what was done and what they should do. Notify regulators where law requires (the outside advisor confirms). For a vendor breach, follow the vendor's guidance and tell customers if their data was involved.
7. **Close.** Write the postmortem, add new risks to the risk register, update policies if needed.

### Customer notice template

```
Subject: Security notice about your Quorum workspace

On <date> we found <short description>. It affected <data types> for <workspace or account>.
We <containment steps> on <date>. <Whether the issue is resolved>.
What you should do: <steps, or "no action is needed">.
Questions: reply to this email or write to security@quorum.watch.
```

### Postmortem template

```
Incident id:            INC-YYYY-NN
Severity:               Sev 1 / 2 / 3 / 4
Detected:               <date time, source>
Contained:              <date time>
Resolved:               <date time>
Customer notice sent:   <date time, or not required and why>
Summary:                <two or three sentences>
Timeline:               <time-stamped list>
Root cause:             <what failed and why>
Data affected:          <types, number of workspaces or users>
What worked:
What did not work:
Actions:                <action, owner, due date, risk register id>
```

### Annual tabletop exercise

Once a year, walk through one scenario (for example "service-role key pushed to a public branch") with the outside advisor, walk through each step of this plan without changing production systems, and record the date, scenario, gaps found and actions in the incident log.

## Evidence

Incident log, postmortems, customer notices, tabletop records, `SECURITY.md`.

## Review

Reviewed yearly, after each tabletop and after every Sev 1 or Sev 2.
