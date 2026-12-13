# Vendor management

Owner: Security Owner (founder). Last reviewed: 2026-12-12. Next review: 2027-12.

## Purpose

Know which third parties process Quorum or customer data, check that they protect it, and tell customers who they are.

## Scope

Every vendor that stores or processes customer data (subprocessors) and every vendor whose compromise could change Quorum's code or releases (critical suppliers).

## Policy

- A new subprocessor is reviewed and added to the table below and to the privacy policy (`site/legal/privacy/index.html`) before it receives customer data.
- Each subprocessor must offer MFA on our account, encryption in transit, and a published security page or SOC 2 / ISO 27001 report.
- A data processing agreement (DPA) is signed where the vendor offers one.
- Data sent to each vendor is the minimum the feature needs.

## Procedures

### New vendor review

1. Name the data the vendor will receive and its class ([data-classification-and-retention.md](data-classification-and-retention.md)).
2. Collect the vendor's SOC 2 Type II report (or ISO 27001 certificate) and DPA. Note the hosting location.
3. Check model-training and retention terms for AI and speech vendors.
4. Turn on MFA for our account and add it to the access inventory.
5. Add a row below, update the privacy policy, and add a risk register row if a gap remains.

### Annual review

Once a year, for each row: download the latest SOC 2 report (or the vendor letter that covers the gap since the last report), check for breach notices from the past year, confirm the DPA is current, confirm the data sent has not grown, and update the "Last reviewed" date.

## Subprocessors and critical suppliers

| Vendor | Purpose | Data received | Location | Applies to |
|---|---|---|---|---|
| Supabase | Cloud database, Auth, Storage, Vault | Synced notes, meetings, transcript segments, chats, attachments, knowledge bases, account email, workspace membership, connector secrets (in Vault) | United States (privacy policy) | Cloud |
| Railway | Hosts the relay and the quorum.watch site | Request metadata and IP addresses, call audio in transit, relay logs | To confirm | Cloud; site. Not yet named in the privacy policy subprocessor list (Owner action) |
| Stripe | Payments and subscriptions | Billing contact and card details (held by Stripe); we keep only customer and subscription ids | To confirm | Cloud |
| Anthropic | Summaries and notes generation through the relay | Transcript text for managed notes | To confirm | Cloud |
| AssemblyAI | Managed speech to text | Call audio streamed in real time; account opted out of training, zero retention for streaming | To confirm | Cloud |
| Deepgram | Managed speech to text | Call audio streamed in real time; every request carries the model-training opt-out | To confirm | Cloud |
| Resend | Sign-in code emails and owner notices | Email address, one-time code | To confirm | Cloud |
| FormSubmit | Delivers contact form messages from quorum.watch | Name, email address and message | To confirm | Site |
| GitHub | Source code, CI, release hosting and update feed | Source code; IP address of apps checking for updates | To confirm | All |
| Apple | Developer ID signing and notarization | Built app binaries for notarization | To confirm | All |
| Google | Calendar and Drive connectors; Google Workspace for company email | Calendar events read on the Mac; Drive refresh token for knowledge base sync (stored in Vault); company email | To confirm | All; Cloud for Drive sync |

Hugging Face serves two open models the app downloads once; it receives an IP address and no customer content, so it is listed in the privacy policy and treated as a low-risk supplier.

Customer-chosen providers in the Local edition (a speech or model provider with the customer's own key) are the customer's own vendors. Data goes from the Mac to that provider directly.

## Evidence

This table and its git history; the privacy policy vendor list; vendor SOC 2 reports and signed DPAs (stored privately); annual review notes.

## Review

Reviewed yearly and whenever a vendor is added, removed or changes what it receives.
