# Contribution notes — 119

- Target repo: https://github.com/withastro/docs (base branch `main`)
- Fork: https://github.com/freyesperales/docs, branch `docs-fix-dead-links`
- PR: https://github.com/withastro/docs/pull/15125
- PR title: Fix dead links to Solid TypeScript docs and astro.build
- Commit author: Francisco Reyes, with `Co-Authored-By: Claude` trailer; AI assistance declared in the PR text
- Problem: Solid's TypeScript page moved (old address 404, linked from 2 English pages); the Gatsby migration example uses `www.astro.build`, which has no DNS record.
- Change: 3 files, 5 lines, English only.
- Reproduction: `test-log.txt` (404 / NXDOMAIN before; 200 after).
- Status: submitted.

## Open pull requests to watch next Saturday
- https://github.com/withastro/docs/pull/15125 — opened today.
- https://github.com/WiseLibs/better-sqlite3/pull/1536 — open since 2026-11-21.
- https://github.com/ranaroussi/yfinance/pull/3045 — open since 2026-11-14.

Do not open a second PR in any of these repositories.

## Possible future work (not sent)
- Astro's Deno guide is built on `deployctl`, whose docs page now returns 404. Worth an issue asking the maintainers how they want to document the current Deno Deploy, rather than a PR.
- Second pass over the rest of the English docs (263 files, 394 links: basics, concepts, recipes, reference, tutorial): one more dead link. Two generated error pages (`reference/errors/action-query-string-invalid-error.mdx`, `actions-used-with-for-get-error.mdx`) link `withastro/roadmap/blob/actions/proposals/0046-actions.md`; the `actions` branch is gone and the file now lives at `blob/main/proposals/0046-actions.md` (200). These pages are generated from `withastro/astro` (CONTRIBUTING: "Pages generated from outside sources"), so the fix belongs in that repository's error data, not in withastro/docs. Candidate for a future Saturday.
- Fleek: `app.fleek.xyz` fails TLS from this network while `fleek.xyz` answers 301; no shutdown notice found on the home page. Check again before touching the Fleek guide.
