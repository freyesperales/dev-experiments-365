# Cuarentena

How long does your project wait before it installs a version that was published a minute ago? Paste your config files and get the answer in days, tool by tool.

En español: pega los archivos de configuración de tu proyecto (.npmrc, pnpm-workspace.yaml, composer.json, dependabot.yml y otros) y mira cuántos días espera cada herramienta antes de instalar una versión recién publicada.
Cada una cuenta en otra unidad (npm en días, pnpm en minutos, Bun en segundos), y la página te da la línea exacta que falta. Nada sale de tu navegador.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-118/ (add `?lang=es` for Spanish)

## Sample run

`node cuarentena.js --demo units` reads three invented files in which someone wrote "7" meaning a week:

```
Cuarentena — Something here lets a brand-new version straight in, or switches a protection off. Start with the lines marked FIX.

Files read: pnpm-workspace.yaml, bunfig.toml, .yarnrc.yml

How long each tool waits before it takes a new version
  pnpm       minimumReleaseAge                 7           7 minutes
  Bun        [install] minimumReleaseAge       7           7 seconds
  Yarn       npmMinimalAgeGate                 3           3 minutes

[FIX] pnpm: "7" means 7 minutes, because pnpm counts in minutes
    Each tool uses a different unit: npm days, pnpm minutes, Bun and Composer seconds, Yarn minutes when you give no unit. A number copied from one to another changes meaning silently.
    What to do: pnpm-workspace.yaml → minimumReleaseAge: 10080
[FIX] pnpm: any package may run code while it installs (dangerouslyAllowAllBuilds: true)
    Install scripts are the route compromised packages have used most. This setting lets all of them through unreviewed.
    What to do: Remove the line and list only what is needed in allowBuilds (pnpm approve-builds).
[FIX] Bun: "7" means 7 seconds, because Bun counts in seconds
    Each tool uses a different unit: npm days, pnpm minutes, Bun and Composer seconds, Yarn minutes when you give no unit. A number copied from one to another changes meaning silently.
    What to do: bunfig.toml → [install] / minimumReleaseAge = 604800
[FIX] Yarn: "3" means 3 minutes, because Yarn counts in minutes
    Each tool uses a different unit: npm days, pnpm minutes, Bun and Composer seconds, Yarn minutes when you give no unit. A number copied from one to another changes meaning silently.
    What to do: .yarnrc.yml → npmMinimalAgeGate: "7d"
[CHECK] pnpm: the exception list minimumReleaseAgeExclude is very wide
    Whatever is on that list skips the protection. A wildcard or a whole scope leaves many packages out (2 entries).
      - @acme/*
      - *-plugin
    What to do: Keep only the packages you publish yourself, by full name.
[CHECK] Yarn: any package may run code while it installs (enableScripts: true)
    Install scripts are the route compromised packages have used most. This setting lets all of them through unreviewed.
    What to do: Leave enableScripts false and allow specific packages with dependenciesMeta.
[NOTE] pnpm: trustPolicy is off (the default)
    With no-downgrade, pnpm fails when a package that used to be published with verified provenance shows up without it, which is what happens when a publisher account is stolen.
    What to do: pnpm-workspace.yaml → trustPolicy: no-downgrade

The same wait, written for each tool (7 days)
  npm        .npmrc                  min-release-age=7   (npm 11.10.0+)
  pnpm       pnpm-workspace.yaml     minimumReleaseAge: 10080
  Yarn       .yarnrc.yml             npmMinimalAgeGate: "7d"
  Bun        bunfig.toml             [install] / minimumReleaseAge = 604800
  uv         uv.toml                 exclude-newer = "7 days"   (pyproject.toml: [tool.uv])
  pip        pip.conf                [install] / uploaded-prior-to = P7D   (pip 26.1+)
  Composer   composer.json           "config": { "policy": { "cooldown": { "period": "7 days" } } }
  Renovate   renovate.json           "minimumReleaseAge": "7 days"
  Dependabot .github/dependabot.yml  cooldown: / default-days: 7
```

Exit code is 1 when something needs fixing, 0 otherwise, 2 when nothing could be read.

## Install / run

No install, no dependencies, Node 18 or newer. It reads text; it never runs a package manager and never opens a connection.

```
node cuarentena.js --dir .                      # reads the config files it knows in that folder
node cuarentena.js .npmrc package.json --lang es
cat pnpm-workspace.yaml | node cuarentena.js    # one file from standard input
node cuarentena.js --dir . --days 3 --json
```

Or open the demo and paste. To paste several files, put a line with the name before each one: `=== .npmrc ===`.

## Who it is for

The person who keeps a small company's website, shop or internal tool running: a Next.js or Astro site, a WordPress or Laravel install with Composer, a Python script on a server. You do not need to know what a "supply chain attack" is. You need to know whether your project takes a new version of a package the moment it appears, because that is the moment a stolen publisher account does its damage.

## What it reads

| File | Waiting period it looks for | Unit | Default when absent |
|---|---|---|---|
| `.npmrc` | `min-release-age` (npm 11.10.0+) | days | none |
| `pnpm-workspace.yaml` | `minimumReleaseAge` | minutes | 1440 (1 day) in pnpm 11+ |
| `.yarnrc.yml` | `npmMinimalAgeGate` | duration (`7d`); a bare number is minutes | `1d` in Yarn 4.19.0 |
| `bunfig.toml` | `[install] minimumReleaseAge` | seconds, or `3d`, `2 weeks` | none |
| `uv.toml`, `pyproject.toml` | `exclude-newer` | `7 days`, `P7D`, or a fixed date | none |
| `pip.conf` | `uploaded-prior-to` (pip 26.1+ for durations) | `P7D` only, or a date | none |
| `composer.json` | `config.policy.cooldown.period` | `7 days`, or a number of seconds | none |
| `renovate.json` | `minimumReleaseAge` | `7 days` | none |
| `.github/dependabot.yml` | `cooldown.default-days` | days | 3 days, version updates only |

It also reports:

- **A number in the wrong unit.** `minimumReleaseAge: 7` in pnpm is seven minutes.
- **A setting that belongs to another tool.** `minimum-release-age` in `.npmrc` is pnpm's old name; npm does not read it, and pnpm 11 reads only authentication, registry, TLS and proxy settings from `.npmrc`.
- **Layers that do not cover each other.** Dependabot waits 7 days but `npm install` on the server waits for nothing; or the bot waits less than the package manager and proposes versions the install refuses.
- **Switches that turn a protection off:** `dangerously-allow-all-scripts`, `dangerouslyAllowAllBuilds`, `allow-git=all`, `blockExoticSubdeps: false`, `trustLockfile: true`, `"allow-plugins": true`, `"policy": false`, `strict-ssl=false`, `trusted-host`, an `http://` registry, `extra-index-url`.
- **Exception lists that are too wide** (`*`, a whole `@scope/*`).
- **A key written in the file** (`_authToken`, `npmAuthToken`, Composer `github-oauth`), shown shortened.
- **npm version from `packageManager`:** npm before 11.10.0 does not know `min-release-age`; npm before 12 runs every dependency's install script.
- **`"*"` and `"latest"` in `package.json`,** and dependencies that come from Git or a URL, which no waiting period covers.

At the bottom, the same wait written for all nine tools, each in its own unit, with a copy button.

## Why it exists

- npm, pnpm, Yarn, Bun, uv, pip and Composer all have a waiting period now, under a different name in almost every tool and in four different units. npm's is `min-release-age` in days ([npm config definitions](https://github.com/npm/cli/blob/latest/workspaces/config/lib/definitions/definitions.js)), pnpm's is `minimumReleaseAge` in minutes ([pnpm settings](https://pnpm.io/settings/dependency-resolution)), Bun's is in seconds ([bunfig](https://bun.com/docs/runtime/bunfig)).
- The defaults moved under people's feet. npm 12 (July 2026) blocks dependency install scripts and Git dependencies by default ([GitHub changelog](https://github.blog/changelog/2026-07-07-npm-install-time-security-and-gat-bypass2fa-deprecation/)); pnpm 11 waits one day by default; Dependabot waits three ([Dependabot options](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference)). A check that ignores the version says "missing" when it is not.
- The questions people ask in the issue trackers are about the collisions, not the settings: an update that resolves a version the install then refuses ([pnpm#11068](https://github.com/pnpm/pnpm/issues/11068)), `ignore-scripts` cancelling the approved list ([npm/cli#9450](https://github.com/npm/cli/issues/9450)), a wait that only covers what the bot itself touches ([Renovate discussion 38115](https://github.com/renovatebot/renovate/discussions/38115)).

[DepsGuard](https://github.com/arnica/depsguard) already audits most of these settings from a terminal and can apply the fixes; if you are comfortable installing a binary, use it. Cuarentena is the version for someone who is not: a web page, plain words, Spanish, Composer included, nothing installed.

## Limitations

- It reads the text you give it. It cannot see your user-level config (`~/.npmrc`, pnpm's global `config.yaml`), environment variables, command-line flags or the version you really run. Any of those can change the result.
- Names, units and defaults were read on 2026-12-04 from the documentation or source of npm 12.2.3, pnpm, Yarn 4.19.0, Bun, uv, pip 26.3, Composer, Renovate and Dependabot. They change between versions. The versions in which pnpm, Bun, uv and Composer first shipped their setting were not confirmed in a primary source, so the tool does not state them. Yarn's `1d` default was read in 4.19.0; for an older Yarn the tool says "check".
- Dependabot's 3-day default is what GitHub documents for GitHub.com; a GitHub Enterprise Server may not have it.
- The YAML, TOML and INI readers cover what these config files use, not the whole formats. A file they cannot read is reported as such.
- A Renovate preset that sets the wait is detected by name, but its value is not in your file and is not converted.
- Poetry, Deno, Cargo, Go and Maven are not read.
- A waiting period lowers the chance of installing a version that is pulled later. It does not make a package safe, and it delays security fixes by the same number of days unless you add the package to the exception list. A clean result here is not a security audit.

## Tests

`npm test` (22 tests, Node's built-in runner, local fixtures only).

MIT licence.

Daily Security Lab · Experiment 118 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
