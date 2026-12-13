# Candado 1.1

Will your website's padlock keep working? Version 1.1 knows the certificates that last 6 days and the CAA settings that start blocking renewals on 15 March 2027.

En español: escribe tu dominio y revisa el certificado (vencimiento y renovación), los registros CAA, DNSSEC y security.txt, con el arreglo exacto para cada problema.
La versión 1.1 mide en horas los certificados de vida corta (ya no los marca como «por vencer» el día en que se emiten) y revisa `accounturi` y `validationmethods` de CAA, que todas las autoridades certificadoras deberán respetar desde el 15-03-2027. Corre en tu navegador, sin cuenta.

**Live demo (runs in your browser):** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-126/ — add `?d=yourdomain.com` to share a check.

Maintenance release of [Candado 1.0 (experiment 102)](../experiment-102/).

## What is new in 1.1

- **6-day certificates are no longer "expiring".** Let's Encrypt's `shortlived` profile issues certificates that last 160 hours ([profiles](https://letsencrypt.org/docs/profiles/)). Candado 1.0 used fixed thresholds (high under 7 days), so every one of them was a serious finding on the day it was issued, the same false alarm users report in Uptime Kuma ([issue #6821](https://github.com/louislam/uptime-kuma/issues/6821), open since January 2026). Now the thresholds follow the certificate's own lifetime: high under min(7 days, a sixth of the lifetime), medium under min(14 days, a quarter). A 90-day certificate is judged exactly as before; a 160-hour one is high only when under ~27 hours remain without a newer certificate, and the report speaks in hours.
- **The profile is named** (shortlived, tlsserver, classic) and the Let's Encrypt note now gives the real calendar: 64 days by default from 2027-02-10, the last 90-day certificates expire on 2027-05-11, renew at about two thirds of the lifetime or when ARI says ([Let's Encrypt, 2026-10-07](https://letsencrypt.org/2026/10/07/64-day-certs)). No calendar reminder for certificates under 10 days: at that pace you need monitoring, not a calendar.
- **CAA `accounturi` and `validationmethods` (RFC 8657).** From **2027-03-15 every CA must apply them** ([Baseline Requirements 2.3.2, section 4.2.2.1.2, ballot SC098](https://raw.githubusercontent.com/cabforum/servercert/main/docs/BR.md)); today only some do. A wrong value that is silently ignored now will block renewals that day. Candado flags, with the exact fix:
  - `accounturi` repeated in one record, malformed, pointing to Let's Encrypt **staging**, or to **another CA's** account: RFC 8657 makes such a record unsatisfiable ([RFC 8657 section 3](https://www.rfc-editor.org/rfc/rfc8657.txt));
  - a pinned account next to a plain record for the same CA, which protects nothing; on Cloudflare with Universal SSL, Cloudflare adds such records itself and the dashboard does not show them ([Cloudflare docs](https://developers.cloudflare.com/ssl/edge-certificates/caa-records/));
  - an empty or spaced `validationmethods`, and a list with no method Let's Encrypt recognises (`http-01`, `dns-01`, `tls-alpn-01`, per [its CAA page](https://letsencrypt.org/docs/caa/));
  - account or method limits on other CAs that may be ignored today but must be honoured from 2027-03-15;
  - a correctly pinned Let's Encrypt account, explained as information: `certbot renew --dry-run` uses a staging account and will fail with "CAA record … prevents issuance" ([forum example](https://community.letsencrypt.org/t/caa-record-prevents-issuance/228082)), and a new server or hosting panel must be added to CAA first.
- **The cross-check knows it:** when such a record is the only one for the CA that renews you, Candado says your current certificate cannot be renewed and until when it keeps working.

## Sample run

`params.example.com` is an invented domain with four RFC 8657 mistakes (offline fixtures, `--now 2026-12-13`):

```text
$ node candado.js params.example.com --zone fixtures/params-zone.json --ct fixtures/params-ct.json \
                  --security-txt fixtures/good-security.txt --now 2026-12-13T12:00:00Z
Candado 1.1.0 — params.example.com   grade F (0/100)   5 DNS queries

DNSSEC  off
CAA     0 issue "letsencrypt.org; accounturi=https://acme-staging-v02.api.letsencrypt.org/acme/acct/987654" | 0 issue "pki.goog; accounturi=https://acme-v02.api.letsencrypt.org/acme/acct/111" | 0 issue "sectigo.com; accounturi=https://acme.sectigo.com/v2/account/abc123" | 0 issuewild "letsencrypt.org; validationmethods=dns-persist-01" | 0 iodef "mailto:security@params.example.com"
Cert    Let's Encrypt (profile classic), issued 2026-10-20, expires 2027-01-18 (35 days left, 90-day lifetime)
        CAs seen in CT: Let's Encrypt
security.txt  mailto:security@example.org  Expires 2027-09-30

[HIGH  ] CAA: CAA at params.example.com ties Let's Encrypt to a staging (test) account: https://acme-staging-v02.api.letsencrypt.org/acme/acct/987654. Real certificates come from production accounts, so every real renewal is refused.
         Fix: Replace it with the production account (https://acme-v02.api.letsencrypt.org/acme/acct/<number>). If you also test with --dry-run, keep a second record for the staging account.
[HIGH  ] CAA: CAA at params.example.com authorises "pki.goog" but its accounturi is a Let's Encrypt account (https://acme-v02.api.letsencrypt.org/acme/acct/111). RFC 8657: an account of another CA makes the record unsatisfiable; today the CA may ignore it, but every CA must honour it from 2027-03-15 (CA/Browser Forum ballot SC098), and then renewals are refused.
         Fix: Probably copied from a Let's Encrypt record. Use the account URL of pki.goog, or remove accounturi from this line.
[HIGH  ] CAA: CAA at params.example.com lets Let's Encrypt validate only with dns-persist-01, and Let's Encrypt documents only http-01, dns-01 and tls-alpn-01 for this parameter. Renewals are likely refused now.
         Fix: Use a method Let's Encrypt recognises, the one your client uses, for example: 0 issuewild "letsencrypt.org; validationmethods=dns-01"
[HIGH  ] CAA: Because of that, your current certificate from Let's Encrypt cannot be renewed. It keeps working until 2027-01-18.
         Fix: Fix the CAA parameter above first; the renewal will then work again on its own.
[HIGH  ] CAA: Because of that, your current wildcard certificate from Let's Encrypt cannot be renewed. It keeps working until 2027-01-18.
         Fix: Fix the CAA parameter above first; the renewal will then work again on its own.
[MEDIUM] CAA: CAA at params.example.com limits "sectigo.com" to one account (https://acme.sectigo.com/v2/account/abc123). Today that CA may not apply it, so a wrong value goes unnoticed; from 2027-03-15 every CA must apply it (CA/Browser Forum ballot SC098) and a wrong value blocks renewals.
         Fix: Confirm with sectigo.com (or your hosting) that this is the account that renews your certificate, before 2027-03-15.
[LOW   ] security.txt: Canonical points to another site (https://example.org/.well-known/security.txt). Copied from another domain?
[INFO  ] DNSSEC: DNSSEC is off. It is optional; it stops forged DNS answers. If your DNS provider offers it with one click (Cloudflare, many registrars) it is worth turning on; if not, it is fine to leave it off.
[INFO  ] Certificate: Let's Encrypt stopped sending expiry emails on 2025-06-04, and its default certificates drop from 90 to 64 days on 2027-02-10 (the last 90-day ones expire on 2027-05-11) and to 45 days on 2028-02-16. Nobody will warn you if renewal breaks, and a renewal job that runs every 60 days will stop being enough.
         Fix: Let your client renew at about two thirds of the lifetime, or when ARI says (Let's Encrypt's own advice), not on a fixed date. Add an expiry check to your calendar (the .ics button) or run this tool monthly.

Suggested CAA records (compare with yours):
  params.example.com. CAA 0 issue "letsencrypt.org"
  params.example.com. CAA 0 iodef "mailto:security@params.example.com"
```

A healthy 160-hour certificate: 1.0 graded this **C** with a high "expires in 6 days" finding; 1.1 grades it A+ (excerpt):

```text
$ node candado.js short.example.net --zone fixtures/short-zone.json --ct fixtures/short-ct.json \
                  --security-txt fixtures/good-security.txt --now 2026-11-18T12:00:00Z
Candado 1.1.0 — short.example.net   grade A+ (97/100)   5 DNS queries

DNSSEC  off
CAA     0 issue "letsencrypt.org; accounturi=https://acme-v02.api.letsencrypt.org/acme/acct/1234567890; validationmethods=http-01,dns-persist-01" | 0 iodef "mailto:security@short.example.net"
Cert    Let's Encrypt (profile shortlived), issued 2026-11-17 20:00, expires 2026-11-24 12:00 UTC (144 hours left, 160-hour lifetime)
```

## Run

```sh
node candado.js yourbusiness.com --lang es
node candado.js yourbusiness.com [--json] [--ics reminder.ics] [--fail-on high|medium|low|never] [--no-fetch]
npm test        # 24 tests, node:test, no install step
```

Node 18+, zero dependencies. Exit codes: `0` ok, `1` findings at or above `--fail-on` (default `high`), `2` usage or DNS error. If a proxy or antivirus inspects HTTPS on your computer, run it as `node --use-system-ca candado.js ...`. Offline mode for tests and CI: `--zone zone.json --ct crtsh.json --security-txt file.txt --now 2026-11-18`.

## Who it is for

The owner of a small business, or the person who runs its website, shop or hosting panel. You do not need to know what CAA or DNSSEC mean: every finding says what breaks, for whom, and the exact line to change.

## What it checks

- **Certificate (from Certificate Transparency, via crt.sh):** the newest valid certificate for your domain, days left, whether automatic renewal looks stuck (no new certificate after about two thirds of its life), certificates with long lifetimes that are renewed by hand (capped at 200 days today, 100 days from 2027-03-15, 47 days from 2029-03-15), and an `.ics` calendar reminder 10 days before expiry. **1.1:** thresholds follow the certificate's own lifetime, short-lived certificates are shown in hours, the Let's Encrypt profile is named, and no reminder is offered for certificates under 10 days. BIMI mark certificates (VMC) are ignored.
- **CAA (RFC 8659):** finds the CAA set that applies (climbing to parent domains like a CA does), and flags issuer names that no CA uses (checked against the official CCADB list, with a "did you mean" suggestion such as `actalis.com` → `actalis.it`), values with extra quotes, critical unknown tags that stop all issuance, bad `iodef`, and a failed CAA lookup. **1.1:** the RFC 8657 parameters `accounturi` and `validationmethods` (see below). **Then it checks that your CAA allows the CA that issued your current certificate** (normal and wildcard): if not, your next renewal will be refused. It writes CAA records for you from the CAs you actually use.
- **DNSSEC:** signed and validating; broken (validating resolvers say SERVFAIL but the name resolves with validation off, the classic "DS left at the registrar after changing DNS provider"), with the resolver's Extended DNS Error; signed but DS missing at the registrar; off (optional).
- **security.txt (RFC 9116):** `Contact` present and a URI, `Expires` present, once, valid, not expired and less than a year ahead, a `Canonical` copied from another site, HTML served instead of the file, PGP-signed files. It gives you a ready template.

## Why it exists

- Let's Encrypt stopped sending expiry emails on 2025-06-04 ([announcement](https://letsencrypt.org/2025/01/22/ending-expiration-emails/)), and in its community forum people still find out about a broken renewal only when the site is down ([example, April 2026](https://community.letsencrypt.org/t/getting-an-email-when-certificates-are-about-to-expire/246540)).
- Certificate lifetimes are shrinking to 47 days by 2029 ([CA/Browser Forum ballot SC-081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/), [Baseline Requirements 2.3.2](https://cabforum.org/working-groups/server/baseline-requirements/requirements/)). Anything renewed by hand will break.
- Real CAA mistakes block renewals: a wrong issuer name ([`actalis.com` instead of `actalis.it`](https://community.letsencrypt.org/t/blocking-caa-record-s-found-on-one-or-more-of-the-specified-domains/245743)) or extra quotes ([forum thread](https://community.letsencrypt.org/t/acme-challenge-wont-complete-until-permissive-caa-dns-record-is-deleted/241173)). Existing tools check CAA, DNSSEC, certificates and security.txt separately, mostly in English, often server-side; none of the nine we reviewed cross-checks your CAA against the CA that renews you. Research for 1.0 (30 sources) is in [experiment 102](../experiment-102/RESEARCH.md); for 1.1 (26 sources) in [RESEARCH.md](RESEARCH.md).

## Privacy and safety

Passive and read-only. The browser demo asks public DNS (Cloudflare DNS-over-HTTPS, Google as fallback) and crt.sh about the domain you type; nothing else leaves your computer, there is no server and no account. The CLI also makes one GET to `https://yourdomain/.well-known/security.txt` (skip it with `--no-fetch`). Use it on your own domains or ones you manage.

## Limitations

- Certificate Transparency shows what was **issued**, not what your server **sends**. A server can still send an old certificate after a renewal; look at the padlock in your browser if in doubt.
- crt.sh is a free public service and is often slow or down (it returned 502 during development). When it does not answer, the certificate and cross-checks are skipped with a note; try again later.
- The CA-to-CAA mapping covers the ~30 CAs that issue most website certificates (taken from the CCADB list on 2026-11-18). For other CAs the tool says it cannot tell instead of guessing. If your hosting or CDN uses several CAs (Cloudflare does), your CAA must allow all of them.
- DNSSEC checks rely on the answer of public validating resolvers (AD flag, SERVFAIL, `cd=true`); they do not replace a full chain analysis like DNSViz.
- Browsers cannot read another site's security.txt (CORS): in the demo you paste it.
- Only the domain and `www.` are cross-checked; other subdomains need their own run.
- 1.1: the profile name is inferred from the lifetime (160 hours, 45, 64 or 90 days) for Let's Encrypt only. Candado does not query ARI (the renewal window the CA suggests); it uses the two-thirds rule Let's Encrypt gives for clients without ARI.
- 1.1: which CAs other than Let's Encrypt already apply `accounturi` and `validationmethods` before 2027-03-15 was not verified, so for them Candado says "may ignore it today". It cannot tell which validation method or account your host really uses: it checks the records, not your hosting.
- 1.1: Let's Encrypt's CAA page lists only `http-01`, `dns-01` and `tls-alpn-01` for `validationmethods`. Whether it accepts `dns-persist-01` there was not confirmed in a primary source; Candado reports it as "not listed", and as likely refused only when no listed method remains.


## Tests

`npm test`: 24 tests (15 from 1.0, 9 new), Node's built-in runner, local fixtures only. The browser demo was checked by serving the folder locally and feeding it the same fixtures in place of DNS and crt.sh: the healthy 160-hour certificate renders A+ with no calendar button, a stuck one renders a high finding in hours, and the RFC 8657 fixture renders the five high findings above; no console errors.

---
Daily Security Lab · Experiment 126 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
