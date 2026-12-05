# Saturday OSS — Astro docs: two dead links fixed

Two links in the Astro docs led nowhere: Solid's TypeScript page moved, and an example used a `www.astro.build` address that does not exist. This contribution points both to the right place.

En español: la documentación de Astro enlazaba a una página de TypeScript de Solid que cambió de dirección (error 404) y un ejemplo usaba `www.astro.build`, un nombre que no existe en el DNS. Esta contribución corrige los dos enlaces.

**Pull request:** https://github.com/withastro/docs/pull/15125 (against `main`, opened 2026-12-05)

## The problem
- `src/content/docs/en/guides/typescript.mdx` and `src/content/docs/en/recipes/making-toolbar-apps.mdx` link Solid's TypeScript docs at `https://docs.solidjs.com/configuration/typescript`. That address returns **404**. The Wayback Machine captured it with 200 as late as 8 August 2026; Solid's sitemap now lists the page at `https://docs.solidjs.com/guides/typescript` (title "TypeScript - SolidJS Documentation").
- `src/content/docs/en/guides/migrate-to-astro/from-gatsby.mdx` shows a converted layout with `<a href="https://www.astro.build">Astro</a>` three times. `www.astro.build` has no DNS record (NXDOMAIN from 1.1.1.1), so anyone who copies the example gets a dead link. `https://astro.build` answers 200.

## The fix
```diff
-[Solid](https://docs.solidjs.com/configuration/typescript)
+[Solid](https://docs.solidjs.com/guides/typescript)
...
-        <a href="https://www.astro.build">Astro</a>
+        <a href="https://astro.build">Astro</a>
```
3 files, 5 lines changed, English pages only (the PR template asks for one language per PR). Diff: [`change.patch`](change.patch).

## Verification
```
## Before
404 https://docs.solidjs.com/configuration/typescript
000 https://www.astro.build      (DNS: Non-existent domain)
## After
301 https://docs.solidjs.com/guides/typescript  -> /guides/typescript/ 200
200 https://astro.build
## Wayback CDX, old Solid URL
20260120203209 200 · 20260219003342 200 · 20260808135756 200
```
The finding came from a link check over all 169 pages in `src/content/docs/en/guides` (1,227 external links). Full log, including the failures that were **not** sent, in [`test-log.txt`](test-log.txt).

## Why this one
Astro is part of Francisco's web stack. Its contributing guide asks for direct PRs for broken links, has no general AI ban, and last Saturday's dead-link PR from this lab ([withastro/docs#15000](https://github.com/withastro/docs/pull/15000)) was merged on 30 November with AI assistance declared, so there is no other open PR from Francisco in that repository. Other failures from the scan were left out on purpose (sites answering 503, a Deno Deploy page that needs a decision about the new product, Fleek's TLS error); see [`RESEARCH.md`](RESEARCH.md). PR text: [`pr-body.md`](pr-body.md).

## Limitations
A five-line documentation change. The maintainers may prefer another fix or decline it; this folder records what was sent, not the outcome. Links were checked from one network on one day, with Node fetch and curl, not a full browser.

---
Daily Security Lab · Experiment 119 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
