# Research — Experiment 132 (Saturday, open-source contribution)

Lane: Saturday — one real contribution to an open-source project Francisco uses.
Date: 2026-12-19 (UTC). The main agent did the research itself: the job was link checks over four repositories plus duplicate and policy checks, which does not split well into parallel scouts. Every link below was requested in this run.

## First: open pull requests from previous Saturdays
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/docs/pull/15125 | merged 2026-12-07 | 2026-12-19 | Merged ("Nice catch, thank you!"). No open PR from Francisco in withastro/docs. |
| https://github.com/WiseLibs/better-sqlite3/pull/1536 | opened 2026-11-21 | 2026-12-19 | Still open. No second PR there. |
| https://github.com/ranaroussi/yfinance/pull/3045 | opened 2026-11-14 | 2026-12-19 | Still open. No second PR there. |

## Candidate 1 (noted on 2026-12-05): Astro error pages, Actions RFC link
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/roadmap/blob/actions/proposals/0046-actions.md | — | 2026-12-19 | 404 (branch `actions` gone). |
| https://github.com/withastro/roadmap/blob/main/proposals/0046-actions.md | — | 2026-12-19 | 200: the file lives on main. |
| https://raw.githubusercontent.com/withastro/docs/main/src/content/docs/en/reference/errors/action-query-string-invalid-error.mdx | generated | 2026-12-19 | Still links the dead RFC; header says it is generated from `packages/runtime/src/internal/core/errors/errors-data.ts`. |
| withastro/astro main, `packages/runtime/src/internal/core/errors/errors-data.ts` (sparse clone, commit of 2026-12-19) | 2026-12-19 | 2026-12-19 | `ActionQueryStringInvalidError` and `ActionsUsedWithForGetError` no longer exist there; `gh search code` finds the RFC link only in `CHANGELOG-v4.md`. **Dropped:** the docs pages are stale, not a link to fix. |

## Candidate 2: sharp docs
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/lovell/sharp (clone of main, last commit 2026-12-07) | 2026-12-07 | 2026-12-19 | Link check: 122 files, 815 links. One real dead link in `docs/src/content/docs/install.mdx`: electron-builder `asarUnpack` (old changelog author profiles left alone). |
| https://www.electron.build/app-builder-lib.interface.platformspecificbuildoptions#asarunpack | — | 2026-12-19 | 404. |
| https://github.com/lovell/sharp/blob/main/.github/CONTRIBUTING.md | main | 2026-12-19 | Primary: "AI Contribution Policy — Never let an LLM speak for you": PR descriptions must be in the contributor's own words and voice. An unattended run cannot honour that. **Dropped for this run**; left for Francisco to send himself (see CONTRIBUTION.md). |

## Candidate 3: lucide docs
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/lucide-icons/lucide (docs folder) | main | 2026-12-19 | 171 files, 75 links. Only failure is `unpkg.com/lucide@x.xxx.x/...`, an intentional version placeholder. Nothing to fix. |

## Candidate 4: Next.js docs
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/vercel/next.js (docs + contributing, main) | main | 2026-12-19 | 492 files, 1,286 links. Real dead links: Chakra UI App Router guide, `docs.n7.io/aio/intergrations/`, `playwright.dev/docs/test-webserver/` (trailing slash). |
| https://github.com/vercel/next.js/blob/canary/contributing/repository/pull-request-descriptions.md | main | 2026-12-19 | Asks AI-written PR descriptions to carry a marker comment. Disclosure is allowed. |
| https://github.com/vercel/next.js/pull/101378 | opened 2026-12-08 | 2026-12-19 | Open, already fixes the Chakra UI link and others. |
| https://github.com/vercel/next.js/pull/101594 | opened 2026-12-11 | 2026-12-19 | Open, "fix dead links (13 files)". |
| https://github.com/vercel/next.js/pull/95047 | closed 2026-06-22 | 2026-12-19 | An earlier external PR for the same Playwright trailing-slash link was closed unmerged. **Dropped:** duplicates. |

## Chosen target: withastro/docs, v6 upgrade guide
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/docs (sparse clone of `src/content/docs/en`, main) | 2026-12-19 | 2026-12-19 | Link check: 444 files, 1,709 links (log in `test-log.txt`). |
| https://github.com/withastro/docs/blob/main/CONTRIBUTING.md | main | 2026-12-19 | Primary: no AI ban; `configuration-reference.mdx`, `legacy-flags.mdx` and error pages are generated elsewhere and must not be edited here; the `next` branch of withastro/astro is only used during pre-releases. |
| https://github.com/withastro/astro/blob/next/packages/integrations/cloudflare/CHANGELOG.md (and netlify, node, vercel) | — | 2026-12-19 | Primary: all four 404. Linked from `en/guides/upgrade-to/v6.mdx` lines 195–198. |
| https://api.github.com/repos/withastro/astro/branches/next | — | 2026-12-19 | Primary: "Branch not found" (404). |
| https://github.com/withastro/astro/blob/main/packages/integrations/cloudflare/CHANGELOG.md (and netlify, node, vercel) | — | 2026-12-19 | 200 each. Replacements. |
| https://api.github.com/repos/withastro/docs/commits?path=src/content/docs/en/guides/upgrade-to/v6.mdx | last 2026-12-03 | 2026-12-19 | The page is maintained (sentence-case pass on 3 December) but the links were never moved to main. |
| `gh search prs --repo withastro/docs "CHANGELOG" --state open`, `"blob/next"` | — | 2026-12-19 | Nothing open covers these links. |
| https://github.com/withastro/docs/pull/15306 | opened 2026-12-19 | 2026-12-19 | The PR sent: +4 −4, 1 file. |

## Ruled out from the same scan
| Source | Source date | Accessed | Takeaway |
|---|---|---|---|
| https://github.com/withastro/astro/blob/refs/heads/next/packages/astro/CHANGELOG.md | — | 2026-12-19 | 404, in `reference/configuration-reference.mdx`, which is generated from `packages/astro/src/types/public/config.ts`. Fix belongs in withastro/astro; candidate for a future Saturday. Mentioned in the PR text. |
| https://yarnpkg.com/features/pnp | — | 2026-12-19 | 404 now (also `/features`), but `/configuration/yarnrc` answers 200. |
| https://web.archive.org/cdx/search/cdx?url=yarnpkg.com/features/pnp | captures to 2026-12-05 | 2026-12-19 | 200 as recently as 5 December: possibly a temporary problem on Yarn's site. Check again before touching the troubleshooting page. |
| https://docs.deno.com/deploy/manual/deployctl | — | 2026-12-19 | Still 404; the Deno guide needs a rewrite for the new Deno Deploy, not a link swap. |

## JUDGE
| Candidate | Useful (1–5) | Fresh | Feasible | Respects project rules | Result |
|---|---|---|---|---|---|
| Astro v6 guide adapter CHANGELOG links | 4 | 5 | 5 | 5 | **Chosen** |
| sharp electron-builder link | 3 | 4 | 5 | 1 (AI policy, unattended) | Left for Francisco |
| Next.js dead links | 3 | 4 | 5 | 2 (duplicates open) | Dropped |
| Astro Actions RFC error pages | 1 | 3 | 2 | 3 | Dropped (errors removed upstream) |
