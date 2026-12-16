'use strict';
// All sites here are invented (example.com / example.net / example.org and the
// reserved .invalid TLD). No test opens a network connection. The one capture of
// real curl output (fixtures/real-curl-local.txt) was taken against a local test
// server on 127.0.0.1.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const M = require('../migaja.js');

const CLI = path.join(__dirname, '..', 'migaja.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const has = (r, k, level) => r.findings.some((f) => f.key === k && (!level || f.level === level));
const get = (r, k, cookie) => r.findings.find((f) => f.key === k && (!cookie || f.cookie === cookie));
const page = (url, ...headers) => ['> ' + url, 'HTTP/2 200', 'date: Wed, 16 Dec 2026 10:00:00 GMT', ...headers].join('\n');
const P = M._.parseSetCookie;

test('parser: attributes are case-insensitive, last value wins, leading dot in Domain is dropped', () => {
  const c = P('sid=abc; path=/; DOMAIN=.Example.COM; secure; HTTPONLY; samesite=strict; max-age=60; Max-Age=120');
  assert.strictEqual(c.name, 'sid');
  assert.strictEqual(c.value, 'abc');
  assert.ok(c.secure && c.httpOnly);
  assert.strictEqual(c.sameSite, 'Strict');
  assert.strictEqual(c.domain, 'example.com');
  assert.strictEqual(c.maxAge, 120);
  assert.deepStrictEqual(c.repeated, ['Max-Age']);
});

test('parser: no "=" means an empty name (rfc6265bis), unknown SameSite is "invalid", long attribute ignored', () => {
  assert.strictEqual(P('justavalue').name, '');
  assert.strictEqual(P('justavalue').value, 'justavalue');
  assert.strictEqual(P('a=b; SameSite=Relaxed').sameSite, 'invalid');
  const long = P('a=b; Path=/' + 'x'.repeat(1100) + '; Secure');
  assert.deepStrictEqual(long.longAttrs, ['Path']);
  assert.strictEqual(long.path, null);
  assert.ok(long.secure);
});

test('parser: bytes() counts UTF-8, not characters', () => {
  assert.strictEqual(M._.bytes('ñ'), 2);
  assert.strictEqual(M._.bytes('€'), 3);
  assert.strictEqual(M._.bytes('😀'), 4);
});

test('classify: WordPress, WooCommerce, Laravel, CSRF, infrastructure', () => {
  assert.strictEqual(M._.classify('wordpress_logged_in_0a1b2c3d4e5f60718293a4b5c6d7e8f9').kind, 'login');
  assert.strictEqual(M._.classify('wordpress_test_cookie').kind, 'prefs');
  assert.strictEqual(M._.classify('wp_woocommerce_session_0a1b2c').kind, 'cart');
  assert.strictEqual(M._.classify('laravel_session').who, 'laravel');
  assert.strictEqual(M._.classify('my-app-session').who, 'laravel');
  assert.strictEqual(M._.classify('XSRF-TOKEN').kind, 'csrf');
  assert.strictEqual(M._.classify('AWSALBCORS').kind, 'infra');
  assert.strictEqual(M._.classify('__cf_bm').kind, 'infra');
  assert.strictEqual(M._.classify('remember_token').kind, 'likely');
  assert.strictEqual(M._.classify('theme').kind, 'other');
});

test('session cookie without Secure/HttpOnly/SameSite on HTTPS: two fixes and a check, with ZAP ids', () => {
  const r = M.analyze(page('https://www.example.com/', 'set-cookie: PHPSESSID=abc; path=/'));
  assert.strictEqual(get(r, 'nosecure').level, 'fix');
  assert.strictEqual(get(r, 'nosecure').zap, '10011');
  assert.strictEqual(get(r, 'nohttponly').level, 'fix');
  assert.strictEqual(get(r, 'nohttponly').zap, '10010');
  assert.strictEqual(get(r, 'nosamesite').level, 'check');
  assert.strictEqual(get(r, 'nosamesite').zap, '10054-1');
  assert.strictEqual(r.verdict, 'fix');
});

test('SameSite=None without Secure: the cookie is rejected and nothing else is reported for it', () => {
  const r = M.analyze(page('https://shop.example.net/', 'Set-Cookie: sess=1; Path=/; HttpOnly; SameSite=None'));
  const f = get(r, 'nonenosecure');
  assert.strictEqual(f.level, 'fix');
  assert.strictEqual(f.zap, '10054-2');
  assert.ok(r.cookies[0].rejected);
  assert.ok(!has(r, 'nosecure'));
});

test('__Host- prefix: Path, Domain and Secure are each required; a correct one passes', () => {
  const bad = M.analyze(page('https://www.example.com/', 'Set-Cookie: __Host-sid=1; Path=/app; Domain=example.com; HttpOnly'));
  const f = get(bad, 'hostprefix');
  assert.ok(f && f.level === 'fix');
  assert.match(f.title.en, /Secure, Path=\/, no Domain/);
  const ok = M.analyze(page('https://www.example.com/', 'Set-Cookie: __Host-sid=1; Path=/; Secure; HttpOnly; SameSite=Lax'));
  assert.strictEqual(ok.verdict, 'ok');
});

test('__Secure- without Secure, Partitioned without Secure, Secure over plain HTTP', () => {
  assert.ok(has(M.analyze(page('https://a.example.com/', 'Set-Cookie: __Secure-id=1; Path=/')), 'secureprefix', 'fix'));
  assert.ok(has(M.analyze(page('https://a.example.com/', 'Set-Cookie: w=1; Path=/; Partitioned; SameSite=None')), 'partnosecure', 'fix'));
  assert.ok(has(M.analyze(page('http://a.example.com/', 'Set-Cookie: sid=1; Path=/; Secure; HttpOnly')), 'securehttp', 'fix'));
});

test('Domain that does not cover the host is rejected; a parent domain on a session cookie is loosely scoped (90033)', () => {
  assert.ok(has(M.analyze(page('https://shop.example.com/', 'Set-Cookie: sid=1; Domain=example.net; Secure; HttpOnly; SameSite=Lax')), 'foreigndomain', 'fix'));
  const r = M.analyze(page('https://shop.example.com/', 'Set-Cookie: PHPSESSID=1; Domain=.example.com; Path=/; Secure; HttpOnly; SameSite=Lax'));
  assert.strictEqual(get(r, 'domainwide').zap, '90033');
  assert.strictEqual(M._.domainMatch('shop.example.com', 'example.com'), true);
  assert.strictEqual(M._.domainMatch('badexample.com', 'example.com'), false);
});

test('WordPress on HTTPS issuing AUTH_COOKIE or a non-Secure logged-in cookie: one is_ssl finding and the wp-config fix', () => {
  const r = M.analyze(M.DEMOS.shop);
  const wp = r.findings.filter((f) => f.key === 'wpnotssl');
  assert.strictEqual(wp.length, 1);
  assert.strictEqual(wp[0].cookies.length, 2);
  const fx = M.fixes(r, r.findings, 'en');
  const wpfix = fx.find((x) => /wp-config/.test(x.title));
  assert.ok(wpfix && /HTTP_X_FORWARDED_PROTO/.test(wpfix.code) && /FORCE_SSL_ADMIN/.test(wpfix.code));
  // WordPress login cookies are fixed in wp-config.php, not with nginx lines
  const ng = fx.find((x) => /nginx/.test(x.title));
  assert.ok(!/wordpress_logged_in/.test(ng.code));
  assert.match(ng.code, /proxy_cookie_flags ~\^wp_woocommerce_session_ secure httponly samesite=lax;/);
});

test('PHP version from X-Powered-By: older than 8.6 says the new defaults are not there', () => {
  const r = M.analyze(M.DEMOS.shop);
  const php = M.fixes(r, r.findings, 'en').find((x) => /^PHP/.test(x.title));
  assert.match(php.note, /PHP\/8\.2\.29/);
  assert.match(php.note, /Since PHP 8\.6/);
  const r2 = M.analyze(page('https://www.example.com/', 'x-powered-by: PHP/8.6.1', 'set-cookie: PHPSESSID=1; path=/'));
  const php2 = M.fixes(r2, r2.findings, 'en').find((x) => /^PHP/.test(x.title));
  assert.match(php2.note, /already defaults/);
});

test('CSRF token without HttpOnly is a note, infrastructure cookies are notes, not fixes', () => {
  const r = M.analyze(page('https://www.example.com/', 'set-cookie: XSRF-TOKEN=x; Path=/; Secure; SameSite=Lax', 'set-cookie: AWSALB=y; Path=/; Expires=Wed, 23 Dec 2026 10:00:00 GMT'));
  assert.strictEqual(get(r, 'csrf-readable').level, 'note');
  assert.strictEqual(get(r, 'infra-secure').level, 'note');
  assert.ok(!r.findings.some((f) => f.level === 'fix'));
});

test('lifetime: over 400 days is a note (Chrome caps it), long session is a check, past expiry is a deletion', () => {
  const r = M.analyze(page('https://www.example.com/', 'set-cookie: pref=1; Max-Age=63072000; Path=/; Secure; SameSite=Lax'));
  assert.ok(has(r, 'over400', 'note'));
  const s = M.analyze(page('https://www.example.com/', 'set-cookie: sessionid=1; Max-Age=7776000; Path=/; Secure; HttpOnly; SameSite=Lax'));
  assert.ok(has(s, 'longsession', 'check'));
  const d = M.analyze(page('https://www.example.com/', 'set-cookie: PHPSESSID=deleted; expires=Thu, 01 Jan 1970 00:00:01 GMT; path=/'));
  assert.ok(has(d, 'deleting', 'note'));
  assert.ok(!has(d, 'nosecure'));
  assert.strictEqual(d.verdict, 'ok');
});

test('values: an email address is a check, a JWT is a note, a value over 4096 bytes is dropped', () => {
  assert.ok(has(M.analyze(page('https://e.example.com/', 'set-cookie: who=ana%40example.com; Path=/; Secure; SameSite=Lax')), 'email', 'check'));
  assert.ok(has(M.analyze(page('https://e.example.com/', 'set-cookie: tok=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc; Path=/; Secure; HttpOnly; SameSite=Lax')), 'jwt', 'note'));
  assert.ok(has(M.analyze(page('https://e.example.com/', 'set-cookie: big=' + 'a'.repeat(4100) + '; Secure')), 'toolong', 'fix'));
});

test('same cookie twice in one answer with the same scope is a check; WordPress path pairs are not', () => {
  const r = M.analyze(page('https://e.example.com/', 'set-cookie: sid=1; Path=/; Secure; HttpOnly; SameSite=Lax', 'set-cookie: sid=1; Path=/; HttpOnly'));
  assert.ok(has(r, 'dupcookie', 'check'));
  const wp = M.analyze(page('https://e.example.com/', 'set-cookie: wordpress_sec_0a1b2c3d4e5f60718293a4b5c6d7e8f9=a; path=/wp-content/plugins; secure; HttpOnly', 'set-cookie: wordpress_sec_0a1b2c3d4e5f60718293a4b5c6d7e8f9=a; path=/wp-admin; secure; HttpOnly'));
  assert.ok(!has(wp, 'dupcookie'));
});

test('CORS: reflected test origin with credentials is a fix (40040); without credentials a check', () => {
  const r = M.analyze(page('https://api.example.org/api/me', 'Access-Control-Allow-Origin: https://cors-check.invalid', 'Access-Control-Allow-Credentials: true', 'Vary: Origin'));
  assert.strictEqual(get(r, 'cors-reflect-cred').level, 'fix');
  assert.strictEqual(get(r, 'cors-reflect-cred').zap, '40040');
  assert.ok(r.cors[0].reflected);
  const r2 = M.analyze(page('https://api.example.org/api/me', 'Access-Control-Allow-Origin: https://cors-check.invalid', 'Vary: Origin'));
  assert.ok(has(r2, 'cors-reflect', 'check'));
});

test('CORS: --origin and "> Origin:" from curl -v are used as the sent origin', () => {
  const r = M.analyze(page('https://api.example.org/x', 'Access-Control-Allow-Origin: https://evil.example.net', 'Access-Control-Allow-Credentials: true'), { origin: 'https://evil.example.net' });
  assert.ok(has(r, 'cors-reflect-cred', 'fix'));
  const v = ['* Connected to api.example.org (192.0.2.10) port 443', '* SSL connection using TLSv1.3', '> GET /api/me HTTP/2', '> Host: api.example.org', '> Origin: https://other.example.net', '>', '< HTTP/2 200', '< access-control-allow-origin: https://other.example.net', '< access-control-allow-credentials: true', '<'].join('\n');
  const rv = M.analyze(v);
  assert.strictEqual(rv.responses[0].url, 'https://api.example.org/api/me');
  assert.ok(has(rv, 'cors-reflect-cred', 'fix'));
});

test('CORS: null origin, * with credentials, * on an API address, * on a font, missing Vary, two values', () => {
  const api = M.analyze(M.DEMOS.api);
  assert.ok(has(api, 'cors-star-cred', 'check'));
  assert.ok(has(api, 'cors-null', 'check'));
  assert.ok(has(api, 'cors-vary', 'check'));
  assert.ok(has(M.analyze(page('https://www.example.com/wp-json/wp/v2/users', 'Access-Control-Allow-Origin: *')), 'cors-star-api', 'check'));
  assert.ok(has(M.analyze(page('https://cdn.example.com/fonts/a.woff2', 'Access-Control-Allow-Origin: *')), 'cors-star', 'note'));
  assert.ok(has(M.analyze(page('https://www.example.com/', 'Access-Control-Allow-Origin: https://a.example.com, https://b.example.com')), 'cors-multi', 'fix'));
  assert.ok(has(M.analyze(page('https://www.example.com/', 'Access-Control-Allow-Origin: null', 'Access-Control-Allow-Credentials: true')), 'cors-null', 'fix'));
});

test('input: plain Set-Cookie lines without a status line, and --url for the address', () => {
  const r = M.analyze('Set-Cookie: PHPSESSID=1; path=/\nSet-Cookie: lang=es', { url: 'https://www.example.com/' });
  assert.strictEqual(r.cookies.length, 2);
  assert.strictEqual(r.responses[0].url, 'https://www.example.com/');
  const empty = M.analyze('nothing here');
  assert.ok(has(empty, 'empty'));
});

test('real curl output (local test server): redirect followed, relative Location resolved, reflected origin found', () => {
  const txt = fs.readFileSync(path.join(__dirname, 'fixtures', 'real-curl-local.txt'), 'utf8');
  const r = M.analyze(txt);
  assert.strictEqual(r.responses.length, 2);
  assert.strictEqual(r.responses[1].url, 'http://127.0.0.1:18929/account/');
  assert.deepStrictEqual(r.cookies.map((c) => c.name), ['lang', 'PHPSESSID', 'remember_token']);
  assert.ok(has(r, 'cors-reflect-cred', 'fix'));
  // plain HTTP: missing Secure is a check (move to HTTPS first), not a fix
  assert.strictEqual(get(r, 'nosecure', 'PHPSESSID').level, 'check');
  assert.ok(has(r, 'over400'));
});

test('demos: clean has nothing to fix; payment finds the rejected PrestaShop cookie and the broken __Host- cookie', () => {
  assert.strictEqual(M.analyze(M.DEMOS.clean).verdict, 'ok');
  const p = M.analyze(M.DEMOS.payment);
  assert.ok(has(p, 'nonenosecure', 'fix'));
  assert.ok(has(p, 'hostprefix', 'fix'));
  assert.ok(has(p, 'email', 'check'));
});

test('Spanish output: every finding has text in both languages, no English labels leak', () => {
  for (const d of Object.keys(M.DEMOS)) {
    const r = M.analyze(M.DEMOS[d]);
    for (const f of r.findings) for (const k of ['title', 'why', 'todo']) { assert.ok(f[k].en && f[k].es, d + ' ' + f.key + ' ' + k); }
    const es = M.render(r, 'es');
    assert.ok(!/Kind of cookie|What to do|Probably a session|Unknown purpose/.test(es), d);
  }
});

test('command: shell and PowerShell versions, rejects junk', () => {
  assert.match(M.command('Example.com'), /curl -sS -L -D - -o \/dev\/null -H "Origin: https:\/\/cors-check\.invalid" "\$u"/);
  assert.match(M.command('https://example.com/path', 'powershell'), /curl\.exe .*-o NUL/);
  assert.strictEqual(M.command('not a domain; rm -rf /'), null);
});

test('CLI: exit codes, --json, --lang es, --demo', () => {
  assert.strictEqual(run(['--demo', 'clean']).status, 0);
  assert.strictEqual(run(['--demo', 'shop']).status, 2);
  assert.strictEqual(run(['--url', 'https://www.example.com/'], 'Set-Cookie: pref=1; Path=/').status, 1);
  const j = JSON.parse(run(['--demo', 'api', '--json']).stdout);
  assert.strictEqual(j.verdict, 'fix');
  assert.ok(Array.isArray(j.fixes) && j.fixes.length);
  assert.match(run(['--demo', 'payment', '--lang', 'es']).stdout, /Hallazgos/);
});

test('browser files: no network APIs and the page CSP blocks connections', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /connect-src 'none'/);
  for (const f of ['migaja.js', 'app.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|innerHTML/.test(src), f);
  }
});
