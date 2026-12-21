# Research — Experiment 134 (Monday lane: email authentication) · Precinto

Run date: 2026-12-21 (UTC). Monday theme: email authentication.

Three scouts researched in parallel: (1) what is rising this month, (2) real small-business pain, (3) what already exists and why it falls short. Then the lead agent opened the primary sources the tool's rules come from and read those passages itself. Every source below was opened during this run. "Lead" means the lead agent fetched it and read the fact quoted; "scout" means a scout opened it and the lead did not open it again.

Already covered by this lab, so excluded: domain checker with MTA-STS and TLS-RPT presence and live policy check (Remitente, exp. 100/106), DMARC aggregate report reader (Recuento, exp. 107), header and bounce explainer (Matasellos, exp. 114/133), DKIM key splitting (Rebanada, exp. 121), BIMI (Membrete, exp. 127).

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [RFC 8460 — SMTP TLS Reporting](https://www.rfc-editor.org/rfc/rfc8460.html) | 2018-09 | 2026-12-21 (lead) | primary (spec) | Section 4.4 defines the report fields (`organization-name`, `date-range`, `report-id`, `policies[]` with `policy`, `summary`, `failure-details`); `policy-type` is `tlsa`, `sts` or `no-policy-found`; section 4.3 lists the result types in three groups (negotiation, policy, general), `validation-failure` is the catch-all that should carry a `failure-reason-code`. Section 5 recommends gzip and the `sender!policy-domain!begin!end!id.json.gz` file name. Appendix B's example is a testing-mode day with an expired certificate, no STARTTLS and a generic failure, the model for one test. |
| 2 | [RFC 8461 — MTA-STS](https://www.rfc-editor.org/rfc/rfc8461.html) | 2018-09 | 2026-12-21 (lead) | primary (spec) | Section 3.2: `version: STSv1`, `mode` is enforce/testing/none, `max_age` up to 31557600, at least one `mx` unless mode none. Section 4.1: `*` matches only the whole left-most label. Section 5: in enforce, senders must not deliver to hosts that fail MX matching, certificate validation or lack STARTTLS; in testing they report and still deliver. Section 3.3: only HTTP 200, no redirects, text/plain. Section 8.1: update the policy file before the TXT record. |
| 3 | [Google Workspace Admin Help — About MTA-STS and TLS reporting](https://knowledge.workspace.google.com/admin/gmail/advanced/about-mta-sts-and-tls-reporting) | updated 2026-12-17 | 2026-12-21 (lead) | primary (vendor docs) | Recommends testing mode first and using the daily reports to fix problems before enforce; requires a valid public certificate and TLS 1.2 or higher; gives **no number of days** for testing. So the tool's 14-day threshold is stated as its own choice, configurable with `--min-days`. |
| 4 | [Stalwart support — TLS-RPT reports from Google rejected: empty sending-mta-ip](https://support.stalw.art/t/tls-rpt-reports-from-google-rejected-empty-sending-mta-ip-causes-invalid-ip-address-syntax/1958) | 2026-10-17 (reply 2026-10-18) | 2026-12-21 (lead) | issue tracker / user pain | Google's reports carry `"sending-mta-ip": ""` and broke a mail server's parser until a fix. Precinto treats empty fields as missing and lists it as a handled quirk; a test covers it. |
| 5 | [Microsoft Q&A — MTA-STS failure](https://learn.microsoft.com/en-us/answers/questions/2122310/mta-sts-failure) | 2024-11-22, answer 2025-07-09 | 2026-12-21 (lead) | user pain | Microsoft reported `sts-policy-fetch-error` while online checkers said the policy was fine. The only concrete fix, from a community member (not Microsoft staff): the MX pointed to a CNAME. Precinto mentions it as "reported by users", not as fact. |
| 6 | [Comments on a public MTA-STS gist](https://gist.github.com/Tugzrida/61235545dfc122262c69b0ab50265582) | comments 2024-05-30/31 | 2026-12-21 (scout) | user pain | A CDN's browser integrity check blocked the sender fetching the policy. Precinto's fetch-error advice says to remove bot challenges from the mta-sts subdomain, and it flags a pasted "policy" that is really an HTML page. |
| 7 | [Mail-in-a-Box forum — mail from noreply-smtp-tls-reporting@google.com](https://discourse.mailinabox.email/t/received-a-mail-from-noreply-smtp-tls-reporting-google-com/7248) | 2020-11-17 | 2026-12-21 (scout) | user pain | The owner did not know what the report email was, whether the JSON attachment was safe or why it came. The demo's first line says what these emails are. |
| 8 | [Mail-in-a-Box forum — digging into STSFetchResult FETCH_ERROR](https://discourse.mailinabox.email/t/digging-into-stsfetchresult-fetch-error/8464) | 2021-10-15 | 2026-12-21 (scout) | user pain | Fetch errors with no confirmed cause; the certificate was valid. Shows why the fix list for fetch errors has several checks, not one. |
| 9 | [Relaymetry — TLS-RPT report analyzer](https://relaymetry.com/tools/tls-rpt-report-analyzer) | no date | 2026-12-21 (scout) | existing tool | Reads .json and .json.gz in the browser. Close to our reader; in English, and (as far as the scout saw) it does not check the reports against your policy file and MX list or give an enforce verdict. |
| 10 | [DMARCguard — TLS report analyzer](https://dmarcguard.io/tools/tls-report-analyzer/) | no date | 2026-12-21 (scout) | existing tool | Browser-based, but .json only: the .gz must be unpacked by hand first. |
| 11 | [URIports pricing](https://www.uriports.com/pricing) | no date | 2026-12-21 (scout) | existing tool | Report monitoring needs an account and a paid plan after a one-month trial. |
| 12 | [MXToolbox — MTA-STS lookup](https://mxtoolbox.com/mta-sts.aspx) | no date | 2026-12-21 (scout) | existing tool | Checks a published domain online; the scout saw no way to paste a draft policy. |
| 13 | [Uptimia — MTA-STS checker](https://www.uptimia.com/mta-sts-checker) | no date | 2026-12-21 (scout) | existing tool | Free, compares mx lines with live MX, but online and on published records only. |
| 14 | [aykevl.nl MTA-STS validator](https://aykevl.nl/apps/mta-sts/) | no date | 2026-12-21 (scout) | existing tool | "This service has been discontinued." |
| 15 | [parsedmarc](https://github.com/domainaware/parsedmarc) | last push 2026-12-21 | 2026-12-21 (scout) | existing tool | Parses TLS-RPT too, but it is a Python command-line program with separate dashboards: not for a shop owner. |
| 16 | [Dvorinka/herald pull request #237](https://github.com/Dvorinka/herald/pull/237) | merged 2026-12-12 | 2026-12-21 (scout) | rising | An open-source project just added TLS-RPT report reading and an MTA-STS mode switch: a small signal of demand, one project, not a trend. |
| 17 | [EasyDMARC — What is MTA-STS](https://easydmarc.com/blog/what-is-mta-sts-and-why-do-you-need-it/) | 2026-12-02 | 2026-12-21 (scout) | vendor blog | Explains "MTA-STS policy is missing" with six causes (TXT, subdomain, path, certificate, permissions, syntax). |
| 18 | [RFC 9991 — DMARC failure reporting](https://datatracker.ietf.org/doc/html/rfc9991) | 2026-05 | 2026-12-21 (scout) | primary (spec) | Candidate B below; the RFC itself says many large providers limit or do not send these reports. |
| 19 | [Proofpoint — Next-generation DMARC](https://www.proofpoint.com/us/blog/cyberthreats/next-generation-dmarc-whats-changing-and-why-it-matters) | 2026-06-11 (updated 06-26) | 2026-12-21 (scout) | vendor blog | Summary of RFC 9991 failure-report fields and privacy rules. |
| 20 | [RFC 8058 — one-click unsubscribe](https://www.rfc-editor.org/rfc/rfc8058.html) | 2017-01 | 2026-12-21 (scout) | primary (spec) | Candidate C: `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, an HTTPS URI, both headers covered by DKIM. |
| 21 | [Courier — List-Unsubscribe checker](https://www.courier.com/tools/list-unsubscribe-checker) | no date | 2026-12-21 (scout) | existing tool | Browser-based; per the scout it does not check DKIM `h=` coverage. |
| 22 | [Microsoft Q&A — set List-Unsubscribe-Post via Graph](https://learn.microsoft.com/en-us/answers/questions/2128545/how-to-set-both-list-unsubscribe-post-and-list-uns) | 2024-12-09 | 2026-12-21 (scout) | user pain | Graph only allows X- headers, so the one-click header cannot be set; unresolved. |
| 23 | [Google email sender guidelines](https://support.google.com/a/answer/81126) | no date shown | 2026-12-21 (scout) | primary (vendor docs) | One-click unsubscribe required since 2024; nothing new found for Nov–Dec 2026. |
| 24 | [DKIM2 specification draft](https://datatracker.ietf.org/doc/draft-ietf-dkim-dkim2-spec/) | -12, 2026-12-20 | 2026-12-21 (scout) | primary (draft) | Still a working-group draft: too early for a tool. |

Primary sources (spec, vendor docs, issue tracker): 1, 2, 3, 4, 18, 20, 23, 24. Lead-verified: 1–5.

## Judge

Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Total | Notes |
|---|---|---|---|---|---|---|
| **A. TLS report reader + enforce verdict against the pasted policy and MX list** | 4 | 4 | 5 | 4 | **320** | Real confusion (7, 8, 5), real parser traps (4), Google's page rewritten 2026-12-17 says "test first" with no criterion (3). Plain readers exist (9, 10), but none found says "can I switch to enforce" by checking reports against the policy and MX list, in Spanish, offline. Reuses Recuento's tested decompressor. |
| B. DMARC failure-report (ruf) reader, RFC 9991 | 3 | 4 | 4 | 2 | 96 | New RFC, real gap, but few large providers send these reports (18): little use for a small shop. |
| C. One-click unsubscribe checker on a pasted message | 4 | 2 | 5 | 3 | 120 | Useful, but nothing new since 2024 (23) and free browser checkers exist (21); the DKIM `h=` gap is small and Matasellos already reads the headers. Kept for a Sunday version of Matasellos. |
| D. Draft mta-sts.txt validator alone | 3 | 2 | 5 | 2 | 60 | Folded into A (the policy box), since Remitente already checks published policies. |

**Pick: A — Precinto.** Losing ideas kept above for later runs.

## Facts the code relies on (and where)

- Field names and result types: RFC 8460 sections 4.3–4.4 (source 1). Unknown types are shown as CHECK with their name, never guessed.
- `mx-host` as string or list, empty `sending-mta-ip`, numbers as strings: tolerated (source 4; the list form is handled defensively).
- MX matching: RFC 8461 section 4.1 (source 2), tested with the three cases of the RFC text.
- Policy fields and limits: RFC 8461 section 3.2 (source 2).
- "Change the file first, then the TXT id": RFC 8461 section 8.1 (source 2).
- 14 days and two senders before "ready": **this tool's choice**, said in the README and the verdict text; Google gives no number (source 3).
- MX-as-CNAME and bot-challenge causes: labelled as reported by users (sources 5, 6).
