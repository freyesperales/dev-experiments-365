# Trasbordo

Someone types your domain. How many stops before they reach your site, and is every one of them encrypted? Paste the output of one `curl` command and see the whole route: hops over plain HTTP (Chrome 154 asks before those), HTTPS answers without the HSTS header, redirect loops, and the hstspreload.org requirements checked with the checker's own wording.

En español: pega la salida de un comando `curl` y mira todas las paradas que hace un visitante antes de llegar a tu sitio: saltos por HTTP sin cifrar (Chrome 154 pregunta antes de darlos), respuestas HTTPS sin la cabecera HSTS, bucles de redirección y los requisitos de la lista de precarga HSTS.
Funciona en tu navegador, sin cuenta y sin subir nada; la página nunca se conecta a tu sitio.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-116/ (add `?lang=es` for Spanish)

("Trasbordo" is Spanish for changing trains on the way to your destination.)

## Sample run

`node trasbordo.js --demo nohsts` reads an invented site (example.net) whose HTTPS redirect has no HSTS header and whose page sends the header twice:

```
Trasbordo — The site is reachable, but the route has weak spots worth fixing.

Route 1 — asked for: http://example.net
  1. http://example.net/  [302]  plain HTTP  →  https://example.net/
  2. https://example.net/  [301]  no HSTS  →  https://www.example.net/
  3. https://www.example.net/  [200]  HSTS: max-age=604800

Route 2 — asked for: https://www.example.net
  1. https://www.example.net/  [200]  HSTS: max-age=604800

[CHECK] The HTTPS redirect at https://example.net/ has no HSTS header
    This address answers over HTTPS and redirects to https://www.example.net/ without the Strict-Transport-Security header. Browsers record HSTS per name, so this name stays unprotected: the next visit can start over plain HTTP again. hstspreload.org: "If you are serving an additional redirect from your HTTPS site, that redirect must still have the HSTS header (rather than the page it redirects to)".
    What to do: Send the header on redirects too. In nginx add "always" to add_header; in Apache use "Header always set". Many setups add the header only to pages, not to redirects.
[CHECK] https://www.example.net/ sends 2 HSTS headers
    Usually the server and the CMS or a plugin each add their own. A browser must "process only the first such header field" (RFC 6797), which here is: max-age=604800
    What to do: Keep one. Remove it from the place you control least (the plugin), and check again.
[CHECK] www sends HSTS, the bare domain example.net does not
    HSTS is recorded per name. The header on www does not protect example.net itself, which is the name people type.
    What to do: Send the same header on the HTTPS answers of example.net, redirects included.
[NOTE] http://example.net/ redirects to HTTPS with a temporary status (302)
    It works, but a 302, 303 or 307 is not stored by browsers by default, so every visit repeats the plain-HTTP request. A 301 or 308 "is heuristically cacheable" (RFC 9110).
    What to do: Use 301 (or 308) for the http:// to https:// redirect once you are sure it is permanent.
[NOTE] HSTS at https://www.example.net lasts 7d (max-age=604800)
    hstspreload.org recommends raising max-age in stages (5 minutes, 1 week, 1 month) and to "wait the full max-age of the stage before you move on". The preload list needs at least 31536000 (1 year).
    What to do: When this stage has passed without problems, the next one is max-age=2592000 (30d).

HSTS preload list: the hstspreload.org requirements (example.net)
  [yes] A whole registered domain, not a subdomain
  [yes] Valid certificate on https://example.net
  [yes] HTTP redirects to HTTPS on the same host first
  [yes] www works over HTTPS (if it exists in DNS)
  [no] HSTS header on https://example.net with max-age of 1 year or more, includeSubDomains and preload — no HSTS header
  [no] The HTTPS redirect at https://example.net/ carries the HSTS header
  [yes] No insecure redirect and no more than 3 redirects
  Your header does not ask for preload, and that is fine. This list is only for reference.
  Before you ask for it: hstspreload.org itself says "HSTS preloading is not recommended". It applies to every subdomain, including internal ones that are not public, and leaving the list "may take 6-12 weeks to reach most Chrome users". Plain HSTS (without preload) already gives most of the benefit.

The route it should have
  http://example.net  →  https://example.net  →  https://www.example.net
  http://www.example.net  →  https://www.example.net
  https://example.net  →  https://www.example.net
  Header to send on HTTPS answers: Strict-Transport-Security: max-age=604800
```

Exit code is 1 when something needs fixing, 0 otherwise.

## Install / run

No install, no dependencies, Node 18 or newer. The tool never opens a connection; you run `curl` yourself and give it the text.

```
# 1. print the command for your domain (or copy it from the demo page)
node trasbordo.js --command example.com

# 2. run that command and pipe the result in
for u in http://example.com http://www.example.com https://example.com https://www.example.com; do echo "> $u"; curl -sSIL --max-redirs 10 "$u"; done | node trasbordo.js --lang es
```

Windows PowerShell: `'http://example.com','http://www.example.com','https://example.com','https://www.example.com' | % { "> $_"; curl.exe -sSIL --max-redirs 10 $_ } | node trasbordo.js`

Other options: `--json`, `--start URL` (for plain `curl -I` output that has no `> address` lines), `--demo wwwfirst|loop|nohsts|clean`. It also reads `curl -v` output.

Run it only against your own site. The command sends four header requests, the same a browser would.

## What it checks

| Finding | Why it matters | Source of the rule |
|---|---|---|
| A hop after the first one travels over `http://` | Readable and rewritable on a shared network; since Chrome 154, if the HTTPS version of an address in the route does not answer, the visitor gets the "Ask-before-HTTP" warning, once per insecure redirect | Chrome adoption guide |
| The bare domain redirects to `www` before going to HTTPS on the same name | The bare domain never gets HSTS; hstspreload.org rejects it as "HTTP redirects to www first" | chromium/hstspreload `redirects.go` |
| HTTPS redirect without the HSTS header | HSTS is recorded per name; "that redirect must still have the HSTS header (rather than the page it redirects to)" | hstspreload.org |
| HTTPS goes back to HTTP; loops between HTTP/HTTPS or between www/bare domain | Site down with ERR_TOO_MANY_REDIRECTS; behind Cloudflare, the documented causes are listed | Cloudflare docs |
| Nothing answers on `https://` for a name in the route, certificate or TLS errors, name missing in DNS | Read from curl's own error line: (7), (28), (35), (60), (6), (47) | curl error list |
| HSTS header problems: no `max-age`, unreadable `max-age`, `max-age=0`, misspelt `includeSubDomains`, two headers, header sent over HTTP, HSTS on www only | A header outside the grammar is ignored; only the first header counts; over HTTP it must be ignored | RFC 6797 |
| `preload` sent without meaning to, or sent on `www`, or with a header that does not meet the list | "is considered to be requesting inclusion"; removal "may take 6-12 weeks to reach most Chrome users" | hstspreload.org |
| HSTS ramp stage | Says which stage you are in (5 minutes, 1 week, 1 month) and the next value | hstspreload.org |
| More than 3 redirects, temporary 302/307 to HTTPS, 3xx without Location, `Refresh` header, route cut (no `-L`), HEAD rejected (405) | Smaller things that slow or confuse the route | hstspreload `redirects.go`, RFC 9110 |

It then prints the route the site should have (one hop to HTTPS on the same name, one hop to the main name), the header to send, nginx and Apache snippets for that route, and the seven hstspreload.org requirements as yes / no / not in the paste, under the list's own warning that preloading is not recommended.

## Who it is for

A small business owner, or the person who runs their website, who wants to know why Chrome shows a warning before the site, why the hstspreload.org form says no, or why the site is stuck in a redirect loop after turning on a CDN.

## Why it exists

- Chrome 154 turned "Always Use Secure Connections" on by default. Chrome's own guide for site owners says "If in the process of navigating to an HTTPS site there were any redirect steps that do _not_ support HTTPS, Chrome will show an Ask-before-HTTP warning" and gives the bare-domain-to-www redirect as its example ([adoption guide](https://chromium.googlesource.com/chromium/src/+/main/docs/security/ask-before-http/ask-before-http-adoption-guide.md)).
- People have been stuck on the same hstspreload.org error for years with no plain explanation: "Error: HTTP redirects to www first" ([wordpress.org thread](https://wordpress.org/support/topic/website-full-over-https-hsts-preload-redirect-problem/), unresolved) and "Error: No HSTS header" on a redirect ([Plesk forum](https://talk.plesk.com/threads/hsts-issue-with-www-forward.366115/), [hstspreload.org issue 285](https://github.com/chromium/hstspreload.org/issues/285), February 2026).
- hstspreload.org checks a live domain and answers in English with one error at a time; it does not show the route, does not read a loop, and it is not the place to learn that "HSTS preloading is not recommended" before you tick the box ([hstspreload.org](https://hstspreload.org/)).

Full source list with dates: [RESEARCH.md](RESEARCH.md).

## Limitations

- It reads text. It cannot see redirects made by JavaScript or by a `<meta http-equiv="refresh">` inside the page, and it does not test other paths than the ones you asked curl for.
- "Valid certificate: yes" means curl accepted it when you ran the command (do not use `-k`). Expiry dates, CAA and DNSSEC are the job of [Candado](../experiment-102/); the rest of the security headers, of [Headerfix](../experiment-099/).
- Whether Chrome actually shows the Ask-before-HTTP warning depends on whether the HTTPS version of each plain-HTTP hop answers. The tool is sure only when the paste includes that address failing; otherwise it says the hop is at risk.
- "Is this a whole registered domain?" uses a short built-in list of two-part endings (co.uk, com.mx, com.ar…), not the full Public Suffix List. Unusual endings can be read wrong.
- The preload checklist is a reading of the published requirements and the open-source checker on 2 December 2026. The form at hstspreload.org has the last word.
- When curl's output is saved to a file, its error lines can appear before the answers; the tool handles that when each block starts with its `> address` line, as the suggested command does.
- The nginx and Apache snippets are starting points. Test them on a copy or at a quiet hour; a wrong redirect rule can take the site down.

## Tests

`npm test` (or `node --test test/*.test.js`): 27 tests, all on invented data and one capture of real curl output against a local test server. Nothing is tested against third-party systems.

## License

MIT

---

Daily Security Lab · Experiment 116 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
