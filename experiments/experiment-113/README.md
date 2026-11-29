# Vigía 1.1

Paste your WordPress Site Health info and see which plugins, themes and core version are vulnerable, closed, actively exploited or abandoned, and now also whether your PHP, web server and database still get security fixes.

En español: pega la información de Salud del sitio de tu WordPress y verás qué plugins, temas y núcleo tienen fallos conocidos o se están explotando, y ahora también si tu PHP, servidor web y base de datos siguen recibiendo correcciones de seguridad. Sin cuenta; tus versiones exactas no salen de tu computador.

**Live demo (runs in your browser):** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-113/ — click "Load an example".

Maintenance release of [Vigía 1.0 (experiment 101)](../experiment-101/).

## What is new in 1.1

- **Server software.** Site Health already lists PHP, the web server, the database, curl and ImageMagick. Vigía 1.1 reads them and checks each against the [WPVulnerability](https://www.wpvulnerability.com/) server endpoints: known vulnerabilities for that version number, CISA KEV matches, and the end of security support for the branch. Timely: **PHP 8.2 gets its last security fix on 31 December 2026** ([php.net](https://www.php.net/supported-versions.php)), and two PHP remote-code-execution flaws fixed in 8.2.35 (CVE-2026-109618, CVE-2026-109619) entered CISA KEV on 2026-10-26.
- **Must-use plugins were never read in 1.0.** The parser looked for `wp-plugins-…` sections and silently skipped `### wp-mu-plugins ###`. Fixed and tested. Must-use plugins are now listed with a note, because they load on every page, cannot be deactivated from the dashboard and are a known hiding place for malware ([Sucuri](https://blog.sucuri.net/2025/03/hidden-malware-strikes-again-mu-plugins-under-attack.html)).
- **Drop-ins** (`advanced-cache.php`, `object-cache.php`, `db.php`…) are listed, from Site Health and from `wp plugin list` rows with status `dropin`.
- **Wrong "closed" flags.** On 2026-11-23 WPVulnerability [corrected tens of thousands of plugin records that had a wrong `closed` flag](https://www.wpvulnerability.com/2026-11-23-api-update/). Vigía 1.0 trusted that flag even for plugins wordpress.org lists as open. 1.1 lets wordpress.org decide and only uses the flag for plugins that are not on wordpress.org.
- **Exploited, not yet in CISA KEV.** A short, sourced list for attacks that are happening before CISA lists them. Today it holds one entry: WP Rocket before 3.24.2, CVE-2026-125812, [exploited since 2026-11-25 according to Patchstack](https://patchstack.com/articles/critical-wp-rocket-rce-cve-2026-125812-under-active-attack/), only on sites with "LazyLoad for CSS background images" or "Host Fonts Locally" turned on. A test fails as soon as that CVE enters KEV, so the entry gets removed.
- **Data refreshed:** CISA KEV snapshot 2026.11.27 (1808 entries); real API responses recorded on 2026-11-29, when WordPress 7.1.5 (released 2026-11-18) made 7.1.4 "insecure".

## Sample run

Input: [`fixtures/site-health-1.1.txt`](fixtures/site-health-1.1.txt), a Site Health export of a typical small shop on shared hosting. Data: real API responses recorded on 2026-11-29 ([`fixtures/api-2026-11-29.json`](fixtures/api-2026-11-29.json), CVE descriptions removed to keep it small).

```text
$ node vigia.js fixtures/site-health-1.1.txt
Vigía 1.1.0 — 14 items checked   grade F (0/100)   CISA KEV 2026.11.27

Plugin: wp-rocket 3.23.1  [active]
  [CRITICAL] ACTIVELY EXPLOITED since 2026-11-25: CVE-2026-125812 (only when "LazyLoad for CSS
             background images" or "Host Fonts Locally" is on), reported by Patchstack. Not yet in the CISA catalog.
             Fix: Update to 3.24.2 or later now, then look for signs of compromise: unknown administrator
                  users, unknown plugins, new PHP files in wp-content.
  [HIGH    ] 7 known vulnerabilities affect this version: CVE-2026-125812 (CVSS 9.8); CVE-2026-97076 (CVSS 7.5); …
WordPress core: WordPress 7.1.4  → 7.1.5
  [HIGH    ] WordPress 7.1.4 is marked "insecure" by wordpress.org. Security fixes exist that this site does not have.
             Fix: Update to 7.1.5. Dashboard → Updates → Update now. Back up first.
Server: PHP 8.2.20  → 8.2.36
  [HIGH    ] CVE-2026-109618, CVE-2026-109619 match this version number and are in the CISA Known
             Exploited Vulnerabilities catalog.
             Fix: Contact your hosting provider today and ask whether the server is patched for it
                  (PHP 8.2.35 or later fixes it).
  [MEDIUM  ] PHP 8.2 stops receiving security fixes on 2026-12-31 (in 33 days).
             Fix: Plan the switch to a newer PHP version with your hosting provider now, and test the site on a copy first.
  [MEDIUM  ] 55 known vulnerabilities match this version number: … Linux distributions often patch these
             without changing the number, so ask your host before assuming the worst.
Server: MariaDB 10.6.18  → 10.6.28
  [MEDIUM  ] MariaDB 10.6 stopped receiving security fixes on 2026-07-06. New flaws in it will not be fixed.
             Fix: Ask your hosting provider to move the site to a supported MariaDB release.
Plugin: Hosting Helper ?  [must-use]
  [INFO    ] Must-use plugin: loads on every page, cannot be deactivated from the dashboard and does not
             get automatic updates.
Drop-ins
  [INFO    ] Drop-ins: advanced-cache.php, object-cache.php. These files in wp-content replace parts of
             WordPress, are not in the plugin list and cannot be deactivated from the dashboard.
  ok      Plugin: akismet 5.7.2  [active]
                                                                  (exit code 1)
```

(Shortened: the full output also lists WooCommerce, Astra, Contact Form 7, Apache, curl, ImageMagick and Hello Dolly. The tests run the same input offline with `--offline fixtures/api-2026-11-29.json --now 2026-11-29`.)

## Run

```sh
node vigia.js site-health.txt                      # or: wp plugin list | node vigia.js -
node vigia.js list.txt --lang es --json --fail-on critical --kev-live
echo "php 8.2.20" | node vigia.js -                # server lines work too: nginx/1.24.0, mariadb 10.6.18, mysql 8.0.36
npm test                                           # 22 tests, node:test, no install step
```

Node 18+, zero dependencies. Exit codes: `0` ok, `1` findings at or above `--fail-on` (default `high`), `2` usage or network error.

### Where to get the list

- **Any WordPress owner:** Tools → Site Health → Info → "Copy site info to clipboard", then paste. This is the only source that includes the server part (PHP, web server, database) and must-use plugins.
- **WP-CLI:** `wp core version; wp plugin list; echo themes:; wp theme list`, and lines like `php 8.2.20` for the server.

## What it checks

Everything from [1.0](../experiment-101/README.md#what-it-checks) (known plugin, theme and core vulnerabilities, CISA KEV, closed and abandoned plugins, insecure core releases), plus:

| Component (from Site Health) | What Vigía says |
|---|---|
| PHP (`php_version`) | End of security support (HIGH once passed, MEDIUM within 90 days), KEV matches (HIGH), known vulnerabilities by version (MEDIUM) |
| Apache, nginx (`httpd_software`) | Same. A hidden version ("Apache") or a server WPVulnerability does not track (LiteSpeed) is a note, never a guess |
| MariaDB, MySQL (`server_version`) | Same; MariaDB is told apart from MySQL, including the old `5.5.5-` prefix |
| curl, ImageMagick | Known vulnerabilities only, LOW: their branch dates do not mean what they mean for PHP (curl maintains only its newest release; ImageMagick 6.9 still ships 6.9.13 releases) |
| Must-use plugins, drop-ins | Listed with what they are and what to check |

Server findings never go above HIGH, and every one says why: Vigía only sees a version number, and Linux distributions often backport fixes without changing it. The useful action is a question to the hosting provider, and the fix text says exactly which one.

## Who it is for

The owner of a small business with a WordPress site, and the freelancer or agency that maintains it, often on shared hosting where PHP and the database are the provider's job. No plugin to install, no account, no API key, English and Spanish.

## Why this release

- PHP 8.2 runs on many small-business sites and its security support ends on 31 December 2026 ([php.net](https://www.php.net/supported-versions.php)); WordPress itself recommends PHP 8.3+ and MariaDB 10.11+ or MySQL 8.4+ ([requirements](https://wordpress.org/about/requirements/)).
- The free alternatives that check the server need something on the site: the WPVulnerability plugin must be installed ([plugin page](https://wordpress.org/plugins/wpvulnerability/)), Jetpack Protect's plugin page does not mention PHP or the server ([plugin page](https://wordpress.org/plugins/jetpack-protect/)), and the WPScan API free plan is "Capped at 25 API calls per day" ([pricing](https://wpscan.com/pricing/)).
- The 1.0 must-use bug and the stale `closed` flag were found while testing this release on real Site Health output; both are fixed with tests that fail on the 1.0 code.

Sources, dates and the candidate shortlist: [RESEARCH.md](RESEARCH.md).

## Privacy

The browser (or CLI) sends only plugin and theme **slugs**, the **core version** and each server program's **release branch** (`/php/8.2/`, never `8.2.20`) to `api.wordpress.org` and `www.wpvulnerability.net`. Exact versions are matched locally. Must-use plugins without a version, which are usually custom code, are not looked up at all. Tests enforce both rules.

## Limitations

- A clean result means "nothing known", not "safe". Malware can hide from Site Health itself, so a short must-use list proves nothing; if you suspect a break-in, look at the `wp-content/mu-plugins` folder on the server.
- Server results come from the version number only. They are a reason to ask your host, not proof that your server is vulnerable.
- Support dates come from WPVulnerability's branch data, cross-checked for PHP against php.net on 2026-11-29. For nginx mainline branches, "stopped" means a newer branch replaced it.
- The "exploited, not in KEV" list is curated by hand and short on purpose: one entry with its source today.
- Site Health lists plugins by name, not slug; premium plugins such as WP Rocket are not on wordpress.org, so Vigía says it could not find them there and still checks their known vulnerabilities by slug.
- The KEV list in the browser is a snapshot (2026.11.27); the CLI can use `--kev-live`.
- Not tested against a live site: everything runs on what you paste. Nothing is scanned.

## Files

`vigia.js` (library + CLI, also loaded by the page) · `kev-snapshot.js` (CISA KEV CVE IDs, 2026.11.27) · `index.html` (demo) · `test/vigia.test.js` (1.0 tests, unchanged) · `test/vigia-1.1.test.js` · `fixtures/` (sample inputs and recorded API responses from 2026-11-17 and 2026-11-29).

---

Daily Security Lab · Experiment 113 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
