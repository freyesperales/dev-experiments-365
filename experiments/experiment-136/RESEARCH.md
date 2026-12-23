# Research — Experiment 136 (Wednesday lane: web hygiene) · Vigencia

Run date: 2026-12-23 (UTC). Three scouts researched in parallel: what is new, real pain, and what already exists. The lead agent then downloaded the primary pages behind each rule.

"Lead" means the lead agent downloaded the page and read the passage used. "Scout" means only a scout opened it.

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [ICANN — Expired Registration Recovery Policy](https://www.icann.org/resources/pages/errp-2013-02-28-en) | 2013-02-28 (in the URL) | 2026-12-23 (lead) | primary | Notices about one month and one week before, one more within five days after; the registrar may delete at any time after expiry; 30 days to restore after deletion, except sponsored endings; fees must be published. |
| 2 | [ICANN — EPP status codes](https://www.icann.org/resources/pages/epp-status-codes-2014-06-16-en) | 2014-06-16 (in the URL) | 2026-12-23 (lead) | primary | Meaning and advice for every code; release five calendar days after the 30-day redemption; reasons for clientHold; seven-day restoration window. |
| 3 | [ICANN — Renewal and expiration FAQs](https://www.icann.org/resources/pages/domain-name-renewal-expiration-faqs-2018-12-07-en) | 2018-12-07 (in the URL) | 2026-12-23 (lead) | primary | Keep the payment details of automatic renewal up to date; a name in redemption must be restored by the current registrar, possibly for a fee. |
| 4 | [NIC Chile — User account procedure](https://www.nic.cl/normativa/procedimiento-cuentas-usuario.html) | no date | 2026-12-23 (lead) | primary | Sections 5 and 6: deactivated at expiry; 30 days to pay the restoration, online only; one year added from the current expiry date. |
| 5 | [NIC Chile — Prices](https://www.nic.cl/dominios/tarifas.html) | in force since 2023-11-01 | 2026-12-23 (lead) | primary | Restoration costs the same as a renewal: CLP 9,990 for one year. Not shown in the tool because prices change. |
| 6 | [NIC Chile — WHOIS page](https://www.nic.cl/registry/Whois.do?d=nic.cl) | live | 2026-12-23 (lead) | primary | Real field names in Spanish and Chilean time zone, used to build the parser. |
| 7 | [Red.es — Instruction on .es domains](https://www.dominios.es/es/sobre-dominios/normativa/instruccion-director-general-red) | no date read | 2026-12-23 (lead) | primary | "Baja automática": after expiry the name stays assigned but not visible for five calendar days, then it is free. |
| 8 | [dominios.es — FAQ 12 and 13](https://www.dominios.es/en/sobre-dominios/faqs) | no date | 2026-12-23 (lead) | primary | Says 5 days to pay plus 5 to settle, lost 10 days after expiry. |
| 9 | [IANA — RDAP bootstrap file](https://data.iana.org/rdap/dns.json) | 2026-12-02 | 2026-12-23 (lead) | primary | 1,205 endings; .es, .cl, .eu, .co, .io, .mx are not there. Source of `registries.js`. |
| 10 | [Verisign RDAP — example.com](https://rdap.verisign.com/com/v1/domain/example.com) | live | 2026-12-23 (lead) | primary | Real record used to check the reader; allows requests from a browser. |
| 11 | [RFC 9083 — RDAP JSON](https://www.rfc-editor.org/rfc/rfc9083.txt) | 2021-06 | 2026-12-23 (lead, searched) | primary | Structure of events, status and entities. |
| 12 | [RFC 8056 — EPP and RDAP status mapping](https://www.rfc-editor.org/rfc/rfc8056.txt) | 2017-01 | 2026-12-23 (lead, searched) | primary | clientHold is "client hold"; ok is "active". |
| 13 | [ICANN compliance dashboard, August 2026](https://compliance-reports.icann.org/compliance/dashboard/2026/0826/report.html) | 2026-08 | 2026-12-23 (scout) | primary | 1,400 complaints about registrars: 262 transfer, 116 renewal or redemption, 33 suspension. |
| 14 | [The Block — Name.com hijacks](https://www.theblock.co/news/defi/2026-10-31-hackers-hijack-a-dozen-defi-websites-all-registered-with-name-com-and-steal-about-138000-432251) | 2026-10-31 | 2026-12-23 (scout; lead read the headline and summary) | news | A dozen sites, all registered with the same company; about USD 138,000. |
| 15 | [AVOID.NET — Name.com hijacking](https://avoid.net/name-com-defi-domain-hijacking-october-2026) | updated 2026-12-09 | 2026-12-23 (scout) | secondary | Root cause not established. |
| 16 | [Let's Encrypt community — DNSKEY missing](https://community.letsencrypt.org/t/dnskey-missing-validation-failure/222229) | 2024-07-20 | 2026-12-23 (scout) | user pain | Domains moved to another provider with the old DS record left behind. Reason for the DNSSEC warning. |
| 17 | [ICANN — registrant FAQ](https://www.icann.org/en/contracted-parties/consensus-policies/registration-data-reminder-policy/faqs-domain-name-registrant-contact-information-and-icanns-registration-data-reminder-policy-rdrp-25-02-2012-en) | updated 2024-02-21 | 2026-12-23 (scout) | primary | Includes "My developer set up my account and is not returning my calls". Reason for the message. |
| 18 | [Easy Life IT — Domain health check](https://easylifeit.com/domain-health-check/) | no date | 2026-12-23 (lead, partly) | competitor | Plain English, no sign-up; expiry and transfer lock. The closest tool found. |
| 19 | [WebMeter — Comprobar dominio](https://webmeter.eu/es/comprobar-dominio-dns) | 2026-10-28 | 2026-12-23 (lead, partly) | competitor | Spanish, free; expiry and DNS. Says the .es registry does not publish the expiry date. |
| 20 | [DomainWarn](https://domainwarn.com/tools/domain) | no date | 2026-12-23 (scout) | competitor | Explains statuses and the phases after expiry. |
| 21 | [RFC 9905](https://www.rfc-editor.org/rfc/rfc9905.txt) | 2025-11 | 2026-12-23 (scout) | primary | DNSSEC candidate: SHA-1 algorithms retired. |
| 22 | [RFC 9116 — security.txt](https://www.rfc-editor.org/rfc/rfc9116.txt) | 2022-04 | 2026-12-23 (scout) | primary | security.txt candidate: required fields. |

## Checked live on 2026-12-23

The page, opened in headless Chromium, looked up names that belong to registries or are reserved: example.com, iana.org, nic.lat, nic.online, nic.store, nic.app, nic.fr, nic.uk and nic.ar answered; nic.shop did not. nic.uk publishes no expiry date in its RDAP record, and the page says so instead of calling it fine.

## Conflicts resolved

- **.es, 5 or 10 days?** The instruction says five calendar days; the registry's help page says ten. The tool counts on 5 and shows both.
- **Is the registry's date enough?** No. Verisign's own WHOIS notice says its date does not necessarily reflect the registrant's agreement with the registrar. The earlier date counts.
- **"Nobody does this in plain language"** was the starting idea and it is false. The README names the closest tools.

## Judge

Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Total | Decision |
|---|---|---|---|---|---|---|
| **When does my domain expire, what happens next, is it locked** | 5 | 3 | 5 | 5 | 375 | **Chosen.** Everyday pain; this lab had not covered domain registration |
| Did moving my domain break DNSSEC? | 4 | 3 | 5 | 3 | 180 | Candado (102, 126) already detects it; kept here as a warning |
| Is this renewal notice real? | 4 | 1 | 3 | 4 | 48 | Only old evidence found (2010 to 2017) |
| security.txt generator and checker | 2 | 3 | 5 | 2 | 60 | Weak need for a small business; Candado looks at it |

## Not verified

- The labels of the .es web search, and whether it shows the expiry date to the public.
- Whether .shop refuses everyone or only the connection used for the test (403 with curl, refused in a real browser too).
- The cause of the Name.com hijacks, and whether any lock would have mattered.
