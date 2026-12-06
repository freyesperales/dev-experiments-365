# Derrame 1.1

A key leaked, or you are not sure: paste the file and see which keys are in it, which ones are dangerous, and what to do first. Version 1.1 knows the keys a small shop actually has: WooCommerce, Mercado Pago, Twilio, Brevo, Telegram, Gemini and more.

En español: pega un `.env`, un `wp-config.php`, un diff de git o el JSON de una cuenta de servicio y Derrame te dice qué claves tiene, de quién son y en qué orden rotarlas, con el enlace oficial de cada proveedor.
La versión 1.1 suma las claves típicas de una tienda (WooCommerce, Mercado Pago, Twilio, Brevo, Telegram, Gemini) y avisa cuando una clave de Google puede cobrar uso de Gemini. Funciona en tu navegador y no envía nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-120/ (add `?lang=es` for Spanish). Try the "shop .env (1.1)" sample.

Maintenance release of [Derrame 1.0 (experiment 104)](../experiment-104/).

## What is new in 1.1

- **The keys of a small online shop.** WooCommerce REST API keys (`ck_`/`cs_` plus 40 hex characters, read from WooCommerce's own source code), Mercado Pago access tokens (`APP_USR-…`), Stripe webhook signing secrets (`whsec_`), Twilio SIDs, Brevo (`xkeysib-`), Mailgun (`key-`), Telegram bot tokens, Discord webhook URLs, OpenRouter (`sk-or-v1-`, 73 characters), Cloudflare's 2026 scannable tokens (`cfk_`, `cfut_`, `cfat_`, `cfast_`) and Meta access tokens (`EAA…`). Each one comes with the provider's own steps and its warning, for example: **Mercado Pago keeps the old credentials active for 12 hours after you renew**, and **Twilio asks you to rotate within the first hour**.
- **Google keys and Gemini.** In 1.0 every `AIza…` key was "can be public if restricted", because Maps and Firebase keys are meant to sit in a web page. That is no longer the whole story: a Google key that can call the Gemini API is a paid AI key. A three-person company was reported to receive USD 82,314 in Gemini charges in two days from one such key ([The Register, 2026-03-03](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/)). Now a Google key under a name like `GEMINI_API_KEY` is a secret (high), and every other Google key carries the Gemini warning. Google's own checklist is linked ([AI Studio, API keys](https://aistudio.google.com/docs/api-key)).
- **Google service-account JSON.** The private key inside a `"type": "service_account"` file was reported as a generic private key. Now it says what it is and where to delete it (IAM → Service accounts → Keys, matching `private_key_id`).
- **Provider hints from the variable name.** Some providers publish no key format (Twilio Auth Token, Resend, Vercel, older Cloudflare tokens). When the name says `TWILIO_AUTH_TOKEN` or `RESEND_API_KEY`, the finding now gets that provider's instructions instead of "unknown provider", and says it is a guess by name.
- **Identifiers are not secrets.** A Twilio `AC…` or `SK…` SID is shown as information, with a note to look for its token.
- **Corrected:** Supabase now says it deprecates the legacy `anon` and `service_role` keys "in early 2027" (1.0 said end of 2026).

## Sample run

`node derrame.js --demo shop` runs on a built-in `.env` of a WooCommerce shop, made of fake keys. Excerpt of the output (some findings and plan entries left out):

```
Derrame 1.1.0  ·  .env file  ·  Act now  (high 11, medium 0, low 0, info 1)

[HIGH]   line 2  WC_CONSUMER_KEY  WooCommerce (REST API key)  ck_18…a9 (43)
         Secret. Whoever has it can act as you.
         The consumer key works together with its consumer secret (cs_…). Revoking the key in WooCommerce kills both.
[HIGH]   line 4  MERCADOPAGO_ACCESS_TOKEN  Mercado Pago  APP_USR-13…50 (74)
         Secret. Whoever has it can act as you.
         Mercado Pago test and production tokens both start with APP_USR, so the format cannot tell which one this is. Assume production.
[HIGH]   line 7  TWILIO_AUTH_TOKEN  Twilio  4e…b2 (32)
         Secret. Whoever has it can act as you.
         Found by the variable name, which names Twilio. The value matches no published format, so this is a guess; if it is right, it is a secret.
[HIGH]   line 10  NEXT_PUBLIC_GEMINI_API_KEY  Google Gemini API  AIzaXZ…od (39)
         Secret. Whoever has it can act as you.
         The variable name says Gemini: this key is for a paid AI API and should never be public.
         The variable name starts with NEXT_PUBLIC_: the build writes this value into the JavaScript that every visitor downloads. Rotating is not enough; rename the variable and use it only on the server.
[INFO]   line 6  TWILIO_ACCOUNT_SID  Twilio  AC3f…8b (34)
         An identifier, not a secret on its own. Look for the secret that goes with it.

What to do, in this order

1. Revoke or rotate each key at its provider. Do this first.
   • Mercado Pago — MERCADOPAGO_ACCESS_TOKEN (line 4)
     Your integrations → the application → Production credentials → More options → Renew. It renews the Access Token and the Client Secret together.
     Careful: Mercado Pago keeps the old credentials active for 12 hours after you renew. Put the new ones in your shop inside that window, and look at your activity for payments and refunds you did not make.
```

The full run lists 12 keys and 10 providers. Exit code 1 because there are high findings.

## Install and run

No install. Node 18 or newer, one file:

```
node derrame.js .env                     # or wp-config.php, a service-account .json, a saved diff
git diff HEAD~1 | node derrame.js -      # read from standard input
node derrame.js .env --lang es           # Spanish
node derrame.js .env --json              # for scripts; values stay masked
node derrame.js --demo shop              # samples: env, wpconfig, diff, shop, serviceaccount, clean
```

Exit codes: 0 nothing at or above `--fail-on` (default `high`), 1 findings, 2 usage or input error.

## Who it is for

A small business owner, or the person who runs their website or shop, who got the "we found your key exposed" email, pushed a `.env` by mistake, found an old backup on the server, or is about to hand the project to someone else and wants to know which of the values in it matter.

## What it tells you

- **Whose key it is and how bad.** About 30 providers by key format or by variable name, plus private keys, database URLs, JWTs and WordPress passwords and salts.
- **Which keys are not a problem.** Stripe and Supabase publishable keys, restricted Google Maps/Firebase keys, Twilio SIDs, placeholders (`your_key_here`, `${VAR}`).
- **Secrets that ship to every visitor** (`NEXT_PUBLIC_…`, `VITE_…`, `REACT_APP_…`), and lines removed in a diff that are still in the Git history.
- **The order**, following GitHub's guide: revoke, update services, check the logs, clean the history, prevent; with each provider's own warning.

Key values are masked in every output. The demo page forbids itself any network request with `connect-src 'none'`.

## Why it exists (and why 1.1)

- Pay-per-use keys are where a small business loses money fastest. Gemini through a Google key ([The Register](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/)), SMS through Twilio ([Twilio incident response](https://www.twilio.com/docs/usage/api-security-reference-guide/incident-response)), stolen OpenRouter keys after a hosting incident ([Railway, 2026-10-22](https://blog.railway.com/p/security-disclosure-recommendation-check-for-unexpected-openrouter-usage)).
- 1,275,105 AI-service secrets were found in public GitHub commits in 2025, 81% more than the year before, according to [GitGuardian's State of Secrets Sprawl 2026](https://blog.gitguardian.com/the-state-of-secrets-sprawl-2026/) (a vendor measurement).
- gitleaks, the rule set 1.0 relied on, has no rule for WooCommerce, Mercado Pago, Stripe webhook secrets, OpenRouter or Discord webhooks (checked in its `gitleaks.toml` on 2026-12-06). Details in [RESEARCH.md](RESEARCH.md).

## Limitations

- It knows a fixed list of formats. A key in an unknown format under a neutral variable name goes unnoticed. "No keys found" is not proof that a file is clean.
- It cannot tell whether a key still works, or whether a Google key can actually call Gemini. It never contacts any provider.
- Where providers publish no format, the pattern comes from gitleaks (Brevo, Mailgun, Meta) or from the provider's examples (Telegram, Mercado Pago), and is matched as a range. Cloudflare does not publish the length of its checksum. Expect some false alarms and some misses.
- Provider hints by variable name are guesses and say so. Groq, Gemini "auth keys" and Vercel tokens have no confirmed public format, so they are found only by name.
- Menu paths change. The official link next to each provider is the reference. Twilio's console steps and Brevo's and Discord's help pages could not be opened during research (HTTP 403); their steps come from the provider's API documentation.
- It reads one pasted text. It does not scan a repository's history; use gitleaks or TruffleHog for that.
- This is guidance, not incident response. If money moved or customer data was read, you may have legal duties to notify.

## Files

`derrame.js` (tool and library), `index.html` (browser demo), `test/` (41 tests: 23 from 1.0, 18 new; `npm test`), `fixtures/` (two clean files), `RESEARCH.md` (sources).

Every fake key in the samples and tests is assembled at run time from pieces, so this repository holds no string in a real key format.

MIT License.

---

Daily Security Lab · Experiment 120 of dev-experiments-365 (maintenance of experiment 104) — built by an AI agent directed by Francisco Reyes (farp.dev)
