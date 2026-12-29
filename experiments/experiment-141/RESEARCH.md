# Research — Experiment 141 (Tuesday lane: CMS, WordPress on odd ISO weeks) · Piloto

Run date: 2026-12-29 (UTC), ISO week 53.

Three scouts researched in parallel: (1) what is new this month, (2) real pain of site owners, (3) what already exists and where it falls short. The lead agent then read the WordPress source the rules come from. "Lead" means the lead agent opened it in this run; "scout" means a scout did and the lead did not open it again. Web pages were read through a text extractor.

Already covered by this lab, so excluded: vulnerable, closed and abandoned plugins (Vigía, 101/113), intruder persistence (Polizón, 115), poisoned plugin notices (Pregonero, 128).

## Sources

| # | Source | Source date | Accessed | Type | Takeaway |
|---|---|---|---|---|---|
| 1 | [WordPress commit 9038784, fixes ticket 27814](https://github.com/WordPress/wordpress-develop/commit/903878427) and [PR 14506](https://github.com/WordPress/wordpress-develop/pull/14506) | 2026-10-19 | 2026-12-29 (lead) | primary | Under version control or when FTP credentials are needed, the Plugins, Themes and Updates screens still promised "Automatic update scheduled in 6 hours", and it never happened. Fixed in 7.2. |
| 2 | [WordPress commit 1468e13](https://github.com/WordPress/wordpress-develop/commit/1468e132c) | 2026-11-04 | 2026-12-29 (lead) | primary | From 7.2 a `.git` file (worktrees, submodules) also stops automatic updates, not only a `.git` folder. |
| 3 | [class-wp-automatic-updater.php](https://github.com/WordPress/wordpress-develop/blob/7.2/src/wp-admin/includes/class-wp-automatic-updater.php) (7.0, 7.1, 7.2 and trunk compared) | 7.2 | 2026-12-29 (lead) | primary | Order of the checks: file changes, updater switch, file access, version control, per-type choice, filters, PHP and database minimums; critical failures stop core until a manual update. |
| 4 | [class-core-upgrader.php](https://github.com/WordPress/wordpress-develop/blob/trunk/src/wp-admin/includes/class-core-upgrader.php) | trunk | 2026-12-29 (lead) | primary | `WP_AUTO_UPDATE_CORE` is compared strictly: `'true'` and `'false'` in quotes are ignored. |
| 5 | [class-wp-debug-data.php](https://github.com/WordPress/wordpress-develop/blob/trunk/src/wp-admin/includes/class-wp-debug-data.php) | trunk | 2026-12-29 (lead) | primary | The auto-update text of plugins and themes is only printed when the updater is not disabled. The update constants are not in the export. |
| 6 | [class-wp-site-health-auto-updates.php](https://github.com/WordPress/wordpress-develop/blob/trunk/src/wp-admin/includes/class-wp-site-health-auto-updates.php) | trunk | 2026-12-29 (lead) | primary | What Site Health tests and its exact messages. |
| 7 | [update-core.php](https://github.com/WordPress/wordpress-develop/blob/7.2/src/wp-admin/update-core.php) | 7.2 | 2026-12-29 (lead) | primary | The sentence under the version already takes the constant and the filters into account, so it is good evidence. |
| 8 | [WordPress version-check API](https://api.wordpress.org/core/version-check/1.7/) | live | 2026-12-29 (lead) | primary | 26 branches still get automatic releases; 7.2 needs PHP 7.4. Snapshot in `versions.js`. |
| 9 | [WordPress version statistics](https://api.wordpress.org/stats/wordpress/1.0/) | live | 2026-12-29 (lead) | primary | 51.85% of sites on 7.2; the rest still run a version with the misleading message of source 1. |
| 10 | [Upgrading WordPress (handbook)](https://developer.wordpress.org/advanced-administration/upgrade/upgrading/) | 2026-10-28 | 2026-12-29 (lead) | primary | Values and defaults of the constants; new sites since 5.6 also get new versions by default. |
| 11 | [Editing wp-config.php (handbook)](https://developer.wordpress.org/advanced-administration/wordpress/wp-config/) | 2026-10-14 | 2026-12-29 (lead) | primary | `DISALLOW_FILE_MODS` blocks installs and updates; `DISALLOW_FILE_EDIT` only the editor. |
| 12 | [WP-Cron and the system scheduler (handbook)](https://developer.wordpress.org/plugins/cron/hooking-wp-cron-into-the-system-task-scheduler/) | 2025-03-20 | 2026-12-29 (lead) | primary | `DISABLE_WP_CRON` goes together with a server task; its example runs every 15 minutes. |
| 13 | [WP-CLI cron command](https://github.com/wp-cli/cron-command) | no date | 2026-12-29 (lead) | primary | Columns of `wp cron event list`; "now" means already due. |
| 14 | [WordPress Spanish translation](https://translate.wordpress.org/projects/wp/dev/admin/es/default/) | live | 2026-12-29 (lead) | primary | Exact Spanish wording of the messages the tool reads. |
| 15 | [Support thread: auto update plugins not working](https://wordpress.org/support/topic/auto-update-plugins-not-working/) | 2025-09-15 (last change) | 2026-12-29 (lead) | user question | Many plugins set to automatic "repeatedly" miss it; the answer points at WP-Cron and the host. |
| 16 | [Support thread: auto-updates enabled](https://wordpress.org/support/topic/auto-updates-enabled/) | 2022-12-12 (last change) | 2026-12-29 (lead) | user question | The screen said enabled and nothing was updated; that plugin had its own switch. |
| 17 | [Support thread: Site Health auto-updates problem](https://wordpress.org/support/topic/site-health-status-auto-updates-problem/) | 2023-06-12 | 2026-12-29 (scout) | user question | A critical warning the owner does not know how to act on. |
| 18 | [Support thread: all plugins are updated but they aren't](https://wordpress.org/support/topic/all-plugins-are-updated-but-they-arent/) | 2023-12-23 | 2026-12-29 (scout) | user question | WordPress stops reporting updates and Site Health shows no error. |
| 19 | [WP Cerber: WordPress 7.2](https://wpcerber.com/wordpress-7-2/) | 2026-12-17 | 2026-12-29 (lead) | vendor blog | A stray `.git` file in the site folder can go unnoticed. |
| 20 | [wp config list](https://developer.wordpress.org/cli/commands/config/list/) and [wp doctor](https://github.com/wp-cli/doctor-command) | no date | 2026-12-29 (scout) | existing tool | They list or test values, need a terminal, and `config list` prints passwords too. |
| 21 | [AyudaWP tools](https://tools.ayudawp.com/) and [wp-config.org](https://wp-config.org/) | no date | 2026-12-29 (scout) | existing tool | They generate wp-config.php; no reviewer of a pasted file was found in two web and two GitHub searches. |

Could not be opened: core.trac.wordpress.org (HTTP 403), so ticket 27814 was read through its commit and pull request.

## Checked against a real WordPress

WordPress 7.2 was run locally with [WordPress Playground](https://github.com/WordPress/wordpress-playground) and asked for its own decision (`is_disabled()`, `should_update_to_version()`) with four configurations. The results and its Site Health export are in `fixtures/real-wordpress-7.2.json` and run as a test.

- `define( 'AUTOMATIC_UPDATER_DISABLED', 'false' )` does switch the updater off.
- An empty `.git` file stops updates in 7.2 and not in 7.1.5.
- **It found a mistake in the first version of this tool:** with `WP_AUTO_UPDATE_CORE = false` and only the Site Health info pasted, it said that security releases should run. That export does not show the constant. Now it says "not confirmed" and asks for the line.

## Judge

Usefulness to a small business × freshness × feasibility × shareability (1–5 each).

| Candidate | U | F | V | S | Total |
|---|---|---|---|---|---|
| **Do the automatic updates really run?** | 5 | 5 | 5 | 5 | 625 |
| Orders paid below their price ([Square for WooCommerce notice](https://developer.woocommerce.com/2026/12/02/security-fix-square/), 2026-12-02) | 4 | 5 | 2 | 4 | 160 |
| Card-testing bursts in the order export ([WooCommerce](https://developer.woocommerce.com/2024/12/18/card-testing-attacks-and-the-store-api/)) | 5 | 2 | 3 | 4 | 120 |
| Who can do what: users, roles and application passwords | 4 | 3 | 4 | 3 | 144 |
| Plugins closed on wordpress.org | 4 | 4 | 5 | 1 | 80 |

The last one is already in Vigía. The Square one needs the real columns of two exports, which could not be verified today.
