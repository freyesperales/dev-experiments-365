# Research — Experiment 113 (Sunday maintenance: Vigía 1.1)

Run date: 2026-11-29 (Sunday, maintenance lane). Three scouts ran in parallel (what is rising, real defender pain, existing tools); the orchestrator then re-opened the sources marked ✔ itself before using them. All links were accessed on 2026-11-29.

Tool chosen for maintenance: **Vigía (experiment 101)**, the WordPress plugin/theme/core checker. Reason: its data goes stale fastest (KEV, core releases, WPVulnerability) and Site Health already carries server data it ignored.

## Sources

| # | URL | Source date | Takeaway |
|---|---|---|---|
| 1 ✔ | https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json | catalog 2026.11.27 | 1808 entries. No WordPress core/plugin/theme added since the 2026.11.13 snapshot. PHP CVE-2026-109618 and CVE-2026-109619 (unauthenticated RCE) were added 2026-10-26; Apache CVE-2024-38475 on 2025-05-01. |
| 2 ✔ | https://api.wordpress.org/core/version-check/1.7/ | live | Latest is 7.1.5; patched releases per branch listed. |
| 3 | https://wordpress.org/news/2026/11/wordpress-7-1-5-release/ | 2026-11-18 | Security release, 20 fixes incl. an unauthenticated privilege escalation that "could lead to remote code execution"; no CVE IDs. (Scout-read.) |
| 4 ✔ | https://www.wpvulnerability.net/php/8.2/ (and /apache/2.4/, /nginx/1.24/, /mariadb/10.6/, /mysql/8.0/, /curl/7.81/, /imagemagick/6.9/, /sqlite/3.40/) | live | Server endpoints exist, accept a **branch** ("8.2") and return `status`, `date_start`, `date_end` and the vulnerability list with version operators; `/litespeed/` returns "Nothing here". PHP 8.2: `status: s`, `date_end: 2026-12-31`. |
| 5 ✔ | https://www.wpvulnerability.com/2026-11-23-api-update/ | 2026-11-23 | "tens of thousands of plugin records had a wrong `closed` flag. Refresh anything you cached." New `radar` object; EPSS from FIRST; nothing removed. |
| 6 ✔ | https://patchstack.com/articles/critical-wp-rocket-rce-cve-2026-125812-under-active-attack/ | 2026-11-27 | WP Rocket < 3.24.2, CVE-2026-125812, CVSS 9.8, unauthenticated; only with LazyLoad for CSS background images or Host Fonts Locally; first exploitation 2026-11-25 15:27 UTC. Not in KEV (source 1). |
| 7 ✔ | https://www.php.net/supported-versions.php | live ("Today: 29 Nov 2026") | 8.2 security support until 31 Dec 2026; 8.3 until 31 Dec 2027; 8.4 until 31 Dec 2028. |
| 8 | https://www.php.net/eol.php | no date | 7.4 ended 28 Nov 2022; 8.0 26 Nov 2023; 8.1 31 Dec 2025. (Scout-read; matches WPVulnerability's 8.1 `date_end` 2025-12-31 from source 4.) |
| 9 ✔ | https://raw.githubusercontent.com/WordPress/wordpress-develop/trunk/src/wp-admin/includes/class-wp-debug-data.php | trunk | Exact Site Health fields: `wp-server` → `httpd_software`, `php_version`, `curl_version`; `wp-database` → `server_version` (`SELECT VERSION()`); `wp-media` → `imagemagick_version`; sections `wp-mu-plugins` and `wp-dropins`. |
| 10 | https://wordpress.org/about/requirements/ | modified 2026-05-07 | Recommends PHP 8.3+, MariaDB 10.11+ or MySQL 8.4+. (Scout-read.) |
| 11 | https://make.wordpress.org/core/handbook/references/php-compatibility-and-wordpress-versions/ | updated 2026-11-04 | WordPress requires PHP 7.4+; 7.0/7.1 support 7.4–8.5. (Scout-read; not encoded in the tool.) |
| 12 | https://blog.sucuri.net/2025/03/hidden-malware-strikes-again-mu-plugins-under-attack.html | 2025-03-28 | Real malware found in mu-plugins (redirects, web shell, JS loader). |
| 13 | https://www.wordfence.com/blog/2026/09/inside-a-malicious-stealthy-wordpress-must-use-plugin/ | 2026-09 | Search snippets only: a malicious mu-plugin that hides even from Site Health. Used only for the limitation "a short must-use list proves nothing". |
| 14 | https://developer.wordpress.org/advanced-administration/plugins/mu-plugins/ | no date | Must-use plugins are outside the normal list and are disabled only by removing the file. |
| 15 | https://wordpress.org/plugins/wpvulnerability/ | modified 2026-08-23 | The WPVulnerability plugin checks PHP, Apache, nginx, MariaDB, MySQL, ImageMagick, curl… but must be installed on the site. |
| 16 | https://wordpress.org/plugins/jetpack-protect/ | modified 2026-11-18 | Daily scan of core/plugins/themes; page does not mention PHP or server software. |
| 17 | https://wpscan.com/pricing/ | no date | Free API plan "Capped at 25 API calls per day". |
| 18 | https://docs.patchstack.com/llms-full.txt | no date | Standard Threat Intelligence API "no longer offered to new customers". |
| 19 | https://core.trac.wordpress.org/ticket/63706 | no date | Snippet: Site Health false positive with a distribution-patched PHP. Supports capping server findings and the "ask your host" wording. |
| 20 | https://wordpress.org/documentation/article/plugins-themes-auto-updates/ | updated 2023-01-13 | Plugin auto-updates are opt-in per plugin and depend on WP-Cron. (Not built; shortlist item C.) |

✔ = re-opened by the orchestrator in this run. Others were read by a scout in this run (several only through search snippets, labelled as such). Not verified: WP Connect backdoor reports (CVE-2026-135202, secondary sources only, left out on purpose), the meaning of WPVulnerability's `status` letters (`m`/`s`/`d` are not documented; Vigía uses `date_end` and treats `s` only as "security fixes only", which php.net confirms for 8.2).

## Shortlist and judge

Scores 1–5: usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | U | F | Fe | S | Total | Decision |
|---|---|---|---|---|---|---|
| A. Server software check (PHP/web server/DB/curl/ImageMagick) from Site Health, support end + KEV + known vulns, branch-only privacy | 5 | 5 (PHP 8.2 EOL in 33 days; PHP KEV 2026-10-26) | 4 | 5 | 500 | **Built** |
| B. Data correctness: WPV `closed` flag fix, mu-plugins parsing bug, KEV 2026.11.27, 7.1.5 fixtures | 4 | 5 | 5 | 3 | 300 | **Built** (cheap, and B's mu-plugin bug was found while building A) |
| C. Auto-update state per vulnerable plugin ("vulnerable and auto-updates off") | 3 | 2 | 4 | 3 | 72 | Later |
| D. "Exploited, not yet in KEV" curated layer (WP Rocket) | 5 | 5 | 5 | 4 | 500 | **Built**, kept to one sourced entry |
| E. Show WPVulnerability `radar.verdict` / EPSS ordering | 3 | 4 | 4 | 3 | 144 | Later; radar says itself it "does not mean the plugin is unsafe" |

## Decisions and assumptions

- Server findings are capped at HIGH and always say that distributions backport fixes (source 19); the action is a question to the host.
- No end-of-life claims for curl and ImageMagick: their branch dates in source 4 do not mean "no more security fixes" the way they do for PHP (ImageMagick 6.9 branch shows 2024-07-27 while 6.9.13-x releases exist).
- Only the release branch is sent (source 4 accepts it), to keep the 1.0 promise that exact versions never leave the computer.
- Must-use plugins without a version are not looked up: usually custom code, and their names can be identifying.
