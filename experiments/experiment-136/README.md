# Vigencia

When does your domain expire, what happens the day after, and can someone move it to another company?

En español: escribe tu dominio y verás cuándo vence, qué pasa en cada fecha si nadie lo renueva y si está bloqueado contra traslados. Explica los códigos de estado en palabras sencillas.
Para .es y .cl, que no permiten la consulta desde una página web, pegas la ficha del registro o escribes la fecha. Gratis y sin cuenta.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-136/ (add `?lang=es` for Spanish)

## Sample run

`node vigencia.js --demo soon` reads an invented record (shortened):

```
Vigencia 1.0.0 · bakery.example · 23 December 2026

>> It expires in 19 days
   Renew it, or confirm that automatic renewal is on and the card is valid. If someone else manages it, send them the message below.

[CHECK] It is not locked against transfers
  The clientTransferProhibited status is missing. With it, the registry rejects any request to move the domain to another company.
  Do: In your registrar account look for "transfer lock" or "domain lock" and turn it on. It is normal for it to be off if you are moving the domain yourself.

What happens around the expiry date
  2027-01-11  Expiry. From here the registrar may delete the name at any time. Many wait some days, but no rule obliges them.
  2027-02-10  If it was deleted on the day it expired, last day to restore it. It costs extra: the registrar has to publish the fee.
  2027-02-15  In that same case, the earliest day anyone can register it.
```

## Install and run

Open the demo, or with Node 18+ and no install:

```
node vigencia.js example.com                                 # one request to the registry
node vigencia.js --file record.txt --registrar registrar.txt # saved records, both dates compared
node vigencia.js example.es --expires 2027-05-04 --lang es   # no lookup, the date from your account
```

Also `--message`, `--ics dates.ics`, `--json`. Exit codes: 0 nothing urgent, 1 something to act on or check, 2 usage or input error.

## Who it is for

The owner of a small business whose website and email hang from one domain name, often registered years ago by an agency or a former employee. And the person who now looks after that website.

## What it does

- **Puts dates on what follows the expiry**, only where a published rule supports them:

| Ending | After the expiry date |
|---|---|
| .com, .net, .shop and other generic endings | The registrar may delete it at any time. After deletion, 30 days to restore it, then about 5 more until anyone can register it |
| .es | It stops working that day. 5 days to pay under the registry's instruction (its help page says 10; count on 5) |
| .cl | It stops working that day. 30 days to pay the restoration, online |

- **Does not trust a healthy date.** Some registries extend a domain by a year on their own when it expires, and the registrar can still delete it if nobody paid. The tool looks for that status, and compares the registry's date with your registrar's if you paste both.
- **Explains the status codes**: suspended, deleted but recoverable, about to be released, a transfer in progress, locked or not.
- **Says what no public record shows**: who controls the account, whether the card is still valid, and whether the notices go to an address on the very domain that is about to fail.
- **Writes the message** for whoever manages the domain, and a calendar file with reminders.

## Why it exists

- On 30 and 31 October 2026 a dozen or more sites registered through the same company were hijacked ([The Block](https://www.theblock.co/news/defi/2026-10-31-hackers-hijack-a-dozen-defi-websites-all-registered-with-name-com-and-steal-about-138000-432251)). The cause had not been established in the sources read, and this tool does not claim a lock would have stopped it.
- ICANN received 116 complaints about renewal and recovery and 262 about transfers in August 2026 alone ([dashboard](https://compliance-reports.icann.org/compliance/dashboard/2026/0826/report.html)).
- The rules are public but scattered: [ICANN's expiry policy](https://www.icann.org/resources/pages/errp-2013-02-28-en), [NIC Chile's procedure](https://www.nic.cl/normativa/procedimiento-cuentas-usuario.html), [the .es instruction](https://www.dominios.es/es/sobre-dominios/normativa/instruccion-director-general-red).

**Similar tools exist.** [Easy Life IT](https://easylifeit.com/domain-health-check/) checks expiry and lock in plain English, and [WebMeter](https://webmeter.eu/es/comprobar-dominio-dns) checks expiry and DNS in Spanish. Vigencia adds the .es and .cl timelines, pasted records, the two-date comparison and the message. Sources and discarded candidates are in [RESEARCH.md](RESEARCH.md).

## Privacy

Pressing "Look it up" sends the domain name, and nothing else, to the registry of its ending. Pasted text stays in the page.

## Limitations

- The dates after expiry for generic endings are the **earliest** the rules allow. Your registrar may give you more days.
- .es, .cl, .eu, .co, .io, .mx and others have no lookup in IANA's list (copy of 2 December 2026), so you paste the record or type the date. Some registries that are in the list refuse requests: .shop refused a real browser on the day of the build, while .com, .org, .lat, .online, .store, .app, .fr, .uk and .ar answered.
- The WHOIS text reader was checked against real records of Verisign (.com) and NIC Chile. The .es web search could not be read, so its labels are a guess; the typed date always works.
- For countries other than Spain and Chile, and for sponsored endings such as .cat or .edu, it shows the expiry date and nothing after it.
- A lock does not protect a registrar account that someone else can enter.
- The thresholds (30 and 7 days, 60 for a recent transfer, 14 for a recent change) are this tool's choice.
- It only mentions DNSSEC; [Candado](../experiment-126/) tests it.

## Tests

`npm test`: 23 tests on both record formats, dates and time zones, each status, the day before and the day of each threshold, the timelines, the lookup with a simulated registry, both languages and the CLI. No test touches the network.

---

Daily Security Lab · Experiment 136 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
