# Research — Experiment 140 (Monday lane: email authentication) · Apagón

Run date: 2026-12-28 (UTC). Monday theme: email authentication.

Three scouts researched in parallel: (1) what is new this month, (2) real small-business pain, (3) what already exists and where it falls short. The lead agent then opened the sources the tool's rules come from. "Lead" means the lead agent opened it in this run; "scout" means a scout did and the lead did not open it again. Pages were read through a text extractor.

Already covered by this lab, so excluded: domain checker (Remitente, 100/106), DMARC reports (Recuento, 107), headers and bounces (Matasellos, 114/133), DKIM key splitting (Rebanada, 121), BIMI (Membrete, 127), TLS-RPT and MTA-STS (Precinto, 134).

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [Exchange Team — Reminder: SMTP AUTH Basic Authentication will be disabled by default soon](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078) | 2026-12-16 | 2026-12-28 (lead) | primary | Gradual rollout from the end of January 2027. Self-service exemption at aka.ms/SMTPBasicAuthDiag: 10 addresses per run, 50 mailboxes, until 2027-03-31. `SmtpClientAuthenticationDisabled = $false` does not exempt anything. |
| 2 | [Exchange Team — Updated deprecation timeline](https://techcommunity.microsoft.com/blog/Exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835) | 2026-01-27, updated 2026-12-24 | 2026-12-28 (lead) | primary | Off by default for existing tenants at the end of January 2027; says administrators can still enable it, without giving a procedure; final removal date to be announced in the second half of 2027. |
| 3 | [Message Center MC1603745 (public copy)](https://mc.merill.net/message/MC1603745) | 2026-12-23 | 2026-12-28 (lead) | copy of vendor notice | Rollout from late January to mid-March 2027; blocked mail is "by design" and gets no urgent support. |
| 4 | [Exchange Team — original retirement post](https://techcommunity.microsoft.com/blog/exchange/exchange-online-to-retire-basic-auth-for-client-submission-smtp-auth/4114750) | 2024-04-15, updated since | 2026-12-28 (lead) | primary | Error text `550 5.7.30 Basic authentication is not supported for Client Submission`; servers smtp.office365.com and smtp-legacy.office365.com. Its dates are superseded by 1 and 2. |
| 5 | [Microsoft Learn — SMTP AUTH clients report](https://learn.microsoft.com/en-us/exchange/monitoring/mail-flow-reports/mfr-smtp-auth-clients-report) | 2026-12-09 | 2026-12-28 (lead) | primary | Columns: sender address, domain, authentication protocol (TlsAuthLogin = Basic, XOAUTH2 = Modern), TLS 1.0/1.1/1.2 percentages, messages sent. 7 days by default, 90 at most, CSV export. No device column. |
| 6 | [Microsoft Learn — Set up a device or application to send email](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/how-to-set-up-a-multifunction-device-or-application-to-send-email-using-microsoft-365-or-office-365) | 2026-10-05 | 2026-12-28 (lead) | primary | Requirements of each method: relay needs a certificate or a static unshared IP and port 25, and is not allowed from third-party hosting; Direct Send only reaches your own organisation and is not recommended for most; 465 is not supported; TLS 1.2 or later. |
| 7 | [Microsoft Learn — High Volume Email](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/high-volume-mails-m365) | 2026-12-09 | 2026-12-28 (lead) | primary | Internal recipients only; smtp.hve.mx.microsoft:587; needs an Azure billing policy; USD 42 per million recipients; security defaults block its passwords too. |
| 8 | [Exchange Team — High Volume Email: continued support for Basic](https://techcommunity.microsoft.com/blog/exchange/high-volume-email-continued-support-for-basic-authentication--other-important-up/4411197) | 2025-05-06, updated 2026 | 2026-12-28 (lead) | primary | HVE accepts passwords until September 2028. |
| 9 | [Exchange Team — Reject Direct Send generally available](https://techcommunity.microsoft.com/blog/exchange/reject-direct-send-now-generally-available-in-exchange-online/4573787) | 2026-11-16 | 2026-12-28 (lead) | primary | On by default in new tenants with no way to disable it; opt-in for existing ones; error 550 5.7.68; legitimate senders need a connector. |
| 10 | [Azure Communication Services retirement guide](https://github.com/MicrosoftDocs/azure-docs/blob/main/articles/communication-services/acs-retirement-and-breaking-changes-guide.md) | announced 2026-09-23 | 2026-12-28 (lead) | primary | ACS Email retires on 2028-09-30. New email resources are still possible but Microsoft recommends not onboarding new solutions. |
| 11 | [Microsoft Learn — ACS Email SMTP](https://learn.microsoft.com/en-us/azure/communication-services/concepts/email/email-smtp-overview) | 2026-09-23 | 2026-12-28 (lead) | primary | Carries the retirement warning. Source 6 still recommends ACS for external recipients: a trap for whoever follows it today. |
| 12 | [Microsoft Learn — OAuth for IMAP, POP and SMTP](https://learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth) | 2025-10-17 | 2026-12-28 (lead) | primary | XOAUTH2 format, app registration in Entra. |
| 13 | [Microsoft Learn — Enable or disable SMTP AUTH](https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission) | 2026-10-07 | 2026-12-28 (lead) | primary | Outlook and most modern mail programs do not use SMTP AUTH; how the organisation and mailbox settings interact. |
| 14 | [Microsoft Learn — Deprecation of Basic authentication](https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/deprecation-of-basic-authentication-exchange-online) | 2026-07-16 | 2026-12-28 (lead) | primary | Other protocols already lost it; SMTP AUTH points to source 2. |
| 15 | [Microsoft Q&A — Will SMTP AUTH Basic stay enabled?](https://learn.microsoft.com/en-us/answers/questions/6094020/will-smtp-auth-basic-authentication-stay-enabled-f) | 2026-12-07 | 2026-12-28 (lead) | user pain | A company whose applications send this way asks whether its settings will be respected; nobody could confirm it. |
| 16 | [Microsoft Q&A — Multifunction printer for OAuth](https://learn.microsoft.com/en-us/answers/questions/5859387/how-to-configure-a-multifunction-printer-for-oauth) | 2026-04-14 | 2026-12-28 (lead) | user pain | An HP E67650 failed with no useful message; clearing and re-entering the settings fixed it. One case, cause unknown. |
| 17 | [Ricoh — impact and supported products](https://www.ricoh.com/info/2025/0526_1) | 2026-02-06 | 2026-12-28 (lead) | device maker | Lists models with OAuth firmware; the answer depends on the exact model. |
| 18 | [Konica Minolta — OAuth 2.0 information](https://www.konicaminolta.eu/eu-en/support/oauth2.0-information) | 2026-04-01 | 2026-12-28 (lead) | device maker | Unlisted models get no firmware. Hence the ready-made question for the maker instead of a brand table that would age. |
| 19 | [FluentSMTP readme](https://github.com/WPManageNinja/fluent-smtp/blob/master/readme.txt) | version 2.6.0 | 2026-12-28 (lead) | plugin docs | Free Microsoft 365 connection with OAuth2 through Graph; no password stored on the site. |
| 20 | [WP Mail SMTP — Outlook mailer](https://wpmailsmtp.com/docs/how-to-set-up-the-outlook-mailer-in-wp-mail-smtp/) | 2026-06-29 | 2026-12-28 (lead) | plugin docs | The Microsoft mailer needs the Pro licence. |
| 21 | [pingferry-scan](https://github.com/pingferry/pingferry-scan) | pushed 2026-12-06 | 2026-12-28 (lead) | existing tool | Closest tool: reads the same CSV locally. English, run by a relay vendor that recommends its own service, still says "end of December 2026", does not read application settings. |
| 22 | [Find-SmtpAuthSenders](https://github.com/Donrulezz/Find-SmtpAuthSenders) | pushed 2026-11-03 | 2026-12-28 (scout; lead checked its description and date) | existing tool | PowerShell with an administrator role. |
| 23 | [InboxReady — SMTP AUTH migration](https://www.inboxreadyapp.com/smtp-auth-migration) | no date | 2026-12-28 (lead) | existing tool | The diagnostic tool is a waiting list. |
| 24 | [smtp365.eu guides](https://smtp365.eu/en/guides) | no date | 2026-12-28 (lead) | existing service | Paid relay with guides. |
| 25 | [administraciondesistemas.com — guía para migrar](https://administraciondesistemas.com/exchange-online-smtp-auth-basico-guia-migrar-oauth-graph-relay-hve/) | 2026-12-17 | 2026-12-28 (lead) | Spanish guide | Good article for administrators; no tool. |
| 26 | [Guardio — SoftSeal](https://guard.io/labs/softseal---microsoft-365-flaw-let-attackers-forge-emails-from-major-brands) | 2026-12-14 | 2026-12-28 (scout) | research | Candidate D. |
| 27 | [Microsoft Q&A — no incoming mail after a nameserver change](https://learn.microsoft.com/en-us/answers/questions/6025924/incoming-email-delivery-failure-after-nameserver-c) | 2026-10-05 | 2026-12-28 (scout) | user pain | Candidate B: about five days without receiving mail. |
| 28 | [Cloudflare — DNS quick scan](https://developers.cloudflare.com/dns/zone-setups/reference/dns-quick-scan/) | 2026-04-16 | 2026-12-28 (scout) | vendor docs | Candidate B: its scan can miss records such as custom DKIM names. |
| 29 | [RFC 9989 — DMARC](https://www.rfc-editor.org/rfc/rfc9989.txt) | 2026-05 | 2026-12-28 (scout) | spec | Candidate B: rollout advice at `none` and `quarantine`. |
| 30 | [WordPress — wp_mail()](https://developer.wordpress.org/reference/functions/wp_mail/) | no date | 2026-12-28 (scout) | docs | Candidate C: a true return does not confirm delivery. |

Did not open: HP's OAuth setup page (connection reset), so HP appears only through source 16.

**Where Microsoft's pages disagree.** Source 2 says administrators can still enable Basic after the change; sources 1 and 3 only describe the temporary exemption. The tool describes the exemption and does not promise a re-enable switch.

**Not known.** No real export of the report was available, so the literal CSV headers are not confirmed. The reader uses the column names of source 5, ignores case and punctuation, accepts both forms of the protocol value and says so when it cannot find the sender column.

## Judge

Usefulness × freshness × feasibility × shareability, 1–5 each.

| Candidate | U | F | Fe | S | Total | Decision |
|---|---|---|---|---|---|---|
| **A. What stops when Microsoft 365 switches off SMTP passwords, and the way out for each** | 5 | 5 | 5 | 5 | 625 | **Chosen.** Dated, affects ordinary scanners and invoices, and the choice of route has traps that official pages still contain (11) |
| B. Old DNS versus new DNS: which mail breaks if I switch | 5 | 3 | 4 | 4 | 240 | Strong; keep for a coming Monday |
| C. Contact-form settings checker (visitor's address in From) | 4 | 2 | 4 | 4 | 128 | Real, weaker evidence this month |
| D. SoftSeal traces in headers | 2 | 4 | 3 | 3 | 72 | Overlaps with Matasellos; Microsoft already contained it |
