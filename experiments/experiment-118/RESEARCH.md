# Research — experiment 118 (Friday 2026-12-04, lane: secrets in repos and supply chain)

Three scouts ran in parallel (what is rising, real defender pain, what already exists). The lead then
fetched with `curl` and read every source the tool's rules depend on: the config definitions, schemas,
documentation sources and changelogs of each package manager and update bot. Every link below was opened
today, 2026-12-04. "Lead" means fetched and read by the lead; "scout" means opened by a scout and reported
with its content.

## Primary sources

### npm
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/npm/cli/latest/workspaces/config/lib/definitions/definitions.js | no date (branch `latest`, npm 12.2.3) | lead | `min-release-age`: default `null`, hint `<days>`, multiplied by 86400000 ms in the code. `min-release-age-exclude`: default `[]`. `ignore-scripts`: default `false`. `allow-git`: default `none` ("As of npm 12 the default is `none`"), values `all`/`none`/`root`. `allow-scripts` is for global and one-off contexts; team policy goes in `allowScripts` in `package.json`. `strict-allow-scripts` and `dangerously-allow-all-scripts`: default `false`. "`--ignore-scripts` and `--dangerously-allow-all-scripts` both override" the allow list. |
| https://raw.githubusercontent.com/npm/cli/latest/CHANGELOG.md | newest entry 12.2.3, 2026-11-11 | lead | "add min-release-age (#8965)" is in **11.10.0 (2026-02-11)**. `min-release-age-exclude` (#9532) and "default allow-git and allow-remote to none" (#9466) are in 12.0.0-pre.1 (2026-06-19). **12.0.0 (2026-07-08)** breaking change: "Dependency lifecycle scripts are now blocked by default unless allowed by the root package's `allowScripts` policy." |
| https://raw.githubusercontent.com/npm/cli/latest/package.json | no date | lead | Current version on the `latest` branch: 12.2.3. |
| https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/configuring-npm/npmrc.md | no date | lead | "`_auth`, `_authToken`, `username`, `_password`, `certfile`, and `keyfile` must all be scoped to a specific registry"; example marks a bare `_authToken=MYTOKEN` as "bad config". |
| https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/commands/npm-approve-scripts.md | no date | lead | `allowScripts` in `package.json` records approvals; the command writes pinned entries (`pkg@1.2.3`) by default, `pkg: true` by name only when it cannot pin; `false` entries always win. |
| https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/commands/npm-install-scripts.md | no date | lead | Same field; `prune` removes stale entries. |
| https://github.blog/changelog/2026-07-07-npm-install-time-security-and-gat-bypass2fa-deprecation/ | 2026-07-08 | lead | "As of npm v12 … allowScripts defaults to off … `--allow-git` defaults to none … `--allow-remote` defaults to none". npm v12 is tagged `latest`. |
| https://docs.npmjs.com/cli/v12/using-npm/config | no date | scout | Same defaults as the definitions file, rendered. |
| https://docs.npmjs.com/cli/v11/using-npm/config | no date | scout | In npm 11 `allow-git` defaulted to `all`. |
| https://docs.npmjs.com/cli/v11/commands/npm-ci | no date | scout | `npm ci` fails when the lockfile does not match and never writes it. It does not say it skips install scripts: freezing versions is not blocking scripts. |
| https://github.com/npm/cli/issues/9450 | 2026-06-01, open | scout; title confirmed by lead through the GitHub API | "`allowScripts` and its tooling ignored when `ignore-scripts=true` in `.npmrc`". |
| https://github.com/npm/cli/issues/9199 | 2026-04-07, closed | scout; title confirmed by lead | "`min-release-age` not shown by `npm config ls`": people cannot tell whether the setting is active. |
| https://github.com/npm/cli/issues/9277 | 2026-04-24, closed | scout | `npm audit signatures` failed on versions `npm ci` had just installed, because of the age filter. |
| https://github.blog/changelog/2026-11-30-npm-batch-approval-releases-for-staged-packages/ | 2026-11-30 | scout | Batch approval of staged releases with one 2FA prompt (publisher side; not used by the tool). |
| https://github.blog/changelog/2026-10-20-github-package-firewall-in-public-preview/ | 2026-10-20 | scout | GitHub package firewall in preview, npm only, with a configurable cooldown; no defaults given. |

### pnpm (documentation source, branch `main`)
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/pnpm/pnpm.io/main/docs/settings/dependency-resolution.md | no date | lead | `minimumReleaseAge`: "Default: **1440**", "Type: **number (minutes)**", applies to transitive dependencies too. `minimumReleaseAgeStrict`: true only when the age was set explicitly; otherwise pnpm falls back to a newer version. `minimumReleaseAgeExclude`, `minimumReleaseAgeIgnoreMissingTime` (default true), `trustPolicy` (default `off`, or `no-downgrade`), `trustLockfile` (default false: when true the lockfile verification pass is skipped), `blockExoticSubdeps` (default true). |
| https://raw.githubusercontent.com/pnpm/pnpm.io/main/docs/settings/build.md | no date | lead | `strictDepBuilds` default true; `allowBuilds` is a map of package to true/false; `dangerouslyAllowAllBuilds` default false; `ignoreScripts` default false. |
| https://raw.githubusercontent.com/pnpm/pnpm.io/main/docs/settings.md | no date | lead | "Only auth, registry, TLS, proxy, and `local-address` settings are read from `.npmrc` files. All other settings are configured in `pnpm-workspace.yaml` or the global `config.yaml`." |
| https://raw.githubusercontent.com/pnpm/pnpm.io/main/docs/supply-chain-security.md | no date | lead | "In most cases, malicious releases are discovered and removed from the registry within an hour" / removal "within hours"; lists the settings above as the mitigation set. |
| https://github.com/pnpm/pnpm/issues/11068 | 2026-03-23, closed | scout; title confirmed by lead | "`pnpm` resolves versions whose transitive deps violate `minimumReleaseAge`". |

### Yarn
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/yarnpkg/berry/master/packages/docusaurus/static/configuration/yarnrc.json | no date | lead | `npmMinimalAgeGate`: number or string matching `^(\d*\.?\d+)(ms|s|m|h|d|w)?$`, default `"1d"`, examples `1w`, `1d`, `3h`, `30m`. `npmPreapprovedPackages` default `[]`. `enableScripts` default `false`. `enableStrictSsl` default true. `checksumBehavior` default `throw`. `npmAuthToken`, `npmAuthIdent`, `unsafeHttpWhitelist`. |
| https://raw.githubusercontent.com/yarnpkg/berry/master/packages/plugin-npm/sources/index.ts | no date | lead | `npmMinimalAgeGate`: `type: SettingsType.DURATION, unit: DurationUnit.MINUTES, default: 1d`. A bare number is minutes. |
| https://raw.githubusercontent.com/yarnpkg/berry/master/packages/yarnpkg-cli/package.json | no date | lead | The branch that schema comes from is version 4.19.0. |
| https://registry.npmjs.org/-/package/@yarnpkg/cli-dist/dist-tags | no date | lead | `latest` is 4.19.0, so the schema describes the released version. |
| https://raw.githubusercontent.com/yarnpkg/berry/master/packages/yarnpkg-core/sources/Configuration.ts | no date | lead | `enableScripts` default false in the code as well. |
| https://yarnpkg.com/configuration/yarnrc | no date | scout | Rendered page of the same schema. |

### Bun
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/oven-sh/bun/main/docs/runtime/bunfig.mdx | no date | lead | `install.minimumReleaseAge`: "a minimum age (in seconds) … Default `null` (disabled)". `install.minimumReleaseAgeExcludes` default `[]`. |
| https://raw.githubusercontent.com/oven-sh/bun/main/docs/pm/cli/install.mdx | no date | lead | "A number is in seconds. The flag and `minimumReleaseAge` also take a number with a unit: `90m`, `12 hours`, `3d`, `2 weeks`." Lifecycle scripts of dependencies run only for packages in `trustedDependencies` in `package.json`. |
| https://registry.npmjs.org/-/package/bun/dist-tags | no date | lead | `latest` is 1.4.5. |

### Python: uv and pip
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://docs.astral.sh/uv/reference/settings/ | no date | lead | `exclude-newer`: RFC 3339 timestamp, "friendly" duration (`24 hours`, `1 week`, `30 days`) or ISO 8601 duration (`PT24H`, `P7D`); `false` disables; default None. `exclude-newer-package`. `index-strategy` default `first-index`, which "prevents dependency confusion attacks"; `unsafe-first-match`, `unsafe-best-match`. `allow-insecure-host` "bypasses SSL verification". |
| https://raw.githubusercontent.com/pypa/pip/main/src/pip/_internal/cli/cmdoptions.py | no date | lead | `--uploaded-prior-to`: "an ISO 8601 datetime … or duration in integer days with syntax `P<n>D`". `--trusted-host`: "Mark this host or host:port pair as trusted, even though it does not have valid or any HTTPS." |
| https://raw.githubusercontent.com/pypa/pip/main/NEWS.rst | newest entry 26.3, 2026-11-02 | lead | `--uploaded-prior-to` added in 26.0; "accept a duration in days (e.g., `P3D`)" in 26.1 (2026-04-26). |
| https://raw.githubusercontent.com/pypa/pip/main/docs/html/cli/pip_install.rst | no date | lead | "Using the `--extra-index-url` option to search for packages which are not in the main repository … is unsafe. This is a class of security issue known as dependency confusion". |
| https://pip.pypa.io/en/stable/topics/secure-installs/ | no date | scout | One `--hash` switches hash-checking on for everything and requires `==` pins. |
| https://github.com/pypa/pip/issues/12942 | 2024-08-28, open | scout | "Hashes are required" when building from a local sdist: the all-or-nothing mode confuses people. |

### Composer
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/composer/composer/main/doc/06-config.md | no date | lead | `config.policy`: `false` disables everything including `composer audit`. `policy.cooldown.period`: `"<number> <unit>"` with second/minute/hour/day/week, "an integer number of seconds, or `null` to disable. … Defaults to `null`". `cooldown.block` default true. `policy.malware.block` default true. `config.audit` is deprecated in favour of `config.policy`. `allow-plugins` "Defaults to `{}`", "As of Composer 2.2.0". `secure-http` default true. |
| https://repo.packagist.org/p2/composer/composer.json | newest 2.11.3, 2026-11-24 | lead | Current Composer release, for the README's "read on" line. The version that introduced `policy` is not stated in the config page, so the tool does not state it. |
| https://getcomposer.org/allow-plugins | no date | scout | `true` for every plugin is "NOT recommended". |

### Update bots
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/renovatebot/renovate/main/docs/usage/key-concepts/minimum-release-age.md | no date | lead | Security updates wait "the minimumReleaseAge of vulnerabilityAlerts, null by default". "this can lead to a transitive dependency being introduced, which Renovate is not aware of". "Renovate does not read the pnpm config when it looks up updates, and does not use the pnpm v11 default of 1 day" (this is where "default since pnpm 11" comes from). |
| https://raw.githubusercontent.com/renovatebot/renovate/main/docs/usage/configuration-options.md | no date | lead | `minimumReleaseAge` is a time duration; the datasource must provide a release timestamp. |
| https://raw.githubusercontent.com/github/docs/main/content/code-security/reference/supply-chain-security/dependabot-options-reference.md | no date | lead | `cooldown` "is only available for version updates, not security updates". Behind the docs flag `dependabot-cooldown-default-days`: "a default cooldown period of 3 days to version updates, even when `cooldown` is not configured". Keys: `default-days`, `semver-major-days`, `semver-minor-days`, `semver-patch-days`, `include`, `exclude` (up to 150 items, wildcards). |
| https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference | no date | scout | Rendered page of the same file. |
| https://docs.renovatebot.com/key-concepts/minimum-release-age/ | no date | scout | Rendered page; presets are named `security:minimumReleaseAge*`. |
| https://github.com/renovatebot/renovate/discussions/38115 | 2025-09-19 | scout; title confirmed by lead | "minimumReleaseAge is not working with lockFileMaintenance and transitive Dependencies". |

## What already exists
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://raw.githubusercontent.com/arnica/depsguard/main/README.md | repo pushed 2026-08-12 (GitHub API), MIT | lead | The closest tool: a terminal binary that reads npm, pnpm, yarn, bun, uv, pip, poetry, Renovate and Dependabot configs and can apply fixes. Target of 7 days everywhere. No Composer. Its table gives "requires" versions (pnpm 10.16, yarn 4.10, bun 1.3, uv 0.9.17, pip 26.1); those are secondary and were not copied into the tool. |
| https://depsguard.com | no date | scout | Same scope; English. |
| https://github.com/AikidoSec/safe-chain | pushed 2026-12-03 | scout | Free; wraps the install command and checks packages (minimum age 48 h); needs installing; checks packages, not config. |
| https://github.com/lirantal/npq | pushed 2026-11-30 | scout | Checks a package before install; npm (yarn and pnpm through a variable). |
| https://github.com/lirantal/lockfile-lint | pushed 2026-11-25 | scout | Lints lockfile hosts and HTTPS; npm and yarn only. |
| https://github.com/ossf/scorecard | pushed 2026-12-04 | scout | Repository practices; its check list does not mention `.npmrc` or a waiting period. |
| https://github.com/lirantal/npm-security-best-practices | pushed 2026-05-24 | scout | A reading guide; checks nothing. |
| https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html | no date | scout | npm only; does not name the waiting period. |

## Secondary and context
| URL | Source date | By | Takeaway |
|---|---|---|---|
| https://dev.classmethod.jp/en/articles/pnpm-11-minimum-release-age-dependabot-ci-failure/ | 2026-07-11 | scout | Dependabot regenerates the lockfile with a recent transitive version and `--frozen-lockfile` fails with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`. |
| https://github.com/axios/axios/issues/10604 | 2026-03-31, closed | scout | axios 1.14.1 and 0.30.4 were compromised; a commenter advises checking the lockfile rather than `node_modules`. The kind of event a waiting period is for. |
| https://hn.svelte.dev/item/47513932 | "8 months ago" | scout | People ask how to skip the wait for a security patch and are unsure of pnpm's syntax. |

## What could not be confirmed (and is therefore not in the tool)
- The version in which pnpm, Bun, uv and Composer first shipped their waiting period. Only npm (11.10.0), pip (26.0 / 26.1) and "pnpm default since v11" (Renovate's documentation) come from a primary source.
- Whether Yarn releases before 4.19.0 had the `1d` default. The tool reports "check" for an older Yarn in `packageManager`.
- Campaigns of November and December 2026 that appeared in search results (aggregator pages, one 403). None was opened, so none is cited.
- Reddit, Stack Overflow, Shopify and WordPress forums were not reached by the scouts.

## Judge
Score 1–5 on usefulness to a small business × freshness × feasibility in one run × shareability.

| Candidate | Use | Fresh | Feasible | Share | Product | Decision |
|---|---|---|---|---|---|---|
| **Cuarentena**: paste config files, see each tool's wait in days, the unit traps, layers that do not cover each other, switches that turn protections off, and the line to add | 4 | 5 | 4 | 5 | 400 | **Chosen.** All three scouts arrived at it separately. The defaults changed in 2026 (npm 12, pnpm 11, Dependabot), the units differ per tool, and the existing auditor needs a terminal, is in English and has no Composer. |
| "Was I hit?": paste a lockfile and a list of `package@version` from an advisory | 4 | 3 | 4 | 3 | 144 | Close to Lockjaw (experiments 089 and 092); it cannot say whether the code ran. |
| Composer-only config auditor | 3 | 4 | 5 | 2 | 120 | Folded into the chosen tool as one of its readers. |
| Python config reviewer (`pip.conf`, `uv.toml`, hashes in `requirements.txt`) | 3 | 3 | 4 | 2 | 72 | The waiting period and index parts are folded in; hash checking is left for another day. |

Not a repeat of the last ten entries: Derrame (104) triages leaked keys and Equipaje (111) reads file lists; neither reads package-manager settings. Lockjaw (089) reads lockfiles, not config.
