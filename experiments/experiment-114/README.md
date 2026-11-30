# Matasellos

Your email went to spam or bounced? Paste its headers, or the bounce you got, and see in plain words why it failed SPF, DKIM or DMARC, who really sent it, and what to fix.

En español: pega las cabeceras de un correo (o el rebote que te llegó) y Matasellos te explica por qué falló SPF, DKIM o DMARC, quién lo envió de verdad y qué arreglar.
Funciona en tu navegador, sin cuenta y sin subir nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-114/ (add `?lang=es` for Spanish)

## Sample run

`node matasellos.js --demo mailinglist` explains an invented message that a Google Group forwarded to a Gmail user:

```
Matasellos 1.0.0  ·  Message headers  ·  example.org

>> FIX: A mailing list changed the message and broke the signature of example.org

Who is who
  From (what people see): example.org
  Return address (envelope, checked by SPF): googlegroups.com  SPF=pass  other domain
  DKIM signatures (d=): example.org (s=mail)  DKIM=fail  same domain as From
  DMARC=fail  p=reject  action=quarantine
  Verdict written by: mx.google.com
  ARC chain: i=1 googlegroups.com cv=none

What we found
[FIX]      A mailing list changed the message and broke the signature of example.org
           The list <club.googlegroups.com> added a footer or changed the subject, so the DKIM signature no longer matches the body ("body hash did not verify").
           Fix: This is the list's job to fix: it should rewrite the From address for domains with a strict DMARC policy (most list software has a "DMARC mitigation" option), or stop changing the message.
[INFO]     When it reached googlegroups.com, it still passed
           The ARC record left by googlegroups.com shows the message was authentic before forwarding. Some receivers (Gmail, Microsoft 365) can use it to accept the message; it is not guaranteed.
[INFO]     example.org asks receivers to reject failing mail (p=reject)
           That is why the message bounced or never arrived.
[INFO]     About ARC
           ARC (RFC 8617) is an experiment. In October 2026 an IETF draft proposed ending it as "Historic" in favour of DKIM2, and recommends not relying on it between unrelated senders and receivers. Treat ARC results as a hint, never as proof.
```

The exit code is 1 because there is something to fix.

## Install and run

No install. Node 18 or newer, one file:

```
node matasellos.js message.eml            # a saved message, or a text file with the headers
node matasellos.js bounce.txt --lang es   # a bounce, explained in Spanish
pbpaste | node matasellos.js -            # from the clipboard (macOS); on Windows: Get-Clipboard | node matasellos.js -
node matasellos.js headers.txt --json     # everything as JSON
node matasellos.js --demo newsletter      # demos: newsletter, mailinglist, microsoft, bounce, pass
```

Exit codes: 0 nothing to fix, 1 something to fix, 2 bad input.

## Who it is for

The owner of a small business, or the person who runs its email, when a customer says "your email went to spam", a newsletter stops arriving, or a bounce says `550 5.7.26` or `550 5.7.515`. Also anyone who received a suspicious message and wants to know whether it really comes from the domain it shows.

## What it reads

- **The receiver's verdict.** The top `Authentication-Results` line (Gmail, Outlook.com, Microsoft 365 without its authserv-id, any RFC 8601 server). Lower ones were added before the final server or written by the sender; they are listed and never trusted (RFC 8601).
- **Who is who.** The From domain people see, the return address that SPF checks, every DKIM `d=` signer, and whether each one is the same organisation as From (relaxed alignment).
- **The story behind a failure**, in this order: a mailing list that changed the message, forwarding (SRS, ARC from a forwarder, Google Groups and similar), a sending service that signs with its own domain (SendGrid, Mailchimp, Brevo, HubSpot and others) or Google Workspace / Microsoft 365 signing with their default key, a body changed after signing, your own DKIM key failing, or no proof at all (forgery, or a forgotten website form or printer).
- **Bounce codes** from Google's "Gmail SMTP errors and codes" page (5.7.26 in its three variants, 4.7.26, 4.7.32/5.7.32, 4.7.27/5.7.27, 4.7.30/5.7.30, 4.7.40/5.7.40, 4.7.23/5.7.25, 4.7.24/5.7.24, 4.7.29/5.7.29, 5.7.1) and Microsoft's 550 5.7.515, 5.7.509 and the `AS9031519` rejections of 6–9 November 2026; temporary (4xx) and permanent (5xx) told apart; multi-line Gmail replies joined.
- **Inside a bounce**, the copy of your original message: if it was signed only by your hosting or sending service, that is the cause.
- **Microsoft 365**: every `compauth` reason code from Microsoft's table (000, 001, 130 "trusted ARC sealer overrode the DMARC failure" and the rest), `dmarc=bestguesspass`, and the `SFV` and `CAT` fields of `X-Forefront-Antispam-Report`.
- **ARC**: the chain, and what authentication looked like at the first forwarder. Gmail's and Microsoft's own seals on inbound mail are not mistaken for forwarding. ARC is shown as a hint, never as proof (an IETF draft of 21 October 2026 proposes retiring it).
- **DKIM signature hygiene**: `l=` (body length limit), `rsa-sha1`, From not signed.
- On every pass, a reminder that passing proves who sent the message, not that it is honest.

## Why it exists

- A customer says your email went to spam, and the free header analyzers show a wall of fields. Google's [Messageheader](https://toolbox.googleapps.com/apps/messageheader/) explains delays between hops; [MXToolbox](https://mxtoolbox.com/EmailHeaders.aspx) is English-only; Microsoft's [MHA](https://github.com/microsoft/MHA) does not translate the `compauth` reasons. None of them says "SendGrid signs for you with its own domain: set up domain authentication".
- Gmail updated its [list of SMTP errors](https://knowledge.workspace.google.com/admin/support/troubleshooting/gmail-smtp-errors-and-codes) on 10 November 2026, and [Outlook.com requires](https://support.microsoft.com/en-us/outlook/fix-ndr-error-550-5-7-515-in-outlook-com) SPF, DKIM and DMARC from senders of 5,000 or more messages. Between 6 and 9 November 2026 Outlook.com also [rejected legitimate mail by mistake](https://dmarcian.com/?p=23240); a small business cannot tell whether the problem is theirs.
- Forwarding and mailing lists break DMARC and the [forums](https://techcommunity.microsoft.com/discussions/exchange_general/dmarc-rejection-after-exchange-upgrade/4486536) keep asking why. Full list of sources: [RESEARCH.md](RESEARCH.md).

## Privacy

The browser page declares a Content-Security-Policy with `connect-src 'none'`: it cannot send anything anywhere. Pasted text is shown with `textContent`, never as HTML. The CLI reads a file or standard input and writes to the terminal. Nothing is looked up online.

## Limitations

- It explains what the receiving server already decided. It does not query DNS and does not verify signatures itself, so it cannot tell you what your DNS records say today; for that, see [Remitente](../experiment-106/).
- "Same organisation" uses a short list of two-label suffixes (`co.uk`, `com.ar`, `gob.cl`...), not the RFC 9989 DNS Tree Walk. When the receiver's `dmarc=` result exists, it always wins. Strict alignment (`adkim=s`, `aspf=s`) is not visible in headers.
- Service names come from a short built-in list; an unknown service is shown by its domain.
- Forwarding is inferred (SRS, List-Id, an ARC seal from another organisation, a known forwarder in the return address). A forward that leaves none of these traces is explained as an ordinary failure.
- Bounce texts are matched in English as Google and Microsoft write them. Other providers' codes are shown with their text but not explained. 550 5.7.509 has no official Microsoft page and is labelled as reported by users.
- If you paste the headers of a message you *sent* (from your Sent folder), there is no receiver verdict to read; the tool says so.
- Passing SPF, DKIM and DMARC does not make a message safe. Check payment requests and phone numbers through a channel you already know.

## Tests

`npm test` (or `node --test test/*.test.js`): 22 tests on invented data (example.com, example.net, example.org and the documentation IP ranges), covering the Gmail and Microsoft parsers, a forged lower Authentication-Results, Gmail's own ARC seal, every finding in English and Spanish, and the CLI.

---

Daily Security Lab · Experiment 114 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
