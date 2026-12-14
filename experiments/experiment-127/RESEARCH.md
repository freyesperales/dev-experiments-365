# Research — Experiment 127 (Monday lane: email authentication)

Run date: 2026-12-14 (UTC). Three scouts researched in parallel (what is rising, real small-business pain, what already exists and why it falls short). Then the lead agent downloaded the primary documents the tool depends on (HTTP 200) and read the passages itself. "Lead" = fetched and read by the lead agent in this run; "scout" = opened by one scout in this run and not repeated by the lead.

Earlier tools in this lane: Remitente (100, 106) checks SPF, DMARC, DKIM presence, MTA-STS and TLS-RPT for a domain; Recuento (107) reads DMARC aggregate reports; Matasellos (114) explains headers and bounces; Rebanada (121) slices DKIM keys for DNS panels. None of them looks at the BIMI logo, the certificate that carries it, or the DMARC conditions BIMI adds.

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [Google Workspace — Set up BIMI](https://knowledge.workspace.google.com/admin/security/set-up-bimi?hl=en) | updated 2026-12-10 | 2026-12-14 (lead) | primary (vendor docs) | Gmail requires VMC or CMC; DMARC p=quarantine or reject and pct=100; SVG at least 96 × 96 in absolute pixels (`width="96" height="96"`), should be ≤ 32 KB and include `<desc>`; no `x=`/`y=` on the root; baseProfile tiny-ps, version 1.2, `<title>`; PEM with logo + chain in order (entity, intermediate, root). Rules 1:1 in the tool. |
| 2 | [Google Workspace — Create a BIMI SVG file (detailed steps)](https://knowledge.workspace.google.com/admin/security/create-a-bimi-svg-file-detailed-steps?hl=en) | updated 2026-12-10 | 2026-12-14 (lead) | primary (vendor docs) | Illustrator "SVG Tiny 1.2" export starts with `baseProfile="tiny"`, `x="96px" y="96px"`, `overflow="visible"`; steps: set tiny-ps, remove x/y, add title. **Its own "after editing" sample still shows `x="0px"` and `overflow="visible"`**, which the BIMI schema refuses — a person copying it fails validation. No text, no bitmaps, no links; "Don't select SVG Compressed". |
| 3 | [BIMI Group — Creating BIMI SVG logo files](https://bimigroup.org/creating-bimi-svg-logo-files/) | 2020-08-10 (page) | 2026-12-14 (lead) | primary (standard body guidance) | baseProfile tiny-ps, version 1.2, title required, desc recommended; no external links, scripts, animation, root x/y; 32 KB; square and centered; "Most SVG documents … will need to be modified manually". |
| 4 | [draft-svg-tiny-ps-abrotman-13 (IETF datatracker)](https://datatracker.ietf.org/doc/draft-svg-tiny-ps-abrotman/) | 2026-10-31 | 2026-12-14 (lead) | primary (spec) | Title MUST be present, once, non-empty, SHOULD ≤ 64 chars; desc MAY, non-empty; image, switch, multimedia, interactivity, linking, scripting, animation MUST NOT; zoomAndPan/externalResourcesRequired/focusable/snapshotTime/playbackOrder/timelineBegin fixed values; ≤ 32 KB uncompressed; at least two colors; Illustrator x/y known issue. |
| 5 | [BIMI Group — SVG_PS-latest.rnc.txt](https://bimigroup.org/resources/SVG_PS-latest.rnc.txt) | no date (named "latest" by the draft) | 2026-12-14 (lead) | primary (schema) | The official RELAX NG schema. Membrete's element/attribute tables were generated from this file in this run: 23 elements, no `x`/`y`/`style`/`opacity`/`overflow` on `<svg>`, `<title>` first, `href` (not `xlink:href`) on `<use>`, no gradientTransform, `font-weight` without numbers. |
| 6 | [draft-brand-indicators-for-message-identification-15](https://datatracker.ietf.org/doc/draft-brand-indicators-for-message-identification/) | 2026-10-31 | 2026-12-14 (lead) | primary (spec) | Record: `v=BIMI1` first and exact; `l=` and `a=` empty or one HTTPS URI; both empty = declined; `avp=brand|personal`. Receiver: no BIMI if p=none on author or org domain, if sp=none, or if quarantine with pct < 100. |
| 7 | [RFC 9989 (DMARC)](https://www.rfc-editor.org/rfc/rfc9989.txt) | 2026-05 | 2026-12-14 (lead) | primary (spec) | `pct` is historic, replaced by `t=` test mode (`t=y` = do not apply the policy). The tool flags `t=y` as a check because the BIMI draft predates it. |
| 8 | [RFC 8460 — SMTP TLS Reporting](https://www.rfc-editor.org/rfc/rfc8460.txt) | 2018-09 | 2026-12-14 (lead) | primary (spec) | Read for the losing candidate (TLS-RPT reader): result types, JSON schema, `json.gz` naming. |
| 9 | [RFC 8461 — MTA-STS](https://www.rfc-editor.org/rfc/rfc8461.txt) | 2018-09 | 2026-12-14 (lead) | primary (spec) | Read for the losing candidate (MTA-STS policy checker): no redirects, `max_age` ≤ 31557600, single-label wildcard. |
| 10 | [BIMI Group — BIMI Inspector](https://bimigroup.org/bimi-generator/) | updated 2026-01-15 | 2026-12-14 (lead + scout) | existing tool | Checks the record and DMARC; its own page says it "does not validate your SVG or Mark Certificate". The gap Membrete fills. |
| 11 | [IETF DMARC WG history](https://datatracker.ietf.org/wg/dmarc/history/) | 2026-12-04 | 2026-12-14 (scout) | primary | DMARC working group concluded 2026-12-04. Context only. |
| 12 | [draft-ietf-dmarc-arc-to-historic](https://datatracker.ietf.org/doc/draft-ietf-dmarc-arc-to-historic/) | -01, 2026-10-21 | 2026-12-14 (scout) | primary | Marked "Dead WG Document"; ARC stays Experimental pending DKIM2. Losing candidate (ARC/DKIM2 explainer). |
| 13 | [draft-ietf-dkim-dkim2-spec](https://datatracker.ietf.org/doc/draft-ietf-dkim-dkim2-spec/) | -09, 2026-11-01 | 2026-12-14 (scout) | primary | DKIM2 still a WG draft; too early for a small-business tool. |
| 14 | [IETF ietf-dkim list — Fastmail DKIM2 deployment](https://mailarchive.ietf.org/arch/msg/ietf-dkim/wH1OCtPwQdK5a6cmIRv0b64_6m4/) | 2026-09-29 | 2026-12-14 (scout) | primary (mailing list) | Fastmail signs some domains with DKIM2 (based on -06). Context. |
| 15 | [Microsoft — Introducing MTA-STS for Exchange Online](https://techcommunity.microsoft.com/blog/exchange/introducing-mta-sts-for-exchange-online/3106386) | 2022, updated 2025-04-22 | 2026-12-14 (scout) | vendor | Microsoft sends TLS-RPT daily. Supports the losing TLS-RPT candidate. |
| 16 | [RFC 8460 errata](https://www.rfc-editor.org/errata/rfc8460) | errata 6241 | 2026-12-14 (scout) | primary | `mx-host` appears as list or string in real reports. Losing candidate. |
| 17 | [DMARCguard TLS Report Analyzer](https://dmarcguard.io/tools/tls-report-analyzer/) | no date (© 2026) | 2026-12-14 (scout) | existing tool | A free browser-side TLS-RPT reader already exists — one reason TLS-RPT lost today. |
| 18 | [kravietz/tlsrpt-rs](https://github.com/kravietz/tlsrpt-rs) | no date shown | 2026-12-14 (scout) | existing tool | CLI only, for developers. |
| 19 | [Powerline MTA-STS Checker](https://powerline.ai/tools/mta-sts-checker) | no date | 2026-12-14 (scout) | existing tool | Online domain checker; does not say it checks redirects, content type, wildcard depth or `max_age` bounds. |
| 20 | [Mail-in-a-Box forum — "Received a mail from noreply-smtp-tls-reporting@google.com"](https://discourse.mailinabox.email/t/received-a-mail-from-noreply-smtp-tls-reporting-google-com/7248) | 2020-11-17 | 2026-12-14 (scout) | defender pain | Owner does not know what the TLS-RPT JSON is or if it is safe to open. |
| 21 | [Microsoft Q&A — MTA-STS failure](https://learn.microsoft.com/en-us/answers/questions/2122310/mta-sts-failure) | 2024-11-22 | 2026-12-14 (scout) | defender pain | `sts-policy-fetch-error` reported by Microsoft and not by Gmail; cause found months later by another user. |
| 22 | [Mail-in-a-Box forum — MTA-STS TTL stopped Gmail mail](https://discourse.mailinabox.email/t/not-receive-any-email-from-gmail-due-to-mta-sts-ttl/11305) | 2023-12-27 | 2026-12-14 (scout) | defender pain | Changing the MX while a 7-day `max_age` policy is cached stopped inbound mail. |
| 23 | [Shopify Community — SPF with Google Workspace and Shopify](https://community.shopify.com/t/how-to-correctly-set-up-spf-with-google-workspace-and-shopify/289656) | 2024-01-27 | 2026-12-14 (scout) | defender pain | "so confused": two different SPF answers, both "pass". Losing candidate (SPF builder). |
| 24 | [Microsoft Q&A — modify DNS record to comply](https://learn.microsoft.com/en-us/answers/questions/6084960/how-do-i-modify-dns-record-in-order-to-comply-with) | 2026-11-27 | 2026-12-14 (scout) | defender pain | Recent SPF bounce question from a small sender. |
| 25 | [Google Workspace — Troubleshoot SPF issues](https://knowledge.workspace.google.com/admin/security/troubleshoot-spf-issues) | no date | 2026-12-14 (scout) | primary (vendor docs) | One SPF record, 10 lookups. Losing candidate. |
| 26 | [Hacker News — VMC cost thread](https://news.ycombinator.com/item?id=28196978) | 2021-08-16 | 2026-12-14 (scout) | defender pain (opinion) | A user quotes VMCs at 800–1500 USD (2021, opinion, not a current price). Shows why a small business must get the cheap parts right before paying. |
| 27 | [Hacker News — BIMI out of reach for small senders](https://news.ycombinator.com/item?id=37266272) | 2023-08-25 | 2026-12-14 (scout) | defender pain (opinion) | Trademark + VMC cost put BIMI out of reach for small senders; CMC (no trademark) since then lowers the bar. |

Count: 27 distinct links opened in this run; 10 fetched and read by the lead agent; 15 primary (specs, schema, vendor docs, IETF records).

Not verified and therefore not used: current VMC/CMC prices in 2026; whether Apple Mail accepts CMC (vendor blogs contradict each other); whether the vendor SVG validators (Valimail, Red Sift, PowerDMARC) upload the file or need an account — the scout did not open them, so the README does not claim anything about them.

## Candidates and judge

Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Product | Notes |
|---|---|---|---|---|---|---|
| **BIMI logo and certificate checker with repair (Membrete)** | 3 | 4 | 4 | 4 | **192** | Google rewrote both BIMI pages on 2026-12-10; SVG Tiny PS draft -13 and BIMI draft -15 on 2026-10-31. The official inspector does not validate the SVG; Google's own sample fails the schema. The logo is visible, so the tool is easy to share. Usefulness is capped at 3 because Gmail and Apple need a paid VMC/CMC: the tool's value is getting the free parts right before paying. |
| TLS-RPT report reader + MTA-STS diagnosis | 4 | 2 | 5 | 3 | 120 | Real pain (sources 20–22), but nothing changed recently and a free in-browser reader already exists (17). Good Sunday candidate for Remitente. |
| SPF record builder per provider | 4 | 3 | 3 | 3 | 108 | Real confusion (23–24), but provider includes change and must be counted live; overlaps Remitente's lookup count. |
| ARC / DKIM2 header explainer | 2 | 5 | 3 | 2 | 60 | Freshest news (11–14), but DKIM2 is still a draft and small businesses cannot act on it. |

**Picked: Membrete.**

## What the research changed in the build

- The element and attribute rules are not hand-written: they were generated from the official RNC (5) and the test suite checks a few of them against it, so the tool says what the schema says, including the less obvious refusals (`opacity`, `gradientTransform`, numeric `font-weight`, `xlink:href`).
- Root `x`/`y` gets its own finding that warns about Google's sample (2).
- Gmail-only rules (96 px absolute, desc, no text, solid background) are labeled as Gmail's, separate from the profile (1, 2).
- `xlink:href="#id"` is a CHECK, not a FIX: SVG Tiny 1.2 uses it and Google's sample declares the xlink namespace, but the RNC lists only `href`.
- DMARC: BIMI's pct=100 rule (6) plus RFC 9989's `t=y` (7), which the BIMI draft does not mention, as a CHECK.
- The PEM reader checks order (entity first) and dates because Google documents the order (1); it does not verify signatures, and says so.
