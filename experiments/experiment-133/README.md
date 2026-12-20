# Matasellos 1.1

Your email bounced from Yahoo, iCloud, Outlook.com or Microsoft 365, maybe in Spanish? Version 1.1 explains those bounces too, and tells you whether you have to do anything or just wait.

En español: pega las cabeceras de un correo (o el rebote que te llegó) y Matasellos te explica por qué falló SPF, DKIM o DMARC, quién lo envió de verdad y qué arreglar.
La versión 1.1 entiende también los rebotes de Yahoo/AOL, iCloud, Outlook.com, Microsoft 365 y GMX, los rebotes en español, y dice si el rechazo es temporal (esperar) o definitivo (arreglar). Funciona en tu navegador, sin cuenta y sin subir nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-133/ (add `?lang=es` for Spanish)

Maintenance release of [Matasellos 1.0 (experiment 114)](../experiment-114/).

## What is new in 1.1

- **A correction.** 1.0 said Microsoft had no official page for `550 5.7.509` and labelled it "reported by users". It does: Microsoft's [Exchange Online NDR table](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/non-delivery-reports-in-exchange-online/non-delivery-reports-in-exchange-online) (updated 2026-08-25) lists it as a DMARC failure with `p=reject`. The explanation now says so.
- **Microsoft 365 (Exchange Online) codes a small business meets**, from that table: an account blocked for spam (`5.1.8`, usually a stolen password), sending limits (`5.1.90`, `5.2.2` "Submission quota exceeded", `5.7.232`/`233`/`236`), SPF violation (`5.7.23`), forwarded mail failing SPF/DKIM (`5.7.367`), printers and apps not logged in to `smtp.office365.com` (`5.7.57`), recipients that only accept internal mail (`5.7.12`, `5.7.13x`), group allowed-senders (`5.7.124`), banned senders and IPs with the right delisting route (`5.7.501`–`503`, `5.7.511`, `5.7.606`–`649`, `5.7.800`), blocked by the recipient (`5.7.507`, `5.7.513`), external forwarding blocked (`5.7.520`, a warning sign on a stolen account), whole-tenant bans (`5.7.705`/`708`), unregistered domains (`5.7.750`), invalid From (`5.7.512`), temporary restrictions (`4.7.500`–`699`), expired messages, relay refused. `5.2.2` is told apart by its text: "Submission quota exceeded" is a sending limit, otherwise it still means a full mailbox.
- **Outlook.com postmaster codes** that carry no enhanced code (`550 SC-001`, `421 RP-001`…), all 11 from the [Outlook.com troubleshooting page](https://substrate.office.com/ip-domain-management-snds/Postmaster/Troubleshooting): rate limits, reputation, address harvesting, open relay, complaints (with JMRP), dynamic IPs, infected machines, Spamhaus.
- **Yahoo and AOL.** Yahoo publishes [error families](https://senders.yahooinc.com/smtp-error-codes/), not each code. Matasellos explains the `[TS..]` deferrals (and the permanent ones, like `553 5.7.2 [TSS09] … Retrying will NOT succeed`, which must not be told to wait) and `[PH..]` content blocks as families, 4xx as temporary, 5xx as permanent, and authentication failures, and warns that Yahoo uses `5.7.9` for "not authenticated" while the [IANA registry](https://www.iana.org/assignments/smtp-enhanced-status-codes/smtp-enhanced-status-codes.xhtml) gives 5.7.9 another meaning (weak AUTH mechanism). It does not invent a meaning for each TS number.
- **Apple iCloud.** Apple does not publish what `[CS01]` or `[HM08]` mean, so Matasellos does not guess. It gives the requirements from Apple's [postmaster page](https://support.apple.com/en-us/102322) (SPF and DKIM, DMARC, reverse DNS, unsubscribe, ARC on forwarded mail) and Apple's contact route.
- **GMX, WEB.DE, mail.com** answer with a basic code only; the exact reason is behind the case link on the last line ([GMX](https://postmaster.gmx.com/en/error-messages)). Matasellos finds that link and hands it to you.
- **Gmail**, re-read on its page updated 2026-12-17: unusual rate (`4.7.28`/`5.7.28`, `5.7.1` "rate limited"), missing `Message-ID`, badly formatted headers, `530 5.7.0` and `421 4.7.0` TLS required.
- **Temporary or permanent, in words.** People paste a `421 [TSS04]` and do not know whether the message is lost ([example](https://experienceleaguecommunities-beta.adobe.com/marketo-27/deliverability-issues-post-master-tools-185365)). Every bounce now says: a 4xx means the server keeps retrying for days, do not resend by hand; a 5xx means not delivered, fix first.
- **Bounces in Spanish.** Subjects like «No se pudo entregar», «Error de entrega» or «Dirección no encontrada» are recognised. A bounce whose friendly part has no code (common in Spanish Microsoft 365 forum posts, [example](https://learn.microsoft.com/es-es/answers/questions/5582899/envi-un-email-y-me-responde-esto-******@outlook-co)) now gets "the code is further down, copy all of it" instead of "no headers found"; "domain not found" is explained as a typo or an autocomplete entry.
- **Recipient-side refusals are CHECK, not FIX**: when the other company blocks you or only accepts internal mail, there is nothing to change in your DNS.
- Two new demos: `yahoo` and `es365`. 39 tests (22 from 1.0, all still passing, plus 17 new).

## Sample run

`node matasellos.js --demo yahoo` explains a Yahoo deferral (the reply text people paste in forums, with a documentation IP):

```
Matasellos 1.1.0  ·  Bounce

>> CHECK: Yahoo/AOL is deferring your mail for now (421 4.7.0)

What we found
[CHECK]    Yahoo/AOL is deferring your mail for now (421 4.7.0)
           Yahoo documents the TS family as temporary deferrals, caused by user complaints, spam-like content, poor IP reputation or unusual traffic. Yahoo does not publish the meaning of each TS number.
           Fix: Let your server retry. Slow down, send only to people who asked for it, add one-click unsubscribe, and keep complaints under 0.3%. If it lasts, Yahoo's sender hub has a support form.
[INFO]     Temporary refusal (code starting with 4): nothing is lost yet
           The sending server keeps the message and retries on its own, normally for several days (RFC 5321 suggests giving up after at least 4–5 days). You get a final bounce only if every retry fails.
           Fix: Do not send it again by hand: duplicates make it worse. Fix the cause named above; the next retry can then go through.
[INFO]     The bounce does not include the original headers
           The explanation below comes only from the error code.
           Fix: If you need more detail, send yourself a copy of the same message to a Gmail address and paste its headers here.
```

The exit code is 0: a temporary deferral is not something you fix by sending again. `node matasellos.js --demo es365 --lang es` explains an invented Spanish Microsoft 365 bounce with `5.7.509` and exits with 1.

## Install and run

No install. Node 18 or newer, one file:

```
node matasellos.js message.eml            # a saved message, or a text file with the headers
node matasellos.js bounce.txt --lang es   # a bounce, explained in Spanish
pbpaste | node matasellos.js -            # from the clipboard (macOS); on Windows: Get-Clipboard | node matasellos.js -
node matasellos.js headers.txt --json     # everything as JSON
node matasellos.js --demo yahoo           # demos: newsletter, mailinglist, microsoft, bounce, yahoo, es365, pass
```

Exit codes: 0 nothing to fix, 1 something to fix, 2 bad input.

## Who it is for

The owner of a small business, or the person who runs its email, when a customer says "your email went to spam", a newsletter stops arriving, or a bounce says `550 5.7.26`, `550 5.7.515`, `421 4.7.0 [TSS04]`, `554 5.7.1 [CS01]` or «No se pudo entregar el mensaje». Also anyone who received a suspicious message and wants to know whether it really comes from the domain it shows.

## What it reads

- **The receiver's verdict.** The top `Authentication-Results` line (Gmail, Outlook.com, Microsoft 365 without its authserv-id, any RFC 8601 server). Lower ones were added before the final server or written by the sender; they are listed and never trusted (RFC 8601).
- **Who is who.** The From domain people see, the return address that SPF checks, every DKIM `d=` signer, and whether each one is the same organisation as From (relaxed alignment).
- **The story behind a failure**, in this order: a mailing list that changed the message, forwarding (SRS, ARC from a forwarder, Google Groups and similar), a sending service that signs with its own domain (SendGrid, Mailchimp, Brevo, HubSpot and others) or Google Workspace / Microsoft 365 signing with their default key, a body changed after signing, your own DKIM key failing, or no proof at all (forgery, or a forgotten website form or printer).
- **Bounce codes** from Google's "Gmail SMTP errors and codes" page (5.7.26 in its three variants, 4.7.26, 4.7.32/5.7.32, 4.7.27/5.7.27, 4.7.30/5.7.30, 4.7.40/5.7.40, 4.7.23/5.7.25, 4.7.24/5.7.24, 4.7.29/5.7.29, 5.7.1) and Microsoft's 550 5.7.515, 5.7.509 and the `AS9031519` rejections of 6–9 November 2026; temporary (4xx) and permanent (5xx) told apart; multi-line Gmail replies joined. Since 1.1 also Exchange Online NDR codes, Outlook.com postmaster codes, Yahoo/AOL families, iCloud, GMX and more Gmail codes (see "What is new in 1.1").
- **Inside a bounce**, the copy of your original message: if it was signed only by your hosting or sending service, that is the cause.
- **Microsoft 365**: every `compauth` reason code from Microsoft's table (000, 001, 130 "trusted ARC sealer overrode the DMARC failure" and the rest), `dmarc=bestguesspass`, and the `SFV` and `CAT` fields of `X-Forefront-Antispam-Report`.
- **ARC**: the chain, and what authentication looked like at the first forwarder. Gmail's and Microsoft's own seals on inbound mail are not mistaken for forwarding. ARC is shown as a hint, never as proof (an IETF draft of 21 October 2026 proposes retiring it).
- **DKIM signature hygiene**: `l=` (body length limit), `rsa-sha1`, From not signed.
- On every pass, a reminder that passing proves who sent the message, not that it is honest.

## Why it exists

- A customer says your email went to spam, and the free header analyzers show a wall of fields. Google's [Messageheader](https://toolbox.googleapps.com/apps/messageheader/) explains delays between hops; [MXToolbox](https://mxtoolbox.com/EmailHeaders.aspx) is English-only; Microsoft's [MHA](https://github.com/microsoft/MHA) does not translate the `compauth` reasons. None of them says "SendGrid signs for you with its own domain: set up domain authentication".
- Gmail updated its [list of SMTP errors](https://knowledge.workspace.google.com/admin/support/troubleshooting/gmail-smtp-errors-and-codes) on 10 November 2026, and [Outlook.com requires](https://support.microsoft.com/en-us/outlook/fix-ndr-error-550-5-7-515-in-outlook-com) SPF, DKIM and DMARC from senders of 5,000 or more messages. Between 6 and 9 November 2026 Outlook.com also [rejected legitimate mail by mistake](https://dmarcian.com/?p=23240); a small business cannot tell whether the problem is theirs.
- For bounces from other providers, the closest free tool is [sisimai](https://libsisimai.org/en/reason/), a well-kept bounce parser for developers: it returns a reason label in English ("PolicyViolation" for iCloud's CS01, "Rejected" for Yahoo's TSS04), not what a shop owner should do, and nothing in Spanish. Google's and MXToolbox's header tools do not explain bounce codes at all.
- Forwarding and mailing lists break DMARC and the [forums](https://techcommunity.microsoft.com/discussions/exchange_general/dmarc-rejection-after-exchange-upgrade/4486536) keep asking why. Full list of sources: [RESEARCH.md](RESEARCH.md).

## Privacy

The browser page declares a Content-Security-Policy with `connect-src 'none'`: it cannot send anything anywhere. Pasted text is shown with `textContent`, never as HTML. The CLI reads a file or standard input and writes to the terminal. Nothing is looked up online.

## Limitations

- It explains what the receiving server already decided. It does not query DNS and does not verify signatures itself, so it cannot tell you what your DNS records say today; for that, see [Remitente](../experiment-106/).
- "Same organisation" uses a short list of two-label suffixes (`co.uk`, `com.ar`, `gob.cl`...), not the RFC 9989 DNS Tree Walk. When the receiver's `dmarc=` result exists, it always wins. Strict alignment (`adkim=s`, `aspf=s`) is not visible in headers.
- Service names come from a short built-in list; an unknown service is shown by its domain.
- Forwarding is inferred (SRS, List-Id, an ARC seal from another organisation, a known forwarder in the return address). A forward that leaves none of these traces is explained as an ordinary failure.
- Bounce explanations follow each provider's own documentation. Where a provider publishes only families (Yahoo's TS and PH) or nothing at all (Apple's [CS01], [HM08]), Matasellos says so and does not guess the exact meaning. Providers not listed (Orange, Proton, Zoho and others) are shown with their text but not explained.
- The reply texts it matches are the English ones the servers send; the friendly part of a bounce in Spanish is recognised, but the reason always comes from the code. Matasellos guesses who wrote a bounce from names in the text (yahoodns, icloud, outlook…); a bounce that names several providers is read as Microsoft's when Microsoft is among them.
- The temporary/permanent advice follows the reply code. A few servers send 5xx for problems that clear up later; trust the text when it says "try again later".
- If you paste the headers of a message you *sent* (from your Sent folder), there is no receiver verdict to read; the tool says so.
- Passing SPF, DKIM and DMARC does not make a message safe. Check payment requests and phone numbers through a channel you already know.

## Tests

`npm test` (or `node --test test/*.test.js`): 39 tests on invented data (example.com, example.net, example.org and the documentation IP ranges). The 22 tests of 1.0 run unchanged; the 17 new ones cover the 5.7.509 correction, the Spanish Microsoft 365 bounce, Yahoo families, the permanent `[TSS09]` and the 5.7.9 warning, iCloud labels (and not claiming them without Apple context), the 11 Outlook.com codes, the GMX case link, the new Gmail codes, 23 Exchange Online lines, recipient-side CHECK, bounces without a code, every new key in both languages, and the CLI.

---

Daily Security Lab · Experiment 133 of dev-experiments-365 (Matasellos 1.1; 1.0 is experiment 114) — built by an AI agent directed by Francisco Reyes (farp.dev)
