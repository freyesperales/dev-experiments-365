# Piloto

Your WordPress says "auto-updates enabled". Is anything really being updated? See what updates by itself, what stops it and how to fix it.

En español: pega la información de Salud del sitio y unas líneas de wp-config.php, y Piloto te dice qué se actualiza solo de verdad, qué lo bloquea y cómo arreglarlo, con un mensaje listo para quien cuida tu web.
Funciona en tu navegador, sin cuenta y sin subir nada. No hace falta pegar contraseñas y, si pegas alguna, no se muestra.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-141/ (add `?lang=es` for Spanish)

## Sample run

`node piloto.js fixtures/wp-config.php fixtures/site-health.txt --git no --ftp no` on invented data. Whoever wrote that file meant to leave the updates on:

```
Piloto 1.0.0

>> The autopilot is off: nothing updates by itself
   Not WordPress, not the plugins, not the themes. Any label that says "auto-updates enabled" has no effect until this is fixed.

What stops it
  [!] The updater is switched off (wp-config.php, line 4)
      AUTOMATIC_UPDATER_DISABLED (or its filter) turns off everything: WordPress, plugins, themes and translations, and the notification emails too.
      -> If your hosting company updates the site for you, ask them to confirm it in writing, plugins included. If not, delete the line, or disable the plugin that does it.

What updates by itself
  WordPress security releases: DOES NOT RUN
      You have 7.1.2; 7.1.5 is out.
  New WordPress versions: DOES NOT RUN
      Decided by WP_AUTO_UPDATE_CORE = 'minor' (line 5).
      You have 7.1.2; 7.2 is out.
  Plugins: DOES NOT RUN
  Active theme: DOES NOT RUN

Also
  - AUTOMATIC_UPDATER_DISABLED is 'false', with quotes. For PHP that is text, and text counts as yes: it switches the block ON. Write it without quotes.
  - DISALLOW_FILE_EDIT only closes the code editor. It does not affect updates.

After fixing it: Tools > Site Health should have no warning about background updates. Automatic updates are not a backup: keep one that you have tried to restore.

Message for whoever looks after the site
  | Hi. I checked the automatic updates of our WordPress and they are not running. What I found:
  | - The updater is switched off (wp-config.php, line 4). AUTOMATIC_UPDATER_DISABLED (or its filter) turns off everything: WordPress, plugins, themes and translations, and the notification emails too.
  | 
  | Can you tell me: 1) whether this was done on purpose, 2) who installs the updates today and how often, and 3) when it will be fixed? Please make a backup before changing anything.
```

Exit code 1. Other demos: `--demo git` (a leftover repository), `--demo healthy` (exit 0).

## Install and run

No install. Node 18 or newer, two files:

```
node piloto.js wp-config.php site-health.txt      # any mix of files, "-" for standard input
node piloto.js site-health.txt --git no --ftp no --server-cron yes --lang es
wp cron event list | node piloto.js -             # is the update clock running?
```

- **Site Health info:** Tools > Site Health > Info > "Copy site info to clipboard".
- **wp-config.php:** only the `define` lines about updates and cron are needed.
- **Messages** from Site Health or Dashboard > Updates, in English or Spanish.

Exit codes: 0 nothing found that stops it, 1 something is stopped, off or not confirmed, 2 usage or input error. `--json` for everything as JSON.

## Who it is for

The owner of a small business with a WordPress site that "updates by itself", and the person who looks after it.

## What it does

- **Four answers:** WordPress security releases, new WordPress versions, plugins and the active theme. Each one: should run, does not run, off, or not confirmed.
- **Names what stops it:** forbidden file changes, the updater switched off, FTP credentials, a code repository in the folder, a missing or stopped scheduled task, an earlier update that failed halfway, or a server below the minimum PHP.
- **Reads PHP as PHP does.** `'false'` in quotes counts as yes. The first definition wins. Commented lines do not count. A line inside a condition gives a doubt, not a verdict.
- **Reads what Site Health does not say.** When the whole updater is off, WordPress hides the auto-update text of every plugin. Its absence is the clue.
- **Writes the message** for your developer or hosting company.

## Why it exists

- Until 7.2, the plugin screen promised "Automatic update scheduled in 6 hours" on sites where [it could never happen](https://github.com/WordPress/wordpress-develop/pull/14506). On 29 December 2026, [48% of sites](https://api.wordpress.org/stats/wordpress/1.0/) were still on earlier versions.
- WordPress 7.2 also [counts a `.git` file as a repository](https://github.com/WordPress/wordpress-develop/commit/1468e132c), so some sites stop updating when they move to it.
- Owners ask [why plugins set to automatic do not update](https://wordpress.org/support/topic/auto-update-plugins-not-working/). Site Health does test part of this; it does not join it with your configuration or tell you what to ask for. Details in [RESEARCH.md](RESEARCH.md).

## Limitations

- It only knows what you paste. A plugin, your hosting company or a remote management service may update the site another way, or block it without leaving a trace here. That is why it says "should run", never "runs".
- Site Health info alone cannot confirm the security releases: it does not show `WP_AUTO_UPDATE_CORE`. The tool asks for that line.
- Premium plugins often have their own update system and licence. They are not checked.
- Rules read from WordPress 7.2. On much older versions some details differ.
- The version list is from 2026-12-29. `node update-versions.js` refreshes it, and after 45 days the tool warns you.
- It reads dashboards in English and Spanish. In other languages it says so instead of guessing.

## Tests

`npm test`: 28 tests. One compares the answers with those of a real WordPress 7.2 run locally, in four configurations. The rest cover PHP values, conditions and filters, messages in both languages, three `wp cron` formats, passwords never shown, hostile input and exit codes.

---

Daily Security Lab · Experiment 141 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
