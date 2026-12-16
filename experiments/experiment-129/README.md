# Migaja

Your scanner says your cookies are missing Secure, HttpOnly or SameSite, or that CORS is misconfigured. Paste the headers your site sends and see which cookies actually matter, which ones the browser throws away, who sets each one and where to fix it.

En español: pega las cabeceras que envía tu sitio y mira, cookie por cookie, cuáles no llevan Secure, HttpOnly o SameSite, cuáles descarta el navegador, si el CORS confía en cualquier sitio, quién pone cada cookie y dónde se arregla (PHP, WordPress, Laravel, nginx, Apache).
Funciona en tu navegador, sin cuenta y sin subir nada; la página nunca se conecta a tu sitio.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-129/ (add `?lang=es` for Spanish)

("Migaja" is Spanish for a crumb: the small piece of a cookie that gives it away.)

## Sample run

`node migaja.js --demo shop` reads an invented WooCommerce shop behind a CDN (shop.example.com). The explanations under each finding are cut here; the tool prints them all:

```
Migaja 1.0.0 — Some cookies or CORS headers need fixing now.
Read 2 answer(s), 6 cookie(s), 1 with CORS.

Cookies
  PHPSESSID  ·  Secure —  ·  HttpOnly —  ·  SameSite —  ·  this host only  ·  browser session
      PHP session  (https://shop.example.com/my-account/)
  wordpress_test_cookie  ·  Secure —  ·  HttpOnly —  ·  SameSite —  ·  this host only  ·  browser session
      WordPress "cookies enabled?" test  (https://shop.example.com/my-account/)
  wordpress_logged_in_0a1b2c3d4e5f60718293a4b5c6d7e8f9  ·  Secure —  ·  HttpOnly yes  ·  SameSite —  ·  this host only  ·  14 days
      WordPress login (LOGGED_IN_COOKIE)  (https://shop.example.com/my-account/)
  wordpress_0a1b2c3d4e5f60718293a4b5c6d7e8f9  ·  Secure —  ·  HttpOnly yes  ·  SameSite —  ·  this host only  ·  14 days
      WordPress admin login issued as if the site were plain HTTP (AUTH_COOKIE)  (https://shop.example.com/my-account/)
  wp_woocommerce_session_0a1b2c3d4e5f60718293a4b5c6d7e8f9  ·  Secure —  ·  HttpOnly —  ·  SameSite —  ·  Domain=example.com  ·  2 days
      WooCommerce customer session (cart)  (https://shop.example.com/my-account/)
  __cf_bm  ·  Secure yes  ·  HttpOnly yes  ·  SameSite None  ·  Domain=example.com  ·  30 min
      Cloudflare (bot management or load balancing)  (https://shop.example.com/my-account/)

Findings
[FIX] PHPSESSID has no Secure flag  (ZAP 10011)
[FIX] PHPSESSID has no HttpOnly flag  (ZAP 10010)
[FIX] WordPress believes the site is not on HTTPS (wordpress_logged_in_0a1b2c3d4e5f60718293a4b5c6d7e8f9, wordpress_0a1b2c3d4e5f60718293a4b5c6d7e8f9)  (ZAP 10011)
[FIX] wp_woocommerce_session_0a1b2c3d4e5f60718293a4b5c6d7e8f9 has no Secure flag  (ZAP 10011)
[FIX] wp_woocommerce_session_0a1b2c3d4e5f60718293a4b5c6d7e8f9 has no HttpOnly flag  (ZAP 10010)
[FIX] Any website can read this address with your visitors' login: the origin is copied back with credentials  (ZAP 40040)
[CHECK] PHPSESSID has no SameSite  (ZAP 10054-1)
[CHECK] wordpress_test_cookie has no Secure flag  (ZAP 10011)
[CHECK] wordpress_logged_in_0a1b2c3d4e5f60718293a4b5c6d7e8f9 has no SameSite  (ZAP 10054-1)
[CHECK] wordpress_0a1b2c3d4e5f60718293a4b5c6d7e8f9 has no SameSite  (ZAP 10054-1)
[CHECK] wp_woocommerce_session_0a1b2c3d4e5f60718293a4b5c6d7e8f9 has no SameSite  (ZAP 10054-1)
[CHECK] wp_woocommerce_session_0a1b2c3d4e5f60718293a4b5c6d7e8f9 is shared with every subdomain of example.com  (ZAP 90033)
[NOTE] wordpress_test_cookie has no HttpOnly  (ZAP 10010)
[NOTE] wordpress_test_cookie has no SameSite  (ZAP 10054-1)
Where to fix
  WordPress behind a CDN or proxy (wp-config.php)
      define( 'FORCE_SSL_ADMIN', true );
      // in some setups HTTP_X_FORWARDED_PROTO might contain
      // a comma-separated list e.g. http,https
      if ( isset( $_SERVER['HTTP_X_FORWARDED_PROTO'] ) && strpos( $_SERVER['HTTP_X_FORWARDED_PROTO'], 'https' ) !== false ) {
          $_SERVER['HTTPS'] = 'on';
      }
  PHP: session cookie (php.ini, or .user.ini in the site folder)
      session.cookie_secure = 1
      session.cookie_httponly = 1
      session.cookie_samesite = "Lax"
      session.use_strict_mode = 1
  nginx as a proxy (1.19.3 or newer)
      proxy_cookie_flags PHPSESSID secure httponly samesite=lax;
      proxy_cookie_flags ~^wp_woocommerce_session_ secure httponly samesite=lax;
  Apache (mod_headers, in the VirtualHost or .htaccess)
      Header always edit Set-Cookie "(?i)^((?:(?!;\s*secure).)+)$" "$1; Secure"
      Header always edit Set-Cookie "(?i)^((?:(?!;\s*httponly).)+)$" "$1; HttpOnly"
      Header always edit Set-Cookie "(?i)^((?:(?!;\s*samesite=).)+)$" "$1; SameSite=Lax"
What your scanner calls it (OWASP ZAP)
  10010  Cookie No HttpOnly Flag  ×3
  10011  Cookie Without Secure Flag  ×4
  10054-1  Cookie without SameSite Attribute  ×5
  40040  CORS Misconfiguration  ×1
  90033  Loosely Scoped Cookie  ×1
```

What it found, in plain words: PHP does not see HTTPS behind the CDN, so WordPress hands out its login cookies as if the site were plain HTTP; the cart cookie travels to every subdomain without Secure or HttpOnly; and the REST API copies back any origin with credentials, so any website can read logged-in answers. The Cloudflare cookie is the provider's and is left alone.

## Install / run

No install, no dependencies, Node 18 or newer. The tool never opens a connection; you run `curl` yourself and give it the text.

```
# 1. print the command for your domain (or copy it from the demo page)
node migaja.js --command example.com

# 2. run it and pipe the result in (add your login, account or cart page to the list)
for u in https://example.com/ https://example.com/wp-json/; do echo "> $u"; curl -sS -L -D - -o /dev/null -H "Origin: https://cors-check.invalid" "$u"; done | node migaja.js --lang es
```

Windows PowerShell: `'https://example.com/','https://example.com/wp-json/' | % { "> $_"; curl.exe -sS -L -D - -o NUL -H "Origin: https://cors-check.invalid" $_ } | node migaja.js`

It also reads `curl -I` and `curl -v` output, raw response headers copied from the browser's DevTools, or bare `Set-Cookie:` lines from a scanner report (give the page address with `--url`). Other options: `--json`, `--origin URL` (if you sent a different Origin), `--demo shop|payment|api|clean`. Exit code 2 when something needs fixing, 1 when something is worth a look, 0 otherwise.

The `Origin: https://cors-check.invalid` header is a made-up site (`.invalid` can never exist). If the answer trusts it, the server trusts any origin. Run it only against your own site: it sends the same GET requests a browser would.

## What it checks

| Finding | Why it matters | Source of the rule | ZAP id |
|---|---|---|---|
| Session, login or cart cookie without Secure | Sent over plain http:// too; anyone on the network path can reuse the session | MDN Set-Cookie | 10011 |
| Session cookie without HttpOnly | Any script on the page (a hacked plugin, a third-party script) can read it | MDN Set-Cookie | 10010 |
| No SameSite, invalid SameSite, SameSite=None | Each browser picks its own default; None removes CSRF protection | MDN, cookies draft | 10054-1/-3/-2 |
| SameSite=None without Secure, `__Host-` / `__Secure-` rules broken, Partitioned without Secure, Secure over http, Domain of another site | **The browser throws the cookie away**: customer logged out or empty cart after the payment page | cookies draft (rfc6265bis, 10 Dec 2026), MDN | 10054-2 |
| WordPress issuing `wordpress_<hash>` or a non-Secure `wordpress_logged_in_` on an HTTPS page | `is_ssl()` is false: the site sits behind a CDN or proxy PHP cannot see | WordPress `wp_set_auth_cookie()` source, WordPress HTTPS guide | 10011 |
| Session cookie with `Domain=` the parent domain | Shared with every subdomain, including forgotten ones | MDN | 90033 |
| Lifetime over 400 days, session open for months, unreadable Expires, past expiry (a deletion: fine) | Chrome cuts expiries to 400 days since M104; a stolen session lasts as long as the cookie | Chrome for Developers, cookies draft | — |
| Name plus value over 4096 bytes, attribute over 1024 bytes, attribute repeated, same cookie set twice | Dropped or overridden silently | cookies draft | — |
| Email address or JWT in a cookie value | Personal data readable by anyone who sees the cookie | — | — |
| CORS copies back the made-up origin (with credentials: critical), trusts `null`, `*` together with credentials, `*` on API/login/account addresses, a specific origin without `Vary: Origin`, an http:// origin, two values | Any website could read what your visitors see when logged in | MDN CORS guide | 40040 / 10098 |

Infrastructure cookies (AWS load balancer, Cloudflare, F5) and the platform cookies of Shopify are reported as notes: you cannot change them and scanners flag them anyway ([zaproxy issue 6264](https://github.com/zaproxy/zaproxy/issues/6264)). CSRF tokens such as Laravel's `XSRF-TOKEN` lack HttpOnly on purpose and are reported as such.

Then it prints **where to fix**, only for what it found: the `wp-config.php` snippet from the WordPress HTTPS guide, `php.ini` / `.user.ini` session settings with a note on your PHP version (PHP 8.6, released 19 November 2026, turned on HttpOnly, SameSite=Lax and strict mode by default; Secure is still off), Laravel `.env` keys, nginx `proxy_cookie_flags` lines with only the flags each cookie lacks, and an Apache `Header always edit` fallback. Last, a list of the OWASP ZAP alert ids, so each line of a scanner report can be matched.

## Who it is for

A small business owner, or the person who runs their website, holding a scanner or pentest report that says "Cookie Without Secure Flag", "Cookie without SameSite Attribute" or "Cross-Domain Misconfiguration", and wondering which lines matter and what to change. Also for the shop whose customers come back from the payment page logged out.

## Why it exists

- PHP 8.6 (19 November 2026) made sessions "more secure by default": HttpOnly, SameSite=Lax and strict mode are now on ([release page](https://www.php.net/releases/8.6/en.php), [session settings](https://www.php.net/manual/en/session.configuration.php)). Most small sites still run older PHP and keep the old defaults, and Secure is still off in every version.
- Scanner reports are where small sites meet these problems: ZAP 2.17.0 flagged Laravel's default CORS on `/api/login` in November 2026 ([issue](https://github.com/GalavizMedinaAA04/PomodoroApp/issues/30)); shops lost the session around an embedded payment because WooCommerce cookies had no SameSite control ([woocommerce issue 28106](https://github.com/woocommerce/woocommerce/issues/28106)). CORS that copies back the origin, or trusts `null`, with credentials keeps appearing in new advisories ([CVE-2026-130750](https://hol.org/guard/security/cves/CVE-2026-130750-network-ai-5110-before-5172-cors-misconfiguration), November 2026).
- The free cookie checkers are consent inventories that never look at the flags (Cookiebot, CookieYes); the Observatory checks three flags and sends your address away; DevTools shows the flags and explains nothing; ZAP is thorough but built for professionals and does not say where to fix things on your platform.

Full source list with dates: [RESEARCH.md](RESEARCH.md).

## Limitations

- It reads text. It sees only the cookies set in the answers you pasted, not the ones JavaScript sets later (analytics, consent banners) or the ones set on pages you did not include. Many sites set session cookies only on the login, account or cart page: add those addresses.
- It cannot know which origins you mean to trust. It detects reflection only for the Origin you sent (the made-up one by default), not suffix or "contains" checks that a different origin would pass.
- "Who sets it" is a match on well-known cookie names (WordPress, WooCommerce, PHP, Laravel, Django, Java, ASP.NET, Express, PrestaShop, Shopify, AWS, Cloudflare, F5, analytics, consent). A cookie with a generic name is judged by its name alone ("probably a session cookie").
- The cookies draft is not yet an RFC (draft -22 is in the RFC Editor queue); browsers already follow most of it, but details may change.
- The nginx and Apache snippets are starting points. `proxy_cookie_flags` acts only on proxied answers, not on PHP-FPM. The Apache rule adds the attribute to every cookie: test on a copy, because SameSite=Lax can break a payment page that returns by POST.
- A clean result is not a security audit.

## Tests

`npm test` (or `node --test test/migaja.test.js`): 25 tests, all on invented data (example.com, example.net, example.org, .invalid) and one capture of real curl output against a local test server on 127.0.0.1. Nothing is tested against third-party systems. The browser demo was checked headless with Playwright (Chromium): all four examples, both languages, the command builder, no console errors.

## License

MIT

---

Daily Security Lab · Experiment 129 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
