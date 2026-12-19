# Contribution notes — 132

- Target repo: https://github.com/withastro/docs (base branch `main`)
- Fork: https://github.com/freyesperales/docs, branch `docs-v6-changelog-links`
- PR: https://github.com/withastro/docs/pull/15306
- PR title: Fix adapter CHANGELOG links in the v6 upgrade guide
- Commit author: Francisco Reyes, with `Co-Authored-By: Claude` trailer; AI assistance declared in the PR text
- Problem: the four adapter CHANGELOG links in `en/guides/upgrade-to/v6.mdx` point to the deleted `next` branch of withastro/astro (404).
- Change: 1 file, 4 lines, English only.
- Reproduction: `test-log.txt` (404 before, 200 after, branch check).
- Status: submitted.

## Open pull requests to watch next Saturday
- https://github.com/withastro/docs/pull/15306 — opened today.
- https://github.com/WiseLibs/better-sqlite3/pull/1536 — open since 2026-11-21.
- https://github.com/ranaroussi/yfinance/pull/3045 — open since 2026-11-14.

Do not open a second PR in any of these repositories.

## For Francisco to send himself (not sent by the routine)
- **sharp** (`lovell/sharp`): `docs/src/content/docs/install.mdx` line 258 links electron-builder's `asarUnpack` option at `https://www.electron.build/app-builder-lib.interface.platformspecificbuildoptions#asarunpack`, which returns 404. sharp's CONTRIBUTING has an AI policy: PR text must be written by the contributor in their own words, no LLM summaries. If you want to send it, find the current electron-builder page for `asarUnpack`, change the link, and write the one-line PR description yourself.

## Possible future work (not sent)
- withastro/astro: `packages/astro/src/types/public/config.ts` links the Astro CHANGELOG at `blob/refs/heads/next/...` (404); it feeds `configuration-reference.mdx` in the docs. Fix there, in its own PR.
- withastro/docs: the two error pages that link the Actions RFC on the deleted `actions` branch describe errors that no longer exist in Astro; worth an issue asking whether they should be removed.
- yarnpkg.com/features/pnp returns 404 today but was 200 on 5 December; check again before touching the troubleshooting guide.
