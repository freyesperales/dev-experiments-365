# Vitrina

Could one customer of your shop see another one's account, cart or address?

En español: pega las cabeceras de tu página de cuenta, carrito o pago y verás si una caché guarda una copia que otro cliente podría recibir. Te dice qué vaciar, dónde corregirlo y qué pedirle a quien administra el sitio.
Funciona con Cloudflare, LiteSpeed, nginx, Varnish, CloudFront y otras. Gratis, sin cuenta y sin enviar nada.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-142/ (add `?lang=es` for Spanish)

## Sample run

`node vitrina.js --demo litespeed` reads invented headers (shortened):

```
>> A personal page came out of a shared copy
   A cache answered instead of your site. Unless it keeps one copy per visitor, the next person gets the same page.

[FIX] LiteSpeed Cache 7.9.1 has a published flaw that exposes carts
  CVE-2026-93389: with WooCommerce and "Cache REST API" on (it comes on), cart and checkout data could be served to anyone. It affects versions up to 7.9.1.
  > Update to 7.9.6 or later and then purge everything.

[FIX] The stored copy hands out a session
  x-litespeed-cache: hit
  Cart-Token arrives with a page that came out of a copy. Whoever receives it may end up sharing a cart or an account with another person.

What to do now
  1. Empty the whole cache (every one: plugin, hosting and CDN). It stops the leak in minutes, even before you know the cause.
  2. Exclude account, cart, checkout and the cart API from every cache.
```

## Install and run

Open the demo, or with Node 18+ and no install:

```
curl -s -D mine.txt -o /dev/null https://your-shop.example/cart/      # or copy the headers from the browser
node vitrina.js --mine mine.txt --type cart
node vitrina.js --mine mine.txt --private-window other.txt --seen other --lang es
node vitrina.js --har visit.har                                        # account, cart and checkout in one go
```

Also `--lscache 7.9.5`, `--message`, `--json`. Exit codes: 0 nothing to correct, 1 something to correct or check, 2 usage or input error.

## Who it is for

The owner of a small shop or a site with customer accounts, and the person who installed its cache plugin or CDN. Use it on your own site, with a test account of yours.

## What it does

- **Tells a shared copy from a private one.** `x-litespeed-cache: hit` on a cart is a problem; `hit,private` is a copy for one visitor and is fine. It reads the headers of Cloudflare, LiteSpeed, QUIC.cloud, CloudFront, Akamai, Vercel, Netlify, nginx, Varnish and any other that announces HIT.
- **Finds what is only waiting to happen**: pages that invite caches to keep them, pages that say nothing, and a CDN-only header that contradicts Cache-Control and wins.
- **Spots a session inside a stored copy**, even on a public page. One product page cached with a session cookie is enough to mix two carts.
- **Compares with a private window**, the test that settles it, and says plainly when a header alone proves nothing.
- **Gives the order of the repair**: empty, exclude, empty again, test. With the rule for the cache it found and a message for whoever runs the site.

## Why it exists

- LiteSpeed Cache 7.9.6, published on 28 December 2026, stops storing [the checkout details of customers without an account](https://plugins.svn.wordpress.org/litespeed-cache/trunk/readme.txt) in the public cache. In November, [CVE-2026-93389](https://nvd.nist.gov/vuln/detail/CVE-2026-93389) had described a similar leak through the cart API, up to version 7.9.1.
- It is not only one plugin. On 30 March 2026 a hosting platform [switched on caching by mistake for 52 minutes](https://blog.railway.com/p/incident-report-march-30-2026-accidental-cdn-caching). By its own account, pages with an explicit Cache-Control were respected and most of those without one were stored.
- Shop owners have been [asking about it for years](https://wordpress.org/support/topic/customers-seeing-other-customers-details-in-checkout/): in that thread the users traced it to a plugin session cookie stored along with a product page.

**Similar tools exist.** [scan.now](https://scan.now/checks/cache-control-sensitive) checks Cache-Control on the home page when it sets cookies, and [codeswap](https://codeswap.net/web/cache-header-checker/) reads the cache headers of any URL. Both visit the address from outside, so what they see is the page without a session. Vitrina reads the page you see signed in. Sources and discarded candidates are in [RESEARCH.md](RESEARCH.md).

## Checked against a real WooCommerce

WooCommerce 11.4.2 on WordPress 7.2, run locally with no cache in front: account, cart, checkout and the cart API all tell shared caches not to keep them. If one of those pages arrives without that line on your site, something between WooCommerce and the browser is removing it. Those headers are a test fixture. Another test starts a small local cache that ignores `no-store`, sees one visitor receive another's page, and checks that the tool reports it and stops reporting it once corrected.

## Privacy

Everything runs in the page, which forbids itself any network request. It ignores the request headers it recognises if you paste them by mistake. The results show the names of session cookies, never their values.

## Limitations

- Headers say what a cache declares. Some caches declare nothing, and then only the private window tells.
- A HIT does not prove that personal data was inside: it can be an empty template filled in later. That is why the tool asks what you saw.
- A CDN keeps separate copies in each region. One good test does not cover them all.
- It was not tested against live Cloudflare, LiteSpeed or CloudFront: their headers are read according to their documentation. For Kinsta, Sucuri and nginx, and for the `x-cache` of CloudFront and Varnish, it relies on the usual HIT and MISS words.
- A HAR file exported "sanitized" has no Set-Cookie headers, so that check is skipped and the tool says so. In a HAR only GET requests to recognisable addresses are read.
- The addresses in the rules are WooCommerce's in English. Change them to yours.
- What it says about reporting a leak covers only the European deadline, and it is not legal advice.

## Tests

`npm test`: 27 tests on the formats people paste, each cache, each instruction, versions, HAR files, hostile input, both languages, the CLI, the real WooCommerce headers and the local cache. No test leaves the computer.

---

Daily Security Lab · Experiment 142 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
