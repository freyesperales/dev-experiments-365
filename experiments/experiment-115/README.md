# Polizón

Think your WordPress site was broken into? Paste a file list, your `.htaccess` or `.user.ini`, the theme's `functions.php` or the user list, and see where an intruder could be hiding so they can come back, plus the cleanup order that stops the infection from rebuilding itself.

En español: pega la lista de archivos, el .htaccess, el .user.ini, el functions.php o la lista de usuarios de tu WordPress y Polizón te muestra dónde puede esconderse un intruso para volver, y en qué orden limpiar para que no se reconstruya.
Funciona en tu navegador, sin cuenta y sin subir nada; solo lee, nunca cambia tu sitio.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-115/ (add `?lang=es` for Spanish)

## Sample run

`node polizon.js --demo htaccess` reads an invented `.htaccess` with three planted problems:

```
Polizón 1.0.0  ·  Read: .htaccess (.htaccess)

>> FIX: Signs of an intruder. Clean in the order below, all in one go.

[FIX]      auto_prepend_file runs /home/tienda/public_html/wp-content/.c1b12371.php before every PHP request   (.htaccess)
           This line makes PHP run that file before (or after) anything else, even for requests that never reach WordPress. The SC infection used it to load a hidden file (Sucuri, 30 Sep 2026). Line 12.
             - .htaccess:12  php_value auto_prepend_file /home/tienda/public_html/wp-content/.c1b12371.php
           What to do: If it is not a firewall you installed: first empty the target file (leave "<?php" only), then remove this line, wait 5 minutes, and only then delete the file. PHP caches this setting for up to 300 seconds; deleting the file first breaks every page.
[FIX]      Visitors who come from a search engine are sent to promo.example.net   (.htaccess)
           A rule that fires only when the visitor arrives from Google, Bing and similar: the owner, who types the address, never sees it. Line 16.
             - .htaccess:16  RewriteRule ^(.*)$ https://promo.example.net/r?s=%{HTTP_HOST} [R=302,L]
           What to do: Remove the RewriteCond lines and this RewriteRule. Then look for the code that wrote them (it often rewrites .htaccess again).
[FIX]      Image or text files run as PHP   (.htaccess)
           AddHandler/SetHandler makes Apache run files like .jpg or .txt as PHP, so a "picture" can be a backdoor.
             - .htaccess:17  AddHandler application/x-httpd-php .jpg
           What to do: Remove the line and look for the file it was meant for.
[OK]       Standard "BEGIN WordPress" block   (.htaccess)
           It matches what WordPress writes.

Cleanup order (do it in one pass, or it rebuilds itself)
  1. Copy the whole site and database somewhere offline first (evidence, and a way back). ...
  2. Neutralise auto_prepend_file before deleting its target: empty the target (leave "<?php"), remove the directive ..., wait 5 minutes (PHP caches it for up to 300 s).
  3. Clear the copies that live outside files: suspicious rows in wp_options, malicious cron events and any database trigger. ...
  4. Remove the hidden administrators (and the option that points at them, like _pre_user_id).
  5. Delete all the bad files in one pass ... Reinstall core, plugins and themes from fresh official copies.
  6. Close the door they came in through: update WordPress, every plugin and theme; delete what you do not use.
  7. Then change every password ... and the keys and salts in wp-config.php. ...
  8. If a file comes back, a copy still lives somewhere else. Go back to step 3 instead of deleting the same file again.

Next read-only checks
  $ wp core verify-checksums  — compares WordPress core files with WordPress.org (add --include-root ...)
  ...
```

Exit code 1 means there are signs of an intruder; 0 means nothing suspicious in what it read.

## Run it

```
node polizon.js .htaccess .user.ini wp-content/themes/mytheme/functions.php
find . -type f -printf "%TY-%Tm-%Td %TH:%TM %p\n" | node polizon.js
wp user list --fields=ID,user_login,user_email,user_registered,roles --format=csv | node polizon.js --lang es
```

Node 18 or newer, no dependencies, no install. `--json` for machine output, `--demo all|files|htaccess|functions|users|clean` to see it work. Or open the [browser demo](https://freyesperales.github.io/dev-experiments-365/experiments/experiment-115/) and drop the files on it.

## Who it is for

The owner of a small business website on WordPress, or the person who looks after it, the day something is off: an administrator nobody created, a redirect to spam that customers see and you do not, a warning from the host. You can get every input from a hosting file manager or terminal; you do not need to install anything on the site that may be compromised.

## What it reads and what it flags

| Input | What it looks for |
|---|---|
| **File list** (`find`, `find -printf` with dates, `ls -laR`, Windows `dir /s /b`) | PHP in `wp-content/uploads`; hidden dot-named PHP files; ZIP files with random hex names in wp-content; root PHP files that imitate core (`wp-user.php`) or are unknown; loose PHP directly in wp-content; every drop-in (`db.php`, `advanced-cache.php`, `object-cache.php`…) with who normally owns it; must-use plugins; **the same plugin in both mu-plugins and plugins**; folder names published as indicators of compromise; the newest PHP files when dates are present. |
| **.htaccess / .user.ini / php.ini** | `auto_prepend_file`/`auto_append_file` (Wordfence's `wordfence-waf.php` recognised as legitimate); redirects only for visitors from search engines or phones; image/text files run as PHP; error pages sent to other sites; rewrites to other domains; a changed `# BEGIN WordPress` block. |
| **PHP** (functions.php, a plugin file, anything) | Code run from `$_GET`/`$_POST`/`$_COOKIE`; `eval` of decoded text; `preg_replace /e`; includes of hidden files (the SC "shim"); code that creates or promotes administrators, with fixed credentials or while hiding users; hooks that hide users or plugins; `@wordpress.org` addresses; default role set to administrator; logins as a fixed user ID; security plugins being switched off; cloaked redirects (by browser, referrer or cookie, to an outside or hidden address — an honest login redirect is not flagged); remote download plus eval; scrambled JavaScript; very long lines; the WordPress version in `wp-includes/version.php`. |
| **Users** (`wp user list`, table, csv or json) | Accounts with `@wordpress.org` emails; published indicator names (`adminbackup`); how many administrators; administrators created in the last 60 days. |

When something needs fixing, it prints the **cleanup order** from Sucuri's analysis of the self-healing SC malware: neutralise the prepend before deleting its target, clear the copies in the database, cron and triggers, remove the hidden admin, delete all files in one pass, update, then rotate passwords and salts. It always prints the next read-only checks (`wp core verify-checksums --include-root`, the capabilities meta-key query, database triggers, cron).

## Why it exists

- In September 2026 Sucuri documented **SC**, a WordPress infection that lives in at least eight places at once (a `.user.ini` prepend, a hidden loader, `db.php` and `advanced-cache.php`, the theme's `functions.php`, a fake plugin in both mu-plugins and plugins, a ZIP bundle, the database) and rebuilds itself if you clean in the wrong order ([Sucuri, 2026-09-30](https://blog.sucuri.net/2026/09/sc-wordpress-malware-a-self-healing-mesh-of-loaders-drop-ins-and-a-blockchain-controlled-backdoor.html)).
- Owners keep asking why a deleted administrator comes back ([wordpress.org support](https://wordpress.org/support/topic/unknown-admin-account-is-my-site-hacked/?view=all)); the answer is usually code like the fake `wp-compat` plugin that recreates `adminbackup@wordpress.org` on every page load ([Sucuri, 2025-07-29](https://blog.sucuri.net/2025/07/unauthorized-admin-user-created-via-disguised-wordpress-plugin.html)).
- The free options either run inside the site that may be compromised (Wordfence's free signatures are delayed 30 days), scan only from outside ([SiteCheck: "will not detect anything on the server-side"](https://sitecheck.sucuri.net/)), need an account and their servers, or are archived. See [RESEARCH.md](RESEARCH.md) for all 25 sources.

## Limitations (honest)

- **It is not an antivirus.** It looks for the shapes attackers leave behind. The newest SC files had no `eval` and no readable names; a clean result here does not prove the site is clean.
- It never connects to your site, your database or anything else. It only reads what you give it, so it cannot see the database, cron or shared memory; it tells you which read-only commands to run for those.
- File lists without full paths (plain `ls` without `-R`) lose the folder, so folder rules cannot fire.
- Drop-ins, must-use plugins and root files are listed as questions, because hosts and cache plugins add honest ones.
- The rules come from published cases (Sucuri, WordPress docs). It does not include signatures from any commercial scanner.
- Files over 4 MB are cut.

## Tests

`npm test` — 18 tests with invented fixtures (example.com, inert fragments): every rule, the false-positive guards (Wordfence prepend, cache drop-ins, login redirects, http→https rules, honest setup plugins), all file-list formats, users in table/csv/json, the CLI exit codes, and English/Spanish parity of every message. The browser demo was checked headless (Playwright): examples, file loading, language switch, no horizontal scroll at 375 px, no console errors and **no network requests**.

---

Daily Security Lab · Experiment 115 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
