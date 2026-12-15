# Pregonero

Did a plugin's dashboard notice bring an attacker into your WordPress? Paste your plugin list and the options table: Pregonero finds the plugins whose notice feeds were poisoned in December 2026, the notices they cached, the traces the attackers left in the database, and gives the safe order to fix it **without opening wp-admin**.

En español: algunos plugins muestran en tu escritorio avisos que descargan del servidor de su fabricante, y en diciembre de 2026 envenenaron dos de esos canales (Kubio y ExtendThemes; Popup Maker). Pega tu lista de plugins y la tabla de opciones y Pregonero te dice si estás expuesto, si el ataque ya ocurrió y el orden seguro para arreglarlo sin abrir wp-admin.
Funciona en tu navegador, sin cuenta y sin conexión: nada de lo que pegas sale de tu equipo.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-128/ (add `?lang=es` for Spanish)

## Sample run

`node pregonero.js --demo exposed`: an invented shop that runs Popup Maker 1.21.5 and Kubio 2.9.5 (output shortened):

```
Pregonero 1.0.0  ·  demo: exposed  ·  read 5 plugins, 0 options

>> You run a plugin whose notice feed was poisoned: update it from outside the dashboard now

[FIX]      Kubio AI Page Builder 2.9.5 is affected and is closed on WordPress.org since 2026-12-06
           Versions up to 2.9.5 render the vendor's remote notices without escaping
           them; the feed was poisoned on 5–7 December 2026. The plugin is closed,
           so your dashboard will not offer the update.
           → Do not open wp-admin as an administrator until the feed is blocked: use
           the must-use plugin below, delete the cached notice, and get version
           2.9.5.1 or later from the vendor (or deactivate the plugin if you can
           live without it).
[FIX]      Popup Maker 1.21.5 shows notices from its vendor's server, and that feed was poisoned
           Versions 1.17.1…1.24.0 are affected. When an administrator opens the
           dashboard, the notice can run the attacker's script with the
           administrator's rights: new hidden admins, a fake plugin installed.
           Opening wp-admin to update is exactly what triggers it.
           → Update to 1.25.0 or later from outside the dashboard (command in the
           plan below), then delete the cached notice.

>> What to do, in order
   1. Update before anyone opens the dashboard again. ...
   2. Update from outside the dashboard (no plugins or themes loaded):
      $ wp --skip-plugins --skip-themes plugin update popup-maker --version=1.25.0
   3. Kubio AI Page Builder: closed on WordPress.org, so no update will appear. Put
   the must-use plugin below in wp-content/mu-plugins/ to stop the feed, ...
   4. Delete the cached notices, then flush the object cache ...
      $ wp --skip-plugins --skip-themes transient delete kubio_remote_notifications
      $ wp --skip-plugins --skip-themes transient delete pum_plugin_notices
      $ wp --skip-plugins --skip-themes cache flush
   5. Quick checks, read-only, straight from the database: ...

>> Must-use plugin that blocks the feeds (save as wp-content/mu-plugins/block-notice-feeds.php)
   add_filter( 'pre_http_request', function ( $pre, $args, $url ) { ... 'kubiobuilder.com' ... }
```

With the options table added (`--demo compromised`), it also finds the cached Kubio notice carrying an `onerror` script, the `_wp_xxxxxx_hd` option where the attack kept the hidden admin's password, and the fake "WP Object Cache Extension" plugin that is active in the database but missing from the plugin list — and switches to the "broken into" plan.

## Install and run

No install. Node 18 or newer, one file. Collect the input with read-only commands (`node pregonero.js --collect` prints them):

```
wp --skip-plugins --skip-themes plugin list --fields=name,status,version --format=csv > plugins.csv
wp --skip-plugins --skip-themes db query "SELECT option_name, option_value FROM $(wp --skip-plugins --skip-themes db prefix)options" > options.tsv
node pregonero.js plugins.csv options.tsv                     # or: --lang es, --json, --mu-plugin block-notice-feeds.php
node pregonero.js wp_options.sql                              # a phpMyAdmin export of the *_options table works too
node pregonero.js --demo exposed|compromised|sql|clean        # invented examples
```

It also reads WP-CLI's terminal table, JSON output and Site Health's "Copy site info". Exit codes: 0 nothing found, 1 something to fix or check, 2 nothing readable.

`options.tsv` can contain API keys that your plugins store in the database. Pregonero only reads it on your computer; do not send that file to anyone.

## Who it is for

The owner of a small business with a WordPress site, or whoever looks after it, who heard "update Popup Maker, but not from the dashboard" or got a Wordfence or host alert about Kubio and does not know whether the site is already affected. It is also for the agency that looks after many sites and needs the same answer quickly for each one.

## What it checks

**Plugins** (list from WP-CLI, CSV, JSON, Site Health or plain `slug version` lines):

- the eight ExtendThemes plugins named in the 6 December incident — Kubio AI Page Builder (≤ 2.9.5, fixed in 2.9.5.1), Colibri Page Builder, Mesmerize Companion, One Page Express Companion, Materialis Companion, SiteLeads, iConvert Email Marketer, iConvert Promoter — with their fixed versions, and whether WordPress.org still has them closed (6 of 8 on 15 December 2026, so no update reaches the dashboard);
- Popup Maker 1.17.1 to 1.24.0 (fixed in 1.25.0, which no longer fetches remote notices); older versions are flagged as old;
- the fake plugins the attacks installed: `wp-object-cache-ext` ("WP Object Cache Extension") and `wp-uploads-manager`.

**The options table** (`wp db query` output, `wp option list`, CSV, JSON or a phpMyAdmin SQL export, any table prefix):

- the cached notices (`_transient_kubio_remote_notifications`, `_transient_mesmerize_notifications`, `_transient_pum_plugin_notices`): a script, an `onerror=` handler or a `javascript:` link in them is a FIX;
- the published indicators anywhere in option names or values: the attackers' domains, `FZ_N10`, `pum-cache-repair`, `wp-cron-health.php`, `xjox_` (including the `xjox_hb` cron event), `cache-rebuild.php`;
- the credential options: `_wp_` + 6 hex + `_hd` (the leading underscore may be missing) and `xjox_` + 6 hex + `_cfg`;
- **any plugin's** cached notice (a transient whose name says notice, notification, promo, banner…) that carries a script: the next poisoned feed will not be on this list;
- scripts in other options, as a CHECK, and the options that store code on purpose (header/footer snippets, custom HTML widgets) as INFO with the hosts they load;
- `active_plugins` against your plugin list: an active plugin missing from the list is what a self-hiding plugin looks like.

**The plan** changes with the verdict: for "broken into" it starts with *do not open wp-admin*, stops the feed, deletes the cached notices and flushes the object cache, then looks for the attackers' accounts with **direct database queries** (the attack's must-use plugin hides users from the Users screen and from `wp user list`, and `--skip-plugins` still loads must-use plugins), and ends with passwords, `wp config shuffle-salts` (new salts invalidate every login cookie, the hidden admin's too) and keys. Every WP-CLI command runs with `--skip-plugins --skip-themes`.

**The must-use plugin** it writes for the closed ExtendThemes plugins hooks `pre_http_request` and refuses requests to the vendor's notice host, so the dashboard cannot fetch a new notice until a fixed version is available.

## Why it exists

- On 6 December 2026 the WordPress.org Plugins Team closed eight ExtendThemes plugins after their remote notice feeds served a script to every administrator who opened wp-admin ([CSA research note, 10 December](https://labs.cloudsecurityalliance.org/research/csa-research-note-extendthemes-notice-feed-supply-chain-2026/); the [WordPress.org plugin API](https://api.wordpress.org/plugins/info/1.2/?action=plugin_information&request%5Bslug%5D=kubio) still answers `"closed_date":"2026-12-06"` for six of them). Eight days later the same technique hit Popup Maker's feed ([summary of Wordfence's PSA](https://hol.org/blog/popup-maker-feed-compromise)); Popup Maker has 600,000+ active installs according to [its WordPress.org page](https://wordpress.org/plugins/popup-maker/), and 1.25.0 had been out since September.
- The advice is "update without opening the dashboard, then delete the cached notice, then look for hidden admins in the database" — spread across vendor posts, news summaries and WP-CLI pages. The owner of a small site gets a list of commands and indicators but no way to check them against their own site. Pregonero takes the files those commands produce and gives a verdict.
- Existing scanners either install as a plugin on the site (which means opening wp-admin) or scan from outside, where none of this is visible. This one runs offline on files you already exported.

All sources, with dates and what each one changed in the build: [RESEARCH.md](RESEARCH.md).

## Limitations

- It is not an antivirus. A clean result means none of these traces was found in what you pasted, not that the site is clean. Files on disk (the encrypted must-use plugin, uploads) are out of scope: use [Polizón](../experiment-115/) for those.
- The data is a snapshot as of 2026-12-15. Fixed versions for the seven smaller ExtendThemes plugins come from one secondary source (InfoSec Monkey, 10 December); the original Wordfence posts could not be opened from this run (their firewall answered with a challenge), so Popup Maker's details come from summaries of them. Kubio's own WordPress.org page now lists 3.0.0 while the plugin is still closed.
- The Popup Maker feed host is not in the must-use plugin: the fix there is 1.25.0, which no longer fetches notices. Blocking a vendor host also switches off anything else that needs it (licences, templates, AI features).
- The script detector reads text; it does not run anything. A notice written to avoid these patterns would not be caught. "Script in an option" is a CHECK because many plugins store tracking codes on purpose.
- A self-hiding plugin can also filter `wp plugin list`. The `active_plugins` comparison helps only when the options come from the database directly (`wp db query` or phpMyAdmin), which is why those are the recommended sources.
- `wp db query` relies on the MySQL client's tab-separated output when written to a file; very large option tables may be easier to export from phpMyAdmin.

## Tests

```
npm test     # node --test: 26 tests, no dependencies
```

Fixtures: the demos inside `pregonero.js` and `fixtures/site-health.txt`, all invented (example.com only). The tool file contains the attackers' domain names only as split patterns, and a test checks it.

---

Daily Security Lab · Experiment 128 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
