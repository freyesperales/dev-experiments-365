# Research — Experiment 135 (Tuesday lane: Shopify, even ISO week 52) · Preaviso

Run date: 2026-12-22 (UTC). Three scouts researched in parallel: what is new, real merchant pain, and what already exists. The lead agent then read the primary sources behind every date the tool uses.

"Lead" means the lead agent downloaded the page and read the passage. "Page reader" means it was read through a tool that summarises the page. "Scout" means only a scout opened it. The Shopify Help Center asks scripts for a browser check, which was not worked around.

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [Shopify developer changelog — Public apps without an IP allowlist will be uninstalled](https://shopify.dev/changelog/posts/public-apps-without-an-ip-allowlist-will-be-uninstalled) | 2026-12-11 | 2026-12-22 (lead) | primary | Merchants notified from 15 December; on 15 January 2027 access is revoked, the app is uninstalled from all stores and removed from the App Store. Enforcing by 14 January, 11:59 PM ET keeps it installed and withdraws the notice. |
| 2 | [Shopify developer changelog — IP allowlists for custom apps outside your organization](https://shopify.dev/changelog/posts/ip-allowlists-are-now-required-for-custom-apps-installed-outside-your-organization) | 2026-11-11 | 2026-12-22 (lead) | primary | Existing installs need it from 1 January 2027. Stated consequence: the partner cannot install any app outside its organization. Merchant-created apps are unaffected. |
| 3 | [Shopify developer changelog — Expiring tokens for new custom apps](https://shopify.dev/changelog/posts/expiring-offline-access-tokens-required-for-new-custom-apps-as-of-december-1-2026) | 2026-11-19 | 2026-12-22 (lead) | primary | Applies to custom and merchant-created apps created on or after 1 December 2026; earlier ones keep their tokens. |
| 4 | [Shopify developer changelog — Merchant custom apps paused after 180 days](https://shopify.dev/changelog/posts/merchant-organization-custom-apps-are-now-paused-after-180-days-of-no-activity) | 2026-12-18 | 2026-12-22 (lead) | primary | Requests fail with 403; the app stays installed and keeps tokens and scopes. Public and partner-owned apps are not affected. "Activity" is not defined. |
| 5 | [Shopify developer changelog — Migrate to expiring offline access tokens before January 1, 2027](https://shopify.dev/changelog/migrate-to-expiring-offline-access-tokens-before-january-2027) | 2026-10-27 | 2026-12-22 (lead (changelog feed)) | primary | Public apps: delisted 1 January, merchant warning 15 January, requests rejected with 403 on 1 April 2027. Custom apps excluded. |
| 6 | [Shopify developer changelog — Script tags stop on March 1, 2027](https://shopify.dev/changelog/online-store-script-tags-deprecation) | 2026-08-24 | 2026-12-22 (lead (changelog feed)) | primary | Shopify stops injecting script tags into storefronts on that date. |
| 7 | [Shopify docs — About app security, upcoming deadlines](https://shopify.dev/docs/apps/build/security) | no date | 2026-12-22 (lead) | primary | The table with every date and scope; also the network access declaration (1 January 2027) and who counts as a custom app. |
| 8 | [Shopify docs — Restrict API access with an IP allowlist](https://shopify.dev/docs/apps/build/dev-dashboard/ip-allowlist) | no date | 2026-12-22 (lead) | primary | What the allowlist does, who needs it, and that it is recommended but not required inside your own organization. |
| 9 | [Shopify docs — Use expiring offline access tokens](https://shopify.dev/docs/apps/build/security/credentials-and-data/use-expiring-offline-access-tokens) | no date | 2026-12-22 (lead) | primary | A non-expiring token stays valid until uninstall or until the client secret is revoked. |
| 10 | [Shopify docs — Storefront script tags](https://shopify.dev/docs/apps/build/online-store/script-tag-deprecation/storefront) | no date | 2026-12-22 (lead) | primary | Admin-created custom apps cannot use app extensions, so they have no extension-based replacement. |
| 11 | [Shopify docs — Declare network access](https://shopify.dev/docs/apps/build/security/storefront/declare-network-access) | no date | 2026-12-22 (lead) | primary | Undeclared public storefront apps are delisted on 1 January 2027; existing installs keep working. |
| 12 | [Shopify docs — Access scopes](https://shopify.dev/docs/api/usage/access-scopes) | no date | 2026-12-22 (lead) | primary | Exact permission names used in the delicate-permission groups. |
| 13 | [Shopify docs — Privacy law compliance](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance) | no date | 2026-12-22 (lead) | primary | `shop/redact` is sent 48 hours after uninstall; terms require deleting store data within 30 days of uninstall. Reason to export first. |
| 14 | [Shopify docs — Admin-created custom apps](https://shopify.dev/docs/apps/build/authentication-authorization/legacy/admin-custom-apps) | no date | 2026-12-22 (lead) | primary | How to reactivate a paused app in the Dev Dashboard; the existing token works again. |
| 15 | [Shopify changelog — Review app access and security information](https://changelog.shopify.com/posts/review-app-access-and-security-information-in-shopify-admin) | 2026-11-05 | 2026-12-22 (lead) | primary | Settings > Apps shows latest activity, expiring tokens and enforced IP restrictions. This is where the merchant gets the answers. |
| 16 | [Yotpo — Notice of Security Incident](https://www.yotpo.com/blog/notice-of-security-incident/) | 2026-12-14 | 2026-12-22 (lead) | primary (vendor) | Unauthorized access to customer order data confirmed; all customers advised to rotate Yotpo API keys. |
| 17 | [Yotpo — How to rotate your API keys](https://www.yotpo.com/blog/rotate-yotpo-api-keys) | no date | 2026-12-22 (lead) | primary (vendor) | Steps for the Reviews secret key and the Loyalty API key. |
| 18 | [Tech Help Canada — Shopify app delistings](https://techhelp.ca/shopify-app-delistings-black-friday/) | 2026-11-27, updated 2026-12-19 | 2026-12-22 (lead (page reader)) | secondary | Advice to merchants: confirm you can reinstall before uninstalling a delisted app. |
| 19 | [WeltPixel — How to read the December 1 admin warning](https://weltpixel.com/blogs/news/how-to-read-shopifys-december-1-admin-warning-before-an-app-you-use-is-delisted) | no date seen | 2026-12-22 (lead (page reader)) | secondary | Merchants are told to ask each vendor in writing. Its January line is the earlier schedule. |
| 20 | [Hysel News — January 15 removal date](https://hysel.io/news/shopify-sets-january-15-removal-date-for-apps-missing-an-ip-allowlist) | 2026-12-11 | 2026-12-22 (lead) | secondary | Same facts, one source; no tool or per-app check. |
| 21 | [Shopify changelog — Export your Store activity log as CSV](https://changelog.shopify.com/posts/export-your-store-activity-log-as-a-csv-file) | 2026-12-11 | 2026-12-22 (lead) | primary | Runner-up candidate: new export with actor, before/after values and, for access entries, IP address. |
| 22 | [Shopify Help — Store activity log](https://help.shopify.com/en/manual/shopify-admin/activity-logs) | no date | 2026-12-22 (lead (page reader)) | primary | 18 columns; recording began 6 October 2026; no published list of action values. |
| 23 | [Shopify Help — Exporting orders](https://help.shopify.com/en/manual/fulfillment/managing-orders/exporting-orders) | no date | 2026-12-22 (scout) | primary | Order columns for the card-testing candidate; declined attempts that never became orders are not there. |
| 24 | [Shopify Community — Fraud bank details added](https://community.shopify.com/t/fraud-bank-details-added/672847) | 2026-08-27 | 2026-12-22 (lead (page reader)) | user pain | A merchant found bank details they had not added. Supports the activity log candidate. |
| 25 | [CISA — Known Exploited Vulnerabilities feed](https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json) | 2026-12-18 | 2026-12-22 (scout) | primary | Nothing new this week for WordPress, WooCommerce or PrestaShop, so the Shopify theme stands. |
| 26 | [WebGuru — Shopify IP allowlist guide](https://www.webguru.pk/en/blogs/shopify-app-ip-allowlist) | 2026-11-11 | 2026-12-22 (lead) | secondary | Outdated for merchants: still gives a warning on 15 January and rejection on 1 April, without the uninstall. |

Seen in search results only, not opened: [Cybersecify](https://cybersecify.com/blog/shopify-app-delisted-reasons/), which appears to show the November schedule (rejection on 1 April) that the 11 December announcement replaced for the IP allowlist.

## Conflicts resolved

- **IP allowlist, January or April?** A Shopify post of 5 November said existing installs keep working until 1 April 2027. The 11 December post and the current docs say uninstall on 15 January. The later one is used.
- **Does an agency's app get uninstalled?** No source says so. The published consequence falls on the agency's ability to install apps. The tool reports CHECK, not STOPS.
- **1 April and tokens.** The docs table stops at the 1 January delisting; the changelog posts of 27 October and 16 November give the 1 April rejection. Both are kept.

## Judge

Scores 1–5: usefulness to a small shop × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Total | Decision |
|---|---|---|---|---|---|---|
| **Which of my apps stop working, and when** | 5 | 5 | 4 | 5 | 500 | **Chosen.** First uninstall in 24 days; the dates are only explained to developers |
| Store activity log reader (who changed what) | 4 | 5 | 3 | 4 | 240 | Strong, but Shopify publishes no list of action values, so rules would be guesses without a real export |
| Card-testing bursts in the orders export | 4 | 2 | 3 | 4 | 96 | The export lacks declined attempts; `Risk Level` values not documented |
| Fake customer accounts in the customers export | 3 | 3 | 3 | 3 | 81 | No creation date in the documented columns |
| Discount code abuse | 3 | 2 | 2 | 3 | 36 | Discount export columns are not documented |

Excluded because this lab already covers them: scripts in the page source (Trastienda, 108) and emails posing as Shopify (Carnada, 122).
