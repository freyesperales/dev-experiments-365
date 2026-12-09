# Huérfano

Find the DNS records you forgot: the subdomains, delegations, mail servers and SPF includes that still point at a service you closed, so a stranger can claim them and publish on your name.

En español: pega tu zona DNS y Huérfano te muestra cada registro que entrega parte de tu dominio a un servicio externo (Heroku, Azure, S3, GitHub Pages, Shopify, Netlify…), y revisa en el DNS cuáles ya quedaron huérfanos.
Funciona en tu navegador, sin cuenta: tus registros no salen de tu equipo, y solo se hacen preguntas al DNS si tú lo pides.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-123/ (add `?lang=es` for Spanish)

## Sample run

`node huerfano.js --demo cloudflare --live`: an invented Cloudflare export for example.com, checked against public DNS on 2026-12-09. The Azure address and the newsletter domain in the SPF record do not exist, so they are FIX; the rest point at services where DNS cannot prove the resource is gone, so you get the page text to look for.

```
Huérfano 1.0.0
Zone: example.com · 15 records read · 6 point outside your domain

>> A record points at something that no longer exists: remove it today
   Checked in public DNS: 11 questions

[FIX]      Your SPF trusts a domain nobody owns: oldnewsletter.example
           Anyone who buys oldnewsletter.example can publish an SPF record there and send mail that passes as yours. This is how the "SubdoMailing" campaign sent millions of messages from hijacked brand subdomains.
           -> Remove it from your SPF record today.
[FIX]      old.example.com points to an address that no longer exists: example-legacy.azurewebsites.net
           The DNS says this name does not exist (NXDOMAIN). The resource was deleted but your record stayed: this is a dangling record, the first step of a subdomain takeover.
           -> Delete this record now. Then look at what was on old.example.com and whether anything links to it.
[CHECK]    blog.example.com points to Heroku: example-blog-2019.herokuapp.com
           If that app was deleted and this record stayed, anyone who opens an account at Heroku can create one with the same address and serve their pages on blog.example.com (anyone can claim a deleted one).
           Proxied through Cloudflare: visitors do not see the target, but Cloudflare still sends your traffic there, so treat this record like any other.
           -> Do you still use it? If not, delete this DNS record first, then close the app. If you do, open blog.example.com yourself: a page saying "No such app" means it is already orphaned.
[CHECK]    dev.example.com is run by another DNS service: ns-1203.awsdns-22.org, ns-341.awsdns-42.com
           These NS records hand the whole dev.example.com zone to AWS Route 53. OWASP: if the account there is closed, someone who opens a new account may claim the zone and control every record under it.
           -> Do you still use that zone? If not, delete these NS records. If you do, keep the account active.
[CHECK]    docs.example.com points to GitHub Pages: example-shop.github.io
           If that resource was deleted and this record stayed, anyone who opens an account at GitHub Pages can create one with the same address and serve their pages on docs.example.com (can be claimed in some cases).
           GitHub: verify your domain in your account or organisation settings; then only your repositories can publish on it and its immediate subdomains (GitHub Docs).
           -> Do you still use it? If not, delete this DNS record first, then close the resource. If you do, open docs.example.com yourself: a page saying "There isn't a GitHub Pages site here." means it is already orphaned.
[CHECK]    promo.example.com points to Amazon S3: example-blackfriday.s3-website-us-east-1.amazonaws.com
           If that bucket was deleted and this record stayed, anyone who opens an account at Amazon S3 can create one with the same address and serve their pages on promo.example.com (anyone can claim a deleted one).
           -> Do you still use it? If not, delete this DNS record first, then close the bucket. If you do, open promo.example.com yourself: a page saying "NoSuchBucket / The specified bucket does not exist" means it is already orphaned.
[CHECK]    shop.example.com points to Shopify: shops.myshopify.com
           If that resource was deleted and this record stayed, anyone who opens an account at Shopify can create one with the same address and serve their pages on shop.example.com (can be claimed in some cases).
           Shopify: the address is shared by all stores; the risk is another store connecting your subdomain if your store no longer has it.
           -> Do you still use it? If not, delete this DNS record first, then close the resource. If you do, open shop.example.com yourself: a page saying "Sorry, this shop is currently unavailable." means it is already orphaned.
[CHECK]    status.example.com points to UptimeRobot status page: stats.uptimerobot.com
           If that resource was deleted and this record stayed, anyone who opens an account at UptimeRobot status page can create one with the same address and serve their pages on status.example.com (anyone can claim a deleted one).
           -> Do you still use it? If not, delete this DNS record first, then close the resource. If you do, open status.example.com yourself: a page saying "page not found" means it is already orphaned.
[CHECK]    vpn.example.com points to an internal address: 10.0.4.20
           A private address in public DNS does not work from the internet and tells strangers how your internal network is laid out.
           -> Delete it from the public zone, or move it to your internal DNS.

What to do:
  1. Delete every FIX record today, in your DNS panel.
  2. For every CHECK record, confirm with whoever runs it that the service still exists and is yours. Write down owner and purpose: that list is your defence.
  3. When you close a service, delete its DNS record first, wait for the TTL, then close the service (OWASP order).
  4. Where the service offers domain verification (GitHub Pages, Azure App Service with asuid, Vercel), turn it on.
  5. Run this again every few months, and after every website or provider change.
```

The exit code is 1 because something must be fixed.

## Install and run

No install. Node 18 or newer, one file, no dependencies:

```
node huerfano.js zone.txt                     # a BIND export (Cloudflare, cPanel), dig output or panel rows
node huerfano.js zone.txt --live              # also ask public DNS-over-HTTPS which ones are already dangling
node huerfano.js - --domain example.com < rows.txt
node huerfano.js subdomains.txt --live        # just names, one per line
node huerfano.js --demo cloudflare|cpanel|panel|list|clean [--lang es] [--json]
```

If your network inspects HTTPS with its own certificate, Node's `fetch` refuses it: run `node --use-system-ca huerfano.js … --live` (Node 22.15+), or use the browser demo.

Run the tests with `npm test` (26 tests, no network: DNS answers are mocked).

## Who it is for

The owner of a small business or the person who runs its website and DNS: you had a landing page on Heroku, a Black Friday microsite in an S3 bucket, a help center on Help Scout, a store on Shopify you moved, an agency that set up `dev.` on AWS. The services were closed; the DNS records were not.

## Why it exists

- Forgotten records are how subdomains get taken over: the record still points at, for example, `yourapp.herokuapp.com`; somebody else creates an app with that name and now serves pages, gets certificates and can receive mail on `blog.yourdomain` ([OWASP cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Subdomain_Takeover_Prevention_Cheat_Sheet.html), [Microsoft Learn](https://learn.microsoft.com/en-us/azure/security/fundamentals/subdomain-takeover)).
- Finding them has become cheap for attackers: in July 2026 researchers used AI to write takeover scripts for 12,500 domains and narrow them to several hundred exploitable targets ([SecurityWeek](https://www.securityweek.com/danglegeddon-ai-could-weaponize-forgotten-dns-records-at-global-scale/)). The SubdoMailing campaign used abandoned domains behind CNAME and SPF records to send mail that passed as big brands ([Guardio Labs](https://guard.io/labs/subdomailing-thousands-of-hijacked-major-brand-subdomains-found-bombarding-users-with-millions)).
- The free tools are command-line scanners in English that request your subdomains, and a popular free web checker was retired in October 2026 (details in [RESEARCH.md](RESEARCH.md)).

## What it checks

- **CNAME / ALIAS** to 35 services with a known takeover pattern (data from can-i-take-over-xyz and OWASP): Heroku, Azure, AWS S3 and Elastic Beanstalk, GitHub Pages, Shopify, Netlify, Vercel, Fastly, Ghost, WordPress.com, Help Scout, UptimeRobot and more. For each: why it matters, the provider's own protection (Azure `asuid`, GitHub domain verification) and the exact text the page shows when it is orphaned.
- **Wildcards** (`*`) that send every unused name to an outside service.
- **NS delegations** of a subdomain to another DNS account (Route 53, Azure DNS, DigitalOcean…); live: a delegation whose servers no longer answer is FIX.
- **MX** records pointing outside; live: a mail server that no longer exists, or a domain nobody owns, is FIX.
- **SPF** includes of outside domains; live: an included domain nobody owns is FIX (anyone who buys it can send mail as you).
- **Private IPs** published in public DNS.
- **Live check** (optional): only DNS questions to Cloudflare's and Google's DNS-over-HTTPS. Proof of "gone" is given only where DNS can prove it: Azure, Elastic Beanstalk and Discourse remove the name; an unregistered domain has no name servers; a broken delegation answers SERVFAIL or REFUSED. Everything else stays CHECK.

Inputs: BIND zone files (Cloudflare export, cPanel, `$ORIGIN`, `$TTL`, `@`, multi-line SOA, quoted TXT), `dig` answer lines, rows copied from a DNS panel ("CNAME  blog  something.herokuapp.com  Auto"), or a list of names.

## Limitations

- It never opens your subdomains. For services that keep the address alive after deletion (S3, GitHub Pages, Heroku, Shopify, Netlify, Vercel…) it cannot tell whether your resource still exists: it tells you which text to look for when you open the page yourself.
- The service list comes from can-i-take-over-xyz (last updated February 2025) and OWASP; providers change. An outside address that is not on the list is shown as INFO, not ignored.
- It does not know which IP addresses you released at your cloud provider (an A record to a released IP is also a takeover risk). Keep an inventory.
- The registrable-domain check knows common two-label suffixes (co.uk, com.mx, com.br, com.ar…), not the whole Public Suffix List.
- A panel row without a final dot is read as an absolute name when it contains a dot (that is how panels show them), unlike strict BIND.
- The live check asks at most 150 names and uses public resolvers; their answers can be cached for a few minutes.

## Files

`huerfano.js` (engine + CLI, also loaded by the page), `index.html` and `app.js` (browser demo; its Content Security Policy allows connections only to the two DNS-over-HTTPS resolvers), `test/huerfano.test.js`, `RESEARCH.md`.

Service data adapted from [can-i-take-over-xyz](https://github.com/EdOverflow/can-i-take-over-xyz) by EdOverflow and contributors (CC BY 4.0).

---
Daily Security Lab · Experiment 123 of [dev-experiments-365](https://github.com/freyesperales/dev-experiments-365) — built by an AI agent directed by Francisco Reyes (farp.dev)
