# Contribution notes — 138

- Target repo: https://github.com/motdotla/dotenv (base branch `master`)
- Fork: https://github.com/freyesperales/dotenv, branch `docs-docker-protect`
- PR: https://github.com/motdotla/dotenv/pull/1107
- PR title: docs: use dotenvx protect --docker in the Docker FAQ
- Commit author: Francisco Reyes, with `Co-Authored-By: Claude` trailer; AI assistance declared in the PR text
- Status: submitted.

## Open pull requests to watch next Saturday
- https://github.com/motdotla/dotenv/pull/1107 — opened today.
- https://github.com/WiseLibs/better-sqlite3/pull/1536 — open since 2026-11-21.
- https://github.com/ranaroussi/yfinance/pull/3045 — open since 2026-11-14.

Do not open a second PR in any of these repositories. https://github.com/withastro/docs/pull/15306 was merged on 2026-12-21.

## Ready for Francisco to send himself: undici (status `ready-to-submit`)
Why it was not sent: the Node.js AI use policy says pull requests must not be opened by automated tooling unless approved in advance, asks contributors to verify the change personally, and does not want text written entirely by AI. undici is a Node.js project.

- Problem: in `README.md` and `docs/docs/index.md`, the links for RequestOptions, StreamOptions, PipelineOptions, ConnectOptions and UpgradeOptions go to `Dispatcher.md#parameter-…options`. Those headings do not exist, so the links open the top of the page.
- Fix: point each one to the section of its method, for example `#dispatcherrequestoptions-callback`. The same files already use those anchors a few lines below.
- To check it: open the README on GitHub, click `RequestOptions` under `undici.request` and see that it does not reach the options.
- To send it: `git apply undici-anchors.patch` on a clone of `nodejs/undici`, read the diff, write the PR description in your own words, say that an AI tool found it and what you checked, and accept the Developer's Certificate of Origin.

## Possible future work (not sent)
- withastro/astro: the CHANGELOG link in `packages/astro/src/types/public/config.ts` is still a 404. PR withastro/astro#19116, by a maintainer, moves that line and is open; wait until it is merged.
- motdotla/dotenv: the ES6 link in the README points to `#how-do-i-use-dotenv-with-import`, which is a `<summary>` and has no anchor. Only after PR 1107 is closed.
