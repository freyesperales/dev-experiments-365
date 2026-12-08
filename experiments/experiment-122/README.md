# Carnada

Got an email that says it is from Shopify, or from a Shopify app such as Triple Whale? Paste it: Carnada tells you who really sent it, whether the signature belongs to Shopify, where every link goes, and which lures it uses.

En español: pega el correo que dice venir de Shopify (o de una app como Triple Whale); Carnada revisa el remitente real, la firma, cada enlace y los anzuelos, y te dice qué hacer.
Funciona en tu navegador, sin cuenta y sin conexión: el correo no sale de tu equipo.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-122/ (add `?lang=es` for Spanish)

## Sample run

`node carnada.js --demo suspended`: an invented copy of the fake "Shopify Account Security" email analysed in October 2026 (chargeback, "suspended pending verification", a link to Amazon S3), with a forged Shopify address in the From line:

```
Carnada 1.0.0
Sender: Shopify Account Security <security@shopify.com>
Subject: Action required: your store is suspended pending verification

>> Treat this as phishing
   Do not click, reply, call or download anything from it. Forward it to phishing@shopify.com and delete it.

[DANGER]   Your reply would go somewhere else: shopify.merchant.review@gmail.com
           The message comes from security@shopify.com, but replies go to another address. Real notices do not need you to write to a different mailbox.
           -> Do not reply. If you must answer, start a new email to an address you already know.
[DANGER]   It claims to be shopify.com, but the signature fails (DMARC: fail)
           The real domain did not sign this message. Someone typed an official address in the From line.
           -> Forward it to phishing@shopify.com and delete it.
[DANGER]   A link goes to Amazon S3, not to Shopify: demo-bucket-1234.s3.amazonaws.com
           Anyone can put a page there in a minute. A recent fake "Shopify Account Security" email sent merchants to a page on Amazon S3 that opened a look-alike login.
           -> Do not open it. Type admin.shopify.com yourself.
[CHECK]    Chargeback plus suspension: the script of a known scam
           The fake "Shopify Account Security" email of October 2026 opened with a chargeback and said the account was "suspended pending verification".
[CHECK]    It asks you to verify your account or send documents
           Combined with pressure, this is how fake verification pages collect logins and IDs.
[CHECK]    It sets a deadline or pushes you to act now
           Shopify lists urgent or threatening language among phishing signs.
[CHECK]    It does not know your name: "Dear store owner"
           Shopify lists vague greetings such as "Dear account holder" among phishing signs.
[INFO]     The From line says security@shopify.com
           That is an official Shopify domain, but anyone can type it in the From line. The signature decides, and here it fails.

What to do:
  1. Do not click, reply, call or download anything from this message.
  2. Open your admin by typing admin.shopify.com in the browser.
  3. Forward the message to phishing@shopify.com.
  4. If you already clicked or typed anything: change your Shopify password, turn on two-step authentication, and contact Shopify Support.
```

The exit code is 1 because it looks like phishing.

## Install and run

No install. Node 18 or newer, one file, no dependencies:

```
node carnada.js message.eml            # a saved email (Gmail: "Show original", "Download original")
node carnada.js - < message.eml --lang es
node carnada.js --demo suspended|gmail|collaborator|triplewhale|refund|real
node carnada.js message.eml --json
```

Or open the [browser demo](https://freyesperales.github.io/dev-experiments-365/experiments/experiment-122/), paste the email or drop a `.eml` file. The page has no network access at all (its Content Security Policy is `default-src 'none'`), and the links it lists are plain text, never clickable.

## Who it is for

The owner of a small Shopify store, and whoever runs it for them, the day an email arrives saying the store is suspended, a chargeback needs "verification", a partner needs the collaborator code, a payout is on hold, or Triple Whale wants you to "re-connect" after its incident.

## What it checks

- **Sender.** The four sending domains Shopify lists (@shopify.com, @email.shopify.com, @em.shopify.com, @shopify-billpay.melio.com; any shopify.com subdomain is accepted). Free mailboxes that talk about Shopify. Look-alike names (shopify plus a word, typos, digits for letters, punycode). A display name that carries another address. A Reply-To that sends your answer elsewhere.
- **Signature.** The top `Authentication-Results` header, the one your own provider added (lower ones can be written by the sender): an official From whose DMARC or DKIM fails is a forgery.
- **Shopify's real pipes.** Mail from `store+…@shopifyemail.com` is a store writing through Shopify, not Shopify staff. A real, signed notification can still carry a scammer's "support" phone number (Huntress, August 2026): Carnada flags phone numbers in that case.
- **Links.** Shopify (including `shopifysvc.com`, which Shopify says its email service uses), stores on `myshopify.com` (anyone can open one), look-alikes, bare IPs, punycode, open hosting (Amazon S3, Google Cloud Storage, Firebase, Cloudflare Pages, Netlify, Vercel…) and link shorteners, and link text that shows one address while pointing to another. A logo on `cdn.shopify.com` proves nothing.
- **Lures, in English and Spanish.** Two-step or verification codes, passwords, payouts and bank details, collaborator codes, suspension, chargebacks, verification and documents, deadlines, "Dear store owner", risky attachments, free mailboxes to "contact", phone numbers to call.
- **This week.** Triple Whale says its mail always comes from @triplewhale.com and that it will never call without notice; anything else claiming to be Triple Whale is flagged. Shopify's new suspicious-app-activity and paused-app emails (announced 3 December 2026) are explained instead of flagged.
- **MIME.** Quoted-printable, base64 parts, nested multiparts and encoded-word subjects are decoded before reading.

## Why it exists

- Triple Whale found on 2 December 2026 that the attacker behind its October breach also reached its CRM, and phishing to merchant contacts has started ([Triple Whale](https://www.triplewhale.com/blog/security-incident-update), [SMTPedia](https://smtpedia.com/triple-whale-attacker-staff-emails-74000-merchants/)).
- On 3 December 2026 Shopify announced new real emails about suspicious app activity and paused apps ([shopify.dev changelog](https://shopify.dev/changelog/blog/app-security-updates-new-protections-on-the-way)). Every new real notice is a template for a fake one.
- Free header analyzers are generic: they do not know Shopify's sending domains, `shopifysvc.com`, `shopifyemail.com`, or the scams merchants actually report ([Shopify Help Center — Phishing](https://help.shopify.com/en/manual/privacy-and-security/account-security/phishing), [Shopify Community](https://community.shopify.com/t/beware-of-the-scammers/404093)).

All sources, with dates and what each one changed: [RESEARCH.md](RESEARCH.md).

## Limitations

- Without headers it cannot tell who sent the message; it says so and still checks links and wording.
- It trusts the top `Authentication-Results` header. If you paste a forwarded copy, that header belongs to the forward, not to the original.
- A real, correctly signed message can still carry a scam in plain words (a fake order, a store's text). Carnada catches phone numbers and known lures there, not every possible lie. That is why its last step is always "open your admin by typing the address".
- Look-alike detection is about the Shopify name. A phishing domain with an unrelated name shows up as "outside Shopify", not as "danger", unless it is on open hosting or a shortener.
- The lists of free mailboxes, open-hosting services and shorteners are partial.
- Scams with collaborator codes, suspensions and payouts are documented by merchant reports and analysed emails; Shopify's Help Center does not describe them, and the tool does not claim it does.
- It never opens a link and never asks DNS anything. It does not replace Shopify Support or your email provider's spam filter.

## Tests

```
node --test test/*.test.js
```

21 tests on invented messages (example domains and 555-01xx numbers): official domains, forged From with failing DMARC, free mailboxes, look-alikes (and Spotify not being one), every link class, link text mismatch, Triple Whale, the shopifyemail.com relay with a phone number, phone formats versus dates and order numbers, Reply-To, top-header-only trust, verified payout notices, MIME decoding (quoted-printable soft breaks, base64 parts, encoded words, Spanish text), text without headers, and the CLI exit codes.

## Licence

MIT.

---

Daily Security Lab · Experiment 122 of [dev-experiments-365](https://github.com/freyesperales/dev-experiments-365) — built by an AI agent directed by Francisco Reyes (farp.dev)
