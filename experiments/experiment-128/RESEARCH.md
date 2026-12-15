# Research — Experiment 128 (Tuesday lane: CMS and e-commerce, WordPress, ISO week 51)

Run date: 2026-12-15 (UTC). Three scouts researched in parallel (what is rising, real small-business pain, what already exists and why it falls short). Then the lead agent opened the incident write-ups, the WordPress.org plugin API and the WP-CLI and WordPress developer pages the tool depends on, and read them itself. "Lead" = fetched and read by the lead agent in this run; "scout" = opened by one scout in this run and not repeated by the lead.

Earlier WordPress tools in this lab: Vigía (101) and Vigía 1.1 (113) check a plugin list and server software against known vulnerabilities; Polizón (115) looks for the files and hiding places an intruder leaves. None of them reads the database, and none knows about remote notice feeds.

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [CSA research note — ExtendThemes notice feed supply chain](https://labs.cloudsecurityalliance.org/research/csa-research-note-extendthemes-notice-feed-supply-chain-2026/) | 2026-12-10 | 2026-12-15 (lead) | secondary (summarises Wordfence and Patchstack) | Kubio ≤ 2.9.5 echoed remote notices unescaped (notice 88002, `onerror` loading `loader.js`); fake plugin `wp-object-cache-ext` 1.1.3; option `^_wp_[0-9a-f]{6}_hd$`; transients `kubio_remote_notifications` and `mesmerize_notifications`; hidden admins; remediation order (contain, purge transients, query `wp_users` directly, rotate salts, `pre_http_request` blocker). The plan's order follows this note. |
| 2 | [InfoSec Monkey — Kubio / ExtendThemes supply chain attack](https://infosecmonkey.com/kubio-extendthemes-supply-chain-attack/) | 2026-12-10 | 2026-12-15 (lead) | secondary | The eight slugs with "affected up to / fixed in" versions used in `FEED_PLUGINS`; the `_hd` option may lack the leading underscore; the mu-plugin also hides users from WP-CLI output, so trust direct SQL. |
| 3 | [WPScout — PSA: ExtendThemes supply chain compromise](https://wpscout.io/2026/12/06/psa-supply-chain-compromise-in-extendthemes-ecosystem-via-poisoned-notification-feeds/) | 2026-12-06 | 2026-12-15 (lead + scout) | secondary | Confirms disclosure date, eight closures on 6 December and Kubio 2.9.5.1 as the patched listing; Kubio 80,000+ installs. |
| 4 | [WordPress.org plugin API — `plugin_information` for the 8 slugs + popup-maker](https://api.wordpress.org/plugins/info/1.2/?action=plugin_information&request%5Bslug%5D=kubio) | live, read 2026-12-15 | 2026-12-15 (lead) | primary (registry) | `kubio`, `colibri-page-builder`, `mesmerize-companion`, `materialis-companion`, `siteleads`, `iconvert-promoter` answer `"error":"closed","closed_date":"2026-12-06"`; `one-page-express-companion` is open at 1.6.58 and `iconvert-email-marketer` at 1.2.2 (both updated 2026-12-07); `popup-maker` 1.25.0, 600,000 installs, last updated 2026-09-11. The `closed` field in the tool comes from here. |
| 5 | [WordPress.org — Kubio AI Page Builder](https://wordpress.org/plugins/kubio/) | page read 2026-12-15 | 2026-12-15 (lead) | primary | "Closed as of December 6, 2026… temporary, pending a full review"; listing shows 3.0.0 while closed. Kept as a limitation. |
| 6 | [WordPress.org — Popup Maker](https://wordpress.org/plugins/popup-maker/) | 1.25.0 changelog 2026-09-10 | 2026-12-15 (lead) | primary | Current 1.25.0 (Sept 2026), 600,000+ installs; the changelog does not mention remote notices, so the "1.25.0 removed the notice request" claim rests on Wordfence as summarised (rows 7–9). |
| 7 | [HOL — Popup Maker feed compromise](https://hol.org/blog/popup-maker-feed-compromise) | cites Wordfence of 2026-12-13/14 | 2026-12-15 (lead + scout) | secondary | Affected 1.17.1–1.24.0, fixed 1.25.0; notice 491648 passed Popup Maker's allowlist because it permits `<script>`; lookalike domain; `FZ_N10`, `pum-cache-repair-js`, `wp-uploads-manager`, transient `pum_plugin_notices`; update with `wp --skip-plugins --skip-themes plugin update popup-maker --version=1.25.0`. |
| 8 | [DEV — Popup Maker supply chain attack: update without wp-admin](https://dev.to/hackerme/popup-maker-supply-chain-attack-update-without-wp-admin-3mm9) | 2026-12-14 | 2026-12-15 (lead) | secondary | `transient delete pum_plugin_notices` with skip flags; flush the persistent object cache; IOCs `xjox_hb` cron event, `xjox_` + 6 hex + `_cfg` options, `wp-cron-health.php`. |
| 9 | [Wordfence — Popup Maker supply chain compromise (search result)](https://www.wordfence.com/blog/2026/12/popup-maker-supply-chain-compromise/) | 2026-12-13 | 2026-12-15 (lead: search snippet only) | primary, **not opened** | The page returned empty to the fetcher (firewall challenge; the scout got HTTP 202). Facts from it are used only as repeated by rows 7–8 and the search summary: 1.17.0 strips this script but still fetches notices; ~half of installs below 1.25. The ExtendThemes post (wordfence.com/blog/2026/12/extendthemes-supply-chain-compromise/) also returned empty. |
| 10 | [Patchstack advisory via Vulners — Kubio ≤ 2.9.5 XSS to RCE via supply chain](https://vulners.com/patchstack/PATCHSTACK:941AC6007FE8C6717F6320F98C30E458) | 2026-12 | 2026-12-15 (lead: search result) | secondary listing of primary | Patchstack lists 2.9.5.1 as fixed and says the backdoor survives patching. Not opened in full. |
| 11 | [WP-CLI — `wp option list`](https://developer.wordpress.org/cli/commands/option/list/) | no date | 2026-12-15 (lead) | primary (docs) | `--search`, `--transients`, `--format=csv|json`; default fields `option_name`, `option_value`. Parser supports these formats. |
| 12 | [WP-CLI — `wp transient delete`](https://developer.wordpress.org/cli/commands/transient/delete/) | no date | 2026-12-15 (lead) | primary (docs) | Named and `--all` deletion "from the database"; the page does not say it clears an object cache, so the plan adds `wp cache flush`. |
| 13 | [WP-CLI handbook — global parameters](https://make.wordpress.org/cli/handbook/references/config/) | no date | 2026-12-15 (lead) | primary (docs) | `--skip-plugins`: "Note: mu-plugins are still loaded." Why the plan trusts SQL queries over `wp user list`. |
| 14 | [WP-CLI — `wp config shuffle-salts`](https://developer.wordpress.org/cli/commands/config/shuffle-salts/) | no date | 2026-12-15 (lead) | primary (docs) | Refreshes the salts in wp-config.php. Used in the rotate step. |
| 15 | [WP-CLI — `wp user session destroy`](https://developer.wordpress.org/cli/commands/user/session/destroy/) | no date | 2026-12-15 (lead) | primary (docs) | Destroying all users' sessions pipes `wp user list`, which a hiding mu-plugin can filter — so the plan relies on shuffling salts instead. |
| 16 | [WP-CLI — `wp db prefix`](https://developer.wordpress.org/cli/commands/db/prefix/) | no date | 2026-12-15 (lead) | primary (docs) | Prints the table prefix; used to build the queries for any prefix. |
| 17 | [WordPress developer reference — `pre_http_request`](https://developer.wordpress.org/reference/hooks/pre_http_request/) | since 2.9.0 | 2026-12-15 (lead) | primary (docs) | Returning a `WP_Error` short-circuits the request. The must-use blocker is built on this. |
| 18 | [Guardio Labs — Cartjacked](https://guard.io/labs/cartjacked---one-in-195-online-shops-we-scanned-was-hijacked) | 2026-11-09 | 2026-12-15 (scout) | research | 1 in 195 shops hijacked; self-hosted stores 4–9× more than Shopify. Losing candidate (checkout skimmer inspector). |
| 19 | [Patchstack — WordPress 7.1.5 security release](https://patchstack.com/articles/wordpress-7-1-5-security-release/) | 2026-11-18 | 2026-12-15 (scout) | vendor | Context for the losing "version fingerprint" candidate. |
| 20 | [CISA KEV JSON feed](https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json) | feed of 2026-12-11 | 2026-12-15 (scout) | primary | No WordPress plugin entries in Nov–Dec 2026, so no KEV-driven theme break. |
| 21 | [wordpress.org support — "Malicious or unsafe wp-config.php"](https://wordpress.org/support/topic/malicious-or-unsafe-wp-config-php/) | page modified 2023-06-29 | 2026-12-15 (scout) | defender pain | Injected `@include` in wp-config the owner could not see. Losing candidate (wp-config auditor). |
| 22 | [wordpress.org support — "Remove a malicious code"](https://wordpress.org/support/topic/remove-a-malicious-code/) | page modified 2026-10-23 | 2026-12-15 (scout) | defender pain | Script on every page, scanner clean, owner cannot find the source in the database — the "where in the database is it" pain this tool addresses for notices. |
| 23 | [wordpress.org support — "Bots using my store to test credit cards"](https://wordpress.org/support/topic/bots-using-my-store-to-test-credit-cards/) | page modified 2025-09-24 | 2026-12-15 (scout) | defender pain | Losing candidate (card-testing detector). |
| 24 | [WooCommerce — Prevent and respond to card testing](https://woocommerce.com/document/how-do-i-prevent-and-respond-to-card-testing-attacks/) | no date | 2026-12-15 (scout) | vendor docs | Losing candidate. |
| 25 | [WordPress developer docs — Editing wp-config.php](https://developer.wordpress.org/advanced-administration/wordpress/wp-config/) | updated 2026-10-14 | 2026-12-15 (scout) | primary | Defaults for the losing wp-config auditor candidate. |
| 26 | [WordPress developer docs — Hardening WordPress](https://developer.wordpress.org/advanced-administration/security/hardening/) | modified 2026-12-14 | 2026-12-15 (scout) | primary | Losing candidate. |
| 27 | [wpsec109 — WordPress security check](https://github.com/damianhunziker/Wordpress-security-check) | no date | 2026-12-15 (scout) | existing tool | Python CLI against a URL; existing-tool gap for the wp-config candidate. |
| 28 | [WPXray](https://wpxray.com/home/) / [wp-scan.org](https://wp-scan.org/) | no date | 2026-12-15 (scout) | existing tools | Nulled-plugin checkers upload your ZIP to their server. Losing candidate. |

Primary sources opened by the lead: rows 4, 5, 6, 11–17 (ten). Distinct links fetched in this run: 28.

## Judge

Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Total | Notes |
|---|---|---|---|---|---|---|
| **Poisoned notice feeds: plugins + wp_options checker with a safe plan (Pregonero)** | 5 | 5 | 4 | 5 | **19** | Two incidents in eight days with the same technique; 600,000-install plugin; "do not open wp-admin" makes the usual tools (security plugins) part of the risk. Files the owner can export, verdict offline. |
| wp-config.php auditor (salts placeholder, debug display, file edit, code after wp-settings) | 4 | 2 | 5 | 3 | 14 | Clear gap (no offline tool), but evergreen; Derrame (104) and Polizón (115) already read wp-config for keys and injected code. Kept for a later Tuesday. |
| WooCommerce checkout page-source skimmer inspector | 4 | 4 | 3 | 4 | 15 | Strong data (Guardio), but overlaps Aduana (109) and Trastienda (108) for Shopify; skimmers that load only at payment are not in the page source. |
| Card-testing detector on a WooCommerce orders CSV | 4 | 2 | 4 | 3 | 13 | Real pain, older threads. |
| Exposed-version fingerprint from the home page HTML | 3 | 4 | 4 | 3 | 14 | `?ver=` is often not the plugin version; Vigía covers known vulnerabilities from the real list. |

Decision: Pregonero. Theme stays inside Tuesday's WordPress lane (ISO week 51 is odd).

## What the research changed in the build

- Every WP-CLI command carries `--skip-plugins --skip-themes`, and the plan says why that is not enough (row 13): must-use plugins still load, so accounts are looked up with SQL, not `wp user list`, and sessions are ended by shuffling salts rather than piping `wp user list` (row 15).
- `wp cache flush` follows every transient deletion (rows 8, 12).
- Six plugins are closed on WordPress.org (row 4): for them the plan does not print an update command; it writes a `pre_http_request` must-use plugin (row 17) for the vendor's notice host.
- The `_hd` pattern accepts a missing leading underscore (row 2).
- Beyond the named plugins, any transient whose name looks like a notice and contains a script is a FIX: the technique is generic, and the next feed will not be on the list.
- `active_plugins` is compared with the plugin list because the fake plugins hide themselves (rows 1, 2).
- The tool source never contains the attackers' full domain names (split patterns), so it does not trip scanners that look for them.

## Not verified in this run

- The original Wordfence posts (row 9) could not be read; Popup Maker's affected range, the 1.17.0 behaviour and the IOC list come from secondary write-ups that quote it.
- Fixed versions of the seven smaller ExtendThemes plugins come from one secondary source (row 2).
- How Popup Maker stores its notices beyond the transient name `pum_plugin_notices` (structure of the value) was not checked against the plugin's code.
- Real option dumps from affected sites were not available; all fixtures are invented.
