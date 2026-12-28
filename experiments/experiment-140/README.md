# Apagón

Your scanner, billing program or website sends email through Microsoft 365 with a user name and password? Microsoft starts switching that off at the end of January 2027. See what stops, and which way out fits each one.

En español: pega el informe SMTP AUTH de Exchange, una lista de buzones o la configuración de correo de tu web, y Apagón te dice qué dejará de enviar correo y qué salida le sirve a cada equipo, y cuáles no.
Funciona en tu navegador, sin cuenta y sin subir nada. Las contraseñas pegadas no se muestran ni se guardan.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-140/ (add `?lang=es` for Spanish)

## Sample run

`node apagon.js fixtures/report.csv --answers fixtures/answers.csv` on invented data:

```
Apagón 1.0.0

>> 2 will stop sending email
   Microsoft starts switching off user-name-and-password sending at the end of January 2027, organisation by organisation. Yours has no announced day. Below, the way out for each one.

[STOPS] billing@example.com · 1240 messages · Program on your own computer or server
   Way out: SMTP relay: Microsoft recognises your internet address
   No password. You create a connector in Exchange that accepts mail from your fixed address or a certificate.
   1. Exchange admin center > Mail flow > Connectors > Add: from "Your organization's email server", identified by your public IP address (or by a certificate, which Microsoft recommends).
   2. In the device: your MX address (it looks like yourcompany-com.mail.protection.outlook.com), port 25, TLS on, no user or password.
   3. Add that IP address to your SPF record. Check that your internet provider does not block port 25.
   Ruled out: OAuth (it cannot sign in with OAuth); High Volume Email (it only delivers inside your company); Direct Send (it does not deliver outside your company)

[STOPS] scanner@example.com · 318 messages · Scanner, printer or other device
   ! It connected with TLS 1.0 or 1.1 (100% in the report). Microsoft requires TLS 1.2 or later for this sending: the device is old, and may not manage with OAuth or High Volume Email either.
   First ask the maker if it supports OAuth (message below). If it does not, this is the way out:
   Way out: Microsoft High Volume Email (inside your company only)
   A special sending account that still accepts a password until September 2028.
   1. Set up pay-as-you-go billing with an Azure subscription: without it the account cannot send. Listed price: USD 42 per million recipients.
   2. Exchange admin center > Mail flow > High Volume Email > Add an HVE account.
   3. In the device: server smtp.hve.mx.microsoft, port 587, TLS on, the new account and its password. It cannot receive replies.
   4. If "security defaults" are on in your organisation, passwords are blocked here too: do not turn them off for a scanner, choose another way out.
   ? Can it sign in to Microsoft with OAuth?
   Ruled out: SMTP relay (it needs a fixed address used only by you); Direct Send (Microsoft blocks it in new organisations and advises against it for most)
   Possible: OAuth (ask the maker whether it supports it)

[KEEPS WORKING] crm@example.com · 2051 messages · Program on your own computer or server (guessed from the name)

If you need more time: the exemption
   It lasts until 31 March 2027 (93 days left) and covers up to 50 mailboxes. An Exchange or global administrator asks for it at aka.ms/SMTPBasicAuthDiag, 10 addresses at a time. It buys time; it does not solve it.
   Setting SmtpClientAuthenticationDisabled to $false is not an exemption. Microsoft says so.
   Batch 1: billing@example.com, scanner@example.com

The error to look for once it is off: 550 5.7.30 Basic authentication is not supported for Client Submission.
Not everything shows up: the report covers 90 days at most and lists mailboxes, not devices. An alarm that only writes when something fails, or two scanners sharing a mailbox, will not be seen. Walk around the office and ask.
```

Exit code 1: something stops. Other demos: `--demo office`, `--demo website` (a WordPress site), `--demo ready` (already on OAuth, exit 0).

## Install and run

No install. Node 18 or newer, one file:

```
node apagon.js report.csv                                  # the exported report, or a list of addresses
node apagon.js report.csv --answers answers.csv            # with what you know about each one
node apagon.js --settings wp-config.php --lang es          # mail settings, in Spanish
node apagon.js report.csv --json                           # everything as JSON
```

The report: Exchange admin center > Reports > Mail flow > SMTP AUTH clients, choose 90 days, Export. The answers file has the header `sender,kind,outside,oauth,ip`; `kind` is device, app, website, service, person or unknown, the rest yes, no or unknown.

Exit codes: 0 nothing stops, 1 something stops or needs checking, 2 usage or input error.

## Who it is for

The owner of a small business with Microsoft 365, or the person who looks after its email, who does not know which machines send with a password and what to do with each one.

## What it does

- **Reads three things:** the Exchange report (comma, semicolon or tab, UTF-8 or UTF-16), a plain list of mailboxes, and mail settings (WordPress, `.env`, PHPMailer, Nodemailer, Django, Postfix, msmtp, JSON, a scanner's page). The same mailbox in two places is one entry.
- **Picks a way out from four questions:** what it is, whether it writes outside the company, whether it can use OAuth, and whether your IP address is fixed. If an answer is missing it asks; it does not guess.
- **Says what is ruled out and why.** High Volume Email does not deliver outside your company. The relay does not work from third-party hosting or a changing IP address. Direct Send is blocked in new organisations. Azure Communication Services Email, still suggested in Microsoft's device guide, [retires on 30 September 2028](https://github.com/MicrosoftDocs/azure-docs/blob/main/articles/communication-services/acs-retirement-and-breaking-changes-guide.md).
- **Prepares the exemption:** the affected mailboxes in batches of 10, busiest first, up to the 50 allowed.
- **Writes the question for the maker** of the scanner or program, ready to copy.

## Why it exists

- Microsoft's [reminder of 16 December 2026](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078) sets the start at the end of January 2027 and the end of exemptions on 31 March. Many guides still say December 2026.
- Its report lists [mailboxes, not devices](https://learn.microsoft.com/en-us/exchange/monitoring/mail-flow-reports/mfr-smtp-auth-clients-report), and does not say which alternative fits each one.
- Companies are asking [whether their applications will keep sending](https://learn.microsoft.com/en-us/answers/questions/6094020/will-smtp-auth-basic-authentication-stay-enabled-f). A similar CSV reader exists ([pingferry-scan](https://github.com/pingferry/pingferry-scan)), in English and from a company that sells one of the ways out. Details in [RESEARCH.md](RESEARCH.md).

## Limitations

- Dates and rules were read on 2026-12-28 and can change. After 31 March 2027 the tool warns that its dates are old.
- Microsoft's pages disagree on whether an administrator will be able to switch passwords back on. The tool does not promise it.
- No real export of the report was available: the reader follows the column names in Microsoft's documentation and was tested with invented files.
- The report covers 90 days at most. A device that only writes when something fails may not be in it, and two devices sharing a mailbox look like one.
- It does not connect to your organisation or test sending. OAuth support depends on the exact model: ask the maker.
- The type guessed from a mailbox name ("scanner@") is only a suggestion and is labelled as a guess.
- Only for Microsoft 365 for business. Personal Outlook.com accounts and Gmail have other rules.

## Tests

`npm test`: 23 tests on the report formats, ten kinds of settings (checking that the password never appears in the output), several connections in one file, every combination of answers, the exemption limits, both languages, hostile input and the CLI exit codes.

---

Daily Security Lab · Experiment 140 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
