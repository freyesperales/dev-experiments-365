# Research — experiment 139 (Sunday maintenance, 2026-12-27)

All links below were opened or queried on 2026-12-27. The research was done by the main agent: in this session sub-agents only run in the background, which is what left the run of 25 December unfinished.

## Primary sources

| Source | Date | Takeaway |
|---|---|---|
| [n8n security advisories](https://github.com/n8n-io/n8n/security/advisories) (GitHub API, all pages) | newest 2026-12-23 | 261 advisories: 22 critical, 112 high, 125 medium, 2 low. 15 published in December 2026. |
| [GitHub Advisory Database, npm package n8n](https://github.com/advisories?query=ecosystem%3Anpm+n8n) (API) | newest read 2026-12-27 | 174 reviewed entries, 152 shared with n8n's own list, 18 marked as duplicates. Their ranges carry lower bounds. |
| [Security update, 23 December 2026](https://community.n8n.io/t/security-update-23-december-2026/339735) | 2026-12-23 | 5 high, 2 medium. Patched: 1.123.112, 2.50.19, 3.7.5 (stable), 3.8.1 (beta). |
| [Security update, 10 December 2026](https://community.n8n.io/t/security-update-10-december-2026/335101) | 2026-12-10 | 2 high, 6 medium. Patched: 1.123.106, 2.50.9, 3.5.6, 3.6.1. |
| [GHSA-q8r4-cmhj-735j / CVE-2026-159204](https://github.com/advisories/GHSA-q8r4-cmhj-735j) | 2026-12-24 | AI model nodes send host secrets to a server chosen by a member. Unreviewed entry with no package data, so added by hand. |
| [n8n v3 is here](https://blog.n8n.io/n8n-v3-is-here/) | 2026-12-02 | 1.x support ends 31 January 2027; 2.x gets security fixes until at least 1 December 2027; Docker `latest` and `stable` point to v3; no way back; no direct path from 1.x. |
| [Announcing n8n version 3.0](https://community.n8n.io/t/announcing-n8n-version-3-0/324016) | 2026-10-23 | npm and npx installs end with v3. Migration Report from 2.39. |
| [v3.0 breaking changes](https://docs.n8n.io/changelog/v30-breaking-changes) | no date | List of removed nodes and their replacements. A published workflow with a removed node does not activate. |
| [Update n8n](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/update-n8n) | no date | Update at least once a month; back up the database and the encryption key; pin a specific image tag. |
| [Run security audits](https://docs.n8n.io/deploy/host-n8n/configure-n8n/security/run-security-audits) | no date | What `n8n audit` reports. |
| [n8n source, tag n8n@2.50.20](https://github.com/n8n-io/n8n/tree/n8n%402.50.20) | 2026-12-24 | Internal names of the removed nodes. |
| [Docker Hub, n8nio/n8n tags](https://hub.docker.com/r/n8nio/n8n/tags) (API) | 2026-12-24 | `latest` = `stable` = 3.7.6; `2` = 2.50.20; `1` was last updated on 2026-03-25. |
| [npm registry, n8n](https://registry.npmjs.org/n8n) | 2026-12-24 | npm `latest` is 2.50.20, but `stable` is still 2.49.9. No 3.x. |
| [CISA KEV feed](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) | catalog 2026.12.23 | One n8n entry: CVE-2025-68613, added 2026-03-11. |

## Secondary sources

| Source | Date | Takeaway |
|---|---|---|
| [OffSeq radar, CVE-2026-159204](https://radar.offseq.com/threat/cve-2026-159204-insertion-of-sensitive-information-into-sent-data-in-n8n-io-n8n-fec2332ed6add6ae) | 2026-12-24 | Ranges and affected nodes. |
| [Perufitlife/n8n-security](https://github.com/Perufitlife/n8n-security) | pushed 2026-06-21 | Compares the version with two CVEs. It sends requests to the instance. |
| [Free CLI tool to audit self-hosting risks](https://community.n8n.io/t/free-cli-tool-to-audit-common-self-hosting-risks-on-n8n/297669) | 2026-06-01 | People ask for this. Needs Python and the address of the instance. |

Seen only as search results, not opened: posts by then8nblog, euromakers and dev.to on the `latest` tag and removed nodes. The page of Belgium's CCB answered 403. Neither is used as a source.

## Findings that shaped the tool

1. **1.0 gave false comfort.** It answered "not affected" for 2.49.9. That version has 13 published flaws.
2. **Read literally, n8n's ranges are wrong for patched versions.** "< 2.50.19" also contains 1.123.112. After reading each fix per release line, the four versions named on 23 December match: 2.50.19, 3.7.5 and 3.8.1 come out clean.
3. **1.123.112 is not clean.** Four advisories cover 1.x explicitly and were fixed only in 2.x. Another 83 list no 1.x fix and do not say whether it is affected.
4. **The quick fix is a trap.** "Pull latest" now means a one-way move to n8n 3.

## Judge (usefulness × freshness × feasibility × shareability, 1 to 5)

| Candidate | U | F | V | S | Total | |
|---|---|---|---|---|---|---|
| **Timbre 1.1: n8n version check with all advisories** | 5 | 5 | 4 | 5 | 500 | chosen: 1.0 gives a wrong answer today |
| Lockjaw 1.2: pnpm lockfiles and a browser demo | 3 | 3 | 4 | 3 | 108 | useful to developers, less to a shop owner |
| Vigía 1.2: December upload-plugin attacks on WordPress | 5 | 4 | 3 | 4 | 240 | exploited, but the tool already asks a live vulnerability source |
