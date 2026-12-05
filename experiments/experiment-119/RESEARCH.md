# Research — Experiment 119 (Saturday, open-source contribution)

Lane: Saturday — one real contribution to an open-source project Francisco uses.
Date: 2026-12-05 (UTC). The main agent did the research itself: the job was a link check over one repository plus duplicate and policy checks, which does not split well into parallel scouts. Every link below was requested in this run.

## First: open pull requests from previous Saturdays
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/docs/pull/15000 | merged 2026-11-30 | 2026-12-05 | Merged after 3 comments. No open PR from Francisco left in withastro/docs, so a new one is allowed. |
| https://github.com/WiseLibs/better-sqlite3/pull/1536 | opened 2026-11-21 | 2026-12-05 | Still open. No second PR there. |
| https://github.com/ranaroussi/yfinance/pull/3045 | opened 2026-11-14 | 2026-12-05 | Still open. No second PR there. |

## Candidate projects (merged external PRs in the last 3 months)
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| `gh pr list -R lucide-icons/lucide --state merged` | merges 2026-12-04 | 2026-12-05 | Active, merges outside contributors. Kept for a future Saturday. |
| `gh pr list -R gitleaks/gitleaks --state merged` | last merge 2026-10-23 (Dependabot) | 2026-12-05 | Only bot merges recently: ruled out. |
| `gh pr list -R motdotla/dotenv --state merged` | merges 2026-11-09 | 2026-12-05 | Active; no candidate found today. |
| `gh pr list -R withastro/docs` (via #15000 and the repo) | — | 2026-12-05 | Active and merged this lab's last PR. Chosen. |

## Chosen target: withastro/docs
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/docs/blob/main/CONTRIBUTING.md | main, cloned 2026-12-05 | 2026-12-05 | Primary: no general AI ban; broken-link fixes welcome as direct PRs. |
| https://github.com/withastro/docs/blob/main/.github/PULL_REQUEST_TEMPLATE.md | main | 2026-12-05 | Primary: "Only make changes to one language". The PR touches English pages only. |
| https://docs.solidjs.com/configuration/typescript | no date | 2026-12-05 | Primary: **404**. Linked from `en/guides/typescript.mdx` and `en/recipes/making-toolbar-apps.mdx`. |
| https://web.archive.org/cdx/search/cdx?url=docs.solidjs.com/configuration/typescript | captures 2026-01-20, 2026-02-19, 2026-08-08 | 2026-12-05 | All captures 200: the page moved after August 2026. |
| https://docs.solidjs.com/sitemap.xml | no date | 2026-12-05 | Primary: the only TypeScript entry is `https://docs.solidjs.com/guides/typescript`. |
| https://docs.solidjs.com/guides/typescript | no date | 2026-12-05 | 301 to the trailing-slash form, then 200; title "TypeScript - SolidJS Documentation", covers `jsxImportSource` in tsconfig. Right replacement. |
| https://www.astro.build | — | 2026-12-05 | Primary: no answer; `nslookup www.astro.build 1.1.1.1` = Non-existent domain. Used 3 times in the Gatsby migration example. |
| https://astro.build | — | 2026-12-05 | 200. Replacement. |
| `gh search prs/issues --repo withastro/docs "solidjs typescript"`, `"www.astro.build"`, `"broken link" --state open` | — | 2026-12-05 | Nothing open covers either link (only an unrelated 2022 PR). |

## Ruled out from the same scan (169 files, 1,227 links)
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://docs.deno.com/deploy/manual/deployctl | — | 2026-12-05 | 404, but the Deno guide is built around `deployctl` and Deno Deploy Classic; fixing it means rewriting the guide for the new product. Too big and needs maintainers' decision. |
| https://app.fleek.xyz | — | 2026-12-05 | TLS error (unrecognized name). Could mean the Fleek guide is obsolete; needs a check of Fleek's status first. Not a one-line fix. |
| https://solution.karte.io/blog/2025/10/build-website-with-astro-using-xcms/ and https://ecosystem.plaid.co.jp/product/karte-craft/xcms | — | 2026-12-05 | 503 from this network; may be temporary or geo-blocking. Not reported. |
| https://demo.lemonsqueezy.com/checkout/ | — | 2026-12-05 | 404, but it sits in an example of a checkout URL pattern, not a link meant to be visited. Left alone. |
| https://github.com/withastro/astro/tree/main/packages/markdown/component | — | 2026-12-05 | 404, in the v1 upgrade guide, a historical page. Left alone. |
| https://console.cloud.google.com/apis/library/run.googleapis.com | — | 2026-12-05 | Script error (header overflow), works in a browser. Not broken. |
| 403/429 answers (npm, some vendor sites) | — | 2026-12-05 | Bot blocking, not broken links. Ignored. |

## Judge
| Candidate | Usefulness | Freshness | Feasible in one run | Shareable | Total |
|---|---|---|---|---|---|
| Astro docs: Solid TypeScript link + www.astro.build (chosen) | 3 | 4 | 5 | 4 | 240 → picked |
| Astro docs: Deno Deploy guide rewrite | 4 | 4 | 1 | 3 | 48 |
| Astro docs: Fleek guide | 2 | 3 | 1 | 2 | 12 |

## Second pass (rest of the English docs, 263 files, 394 links)
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/roadmap/blob/actions/proposals/0046-actions.md | — | 2026-12-05 | 404: the `actions` branch no longer exists (`gh api repos/withastro/roadmap/branches`). Linked from two generated error pages. |
| https://github.com/withastro/roadmap/blob/main/proposals/0046-actions.md | — | 2026-12-05 | 200: same proposal on `main`. Fix belongs upstream in withastro/astro (generated pages); kept for a future Saturday, not sent today (one PR per run). |
| https://fleek.xyz/ | no date | 2026-12-05 | 301, no shutdown notice found; `app.fleek.xyz` TLS failure stays unexplained. |
