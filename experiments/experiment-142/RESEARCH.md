# Research — Experiment 142 (Wednesday lane: web hygiene) · Vitrina

Run date: 2026-12-30 (UTC). The three parallel scouts were not launched: in this session agents could only run in the background, and that is how the run of 25 December ended without a result. The lead agent did the three searches itself (what is new, real pain, what already exists), several at a time.

"Read" means the page was downloaded and the passage used was read. "Summary" means a page reader or the search engine summarised it.

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [LiteSpeed Cache changelog](https://plugins.svn.wordpress.org/litespeed-cache/trunk/readme.txt) | 2026-12-28 (7.9.6) | 2026-12-30 (read) | primary | "a guest's checkout details are no longer stored in the public cache"; the same for reviewers and commenters. 7.9.2 is dated 20 October. |
| 2 | [NVD — CVE-2026-93389](https://nvd.nist.gov/vuln/detail/CVE-2026-93389) (read through its [API](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-93389)) | 2026-11-05 | 2026-12-30 (read) | primary | Cart and checkout API answers stored as public objects up to 7.9.1; the REST setting comes on; 8.2 by Wordfence. |
| 3 | [pwn.watch — the same CVE](https://pwn.watch/i/litespeed-cache-woocommerce-cart-pii-leak-cve-2026-93389) | updated 2026-11-07 | 2026-12-30 (summary) | secondary | No exploitation reported at that date; includes the session token among what leaked. |
| 4 | [LiteSpeed Cache issue 1083](https://github.com/litespeedtech/lscache_wp/issues/1083) | 2026-11-01 | 2026-12-30 (read) | primary | Real headers: `x-litespeed-cache: hit` and `x-litespeed-cache-control: no-cache`. |
| 5 | [LiteSpeed Cache pull request 1121](https://github.com/litespeedtech/lscache_wp/pull/1121) | 2026-12-15 | 2026-12-30 (read) | primary | How a commenter's name and email reached other visitors. |
| 6 | [LiteSpeed — cache controls](https://docs.litespeedtech.com/lscache/devguide/controls/) | no date | 2026-12-30 (read) | primary | `hit` against `hit,private`; a miss means a copy is being created; its own header beats Cache-Control. |
| 7 | [LiteSpeed — plugin cache settings](https://docs.litespeedtech.com/lscache/lscwp/cache/) | no date | 2026-12-30 (read) | primary | Do Not Cache URIs, one per line; Cache REST API is ON by default. |
| 8 | [RFC 9111 — HTTP caching](https://www.rfc-editor.org/rfc/rfc9111.txt) | 2022-06 | 2026-12-30 (read) | primary | Section 3: who may store what. 5.1: Age implies a cache answered. 5.2.2.7: private with field names protects only those. 7.3: Set-Cookie does not prevent caching. |
| 9 | [RFC 9211 — Cache-Status](https://www.rfc-editor.org/rfc/rfc9211.txt) | 2022-06 | 2026-12-30 (read) | primary | `hit`, `fwd` and `stored`. |
| 10 | [RFC 9213 — targeted cache control](https://www.rfc-editor.org/rfc/rfc9213.txt) | 2022-06 | 2026-12-30 (read) | primary | A CDN-only header makes that cache ignore Cache-Control. |
| 11 | [Cloudflare — cache responses](https://developers.cloudflare.com/cache/concepts/cache-responses/) | no date read | 2026-12-30 (read) | primary | MISS means eligible for storing; what it decides not to store is BYPASS; when Age is set. |
| 12 | [Cloudflare — Set-Cookie](https://developers.cloudflare.com/cache/concepts/cache-behavior/) | 2026-05-06 | 2026-12-30 (read) | primary | With Set-Cookie kept, it answers MISS every time and stores nothing. Avoids a false alarm. |
| 13 | [Cloudflare — default behaviour](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/) | no date read | 2026-12-30 (read) | primary | It does not store HTML or JSON unless a rule says so. |
| 14 | [Cloudflare — bypass on cookie](https://developers.cloudflare.com/cache/how-to/cache-rules/examples/bypass-cache-on-cookie/) | 2026 | 2026-12-30 (read) | primary | Form of the rule. |
| 15 | [WooCommerce — caching plugins](https://developer.woocommerce.com/docs/best-practices/performance/configuring-caching-plugins/) | no date | 2026-12-30 (read) | primary | Exclude cart, account and checkout; cookie names. |
| 16 | [WooCommerce source — cache helper](https://raw.githubusercontent.com/woocommerce/woocommerce/trunk/plugins/woocommerce/includes/class-wc-cache-helper.php) | trunk | 2026-12-30 (searched) | primary | Adds no-cache headers and DONOTCACHEPAGE on its three personal pages. |
| 17 | [WordPress source — wp_get_nocache_headers](https://raw.githubusercontent.com/WordPress/wordpress-develop/trunk/src/wp-includes/functions.php) | trunk | 2026-12-30 (read) | primary | The function used in the WordPress recipe and the header it sends. |
| 18 | [Railway — incident of 30 March 2026](https://blog.railway.com/p/incident-report-march-30-2026-accidental-cdn-caching) | 2026-03 | 2026-12-30 (read) | primary | 52 minutes, about 0.05% of domains; explicit Cache-Control was respected, most answers without it were stored. |
| 19 | [WordPress.org — other customers' details at checkout](https://wordpress.org/support/topic/customers-seeing-other-customers-details-in-checkout/) | about 4.5 years old | 2026-12-30 (summary) | user pain | Users traced it to a plugin session cookie stored by Varnish. Reason for the session rule on public pages. |
| 20 | [WordPress.org — mixed cache for logged-in users](https://wordpress.org/support/topic/mixed-cache-for-logged-in-users/) | 2023 | 2026-12-30 (summary) | user pain | A shop that cached signed-in pages showed them to anonymous visitors. |
| 21 | [Akamai — debugging headers](https://techdocs.akamai.com/edge-diagnostics/docs/pragma-headers) | no date | 2026-12-30 (read) | primary | TCP_HIT, TCP_MEM_HIT, TCP_MISS. |
| 22 | [Fastly — X-Cache](https://www.fastly.com/documentation/reference/http/http-headers/X-Cache/) | no date | 2026-12-30 (read) | primary | A HIT also covers old copies; a pass says MISS. |
| 23 | [Vercel — response headers](https://vercel.com/docs/headers/response-headers) | no date | 2026-12-30 (read) | primary | HIT, STALE, PRERENDER, REVALIDATED. |
| 24 | [Netlify — caching](https://docs.netlify.com/build/caching/caching-overview/) | no date | 2026-12-30 (read) | primary | Real Cache-Status examples. |
| 25 | [Chrome DevTools — network](https://developer.chrome.com/docs/devtools/network/reference) | no date read | 2026-12-30 (read) | primary | The sanitized HAR leaves out Set-Cookie. |
| 26 | [GDPR, article 33](https://gdpr-info.eu/art-33-gdpr/) | 2016 | 2026-12-30 (read) | law, unofficial copy | 72 hours, unless a risk is unlikely. |
| 27 | [scan.now — Cache-Control on pages that set cookies](https://scan.now/checks/cache-control-sensitive) | no date | 2026-12-30 (summary) | competitor | Looks at the home page only; does not check whether a copy was served. |
| 28 | [codeswap — cache header checker](https://codeswap.net/web/cache-header-checker/) | no date | 2026-12-30 (summary) | competitor | Takes a URL; no session. |
| 29 | [iFeelTech — 200-day certificates](https://ifeeltech.com/blog/ssl-certificate-200-day-limit-small-business) | no date read | 2026-12-30 (search result only) | secondary | Discarded candidate. |
| 30 | [GLC Web Solutions — Chrome's HTTP warning](https://glcwebsolutions.co.uk/chrome-warning-before-http-websites/) | 2026 | 2026-12-30 (search result only) | secondary | Discarded candidate. |

## Checked against a real WooCommerce

WooCommerce 11.4.2 on WordPress 7.2 with [WordPress Playground](https://github.com/WordPress/wordpress-playground), one product, a guest with a cart and a signed-in customer:

| Page | Cache-Control |
|---|---|
| Account, cart, checkout (guest) | no-cache, must-revalidate, max-age=0, private |
| Account (signed in) | the same plus no-store |
| Cart API | no-store, with a `Cart-Token` header |

This changed the tool twice. `Cart-Token` counts as a session, since it travels outside Set-Cookie. And a page without instruction is explained as something removing WooCommerce's own line.

## Conflicts resolved

- **Is MISS harmless?** Not always. On Cloudflare and LiteSpeed it means a copy is being kept; on Fastly and Vercel it may mean nothing was. Each is read by its own documentation.
- **Release date of 7.9.2**: 20 October in the changelog, 19 October in source 3. The tool gives none.

## Judge

Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Total | Decision |
|---|---|---|---|---|---|---|
| **Is a personal page kept in a shared copy?** | 5 | 5 | 5 | 5 | 625 | **Chosen.** Correction published two days ago; not covered in this lab |
| 100-day certificates from 15 March 2027 | 4 | 4 | 4 | 3 | 192 | Close to Candado (102, 126) |
| Chrome's warning before HTTP sites | 3 | 4 | 5 | 3 | 180 | Trasbordo (116) already follows the redirects |
| nginx headers lost inside a location block | 2 | 3 | 5 | 2 | 60 | Headerfix 1.1 (099) covers it |

## Not verified

- Live answers of Cloudflare, LiteSpeed, CloudFront or Akamai. Only documentation.
- The exact headers of a stored LiteSpeed cart answer: the example in the tool is invented.
- Whether Chile's new data protection law requires reporting such a leak today: sources disagreed on whether its start was postponed, so the tool does not mention it.
