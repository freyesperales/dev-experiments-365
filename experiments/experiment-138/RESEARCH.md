# Research — Experiment 138 (Saturday, open-source contribution)

Lane: Saturday — one real contribution to an open-source project Francisco uses.
Date: 2026-12-26 (UTC). The main agent did the research itself (link, anchor, policy and duplicate checks over about 30 repositories). Every link below was requested in this run.

## Chosen target: motdotla/dotenv
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/motdotla/dotenv (README, `master` at 4c54504) | 2026-11-08 | 2026-12-26 | Docker FAQ links to `docs/features/prebuild` and runs `dotenvx prebuild`. dotenv is in 9 of the 80 `package.json` files sampled from Francisco's projects. |
| https://dotenvx.com/docs/features/prebuild | no date | 2026-12-26 | Primary: 404. |
| https://web.archive.org/cdx/search/cdx?url=dotenvx.com/docs/features/prebuild | captures 2024-12 to 2025-05 | 2026-12-26 | 200 until 2025-03-29, 404 since 2025-05-05: not a temporary failure. |
| https://dotenvx.com/docs/cli/prebuild/ | no date | 2026-12-26 | Primary: marks the command as deprecated and recommends `dotenvx protect --docker`; says the check itself is unchanged. |
| https://dotenvx.com/docs/cli/protect/ | no date | 2026-12-26 | Primary: 200. Documents `--docker` and that plain `protect` installs a filter for the whole machine. |
| https://github.com/dotenvx/dotenvx/blob/main/CHANGELOG.md | 2.29.0, 2026-09-21 | 2026-12-26 | Primary: deprecates `gitignore`, `precommit` and `prebuild`. |
| https://www.npmjs.com/package/@dotenvx/dotenvx (via `npm view`) | modified 2026-12-24 | 2026-12-26 | Primary: `latest` is 2.38.2, `next` is 3.0.0-rc11. 2.38.2 already has `protect --docker` (run locally). |
| https://dotenvx.sh/ | no date | 2026-12-26 | Primary: the installer used in the README's Dockerfile installs 2.38.2. |
| https://github.com/motdotla/dotenv/blob/master/CONTRIBUTING.md | no date | 2026-12-26 | Primary: no AI policy, no DCO. |
| https://github.com/motdotla/dotenv/pulls | 2026-12-26 | 2026-12-26 | External PRs merged in October and November 2026. Four open README PRs (1083, 1084, 1092, 1094), none on this answer; searching "prebuild" finds no duplicate. |

## Dropped or not sent
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/docs/pull/15306 | merged 2026-12-21 | 2026-12-26 | Last Saturday's PR, merged. |
| https://github.com/withastro/astro/blob/main/packages/astro/src/types/public/config.ts | commit 2026-12-24 | 2026-12-26 | Still links the CHANGELOG on the deleted `next` branch (404). |
| https://github.com/withastro/astro/pull/19116 | updated 2026-12-22 | 2026-12-26 | Open, by a maintainer, moves that same line. A second PR would cause a conflict. **Dropped for now.** |
| https://contribute.docs.astro.build/docs-for-code-changes/changesets/ | no date | 2026-12-26 | Changeset rules, read for the candidate above. |
| https://github.com/nodejs/undici/blob/main/README.md | commit 2026-12-24 | 2026-12-26 | Ten links to anchors that do not exist in `Dispatcher.md` (README and docs home). |
| https://github.com/nodejs/node/blob/main/doc/contributing/ai-guidelines.md | no date | 2026-12-26 | Primary: no pull requests opened by automated tooling without prior approval; personal verification required. **Patch prepared, not sent.** |
| https://github.com/nodejs/undici/blob/main/CONTRIBUTING.md | no date | 2026-12-26 | Primary: DCO; nothing on AI, so the project-wide policy was applied. |
| https://github.com/drizzle-team/drizzle-orm-docs (`src/content/docs/*/cache.mdx`) | commit 2026-12-20 | 2026-12-26 | Six pages link `upstash/cache.ts` on the `beta` branch (404). |
| https://github.com/drizzle-team/drizzle-orm/commits/beta | 2026-11-17 | 2026-12-26 | Primary: "Removed cache support" on `beta`. The pages may be obsolete, so pointing the link to `main` would hide that. **Dropped.** |
| https://github.com/drizzle-team/drizzle-orm-docs/pull/734 | opened 2026-10-24 | 2026-12-26 | Open, already covers the dead `@effect/sql-pg` link. |
| https://github.com/vitejs/vite/blob/main/CONTRIBUTING.md | no date | 2026-12-26 | Primary: PR text must be in the contributor's own words. **Dropped** for an unattended run. |
| https://github.com/vitest-dev/vitest/blob/main/AI_POLICY.md | policy 1.0.0, 2026-09-23 | 2026-12-26 | Primary: same rule. **Dropped.** |
| https://github.com/jsdom/jsdom/blob/main/Contributing.md | no date | 2026-12-26 | Primary: AI-assisted PRs only when a real project of the person needs them. **Dropped.** |
| https://github.com/markedjs/marked/blob/master/docs/USING_PRO.md | commit 2026-12-26 | 2026-12-26 | The 11 examples with a documented output produce it exactly when run. Nothing to fix. |

## JUDGE
| Candidate | Useful (1–5) | Fresh | Feasible | Respects project rules | Result |
|---|---|---|---|---|---|
| dotenv Docker FAQ | 4 | 5 | 5 | 5 | **Chosen** |
| undici anchors | 4 | 4 | 5 | 1 (unattended run) | Prepared for Francisco |
| Astro CHANGELOG link in config.ts | 3 | 3 | 5 | 2 (maintainer PR open) | Wait |
| Drizzle cache link | 2 | 4 | 2 | 4 | Dropped |
| Vite, Vitest dead links | 2 | 3 | 5 | 1 | Dropped |
