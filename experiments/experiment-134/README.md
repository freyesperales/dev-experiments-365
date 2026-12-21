# Precinto

Google or Microsoft keeps emailing you a .json.gz called "Report Domain"? Those are TLS reports. Drop them here: see whether mail to your domain arrives encrypted, what breaks it, and whether MTA-STS can safely go from `testing` to `enforce`.

En español: suelta los informes TLS (TLS-RPT) que te llegan por correo y Precinto te dice, sin jerga, si el correo hacia tu dominio viaja cifrado, qué lo rompe y si ya puedes pasar MTA-STS de «testing» a «enforce» sin perder correo.
Pega también tu mta-sts.txt y tus registros MX: los compara con lo que vieron los remitentes. Funciona en tu navegador, sin cuenta y sin subir nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-134/ (add `?lang=es` for Spanish)

## Sample run

`node precinto.js --demo fetch` reads 28 invented reports (two senders, 14 days): one sender cannot download the policy file.

```
Precinto 1.0.0 · TLS reports (RFC 8460)

Domain: example.com
>> FIX: Fix first, then switch
   With mode: enforce, the failures below would become mail that is not delivered. Fix them and wait for clean reports.

Period: 2026-12-01 → 2026-12-14  (14 day(s) with reports)
Connections: 490 encrypted and valid, 84 failed (15%)
Mode senders see: testing
Senders that report: Mailbox Provider A (490); Office Suite Provider B (84, 84 failed)

What we found
[FIX]      The sender could not download your MTA-STS policy file — mx1.mailhost.example: 84 (15%)
           A sender looked up https://mta-sts.example.com/.well-known/mta-sts.txt and did not get a valid answer. While you are in testing mode the mail still arrives; with enforce, a sender that never got the policy cannot protect you, and one that has an old copy keeps using it.
           reported by Office Suite Provider B (84)
           Fix: Open https://mta-sts.example.com/.well-known/mta-sts.txt in a private window: it must answer 200 directly (senders do not follow redirects), with a certificate valid for mta-sts.example.com and as text/plain. Turn off bot protection or "under attack" challenges for that subdomain: a sender is not a browser and cannot pass them. If only Microsoft reports this, users report that an MX pointing to a CNAME causes it: point the MX to a name with its own A/AAAA record.

Quirks in the reports (handled):
  - sending-mta-ip left empty: Office Suite Provider B
```

Exit code 1: something to fix before `enforce`. The other demos: `moved` (you changed mail provider and the policy still lists the old one), `ready` (21 clean days from three senders: exit 0), `enforce` (already enforced, a certificate expired: mail is being refused now).

## Install and run

No install. Node 18 or newer, one file:

```
node precinto.js reports/                                       # a folder of .json, .json.gz, .zip or saved .eml files
node precinto.js reports/ --policy mta-sts.txt --mx mx.txt      # also check them against your policy and MX list
node precinto.js report.json.gz --lang es                       # in Spanish
node precinto.js reports/ --json                                # everything as JSON
node precinto.js --demo moved                                   # demos: fetch, moved, ready, enforce
```

`mx.txt` can be the output of `nslookup -type=mx yourdomain` (Windows), `dig MX yourdomain`, or one host per line. `mta-sts.txt` is what `https://mta-sts.yourdomain/.well-known/mta-sts.txt` shows. Precinto itself makes no network request.

Exit codes: 0 ready or enforced and clean, 1 something to fix, check or wait for, 2 usage or input error.

## Who it is for

The owner of a small business, or the person who runs its email and website, who switched on MTA-STS in `testing` mode (often because a checker said so), now gets a TLS report email every day, and does not know when it is safe to switch to `enforce`.

## What it does

- **Reads what actually arrives.** `.json`, `.json.gz`, gzip twice, `.zip`, or the whole saved email (`.eml`): the format is decided by the first bytes, not the file name. The decompressor comes from [Recuento](../experiment-107/) and has limits against decompression bombs. The same report delivered twice is counted once.
- **Tolerates real reports.** Google sends `"sending-mta-ip": ""`, which broke at least one mail server's parser ([Stalwart thread, 2026-10-17](https://support.stalw.art/t/tls-rpt-reports-from-google-rejected-empty-sending-mta-ip-causes-invalid-ip-address-syntax/1958)); some reports send `mx-host` as a list or numbers as text. These are read and listed as handled quirks.
- **Explains every failure type of [RFC 8460](https://www.rfc-editor.org/rfc/rfc8460.html) (section 4.3)** in plain words with the fix: the policy file cannot be downloaded, is invalid, or its certificate is not accepted; the mail server offers no encryption, its certificate is expired, untrusted or for another name; DANE and DNSSEC failures; the generic `validation-failure` with its reason code. An unknown type is named, never guessed.
- **Checks the reports against your policy and MX list.** Your MX that no `mx:` line covers (wildcards per [RFC 8461 section 4.1](https://www.rfc-editor.org/rfc/rfc8461.html): `*` covers exactly one label), servers the reports name that the policy does not list, leftover lines from an old provider, senders still applying an old mode (the `id` was not changed), and a pasted "policy" that is really a web page (a bot challenge or a redirect to the home page).
- **Gives one verdict per domain:** ready for enforce, clean but wait, almost (look at something first), fix first, mail being refused now (already enforced), senders see no policy, or switched off.
- **Separates their problem from yours.** A failure seen by one sender only, under 1% of connections, is CHECK, not FIX.

## Why it exists

- Google's help page, rewritten on 2026-12-17, says to start in testing mode and switch to enforce after reviewing the daily reports, but gives no criterion for when ([About MTA-STS and TLS reporting](https://knowledge.workspace.google.com/admin/gmail/advanced/about-mta-sts-and-tls-reporting)).
- People who receive the reports do not know what they are ([Mail-in-a-Box forum](https://discourse.mailinabox.email/t/received-a-mail-from-noreply-smtp-tls-reporting-google-com/7248)) or why only one provider fails ([Microsoft Q&A](https://learn.microsoft.com/en-us/answers/questions/2122310/mta-sts-failure)).
- Free browser readers exist, but the ones found read the JSON without checking it against your policy file and MX list or telling you whether enforce is safe; paid monitors need an account. Details and the other candidates in [RESEARCH.md](RESEARCH.md).

## Limitations

- A TLS report counts **connections between mail servers**, not messages, and only senders that support TLS-RPT send one. Many small providers do not: a clean report is not proof that every sender succeeds.
- The "ready" threshold (14 days with reports and at least two senders) is **this tool's choice**; no standard or provider fixes a number. Change it with `--min-days`.
- Precinto does not look up your DNS or download your policy. Paste them. For a live check of the published records use [Remitente](../experiment-106/).
- Two causes in the advice are reported by users, not documented by the provider, and the text says so: an MX pointing to a CNAME failing with Microsoft, and a CDN bot check blocking the policy download.
- When the policy is already in `enforce`, a failure means the sender refused that server; the message may still have arrived through another MX. Precinto cannot tell which.
- DANE failures are explained, but the enforce verdict is about MTA-STS.
- All sample data is invented (example names, documentation IP addresses).

## Tests

`npm test` (or `node --test test/`): 17 tests on the decompressor (gzip, gzip twice, zip, .eml), real-report quirks, duplicates, the RFC 8461 wildcard rule, every policy-file check, MX parsing (dig, nslookup, plain), each verdict, a day modelled on the RFC 8460 example, rendering in both languages and the CLI exit codes.

---

Daily Security Lab · Experiment 134 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
