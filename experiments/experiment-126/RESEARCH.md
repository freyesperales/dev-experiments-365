# Research — Experiment 126 (Sunday lane: maintenance)

Run date: 2026-12-13 (UTC, Sunday). Lane: improve one existing security tool. Before research, the lead agent read the code of Candado 1.0 (experiment 102) and found that its expiry rule used fixed day thresholds (high under 7 days, medium under 14). A Let's Encrypt `shortlived` certificate lasts 160 hours, so 1.0 marked every one of them as "expiring" (high) on the day it was issued. Three scouts then researched in parallel: (1) what changed in certificate lifetimes, ARI and CAA parameters, (2) real pain of small site owners with renewals and CAA, (3) what existing free tools do and where they fall short. The lead agent fetched again the sources the new rules depend on ("lead" below). "Scout" means a scout opened it and the lead did not repeat it. Research for 1.0 is in [experiment 102's RESEARCH.md](../experiment-102/RESEARCH.md).

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [Let's Encrypt — Profiles](https://letsencrypt.org/docs/profiles/) | updated 2026-10-04 | 2026-12-13 (lead) | primary | `classic` 90 days (default), `tlsserver` 45 days, `shortlived` 160 hours ("for those who fully trust their automation"); `tlsclient` gone since 2026-07-08. |
| 2 | [Let's Encrypt — 64-day certificates](https://letsencrypt.org/2026/10/07/64-day-certs) | 2026-10-07 | 2026-12-13 (lead) | primary | Default moves to 64 days on 2027-02-10; the last 90-day certificates expire on 2027-05-11; authorization reuse 30 → 10 days; "renew at approximately ⅔ of the lifetime" if not using ARI. |
| 3 | [Let's Encrypt — From 90 to 45 days](https://letsencrypt.org/2025/12/02/from-90-to-45/) | 2025-12-02 | 2026-12-13 (scout) | primary | `classic` to 45 days on 2028-02-16, reuse 7 hours; a fixed 60-day renewal interval will no longer work. |
| 4 | [RFC 9773 — ACME Renewal Information (ARI)](https://www.rfc-editor.org/rfc/rfc9773.html) | 2025-06 | 2026-12-13 (lead) | primary (standard) | Clients pick a uniform random time inside `suggestedWindow` and renew immediately if it has passed; polling follows `Retry-After`, clamped to 1 minute – 1 day. |
| 5 | [CA/Browser Forum — Baseline Requirements v2.3.2 (BR.md)](https://raw.githubusercontent.com/cabforum/servercert/main/docs/BR.md) | 2026-12-03 | 2026-12-13 (lead, searched locally) | primary | §4.2.2.1.2, ballot SC098 (2026-05-13 / effective 2026-06-16): "Effective 2027-03-15, when processing CAA records, CAs MUST process the accounturi and validationmethods parameters as specified in RFC 8657" (SHOULD before). `ca-tbr-<n>` labels for non-ACME methods. Lifetime table 200 / 100 / 47 days unchanged. |
| 6 | [RFC 8657 — CAA accounturi and validationmethods](https://www.rfc-editor.org/rfc/rfc8657.txt) | 2019-11 | 2026-12-13 (lead) | primary (standard) | "A Property without an accounturi parameter matches any account. A Property with an invalid or unrecognized accounturi parameter is unsatisfiable. A Property with multiple accounturi parameters is unsatisfiable." An account of CA B in a record for CA A is unsatisfiable. `validationmethods` ABNF: labels of letters, digits and "-", comma-separated, zero or more. |
| 7 | [Let's Encrypt — CAA](https://letsencrypt.org/docs/caa/) | updated 2026-10-04 | 2026-12-13 (lead) | primary | Account URIs "look like https://acme-v02.api.letsencrypt.org/acme/acct/1234567890"; recognised `validationmethods`: `http-01`, `dns-01`, `tls-alpn-01` only. No mention of dns-persist-01. |
| 8 | [Cloudflare — CAA records](https://developers.cloudflare.com/ssl/edge-certificates/caa-records/) | modified 2026-04-21 | 2026-12-13 (lead) | primary | With Universal SSL and any CAA record, Cloudflare adds `issue`/`issuewild` records for Google Trust Services, Let's Encrypt, SSL.com and Sectigo that the dashboard does not show; not for Advanced Certificate Manager. No mention of accounturi. |
| 9 | [Let's Encrypt community — ACME CAA extensions to become mandatory](https://community.letsencrypt.org/t/acme-caa-extensions-to-become-mandatory/247628) | 2026-05-30 | 2026-12-13 (lead) | forum (staff) | Links ballot SC098v2; a volunteer notes users need to do nothing unless they use the parameters; a user expects many misconfigured CAA records (opinion). |
| 10 | [Let's Encrypt community — CAA record prevents issuance](https://community.letsencrypt.org/t/caa-record-prevents-issuance/228082) | 2024-11-01 | 2026-12-13 (lead) | forum | `certbot --dry-run` failed with "CAA record … prevents issuance" after pinning a production `accounturi`; volunteers point to the staging account used by dry runs (not confirmed in the thread). |
| 11 | [Uptime Kuma issue #6821 — Support for shortlived certificates](https://github.com/louislam/uptime-kuma/issues/6821) | 2026-01-26, open | 2026-12-13 (lead) | issue tracker | Fixed day thresholds: a six-day certificate hits the "7 days or less" alert as soon as it is issued. Same defect as Candado 1.0. |
| 12 | [Let's Encrypt community — Using shortlived in prod](https://community.letsencrypt.org/t/using-shortlived-in-prod/244550) | 2026-01-13 | 2026-12-13 (scout) | forum | A user without ARI renews 6-day certificates every 48 h; monthly renewal called "very poor practice" by a volunteer. |
| 13 | [acme.sh issue #6570](https://github.com/acmesh-official/acme.sh/issues/6570) | 2025-10-17 | 2026-12-13 (scout) | issue tracker | "Renew 5 days before" renewed on day 49 of 50 because `--valid-to` silently overrode `--days`; fixed in July 2026. |
| 14 | [Let's Encrypt community — Manual renewal fails with a CAA error](https://community.letsencrypt.org/t/manual-renewal-fails-with-a-caa-error-yet-caa-record-is-ok/231483) | 2025-01-04 | 2026-12-13 (scout) | forum | A "CAA" renewal error whose real cause was bogus DNSSEC: the CAA lookup itself failed. Candado already reports this (`caa-lookup-fail`). |
| 15 | [dev.to — My Let's Encrypt certificate expired and nobody told me](https://dev.to/digiapex_83e73b1ca343c8ff/my-lets-encrypt-certificate-expired-and-nobody-told-me-de1) | 2026-11-28 | 2026-12-13 (scout) | blog (one case) | certbot failed twice a day for weeks (port 80 closed, wrong challenge path, nginx not reloaded); no warning arrived. |
| 16 | [Let's Encrypt — Ending expiration emails](https://letsencrypt.org/2025/01/22/ending-expiration-emails/) | 2025-01-22 | 2026-12-13 (scout) | primary | Expiry emails ended 2025-06-04. |
| 17 | [Let's Encrypt — Monitoring options](https://letsencrypt.org/docs/monitoring-options/) | updated 2026-07-13 | 2026-12-13 (scout) | primary | Lists third-party monitors (Red Sift, UptimeRobot, TrackSSL, CertKit and others); nothing about short-lived certificates or ARI. |
| 18 | [Let's Encrypt — OCSP service has reached end of life](https://letsencrypt.org/2025/08/06/ocsp-service-has-reached-end-of-life) | 2025-08-06 | 2026-12-13 (scout) | primary | Revocation now only via CRL. Context; no rule depends on it. |
| 19 | [Let's Encrypt — dns-persist-01](https://letsencrypt.org/2026/02/18/dns-persist-01) | 2026-02-18 | 2026-12-13 (scout) | primary | Persistent TXT at `_validation-persist.<domain>` bound to an ACME account (ballot SC088v3); the post does not mention CAA. Whether Let's Encrypt accepts `dns-persist-01` in `validationmethods` is NOT verified, so the tool says only that its CAA page does not list it. |
| 20 | [CA/Browser Forum — Ballot SC081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/) | 2025-04-11 | 2026-12-13 (scout) | primary | Lifetime schedule 200 / 100 / 47 days and domain-validation reuse 200 / 100 / 10 days; passed without votes against. |
| 21 | [Adobe community — Shorter SSL lifespans from 15 March 2026](https://community.adobe.com/questions-621/fyi-shorter-ssl-lifespans-effective-march-15-2026-1552472) | 2026-03-05 | 2026-12-13 (scout) | forum | Site owners who buy certificates generate CSRs and install by hand each cycle. |
| 22 | [Red Sift — Certificates Lite](https://redsift.com/pulse-platform/certificates-lite) | no date | 2026-12-13 (scout) | vendor | Free up to 250 certificates, account required, daily check, 7-day email warning; no CAA, English only. |
| 23 | [SSLMate — CAA record generator](https://sslmate.com/caa/) | no date | 2026-12-13 (scout) | tool | Builds CAA from CT; page does not mention accounturi or validationmethods; English only. |
| 24 | [Let's Debug](https://github.com/letsdebug/letsdebug) | no date | 2026-12-13 (scout) | tool | No account; CAA check only for "blocks Let's Encrypt" and unknown critical tags; no expiry check. |
| 25 | [Cert Spotter pricing](https://sslmate.com/certspotter/pricing) | no date | 2026-12-13 (scout) | vendor | 30-day trial, then paid with an account. |
| 26 | [Qualys SSL Labs](https://www.ssllabs.com/ssltest/) | no date | 2026-12-13 (scout) | tool | One-off TLS configuration test; no CAA parameter or expiry monitoring; results may appear on public boards unless hidden. |

26 sources, 11 fetched by the lead agent, 13 primary (standards, Baseline Requirements, CA and vendor documentation, issue trackers).

Not verified (left out of the tool): which CAs other than Let's Encrypt already honour RFC 8657 parameters; the length of Let's Encrypt's ARI window; a third-party write-up claiming Cloudflare's automatic records defeat accounturi (the tool relies on RFC 8657 and Cloudflare's own page instead); crt.sh and Keychest returned 502/503 to the scouts.

## Judge

Sunday maintenance candidates (scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability):

| Candidate | Use | Fresh | Feasible | Share | Total | Notes |
|---|---|---|---|---|---|---|
| **Candado 1.1** — short-lived certificates judged in hours; RFC 8657 parameters, including those that start blocking on 2027-03-15 | 5 | 5 | 4 | 4 | **400** | Real false alarm in 1.0 (same defect as Uptime Kuma #6821); BR deadline three months away; Let's Encrypt default drops to 64 days on 2027-02-10. |
| Cuarentena 1.1 — package age gates (experiment 118) | 4 | 3 | 4 | 3 | 144 | Only 9 days old; no known defect. |
| Headerfix 1.2 — security headers (experiment 96/99) | 3 | 2 | 4 | 3 | 72 | No new spec change found this week. |

Chosen: **Candado 1.1**.

## What changes because of this research

- Expiry thresholds become proportional to the certificate's lifetime: high under min(7 days, lifetime/6), medium under min(14 days, lifetime/4). 90-day certificates behave exactly as in 1.0; a 160-hour certificate is high under ~27 hours and medium under 40 hours, and is shown in hours (sources 1, 11).
- Let's Encrypt profile recognised from the lifetime (160 h shortlived, 45 d tlsserver, 64/90 d classic); no calendar reminder for certificates under 10 days (sources 1, 2, 4).
- RFC 8657 checks: repeated, malformed, staging or foreign-CA `accounturi` (unsatisfiable, source 6); a pinned record bypassed by a plain one for the same CA, with the Cloudflare case (sources 6, 8); empty or unspaced `validationmethods`; Let's Encrypt-only method list (source 7); records that a CA may ignore today but must honour from 2027-03-15 (source 5); a correctly pinned Let's Encrypt account explained as information, with the dry-run side effect (source 10).
- An unsatisfiable record allows nobody in the CAA-versus-current-certificate cross-check, with a dedicated message.
- The Let's Encrypt note now gives 2027-05-11 and the two-thirds / ARI advice (source 2).
