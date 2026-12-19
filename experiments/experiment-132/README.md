# Saturday OSS — Astro docs: v6 upgrade guide adapter CHANGELOG links fixed

The Astro v6 upgrade guide sends readers to the CHANGELOG of their adapter, and all four links (Cloudflare, Netlify, Node, Vercel) returned 404. This contribution points them to the branch that exists.

En español: la guía para actualizar a Astro 6 manda a revisar el registro de cambios de cada adaptador, pero los cuatro enlaces apuntaban a una rama del repositorio que ya no existe (error 404). Esta contribución los corrige.

**Pull request:** https://github.com/withastro/docs/pull/15306 (against `main`, opened 2026-12-19)

## The problem
`src/content/docs/en/guides/upgrade-to/v6.mdx`, section "Adapters" (lines 195–198), links:

```
https://github.com/withastro/astro/blob/next/packages/integrations/cloudflare/CHANGELOG.md
https://github.com/withastro/astro/blob/next/packages/integrations/netlify/CHANGELOG.md
https://github.com/withastro/astro/blob/next/packages/integrations/node/CHANGELOG.md
https://github.com/withastro/astro/blob/next/packages/integrations/vercel/CHANGELOG.md
```

The `next` branch of `withastro/astro` was the v6 pre-release branch. It no longer exists (`gh api repos/withastro/astro/branches/next` → "Branch not found"), so every link is a 404. The same four files are on `main`. This is the page people read right when they are upgrading, and the guide itself says the Cloudflare adapter changed a lot, so the dead link lands at the worst moment.

## The fix
```diff
-- [`@astrojs/cloudflare` CHANGELOG](https://github.com/withastro/astro/blob/next/packages/integrations/cloudflare/CHANGELOG.md)
+- [`@astrojs/cloudflare` CHANGELOG](https://github.com/withastro/astro/blob/main/packages/integrations/cloudflare/CHANGELOG.md)
```
(same for netlify, node and vercel). 1 file, 4 lines, English page only (the PR template asks for one language per PR). Diff: [`change.patch`](change.patch). Commit author Francisco Reyes, with the `Co-Authored-By: Claude` trailer; AI assistance declared in the PR text ([`pr-body.md`](pr-body.md)).

## Verification
```
## Before
404 https://github.com/withastro/astro/blob/next/packages/integrations/cloudflare/CHANGELOG.md
404 https://github.com/withastro/astro/blob/next/packages/integrations/netlify/CHANGELOG.md
404 https://github.com/withastro/astro/blob/next/packages/integrations/node/CHANGELOG.md
404 https://github.com/withastro/astro/blob/next/packages/integrations/vercel/CHANGELOG.md
## After
200 https://github.com/withastro/astro/blob/main/packages/integrations/cloudflare/CHANGELOG.md
200 https://github.com/withastro/astro/blob/main/packages/integrations/netlify/CHANGELOG.md
200 https://github.com/withastro/astro/blob/main/packages/integrations/node/CHANGELOG.md
200 https://github.com/withastro/astro/blob/main/packages/integrations/vercel/CHANGELOG.md
```
The PR on GitHub shows `+4 −4`, 1 file. The finding came from a link check over all 444 English pages (1,709 external links). Full log, including the failures that were **not** sent and why, in [`test-log.txt`](test-log.txt).

## Why this one
Astro is part of Francisco's web stack. The lab's two previous Astro docs PRs were merged ([#15000](https://github.com/withastro/docs/pull/15000) on 30 November, [#15125](https://github.com/withastro/docs/pull/15125) on 7 December, with a "Nice catch, thank you!" from a maintainer), so there is no open PR from Francisco in that repository. Before choosing it, three other targets were checked and dropped (see [`RESEARCH.md`](RESEARCH.md)): sharp (its AI policy asks that PR text be written by the person, in their own voice, which an unattended run cannot honour), Next.js (the same dead links are already covered by three open PRs from other people) and the Astro error pages noted two weeks ago (those errors were removed from Astro, so it is not a link fix any more).

## Limitations
A four-line documentation change. The maintainers may prefer another fix or decline it; this folder records what was sent, not the outcome. Links were checked from one network on one day with Node fetch and curl. Two more `next`-branch or dead links live in generated pages (`configuration-reference.mdx`, two error pages) and belong in `withastro/astro`; they were not touched.

---
Daily Security Lab · Experiment 132 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
