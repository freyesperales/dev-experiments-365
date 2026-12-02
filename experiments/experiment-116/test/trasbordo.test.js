'use strict';
// All sites here are invented (example.com / example.net / example.org and the
// reserved .example TLD). No test opens a network connection.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const T = require('../trasbordo.js');

const CLI = path.join(__dirname, '..', 'trasbordo.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const has = (r, k, level) => r.findings.some((f) => f.key === k && (!level || f.level === level));
const get = (r, k) => r.findings.find((f) => f.key === k);
const row = (r, id) => r.preload.rows.find((x) => x.id === id);
const block = (...lines) => lines.join('\n') + '\n';

test('HSTS parser: the valid example from hstspreload.org', () => {
  const h = T._.parseHsts('max-age=63072000; includeSubDomains; preload');
  assert.strictEqual(h.maxAge, 63072000);
  assert.ok(h.includeSubDomains && h.preload);
  assert.deepStrictEqual(h.problems, []);
});

test('HSTS parser: case-insensitive names, quoted max-age, trailing semicolon', () => {
  const h = T._.parseHsts('MAX-AGE="300"; INCLUDESUBDOMAINS;');
  assert.strictEqual(h.maxAge, 300);
  assert.ok(h.includeSubDomains);
  assert.deepStrictEqual(h.problems, []);
});

test('HSTS parser: bad max-age, missing value, typo, unknown, repeated, empty directive', () => {
  assert.strictEqual(T._.parseHsts('max-age=1year').problems[0].k, 'badmaxage');
  assert.strictEqual(T._.parseHsts('max-age; includeSubDomains').problems[0].k, 'badmaxage');
  const typo = T._.parseHsts('max-age=300; includeSubdomain');
  assert.strictEqual(typo.problems[0].k, 'typo');
  assert.strictEqual(typo.includeSubDomains, false);
  assert.strictEqual(T._.parseHsts('max-age=300; foo=bar').problems[0].k, 'unknown');
  const rep = T._.parseHsts('max-age=300; max-age=600');
  assert.strictEqual(rep.maxAge, 300);
  assert.strictEqual(rep.problems[0].k, 'repeated');
  assert.strictEqual(T._.parseHsts('max-age=300;; preload').problems[0].k, 'empty');
});

test('registrable domain: www, subdomains and two-label suffixes', () => {
  assert.strictEqual(T._.registrable('www.example.com'), 'example.com');
  assert.strictEqual(T._.registrable('shop.eu.example.com'), 'example.com');
  assert.strictEqual(T._.registrable('www.example.co.uk'), 'example.co.uk');
  assert.strictEqual(T._.registrable('tienda.example.com.mx'), 'example.com.mx');
  assert.strictEqual(T._.registrable('example.cl'), 'example.cl');
});

test('markers: "> url", shell prompt with curl, bare url; never a header or a curl -v line', () => {
  assert.strictEqual(T._.markerUrl('> http://example.com'), 'http://example.com');
  assert.strictEqual(T._.markerUrl('$ curl -sSIL http://example.com/'), 'http://example.com/');
  assert.strictEqual(T._.markerUrl('PS C:\\Users\\ana> curl.exe -sIL "https://www.example.com"'), 'https://www.example.com');
  assert.strictEqual(T._.markerUrl('=== https://example.com ==='), 'https://example.com');
  assert.strictEqual(T._.markerUrl('curl -I example.com'), 'http://example.com');
  assert.strictEqual(T._.markerUrl('Location: https://example.com/'), null);
  assert.strictEqual(T._.markerUrl('link: <https://example.com/wp-json/>; rel="https://api.w.org/"'), null);
  assert.strictEqual(T._.markerUrl('> Host: example.com'), null);
  assert.strictEqual(T._.markerUrl('report-to: {"endpoints":[{"url":"https://a.example/report"}]}'), null);
});

test('parse: CRLF, HTTP/2 lowercase headers, relative Location, proxy and 103 lines skipped', () => {
  const text = ['> http://example.com/tienda', 'HTTP/1.1 200 Connection established', '',
    'HTTP/1.1 301 Moved Permanently', 'Location: /tienda/', '',
    'HTTP/1.1 301 Moved Permanently', 'Location: https://example.com/tienda/', '',
    'HTTP/2 103', 'link: </a.css>; rel=preload', '',
    'HTTP/2 200', 'strict-transport-security: max-age=300', ''].join('\r\n');
  const [c] = T.parse(text);
  assert.strictEqual(c.hops.length, 3);
  assert.deepStrictEqual(c.hops.map((h) => h.url), ['http://example.com/tienda', 'http://example.com/tienda/', 'https://example.com/tienda/']);
  assert.strictEqual(c.hops[2].hsts.maxAge, 300);
  assert.strictEqual(c.finalUrl, 'https://example.com/tienda/');
});

test('parse: four marked blocks give four routes; a curl error ends its route', () => {
  const chains = T.parse(T.DEMOS.wwwfirst);
  assert.strictEqual(chains.length, 4);
  assert.strictEqual(chains[2].hops.length, 0);
  assert.strictEqual(chains[2].errors[0].code, 7);
  assert.strictEqual(chains[2].pendingUrl, 'https://example.com/');
});

test('parse: curl -v output names the route from the request lines', () => {
  const text = block('* Connected to example.com (192.0.2.10) port 80', '> HEAD / HTTP/1.1', '> Host: example.com', '> User-Agent: curl/8.9.1', '>',
    '< HTTP/1.1 301 Moved Permanently', '< Location: https://example.com/', '<',
    '* Connected to example.com (192.0.2.10) port 443', '> HEAD / HTTP/2', '> Host: example.com', '>',
    '< HTTP/2 200', '< strict-transport-security: max-age=31536000', '<');
  const chains = T.parse(text);
  assert.strictEqual(chains.length, 1);
  assert.strictEqual(chains[0].start, 'http://example.com/');
  assert.strictEqual(chains[0].hops[1].url, 'https://example.com/');
  assert.strictEqual(chains[0].hops[1].hsts.maxAge, 31536000);
});

test('unmarked curl -I output: start comes from --start, otherwise the block is flagged', () => {
  const text = block('HTTP/1.1 301 Moved Permanently', 'Location: https://example.com/', '', 'HTTP/2 200', 'strict-transport-security: max-age=300', '');
  const anon = T.analyze(text);
  assert.ok(has(anon, 'nostart', 'info'));
  assert.strictEqual(anon.chains[0].hops[1].url, 'https://example.com/');
  const named = T.analyze(text, { start: 'http://example.com' });
  assert.ok(!has(named, 'nostart'));
  assert.strictEqual(row(named, 'samehost').state, 'pass');
});

test('the classic: http apex -> http www -> https www is three problems', () => {
  const r = T.analyze(T.DEMOS.wwwfirst);
  assert.strictEqual(r.verdict, 'fix');
  assert.strictEqual(r.domain, 'example.com');
  assert.ok(has(r, 'wwwfirst', 'fix'));
  assert.ok(has(r, 'hop.insecure', 'fix'));
  assert.ok(has(r, 'err.connect', 'fix'));
  assert.ok(has(r, 'preload.elsewhere', 'check'));
  assert.ok(!has(r, 'preload.sent'));
  assert.strictEqual(row(r, 'samehost').state, 'fail');
  assert.strictEqual(row(r, 'samehost').vars.why, 'www');
  assert.strictEqual(row(r, 'header').state, 'unknown');
  assert.strictEqual(r.preload.state, 'notready');
  assert.strictEqual(r.canonical, 'https://www.example.com/');
  assert.deepStrictEqual(r.ideal.routes[0], ['http://example.com', 'https://example.com', 'https://www.example.com']);
});

test('http apex -> https www (secure but www first) is a check, with the preload wording', () => {
  const r = T.analyze(block('> http://example.com', 'HTTP/1.1 301 Moved Permanently', 'Location: https://www.example.com/', '', 'HTTP/2 200', 'strict-transport-security: max-age=31536000', ''));
  assert.ok(has(r, 'wwwfirst', 'check'));
  assert.ok(!has(r, 'hop.insecure'));
  assert.match(T.finding(get(r, 'wwwfirst'), 'en').body, /HTTP redirects to www first/);
  assert.ok(has(r, 'hsts.apexunknown', 'info'));
});

test('loop between http and https behind Cloudflare', () => {
  const r = T.analyze(T.DEMOS.loop);
  assert.strictEqual(r.verdict, 'fix');
  assert.ok(has(r, 'loop.scheme', 'fix'));
  assert.ok(has(r, 'loop.cloudflare', 'check'));
  assert.ok(has(r, 'hop.downgrade', 'fix'));
  assert.ok(!has(r, 'toomany'));
  assert.ok(!has(r, 'err.other'));
});

test('loop between www and bare domain, detected without a curl error', () => {
  const r = T.analyze(block('> https://example.com', 'HTTP/2 301', 'location: https://www.example.com/', '', 'HTTP/2 301', 'location: https://example.com/', '', 'HTTP/2 301', 'location: https://www.example.com/', ''));
  assert.ok(has(r, 'loop.host', 'fix'));
  assert.ok(!has(r, 'loop.cloudflare'));
});

test('HSTS missing on the HTTPS redirect, two headers, www only, temporary redirect, ramp stage', () => {
  const r = T.analyze(T.DEMOS.nohsts);
  assert.strictEqual(r.verdict, 'check');
  assert.ok(has(r, 'hsts.missing.redirect', 'check'));
  assert.ok(has(r, 'hsts.multiple', 'check'));
  assert.ok(has(r, 'hsts.wwwonly', 'check'));
  assert.ok(has(r, 'temporary', 'info'));
  const ramp = get(r, 'hsts.ramp');
  assert.strictEqual(ramp.vars.age, 604800);
  assert.strictEqual(ramp.vars.next, 2592000);
  assert.strictEqual(row(r, 'redirecthsts').state, 'fail');
  assert.strictEqual(r.findings.filter((f) => f.key === 'hsts.multiple').length, 1, 'same hop seen from two starts is reported once');
});

test('clean route: verdict ok, no preload asked, exit code 0', () => {
  const r = T.analyze(T.DEMOS.clean);
  assert.strictEqual(r.verdict, 'ok');
  assert.ok(has(r, 'allgood', 'ok'));
  assert.ok(has(r, 'hsts.subdomains', 'info'));
  assert.strictEqual(r.preload.state, 'notasked');
  assert.strictEqual(row(r, 'header').vars.missing, 'preload');
});

test('fully preload-ready domain: every row passes and the "preload" finding explains the consequences', () => {
  const hs = 'strict-transport-security: max-age=63072000; includeSubDomains; preload';
  const r = T.analyze(block('> http://example.com', 'HTTP/1.1 301 Moved Permanently', 'Location: https://example.com/', '', 'HTTP/2 200', hs, '',
    '> https://www.example.com', 'HTTP/2 301', 'location: https://example.com/', hs, '', 'HTTP/2 200', hs, ''));
  assert.strictEqual(r.preload.state, 'ready');
  assert.ok(r.preload.rows.every((x) => x.state === 'pass'));
  assert.ok(has(r, 'preload.sent', 'check'));
  assert.match(T.finding(get(r, 'preload.sent'), 'es').body, /6 a 12 semanas/);
});

test('preload directive with a short max-age or without includeSubDomains is flagged as not meeting the list', () => {
  const r = T.analyze(block('> https://example.com', 'HTTP/2 200', 'strict-transport-security: max-age=86400; preload', ''));
  assert.ok(has(r, 'preload.sentbad', 'check'));
  assert.match(row(r, 'header').vars.missing, /max-age>=31536000 \(now 86400\)/);
  assert.match(row(r, 'header').vars.missing, /includeSubDomains/);
});

test('plain HTTP site with no redirect, and HSTS sent over HTTP', () => {
  const r = T.analyze(block('> http://example.com', 'HTTP/1.1 200 OK', 'Strict-Transport-Security: max-age=31536000', ''));
  assert.ok(has(r, 'http.noredirect', 'fix'));
  assert.ok(has(r, 'hsts.overhttp', 'info'));
  assert.strictEqual(row(r, 'samehost').vars.why, 'noredirect');
});

test('max-age=0, unreadable max-age and a header with no max-age', () => {
  assert.ok(has(T.analyze(block('> https://example.com', 'HTTP/2 200', 'strict-transport-security: max-age=0', '')), 'hsts.zero', 'check'));
  assert.ok(has(T.analyze(block('> https://example.com', 'HTTP/2 200', 'strict-transport-security: max-age=one year', '')), 'hsts.badmaxage', 'fix'));
  assert.ok(has(T.analyze(block('> https://example.com', 'HTTP/2 200', 'strict-transport-security: includeSubDomains', '')), 'hsts.nomaxage', 'fix'));
});

test('certificate error on the bare domain, DNS error on www, HEAD rejected', () => {
  const r = T.analyze(block('> https://example.com', 'curl: (60) SSL: no alternative certificate subject name matches target host name \'example.com\'', '',
    '> https://www.example.net', 'curl: (6) Could not resolve host: www.example.net', '',
    '> https://example.org', 'HTTP/1.1 405 Method Not Allowed', 'Allow: GET', ''));
  assert.ok(has(r, 'err.cert', 'fix'));
  assert.ok(has(r, 'err.dns', 'fix'));
  assert.ok(has(r, 'final.head', 'check'));
  assert.strictEqual(row(r, 'cert').state, 'fail');
});

test('more than three redirects, a subdomain, and two different final sites', () => {
  const many = T.analyze(block('> http://shop.example.com', 'HTTP/1.1 301 Moved', 'Location: https://shop.example.com/', '', 'HTTP/2 301', 'location: https://shop.example.com/es', '',
    'HTTP/2 301', 'location: https://shop.example.com/es/', '', 'HTTP/2 302', 'location: https://shop.example.com/es/inicio', '', 'HTTP/2 200', 'strict-transport-security: max-age=31536000', ''));
  assert.strictEqual(get(many, 'toomany').vars.n, 4);
  assert.strictEqual(row(many, 'domain').state, 'fail');
  assert.strictEqual(row(many, 'chain').state, 'fail');
  const two = T.analyze(block('> https://example.com', 'HTTP/2 200', 'strict-transport-security: max-age=300', '', '> https://www.example.com', 'HTTP/2 200', 'strict-transport-security: max-age=300', ''));
  assert.ok(has(two, 'twofinals', 'check'));
});

test('curl -I without -L leaves the route cut; redirect without Location; Refresh header', () => {
  assert.ok(has(T.analyze(block('> http://example.com', 'HTTP/1.1 301 Moved Permanently', 'Location: https://example.com/', '')), 'incomplete', 'info'));
  assert.ok(has(T.analyze(block('> https://example.com', 'HTTP/1.1 302 Found', 'Server: x', '')), 'nolocation', 'check'));
  assert.ok(has(T.analyze(block('> https://example.com', 'HTTP/1.1 200 OK', 'Refresh: 0; url=https://www.example.com/', 'Strict-Transport-Security: max-age=300', '')), 'refresh', 'check'));
});

test('server snippets follow the main name and carry the header on redirects', () => {
  const r = T.analyze(T.DEMOS.nohsts);
  assert.strictEqual(r.ideal.www, true);
  assert.match(r.ideal.nginx, /server_name example\.net;\n[\s\S]*add_header Strict-Transport-Security "max-age=604800" always;\n\s+return 301 https:\/\/www\.example\.net\$request_uri;/);
  assert.match(r.ideal.apache, /RewriteCond %\{HTTP_HOST\} \^example\\\.net\$ \[NC\]/);
  assert.match(r.ideal.apache, /Header always set Strict-Transport-Security/);
  const apex = T.analyze(block('> http://www.example.com', 'HTTP/1.1 301 Moved', 'Location: http://example.com/', '', 'HTTP/1.1 301 Moved', 'Location: https://example.com/', '', 'HTTP/2 200', ''));
  assert.strictEqual(apex.ideal.www, false);
  assert.match(apex.ideal.header, /^max-age=300$/);
  assert.match(apex.ideal.nginx, /server_name www\.example\.com;/);
});

test('every finding key has English and Spanish text, with no placeholder left unfilled', () => {
  const samples = [T.DEMOS.wwwfirst, T.DEMOS.loop, T.DEMOS.nohsts, T.DEMOS.clean];
  for (const s of samples) {
    const r = T.analyze(s);
    for (const f of r.findings) for (const lang of ['en', 'es']) {
      const t = T.finding(f, lang);
      assert.ok(T._.TXT[lang][f.key], 'text for ' + f.key + ' in ' + lang);
      assert.doesNotMatch(t.title + t.body + t.fix, /\{\w+\}/, f.key + ' ' + lang);
    }
    for (const lang of ['en', 'es']) assert.doesNotMatch(T.toText(r, lang), /undefined|\{\w+\}/);
  }
  assert.deepStrictEqual(Object.keys(T._.TXT.en).sort(), Object.keys(T._.TXT.es).sort());
});

test('command builder cleans the domain and never emits shell metacharacters', () => {
  assert.match(T.command('https://www.Example.com/contacto', 'sh'), /^for u in http:\/\/example\.com http:\/\/www\.example\.com https:\/\/example\.com https:\/\/www\.example\.com; do echo "> \$u"; curl -sSIL --max-redirs 10 "\$u"; done$/);
  assert.match(T.command('example.com; rm -rf ~', 'sh'), /http:\/\/example\.com http/);
  assert.doesNotMatch(T.command('a.example$(id)', 'powershell'), /\$\(id\)/);
  assert.match(T.command('example.cl', 'powershell'), /curl\.exe -sSIL/);
});

test('CLI: demo exit codes, Spanish output, JSON, stdin, empty input', () => {
  const bad = run(['--demo', 'wwwfirst', '--lang', 'es']);
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout, /ARREGLAR/);
  assert.match(bad.stdout, /Ruta 1 — se pidió: http:\/\/example\.com/);
  const ok = run(['--demo', 'clean']);
  assert.strictEqual(ok.status, 0);
  const js = JSON.parse(run(['--demo', 'loop', '--json']).stdout);
  assert.strictEqual(js.verdict, 'fix');
  assert.strictEqual(js.routes[0].hops.length, 4);
  const piped = run(['--start', 'http://example.com'], 'HTTP/1.1 200 OK\nServer: x\n\n');
  assert.strictEqual(piped.status, 1);
  assert.match(piped.stdout, /does not redirect/);
  const empty = run([], 'nothing useful here\n');
  assert.strictEqual(empty.status, 0);
  assert.match(empty.stdout, /No HTTP answers found/);
});

test('real curl 8 output captured against a local fixture server: stderr line printed before the answers', () => {
  // Captured with: curl -sSIL --max-redirs 5 URL 2>&1 > file  (a 127.0.0.1 server made for this test)
  const text = require('node:fs').readFileSync(path.join(__dirname, 'fixtures', 'real-curl-local.txt'), 'utf8');
  const r = T.analyze(text);
  assert.strictEqual(r.chains.length, 3);
  assert.deepStrictEqual(r.chains[0].hops.map((h) => h.url), ['http://127.0.0.1:8080/', 'http://127.0.0.1:8080/a', 'http://127.0.0.1:8080/b']);
  assert.strictEqual(r.chains[1].hops.length, 6, 'the six answers belong to the route whose error came first');
  assert.strictEqual(r.chains[1].errors[0].code, 47);
  assert.ok(has(r, 'loop.mixed', 'fix') || has(r, 'loop.host', 'fix') || has(r, 'loop.scheme', 'fix'));
  assert.ok(!has(r, 'nostart'));
  assert.ok(!has(r, 'toomany'));
  assert.ok(has(r, 'hsts.overhttp', 'info'));
  assert.ok(has(r, 'err.tls', 'fix'));
  assert.strictEqual(r.preload, null, 'no preload checklist for an IP address');
});
