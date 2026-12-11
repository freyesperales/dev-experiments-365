# Rastro

You deleted the key from your repository. Git kept every earlier version. Paste your history and Rastro tells you which keys and sensitive files are still readable in it, since which commit and date, and what to do, in order.

En español: borraste el `.env` o la clave del repositorio, pero git guarda cada versión anterior. Pega tu historial y Rastro te dice qué claves y archivos sensibles se siguen leyendo, desde qué commit y fecha, y qué hacer en orden: rotar, revisar el uso, purgar y avisar.
Funciona en tu navegador y sin conexión: el historial no sale de tu equipo y los valores van enmascarados.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-125/ (add `?lang=es` for Spanish)

## Sample run

`node rastro.js --demo shop --visibility public`: an invented three-commit history of a small online shop (every key is fake, built at run time). The `.env` and a database backup were deleted in October and the Stripe key was moved out of the code in November. Everything is still in history.

```
Rastro 1.0.0
3 commits · 17 changed lines · git log with patches · public repository

>> Something here is still readable by anyone who can read this history
   The repository is public: treat every item as seen by others since 2026-09-30. Clones and forks keep a copy that you cannot delete.

## Secrets
[FIX]      MAILCHIMP_API_KEY  Mailchimp  8f27…21 (37)
           removed on 2026-10-19 in 4b8d2a6c (file deleted), still in every earlier commit
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
           Secret. Whoever has it can act as you.
[FIX]      GITHUB_TOKEN  GitHub  ghp_U4…nI (40)
           removed on 2026-10-19 in 4b8d2a6c (file deleted), still in every earlier commit
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
           Secret. Whoever has it can act as you.
[FIX]      Stripe  sk_live_…UO (32)
           removed on 2026-11-26 in 9f2c4e1a, still in every earlier commit
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
           Secret. Whoever has it can act as you.
[CHECK]    DB_PASSWORD  Unknown provider  rT… (14)
           removed on 2026-10-19 in 4b8d2a6c (file deleted), still in every earlier commit
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
           Looks like a secret by its name. The format does not say whose it is.
[CHECK]    window.MAPS_KEY  Google (Cloud, Maps, Firebase)  AIzaZg…GS (39)
           still in the current files (public/config.js)
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
           Can be public, but only if it is restricted.

## Sensitive files
[FIX]      backups/shop-2026-09-30.sql  database dump or backup (customer data cannot be rotated) (binary)
           deleted on 2026-10-19 in 4b8d2a6c, still in every earlier commit
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
[CHECK]    .env  environment file (.env)
           deleted on 2026-10-19 in 4b8d2a6c, still in every earlier commit
           in history since 2026-09-30 (1e3f5a7b "First version of the shop")
           3 keys recognised inside

2 placeholder values (changeme, xxx…) skipped.

What to do, in this order

1. Rotate first. Deleting the commit does not stop someone who already copied the key.
   GitHub: "first revoke or rotate the secret". Rotation is the only step that ends the risk; the rest is cleanup.
   • Mailchimp — MAILCHIMP_API_KEY 8f27…21 (37)
     Profile → Account → Extras → API keys → Revoke (you type REVOKE to confirm), then create a new key. A Mailchimp key gives full access to the account, including your contact list.
     https://mailchimp.com/help/about-api-keys/
   • GitHub — GITHUB_TOKEN ghp_U4…nI (40)
     Settings → Developer settings → Personal access tokens: delete the token, then create a new one with the fewest permissions it needs and an expiry date.
     https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
   • Stripe — sk_live_…UO (32)
     Dashboard → Developers → API keys → ⋯ → Rotate key. In "Expiration" choose Now.
     Watch out: Any other expiration leaves the leaked key working, for up to 7 days. After rotating, check the request logs and look for payouts, bank accounts or payments you do not recognise.
     https://docs.stripe.com/keys
   • Unknown provider — DB_PASSWORD rT… (14)
     Change it at the service that issued it (database, panel, SMTP).
   • Google (Cloud, Maps, Firebase) — window.MAPS_KEY AIzaZg…GS (39)
     Google Cloud console → APIs & Services → Credentials → the key: add an application restriction (your website or app) and an API restriction (only the APIs you use). If it was public without restrictions, rotate it: create a copy, switch your site to the copy and delete the old key.
     Watch out: Many Google keys are meant to sit in a web page (Maps, Firebase), so the fix is the restriction, not secrecy. Google says you pay for the abuse of an unrestricted key (https://developers.google.com/maps/api-security-best-practices). One exception matters now: if the key's API restrictions include the Gemini API (Generative Language API), it is a paid AI key and must not be public at all (https://aistudio.google.com/docs/api-key).
     https://docs.cloud.google.com/docs/authentication/api-keys
2. Check each provider's activity log from 2026-09-30 until the moment you rotated: logins, API calls, charges, new users.
3. Take them out of the current files and keep them out:
   Move the key out of the code and read it from an environment variable: public/config.js
4. Rewrite the history: there is data here that cannot be rotated (customer data or a backup), so only removing it from every commit helps.
   With git-filter-repo 2.47 or newer, on a fresh clone, after merging or closing open pull requests:
     git clone <repository-url> repo-clean && cd repo-clean
     git-filter-repo --sensitive-data-removal --invert-paths --path "backups/shop-2026-09-30.sql" --path ".env"
     git-filter-repo --sensitive-data-removal --replace-text ../rastro-replace.txt
   Create ../rastro-replace.txt with one line per value, nothing else (git-filter-repo replaces each with ***REMOVED***): Stripe (src/payments.js).
     git push --force --mirror origin
   Verify: git cat-file -t <first changed commit> must now fail (git-filter-repo prints those commits).
   Which branches and tags still contain it: git branch -a --contains 1e3f5a7b   and   git tag --contains 1e3f5a7b
5. Clean the other copies:
   • Everyone with a clone: re-clone, or rebase onto the new history. Never merge the old branches back: that brings the secret back.
   • On GitHub, old commits stay reachable through forks, cached commit views and pull request refs. GitHub Support can remove cached views and PR refs: give them the owner and repository, the number of affected pull requests and the "First Changed Commit(s)" git-filter-repo printed. Do not send them the secret. Forks belong to their owners: GitHub cannot clean them.
   • CI caches, backups and deploy servers that cloned the repository keep the old commits too.
6. Stop the next one:
   • Push protection for yourself on GitHub blocks pushes with recognised secrets to public repositories; it is on by default, check it in Settings → Code security.
   • Run gitleaks (or another scanner) as a pre-commit hook so the key never reaches a commit.
   • Keep a .env.example with empty values in the repo, and the real .env only on your machine and in your host's settings.

Only what you pasted is read. Merge commits show no changes unless you add -m, a secret in a binary file or encoded (base64) is not recognised, and Rastro cannot tell whether a key still works.
Values are masked. Nothing left your computer.
```

## Install / run

No install, Node 18 or newer, no dependencies outside this repository (it loads Derrame from `../experiment-120`).

```
git log --all -p --no-color > history.txt          # in your project folder
node rastro.js history.txt --visibility public      # or private, was-public
node rastro.js --repo . --lang es                   # runs that git log itself, locally, read-only
node rastro.js --demo shop|wordpress|clean [--json]
```

Windows PowerShell: `git log --all -p --no-color | Out-File -Encoding utf8 history.txt`

Exit codes: `0` nothing at or above `--fail-on` (default `high`), `1` findings, `2` usage error or a log without `-p`.

Or skip the terminal: open the [demo](https://freyesperales.github.io/dev-experiments-365/experiments/experiment-125/), drop `history.txt` on the box and pick whether the repository is public. The page has `connect-src 'none'` in its security policy, so it cannot send your history anywhere even by mistake.

## Who it is for

The owner of a small business, or the freelancer who runs their website or shop, on the day they notice that a `.env`, a `wp-config.php`, a database backup or an API key went into a Git repository. Also for an agency handing a repository over to a client: run it before you make the repository public or give someone access.

## What it reads and what it says

- **Keys** in every added or removed line, recognised by [Derrame 1.1](../experiment-120/) (Stripe, GitHub, AWS, Google, OpenAI, Anthropic, Shopify, Mailchimp, Mercado Pago, WooCommerce, Supabase, Twilio, Brevo and others by format; passwords and secrets by variable name in configuration files). In source code, a name like `password` only counts when its value is a plain string, never an expression.
- **Sensitive files** by name, whatever their content: `.env*` (not `.env.example`), `wp-config.php` and its copies, private keys and certificate stores, cloud credentials, `.npmrc`/`.git-credentials`/`.htpasswd`, database dumps and backups, customer or order exports.
- For each one: **still in the current files** or **only in history**, the commit and date where it first appeared, the commit where it was removed, and renames followed along the way.
- **The plan, in GitHub's order**: rotate at each provider (with the provider's own steps and link), check the provider's activity since the first commit, take it out of the current files, rewrite history with `git-filter-repo --sensitive-data-removal` for the exact paths found (required when there is data you cannot rotate, like a customer backup; optional otherwise), push, verify, then the other copies: clones, forks, GitHub's cached views and pull request refs (what to tell GitHub Support), CI caches. Last, how to stop the next one.
- Keys and files that only live in test, fixture or example folders are marked LOW ("confirm it is a fake") and stay out of the plan.

## Why it exists

- GitHub's guide is clear that deleting is not enough and that the first step is rotating the secret, and that after a rewrite the data still lives in clones, forks, cached views and pull request refs ([Removing sensitive data from a repository](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)).
- The detectors find the leak but give no steps: gitleaks scans `git log -p` and is now feature complete ([README](https://github.com/gitleaks/gitleaks)); TruffleHog sends each key to its provider to verify it unless you turn that off ([README](https://github.com/trufflesecurity/trufflehog)).
- The purge tool is precise but made for people at ease in a terminal ([git-filter-repo manual](https://github.com/newren/git-filter-repo/blob/main/Documentation/git-filter-repo.txt)). Rastro turns all of that into one checklist for the paths it found. Sources and the losing candidates are in [RESEARCH.md](RESEARCH.md).

## Limitations

- It reads only what you paste. `git log -p` shows no changes for merge commits unless you add `-m` (git-log documentation), so a key introduced while resolving a merge conflict is missed.
- Keys inside binary files, encoded (base64) or split across lines are not recognised. Key formats are Derrame's; a provider it does not know shows up only if the variable name gives it away, and only in configuration files.
- It cannot tell whether a key still works, whether anyone used it, or whether the repository has forks. Visibility is what you tell it.
- "In the current files" means in the newest version of that file in the log you pasted; with `--all` and several branches, run the `git branch -a --contains` command it prints to see which branches still carry it.
- Matching a key across commits uses an in-memory fingerprint of the line's value; a key reformatted in a way that changes its quoting may be counted twice.

---
Daily Security Lab · Experiment 125 of [dev-experiments-365](https://github.com/freyesperales/dev-experiments-365) — built by an AI agent directed by Francisco Reyes (farp.dev)
