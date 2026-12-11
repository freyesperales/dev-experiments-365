# Research — experiment 125 (Friday 2026-12-11)

Lane: **secrets in repos and supply chain** (Friday). Three scouts ran in parallel (what is rising, real defender pain, what exists and why it falls short); the lab then read the primary sources for the chosen tool itself. Every link below was opened on **2026-12-11** during this run. "No date" means the page shows none.

## Sources for the chosen tool (Rastro)

| # | Source | Type | Source date | Takeaway |
|---|---|---|---|---|
| 1 | [GitHub Docs — Removing sensitive data from a repository](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository) | primary (vendor docs) | no date | Rotate first; rewrite only data that cannot be revoked. Needs git-filter-repo 2.47+ with `--sensitive-data-removal`; `--invert-paths --path`, `--replace-text`, `git push --force --mirror origin`. After a rewrite the data still lives in clones, forks, cached commit views and pull request refs. Support wants owner/repo, number of affected PRs and the "First Changed Commit(s)", never the secret. Rewriting changes hashes, drops signatures, can break closed PR diffs; collaborators must rebase, not merge. |
| 2 | [git-filter-repo manual (Documentation/git-filter-repo.txt)](https://github.com/newren/git-filter-repo/blob/main/Documentation/git-filter-repo.txt) | primary (tool docs) | no date | `--sensitive-data-removal` fetches all refs, reports the first changed commits and orphaned LFS objects, and prints cleanup steps for other clones. Verify with `git cat-file -t` on each first changed commit. `--replace-text` file: one expression per line, literal by default, `regex:`/`glob:` prefixes, `==>` for a replacement, default `***REMOVED***`. |
| 3 | [git-log documentation](https://git-scm.com/docs/git-log) | primary (spec) | no date | Output is reverse chronological by default; `--all` takes every ref under `refs/` plus HEAD; `--decorate` prints ref names. Merge commits show no diff with `-p` unless a `--diff-merges` variant (`-m`, `-c`, `--cc`) is given. Rastro's parser and its stated limits come from here. |
| 4 | [gitleaks README](https://github.com/gitleaks/gitleaks) | primary (project) | no date | Scans history through `git log -p`; can run as a pre-commit hook. The README says it is feature complete and future releases are security patches only. Finds leaks, gives no remediation steps. |
| 5 | [GitHub Docs — About push protection](https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection) | primary (vendor docs) | no date | Push protection for users "is enabled by default" and stops pushes of secrets to public repositories; repository-level push protection requires GitHub Secret Protection. It works on new pushes; the page says nothing about history already pushed. |
| 6 | [GitHub Docs — Push protection for users](https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/push-protection-for-users) | primary (vendor docs) | no date | Where to check it: profile → Settings → Code security → "Push protection for yourself". |
| 7 | [git-filter-repo README](https://github.com/newren/git-filter-repo) | primary (project) | no date | Needs git ≥ 2.36 and Python ≥ 3.6; the README itself does not walk through secret cleanup. (scout 3) |
| 8 | [BFG Repo-Cleaner](https://rtyley.github.io/bfg-repo-cleaner/) | primary (project) | no date | Needs Java; protects the latest commit, so the current file must be cleaned by hand first; says nothing about rotating. (scout 3) |
| 9 | [TruffleHog README](https://github.com/trufflesecurity/trufflehog) | primary (project) | no date | Verifies found keys against the provider's API by default, which sends the secret over the network (`--no-verification` turns it off); no remediation steps. (scout 3) |

**Gap these sources show:** the detectors (gitleaks, TruffleHog) say *what* is in history; the guides (GitHub, git-filter-repo) say *how* to purge. None turns a pasted history into "this key, since this commit and date, still in the current files or only in history, rotate it at this provider, purge these exact paths, then tell Support these commits". All of them need a terminal; one of them sends the secret to the provider by default. A small business owner who committed a `.env` needs the checklist, offline, in order.

## Candidates the scouts brought, and why they lost

| # | Source | Type | Source date | Takeaway |
|---|---|---|---|---|
| 10 | [Next.js — Environment variables](https://nextjs.org/docs/pages/guides/environment-variables) | primary | 2025-04-24 (updated) | `NEXT_PUBLIC_` values are inlined into the browser bundle at build time. (scout 2) |
| 11 | [vercel/next.js discussion #33386](https://github.com/vercel/next.js/discussions/33386) | primary (issue tracker) | opened 2022-01-17, proposal 2026-04-19 | Users ask for a build warning when a `NEXT_PUBLIC_` variable looks like a credential; no maintainer decision. (scout 2) |
| 12 | [vitejs/vite issue #21592](https://github.com/vitejs/vite/issues/21592) | primary (issue tracker) | 2026-02-08 → 2026-02-12 | Docs about `VITE_` exposure found confusing. (scout 2) |
| 13 | [prowler-cloud/prowler PR #13139](https://github.com/prowler-cloud/prowler/pull/13139) | primary | merged 2026-11-04 | Critical Vercel check: public prefix + secret-looking name; needs a Vercel account. (scout 2) |
| 14 | [Docker build check SecretsUsedInArgOrEnv](https://docs.docker.com/reference/build-checks/secrets-used-in-arg-or-env/) | primary | no date | Checks ARG/ENV names only; the official fix is secret mounts. (scout 2) |
| 15 | [docker/buildx issue #3059](https://github.com/docker/buildx/issues/3059) | primary (issue tracker) | 2025-03-11 → 2026-09-10 | False positives on non-sensitive names; per-instruction silencing since 1.21.0. (scout 2) |
| 16 | [pip — Secure installs](https://pip.pypa.io/en/stable/topics/secure-installs/) | primary | no date | One `--hash` switches the whole file into hash-checking mode, which needs every requirement pinned with `==`. (scouts 2, 3) |
| 17 | [pip-audit](https://github.com/pypa/pip-audit) | primary | no date | Python 3.10+, queries PyPI or OSV online; says it does not protect against malicious packages. (scout 3) |
| 18 | [Composer CLI — audit](https://getcomposer.org/doc/03-cli.md) | primary | no date | Checks advisories, abandoned packages and malware through the Packagist API; `--locked` reads the lock. (scout 3) |
| 19 | [GHSA-374h-4mh9-7rpm (Composer)](https://github.com/composer/composer/security/advisories/GHSA-374h-4mh9-7rpm) | primary (advisory) | 2026-11-24 | High severity, CVSS 8.8; a crafted directory runs code even with `composer validate`; fixed in 2.11.3 and 2.2.33. (scout 1) |
| 20 | [Packagist blog — blocking malware downloads](https://blog.packagist.com/blocking-malware-downloads-for-every-composer-version-in-private-packagist/) | primary (vendor) | 2026-06-02 | Composer 2.10 blocks versions flagged as malware, even when already locked; `policy.malware.block` turns it off. (scout 1) |
| 21 | [OSV MAL-2026-20101](https://osv.dev/vulnerability/MAL-2026-20101) | primary (advisory) | 2026-11-17 | A compromised PyPI package shipped a `.pth` hook that runs at every Python start. (scout 1) |
| 22 | [Socket — agent-framework compromised](https://socket.dev/blog/agent-framework-pypi-package-compromised-with-credential-stealer) | vendor disclosure | 2026-11-17 | The hook stole environment variables and pip, npm, Git, Docker and `.env` files. (scout 1) |
| 23 | [Python `site` module](https://docs.python.org/3/library/site.html) | primary (spec) | no date | Lines in `.pth` files that start with `import` are executed. (scout 1) |
| 24 | [Astral — securing from supply chain attacks](https://astral.sh/blog/securing-from-supply-chain-attacks) | vendor | 2026-11-23 | uv settings: `no-build`, `UV_LOCKED=1`, hashes in the lockfile. (scout 1) |
| 25 | [GitHub Changelog — secret scanning alerts for Actions workflow logs](https://blog.github.com/changelog/2026-12-08-secret-scanning-alerts-for-github-actions-workflow-logs/) | primary | 2026-12-08 | Log scanning is GA but only with Secret Protection / GHAS; free scanning of public repos does not include workflow logs. (scout 1) |
| 26 | [Composer — basic usage](https://getcomposer.org/doc/01-basic-usage.md) | primary | no date | Recommends committing `composer.lock`. (scout 3) |

## Judge (1–5 each: usefulness to a small business × freshness × feasibility in one run × shareability)

| Candidate | Use | Fresh | Feasible | Share | Total | Verdict |
|---|---|---|---|---|---|---|
| **Rastro — secrets that survive in git history: where, since when, and the ordered fix** | 5 | 3 | 5 | 5 | **18** | **chosen** |
| Composer manifest and lock auditor (GHSA of 2026-11-24, malware blocking) | 4 | 5 | 4 | 3 | 16 | lost: last week's Cuarentena (exp 118) already read Composer config; too close to the last ~10 themes |
| Secrets in CI logs that escaped masking (GitHub changelog 2026-12-08) | 3 | 5 | 4 | 3 | 15 | lost: Derrame 1.1 already finds keys in any pasted text, so the new part would be thin |
| Public env prefixes (`NEXT_PUBLIC_`, `VITE_`) that ship secrets | 4 | 4 | 5 | 4 | 17 | lost: Derrame 1.1 (exp 120) already flags secrets under these prefixes |
| Secrets in Docker images (ARG/ENV, `COPY` then `rm`) | 3 | 3 | 4 | 3 | 13 | lost: Equipaje (exp 111) already reads the Dockerfile for these |
| Python `.pth` hooks and hash pinning | 2 | 5 | 4 | 3 | 14 | lost: few small businesses run their own Python environments |

Why Rastro: the most common "I made a mistake" moment for a small team is the committed `.env` or the key pasted in code, followed by "I deleted it, so it is fine". GitHub's own guide says it is not, and that rotation comes first. Rastro reuses the lab's key detector (Derrame 1.1) instead of copying it, and adds what nobody gives in one place: the timeline in history, the exposure window from the first commit, and the purge commands for the exact paths found.

## Unverified, left out

- Figures that circulate about "percentage of apps leaking keys" or bot scanning speed on GitHub: no primary source opened, not used.
- Whether every provider in Derrame keeps an activity log: the plan says "check each provider's activity log" without claiming it exists for all.
