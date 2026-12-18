# Research — experiment 131 (Friday: secrets in repos and supply chain)

Run date: 2026-12-18 (UTC). Three scouts searched in parallel (what is rising, defender pain, what exists); the six primary sources marked ★ were then opened again by the main agent to check every fact the tool relies on. Every link below was opened in this run, on 2026-12-18.

## Sources

| # | Source | Date of source | Accessed | Takeaway |
|---|---|---|---|---|
| 1 ★ | [StepSecurity — bex-co/bex compromise](https://www.stepsecurity.io/blog/bex-co-bex-compromise) | 2026-12-15 | 2026-12-18 | Hooks printed gzip+base64 JSON (env vars, kubeconfig) to public build logs in ≤4,000-character chunks after `EXFILB64::`; App workflows printed each secret as `.HEX` (`xxd -p`), `.REV` (`rev`) and `.DOT` (`sed`); markers `I174_`/`I180_` `_BEGIN`/`_END`, earlier `JSON_HEX=`, `JSON_GZB64=`; the project's own redactor was patched to let `EXFILB64::` lines through. Advice: delete logs ("limits further exposure but does not undo it"), rotate in dependency order. |
| 2 ★ | [StepSecurity — HashiCorp CI bot compromise timeline](https://www.stepsecurity.io/blog/hashicorp-ci-bot-compromise-timeline) | 2026-12-07 (updated to 12-09; events of 12-05) | 2026-12-18 | 12 repositories, technique changed in waves: `toJSON(secrets)` to a bare IP, webhook.site, lhr.life tunnel, base64 after `PROBE6404B:` / `TOKEN_B64:`, secrets as a 1-day artifact `out/sec.json`, and `xxd -p` hex "a form GitHub's log masking doesn't catch". Quote: GitHub masks secret values "including their base64 form, but not hex copies". |
| 3 ★ | [GitHub changelog — secret scanning alerts for Actions workflow logs](https://blog.github.com/changelog/2026-12-08-secret-scanning-alerts-for-github-actions-workflow-logs/) | 2026-12-08 | 2026-12-18 | Generally available, but only for Enterprise Cloud with Secret Protection or Advanced Security; "Free secret scanning for public repositories doesn't include workflow log scanning"; only new runs, no generic or custom patterns; "Alerts don't remove credentials from logs". |
| 4 ★ | [GitHub Docs — Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) | no date | 2026-12-18 | Redaction relies on exact matches; structured data (JSON/YAML blobs) defeats it; derived or encoded values must be registered with `::add-mask::`; "If an unredacted secret is sent to a workflow run log, you should delete the log and rotate the secret." Hex is not mentioned. |
| 5 ★ | [GitHub Docs — Using workflow run logs](https://docs.github.com/en/actions/how-tos/monitor-workflows/use-workflow-run-logs) | no date | 2026-12-18 | Delete logs: run page → ⋯ → "Delete all logs"; needs write access; scripted with `DELETE /repos/{repo}/actions/runs/{run}/logs` through `gh api`. |
| 6 ★ | [StepSecurity — WFX Phantom](https://www.stepsecurity.io/blog/wfx-phantom-the-github-actions-secret-stealer) | 2026-11-12 (updated 2026-11-30) | 2026-12-18 | ~4,800 accounts; `toJSON(secrets)`/`toJSON(vars)`; reads `Runner.Worker` memory; gzip archive; deletes the run within a minute (look for run-number gaps); names `build-audit-<6>.yml`, "Dependency Audit <4>", `.ci-<6>.sh`, commit "ci: refresh build cache"; log notes `memscan_files`, `archive_bytes`, `deliver_retry`; variables `WF_EXFIL_*`, `WF_TG_BOTS`; Telegram `sendDocument`. Figures vary by analysis (the post says so). |
| 7 | [GitHub changelog — pull_request_target blocked by default in affected public repos](https://blog.github.com/changelog/2026-12-02-github-actions-will-block-pull-request-target-by-default-in-affected-public-repo/) | 2026-12-02 | 2026-12-18 | Public repos on Free, Team and Enterprise Cloud are blocked unless a policy allows it; private repos are not affected. (Scout.) |
| 8 | [GitHub changelog — pull_request_target blocked by default from December 2](https://blog.github.com/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/) | 2026-11-02 | 2026-12-18 | Advance notice; "Private and internal repositories aren't affected." (Scout.) |
| 9 | [Wiz — the pwn request reckoning](https://www.wiz.io/blog/github-actions-security-pwn-request-reckoning) | 2026-10-26 | 2026-12-18 | Pinning `actions/checkout` to a SHA from before the patch leaves a workflow unprotected; `issue_comment` and `${{ }}` injection remain. (Scout.) |
| 10 | [GitHub community discussion #190708](https://github.com/orgs/community/discussions/190708) | 2026-03-26 | 2026-12-18 | Real defender pain: a secret masked in the log appears in clear in the job name because matrix values reach metadata before masking. (Scout.) |
| 11 | [GitHub community discussion #141755](https://github.com/orgs/community/discussions/141755) | 2024-10-17 | 2026-12-18 | A value stored in `vars` (not `secrets`) printed in clear in the log; no accepted answer. (Scout.) |
| 12 | [spotipy advisory GHSA-h25v-8c87-rvm8 (CVE-2025-47928)](https://github.com/spotipy-dev/spotipy/security/advisories/GHSA-h25v-8c87-rvm8) | 2025-05-15 | 2026-12-18 | `pull_request_target` + checkout of the fork head exposed `GITHUB_TOKEN` and client secrets. (Scout.) |
| 13 | [zizmor — audits](https://docs.zizmor.sh/audits/) | no date | 2026-12-18 | Strongest workflow linter; CLI only; reads workflow files, not run logs. (Scout.) |
| 14 | [actionlint](https://github.com/rhysd/actionlint) | no date | 2026-12-18 | Has an offline WASM playground, but for workflow syntax; security checks limited to script injection and hard-coded credentials. (Scout.) |
| 15 | [CodeQL query help — actions](https://codeql.github.com/codeql-query-help/actions/) | no date | 2026-12-18 | Queries for workflow files inside GitHub code scanning; nothing for run logs. (Scout.) |
| 16 | [GitHub — Actions 2026 security roadmap](https://blog.github.com/news-insights/product-news/whats-coming-to-our-github-actions-2026-security-roadmap/) | 2026-03-26 (updated 03-30) | 2026-12-18 | Planned: dependency lockfile, scoped secrets, egress firewall; dates were estimates. (Scout.) |
| 17 | [Next.js — environment variables](https://nextjs.org/docs/app/guides/environment-variables) | lastUpdated 2026-12-15 | 2026-12-18 | `NEXT_PUBLIC_` variables are inlined into browser JavaScript (losing candidate B). (Scout.) |
| 18 | [Vite — env and mode](https://vite.dev/guide/env-and-mode) | no date | 2026-12-18 | "`VITE_*` variables should not contain sensitive information" (losing candidate B). (Scout.) |

Primary sources (advisory, vendor docs, changelog, issue tracker): 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18. Security-vendor incident reports: 1, 2, 6, 9.

Not verified (left out of the tool): a search snippet saying npm pulled three leftover "Mini Shai-Hulud" versions on 2026-12-01 (primary source not opened); harden-runner and Semgrep rules for Actions (not opened).

## Prior coverage in this lab

Gatehouse (087, 088, 095) already audits workflow YAML; Derrame (104, 120) reads `.env`/config files; Rastro (125) reads git history; Equipaje (111) reads file lists. None reads a **run log**, which is where this month's attacks put the secrets.

## Judge

Score = usefulness to a small business × freshness × feasibility in one run × shareability (1–5 each).

| Candidate | Use | Fresh | Feasible | Share | Total | Notes |
|---|---|---|---|---|---|---|
| **A. Run-log reader that decodes disguised secrets (Delator)** | 4 | 5 | 4 | 4 | **320** | Three campaigns in four weeks printed secrets to logs in hex/base64/gzip/reversed/dotted; GitHub's log scanning (12-08) excludes free public repos and has no generic patterns; masking misses hex. Pure text input, works offline. |
| B. Secrets in frontend bundles (`NEXT_PUBLIC_`/`VITE_`, source maps) | 4 | 2 | 4 | 4 | 128 | Real pain, but nothing new this month; only blogs, no forum threads found. |
| C. `pull_request_target` reviewer after the 12-02 block | 3 | 5 | 4 | 3 | 180 | Overlaps Gatehouse (087) and zizmor; the block already protects public repos. Better as a Gatehouse maintenance on a Sunday. |
| D. Workflow YAML stealer-pattern reviewer | 3 | 5 | 4 | 3 | 180 | Overlaps Gatehouse; the pattern list from A (toJSON(secrets), collectors, encodings) is folded into Delator's trace rules, which also match the commands echoed in the log. |

**Pick: A — Delator.**

## Design decisions taken from the sources

- Decode: hex (joined across `xxd -p` 60-char lines), base64 and base64url, gzip inside base64 (bex), reversed text and reversed base64 (`rev`), a dot after every character (`.DOT`), URL encoding; up to three layers.
- Marker payloads are joined in order (bex chunks), `NAME.HEX=`-style copies are decoded even when the value has no known format (the name says it is a secret).
- Trace rules quote only markers, names and techniques printed in sources 1, 2 and 6, plus `toJSON(secrets)` and request-capture services.
- Plan order follows sources 1, 3 and 4: rotate first (deleting does not undo exposure), then delete logs (source 5), then artifacts and other runs, then the entry point and run-number gaps (source 6), then prevention (`::add-mask::`, environments on protected branches, no JSON blobs as secrets).
- Keys are always shown cut (first 6 + last 2 characters); a test checks no full value reaches the report.
- Checked for false alarms on real public logs: this repository's own Pages deployment run (2,079 lines) and a CI run of an open-source web framework (52,437 lines): 0 findings.
