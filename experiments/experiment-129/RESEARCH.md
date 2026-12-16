# Research — Experiment 129 (Migaja)

Lane: **Wednesday, web hygiene** (HTTP headers, cookies, CORS, TLS, CAA, DNSSEC, security.txt).
Run date: 2026-12-16. Every link below was opened in this run (by the lead or by one of three parallel scouts) on 2026-12-16. Sources that could not be opened are listed separately and were not used for any rule.

Already covered by the lab, so excluded from the shortlist: generic header grader (096/099), certificates, CAA, DNSSEC, security.txt (102/126), CSP and SRI (109), redirects and HSTS (116), dangling DNS (123).

## Primary sources (specs, vendor docs, issue trackers)

| # | Source | Source date | Accessed | Takeaway |
|---|---|---|---|---|
| 1 | [Cookies: HTTP State Management Mechanism, working copy](https://httpwg.org/http-extensions/draft-ietf-httpbis-rfc6265bis.html) | 2026-12-10 | 2026-12-16 | Max-Age limit "SHOULD NOT be greater than 400 days (34560000 seconds)"; a cookie whose name plus value is "more than 4096 octets" is ignored; an attribute value "longer than 1024 octets" is ignored; `__Host-` needs Secure, `Path=/`, no Domain; SameSite=None without Secure: "ignore the cookie entirely". Basis of `toolong`, `longattr`, `hostprefix`, `nonenosecure`, `over400`. |
| 2 | [draft-ietf-httpbis-rfc6265bis on Datatracker](https://datatracker.ietf.org/doc/draft-ietf-httpbis-rfc6265bis/) | -22, 2025-12-01 | 2026-12-16 (scouts 1 and 3) | Still an Internet-Draft in the RFC Editor queue, **not yet an RFC**. The tool and README call it "the cookies draft", never an RFC number. |
| 3 | [MDN — Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) | modified 2026-09-01 | 2026-12-16 | Prefix rules quoted verbatim; "The Secure attribute must also be set when using this value" (SameSite=None); Partitioned needs Secure; "Some browsers use Lax as the default value if SameSite is not specified" and the two-minute POST exception; leading dots in Domain "are ignored"; Max-Age wins over Expires. |
| 4 | [MDN — CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) | no date | 2026-12-16 | With credentials the server "must not specify the * wildcard" for Allow-Origin, Allow-Headers, Allow-Methods, Expose-Headers; the browser "will block access to the response"; a specific origin "should also include Origin in the Vary response header". Basis of `cors-star-cred`, `cors-wild-*`, `cors-vary`. |
| 5 | [PHP manual — session runtime configuration](https://www.php.net/manual/en/session.configuration.php) | no date | 2026-12-16 | `session.cookie_secure` defaults to Off; `cookie_httponly` "Defaults to On (enabled) as of PHP 8.6.0"; `cookie_samesite` "Defaults to Lax as of PHP 8.6.0"; `use_strict_mode` On as of 8.6.0. Basis of the PHP fix and the version note. |
| 6 | [PHP 8.6 release page](https://www.php.net/releases/8.6/en.php) | released 2026-11-19 | 2026-12-16 | "Sessions are now more secure by default: session.use_strict_mode and session.cookie_httponly are enabled, and session.cookie_samesite is set to Lax." The fresh fact of the week: servers still on 8.2–8.5 do not get these defaults. |
| 7 | [Chrome for Developers — cookie Max-Age/Expires cap](https://developer.chrome.com/blog/cookie-max-age-expires) | no date (refers to M104, August 2022) | 2026-12-16 | Longer expiries "aren't rejected; their expiration date is set to 400 days instead". Basis of `over400` being a note, not a fix. |
| 8 | [OWASP ZAP alert catalogue](https://www.zaproxy.org/docs/alerts/) | no date | 2026-12-16 | 10010 Cookie No HttpOnly Flag, 10011 Cookie Without Secure Flag, 10054-1/-2/-3 SameSite missing/None/invalid, 90033 Loosely Scoped Cookie, 10098 Cross-Domain Misconfiguration, 40040 CORS Misconfiguration. Every finding carries the matching id so a scanner report can be mapped line by line. |
| 9 | [WordPress — wp_set_auth_cookie()](https://developer.wordpress.org/reference/functions/wp_set_auth_cookie/) | no date | 2026-12-16 | All four login `setcookie()` calls pass HttpOnly true; `$secure` comes from `is_ssl()` (filter `secure_auth_cookie`), choosing SECURE_AUTH_COOKIE or AUTH_COOKIE; no SameSite is set. Basis of `wpnotssl`: AUTH_COOKIE on an HTTPS page means PHP does not see HTTPS. |
| 10 | [WordPress Advanced Administration — HTTPS](https://developer.wordpress.org/advanced-administration/security/https/) | no date | 2026-12-16 | `define( 'FORCE_SSL_ADMIN', true );` and the `HTTP_X_FORWARDED_PROTO` → `$_SERVER['HTTPS'] = 'on'` snippet for proxies and load balancers. Used verbatim (plus an `isset` guard) in "Where to fix". |
| 11 | [Laravel 12.x config/session.php](https://raw.githubusercontent.com/laravel/laravel/12.x/config/session.php) | no date (branch 12.x) | 2026-12-16 | `secure` from `SESSION_SECURE_COOKIE` with no default; `http_only` default true; `same_site` default `lax`; cookie name is the slugged APP_NAME + `-session`. Basis of the Laravel fix and the `-session` name pattern. |
| 12 | [nginx — ngx_http_proxy_module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) | no date | 2026-12-16 | `proxy_cookie_flags` "appeared in version 1.19.3"; flags `secure`, `httponly`, `samesite=strict|lax|none`; cookie names can be regular expressions starting with `~`. |
| 13 | [Apache — mod_headers](https://httpd.apache.org/docs/2.4/mod/mod_headers.html) | no date | 2026-12-16 | `Header edit` does a regex search-and-replace on a response header; the `always` table also covers error answers and internal redirects. Basis of the Apache fallback snippet. |
| 14 | [zaproxy issue 6264](https://github.com/zaproxy/zaproxy/issues/6264) | 2020-10-28 | 2026-12-16 (scout 2) | AWS ALB cookies (AWSALB) kept being reported by the SameSite rule even when ignored: infrastructure cookies are a known source of noise. Basis of the `infra` downgrade to notes. |
| 15 | [woocommerce issue 28106](https://github.com/woocommerce/woocommerce/issues/28106) | 2020-10-26, closed 2022-05-26 | 2026-12-16 (scout 2) | WooCommerce cookies had no SameSite control and that broke an embedded payment in Chromium. Real defender pain behind the "cart lost after payment" demo. |
| 16 | [GitLab issue 33705](https://gitlab.com/gitlab-org/gitlab/-/issues/33705) | no date shown | 2026-12-16 (scout 2) | Customers who must pass PCI tests report cookies without HttpOnly: scanner findings drive the work, not the actual risk. |
| 17 | [Mozilla HTTP Observatory scoring](https://raw.githubusercontent.com/mozilla/http-observatory/main/httpobs/docs/scoring.md) | updated 2024-02-27 | 2026-12-16 (scout 3) | Session cookie without Secure costs 40 points, without HttpOnly 30. Checks Secure, HttpOnly and SameSite only: no prefixes, Partitioned, Domain scope, lifetime or size. |

## Fresh signals (November–December 2026)

| # | Source | Source date | Accessed | Takeaway |
|---|---|---|---|---|
| 18 | [CVE-2026-130750 (HOL Guard)](https://hol.org/guard/security/cves/CVE-2026-130750-network-ai-5110-before-5172-cors-misconfiguration) | 2026-11-18 | 2026-12-16 (scout 1) | CORS reflected any localhost origin regardless of the interface: CVSS 6.9. Origin reflection keeps appearing in new advisories. |
| 19 | [TaskView CORS fix (news report)](https://tldrdailynews.com/news/cybersecurity/cybersecurity/taskview-community-patched-for-high-severity-cors-account-takeover-flaw-cwtr36yojs) | 2026-12-10 | 2026-12-16 (scout 1) | Secondary source: accepting `Origin: null` with credentials allowed account takeover through a sandboxed iframe (CVSS 8.1). Basis of the `cors-null` rule; the advisory itself was not opened, so no CVE number is quoted in the tool. |
| 20 | [Red Hat — CVE-2026-66070](https://access.redhat.com/security/cve/cve-2026-66070) | no date | 2026-12-16 (scout 1) | IMPORTANT (8.1): wildcard CORS configuration answered any origin and allowed credentials. |
| 21 | [PomodoroApp issue 30](https://github.com/GalavizMedinaAA04/PomodoroApp/issues/30) | 2026-11-21 | 2026-12-16 (scout 2) | ZAP 2.17.0 reported 10098 on /api/login, /logout, /register because of Laravel's default CORS. Basis of `cors-star-api` (wildcard on API, login or account addresses is a check, on fonts a note). |

## What already exists and why it falls short

| # | Tool | Accessed | Gap |
|---|---|---|---|
| 22 | [Cookiebot cookie checker](https://www.cookiebot.com/en/cookie-checker/) | 2026-12-16 (scout 3) | Consent inventory (categories, GDPR); no Secure/HttpOnly/SameSite; report by email; sends your URL away. |
| 23 | [CookieYes cookie checker](https://www.cookieyes.com/cookie-checker/) | 2026-12-16 (scout 3) | Category, domain and duration only; consent, not security. |
| 24 | [Chrome DevTools — cookies panel](https://developer.chrome.com/docs/devtools/application/cookies) | 2026-12-16 (scout 3) | Shows every flag, explains nothing and says nothing about where to fix it. |
| 25 | [cookie-sentinel](https://github.com/MrLouisWright/cookie-sentinel) | 2026-12-16 (scout 3) | CLI that checks flags; English only, developer audience, no platform-specific fixes, no CORS. |
| 26 | Mozilla HTTP Observatory (#17) and ZAP (#8) | 2026-12-16 | Observatory sends the URL away and checks three flags; ZAP is local and thorough but built for professionals and reports infrastructure and CSRF-token cookies as problems without context. |

## Not opened (not used for any rule)

- securityheaders.com home page (HTTP 403); WordPress Trac ticket 52639 (HTTP 403); the TaskView GitHub advisory; formbricks PR 10226 and odoo issue 51065 (seen only in search snippets); Chrome release blog posts of 1 and 8 December 2026 (opened without body). No Chrome version number later than M104 is quoted anywhere in the tool.

## Shortlist and judge

Scores: usefulness to a small business × freshness × feasibility in one run × shareability (1–5 each).

| Candidate | Use | Fresh | Feasible | Share | Total | Notes |
|---|---|---|---|---|---|---|
| **Cookie and CORS reader: which flags are missing, which cookies matter, who sets them, where to fix (PHP 8.6, WordPress, Laravel, nginx, Apache), with ZAP ids** | 5 | 4 | 5 | 5 | **500** | Answers the exact question small sites get from scanners and pentest reports; PHP 8.6 changed the defaults four weeks ago; passive input, works in the browser and in the Friday report. |
| CORS-only checker (reflected origin, null, credentials) | 4 | 5 | 5 | 3 | 300 | Folded into the winner: the suggested command sends a made-up Origin so reflection shows up in the same paste. |
| Session-survives-payment-return tester | 4 | 2 | 3 | 3 | 72 | Needs a real purchase flow; kept as the `payment` demo and the SameSite=None rules. |
| Local Network Access readiness | 2 | 2 | 3 | 2 | 24 | Not a small-business problem this week. |

**Winner: Migaja.** The losing ideas are partly inside it (CORS reflection, SameSite=None without Secure).
