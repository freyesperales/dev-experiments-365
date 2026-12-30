'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), http = require('http');
const { spawnSync } = require('child_process');
const V = require('../vitrina.js'), CLI = path.join(__dirname, '../vitrina.js');
const H = (...l) => ['HTTP/2 200', ...l].join('\n');
const run = (mine, o) => V.analyze(Object.assign({ mine, type: 'account' }, o));
const codes = r => r.general.concat(...r.pages.map(p => p.findings)).map(f => f.level + ':' + f.code);
const PRIV = 'cache-control: private, no-store';

test('reads curl -I, curl -v, redirects, and both browser copy formats', () => {
  assert.deepEqual(V.parseHeaders('HTTP/1.1 301 Moved\r\nLocation: /a\r\n\r\nHTTP/2 200 \r\nAge: 5\r\n').map(r => r.status), [301, 200]);
  const v = V.parseHeaders('* Connected\n> GET / HTTP/2\n> Cookie: secret=1\n< HTTP/2 200\n< cache-control: private\n{ [5 bytes]');
  assert.equal(v.length, 1); assert.deepEqual(v[0].headers, { 'cache-control': ['private'] });
  assert.deepEqual(V.parseHeaders('cache-control:\nprivate, no-store\ncf-cache-status:\nHIT')[0].headers, { 'cache-control': ['private, no-store'], 'cf-cache-status': ['HIT'] });
  assert.deepEqual(V.parseHeaders('cache-control\nprivate, no-store\nage\n12')[0].headers, { 'cache-control': ['private, no-store'], age: ['12'] });
});
test('request headers pasted by mistake are ignored', () => {
  const r = V.parseHeaders('Response Headers\ncache-control: private\nRequest Headers\ncookie: wordpress_logged_in_x=abc\ncache-control: max-age=0');
  assert.deepEqual(r[0].headers, { 'cache-control': ['private'] });
  assert.deepEqual(V.parseHeaders('Encabezados de solicitud\ncookie: a=b\nEncabezados de respuesta\nage: 3')[0].headers, { age: ['3'] });
});
test('status line copied from the General block', () => {
  assert.equal(V.parseHeaders('Status Code: 302 Found\nlocation: /login')[0].status, 302);
  assert.equal(V.parseHeaders('Status Code\n200 OK\ncache-control: private')[0].status, 200);
});
test('a copy served on a personal page is a FIX for each cache', () => {
  for (const [l, who] of [['cf-cache-status: HIT', 'Cloudflare'], ['cf-cache-status: UPDATING', 'Cloudflare'], ['x-litespeed-cache: hit', 'LiteSpeed'], ['x-cache: Hit from cloudfront', 'CloudFront'], ['x-cache: RefreshHit from cloudfront', 'CloudFront'], ['x-vercel-cache: STALE', 'Vercel'], ['x-kinsta-cache: HIT', 'Kinsta'], ['x-sucuri-cache: HIT', 'Sucuri'], ['x-cache: MISS, HIT', 'x-cache'], ['x-cache: HIT: 3', 'x-cache'], ['x-cache: TCP_MEM_HIT from a1-2-3-4', 'Akamai'], ['x-fastcgi-cache: HIT', 'nginx'], ['cache-status: "Netlify Edge"; hit', 'Netlify Edge']]) {
    const r = run(H(PRIV, l)); assert.equal(r.verdict, 'copy', l); assert.ok(codes(r).includes('fix:hit'), l); assert.deepEqual(r.caches, [who], l);
  }
});
test('answers that did not come from a copy are not accused', () => {
  for (const l of ['cf-cache-status: DYNAMIC', 'cf-cache-status: BYPASS', 'x-cache: Miss from cloudfront', 'x-cache: MISS', 'x-vercel-cache: MISS', 'x-cache: TCP_MISS from a1', 'cache-status: "Netlify Edge"; fwd=miss', 'x-cache-enabled: True', 'x-cache-hits: 0', 'age: 0'])
    assert.equal(run(H(PRIV, l)).verdict, 'ok', l);
});
test('LiteSpeed: a private copy is fine, a miss is not conclusive unless the plugin said no', () => {
  assert.deepEqual(codes(run(H(PRIV, 'x-litespeed-cache: hit,private'))), ['info:lsask', 'ok:protect', 'ok:privatecopy']);
  assert.equal(run(H(PRIV, 'x-litespeed-cache: hit,private')).verdict, 'ok');
  assert.ok(codes(run(H(PRIV, 'x-litespeed-cache: miss'))).includes('check:making'));
  assert.equal(run(H(PRIV, 'x-litespeed-cache: miss', 'x-litespeed-cache-control: private,max-age=1800')).verdict, 'ok');
});
test('Cloudflare MISS keeps a copy, except when Set-Cookie is still there', () => {
  assert.ok(codes(run(H('cf-cache-status: MISS'))).includes('fix:stored'));
  assert.ok(!codes(run(H('cf-cache-status: MISS', 'set-cookie: a=b'))).includes('fix:stored'));
});
test('Cache-Status (RFC 9211): stored, several members, quoted commas', () => {
  assert.ok(codes(run(H('cache-status: "Edge, one"; fwd=miss; stored'))).includes('fix:stored'));
  const r = run(H(PRIV, 'cache-status: Origin; fwd=miss, "CDN"; hit; ttl=30')); assert.deepEqual(r.pages[0].layers.map(l => l.state), ['no', 'hit']);
});
test('Age alone reveals a copy; a private LiteSpeed copy explains it', () => {
  assert.equal(run(H(PRIV, 'age: 40')).verdict, 'copy');
  assert.equal(run(H(PRIV, 'age: 40', 'x-litespeed-cache: hit,private')).verdict, 'ok');
});
test('Cache-Control: what each instruction allows', () => {
  for (const [v, c] of [['public, max-age=600', 'fix:invite'], ['s-maxage=60', 'fix:invite'], ['max-age=600', 'check:allow'], ['no-cache', 'check:revalidate'], ['max-age=0, must-revalidate', 'check:revalidate'], ['private, max-age=60', 'ok:protect'], ['no-store', 'ok:protect'], ['private="set-cookie", max-age=60', 'check:allow'], ['PRIVATE, NO-STORE', 'ok:protect'], ['must-revalidate', 'check:silent']])
    assert.ok(codes(run(H('cache-control: ' + v))).includes(c), v);
  assert.ok(codes(run(H('content-type: text/html'))).includes('check:silent'));
  assert.ok(codes(run(H(PRIV))).join() === 'ok:protect' && codes(run(H('cache-control: private'))).includes('info:back'));
});
test('Expires: future allows, past only asks to check', () => {
  assert.ok(codes(run(H('date: Wed, 30 Dec 2026 10:00:00 GMT', 'expires: Thu, 31 Dec 2026 10:00:00 GMT'))).includes('check:allow'));
  assert.ok(codes(run(H('expires: Wed, 11 Jan 1984 05:00:00 GMT'))).includes('check:revalidate'));
  assert.ok(codes(run(H('expires: 0'))).includes('check:revalidate'));
});
test('a CDN-only header that contradicts Cache-Control wins (RFC 9213)', () => {
  assert.ok(codes(run(H(PRIV, 'cdn-cache-control: max-age=600'))).includes('fix:contradict'));
  assert.ok(codes(run(H(PRIV, 'x-litespeed-cache-control: public,max-age=3600'))).includes('fix:contradict'));
  assert.equal(run(H('cache-control: public, max-age=600', 'cdn-cache-control: no-store')).verdict, 'ok');
  const r = run(H(PRIV, 'cdn-cache-control: no-store', 'cloudflare-cdn-cache-control: max-age=60')); assert.equal(r.pages[0].policy.targeted.header, 'cloudflare-cdn-cache-control');
});
test('Vary: Cookie and a clean private window soften it, seeing your data confirms it', () => {
  assert.equal(run(H(PRIV, 'cf-cache-status: HIT', 'vary: Accept-Encoding, Cookie')).verdict, 'check');
  assert.equal(run(H(PRIV, 'cf-cache-status: HIT', 'vary: Accept-Encoding')).verdict, 'copy');
  assert.equal(run(H(PRIV, 'cf-cache-status: HIT'), { seen: 'other' }).verdict, 'check');
  assert.equal(run(H(PRIV), { seen: 'mine' }).verdict, 'leak');
});
test('a stored copy with a session cookie is a FIX, also on a public page', () => {
  const c = 'set-cookie: wp_woocommerce_session_0123abc=SECRETVALUE; path=/';
  assert.ok(codes(run(H(c, 'x-cache: HIT'), { type: 'public' })).includes('fix:cookiehit'));
  assert.equal(run(H('set-cookie: lang=es', 'x-cache: HIT', 'cache-control: public, max-age=60'), { type: 'public' }).verdict, 'public');
  assert.ok(codes(run(H(c, 'cache-control: public, max-age=60'), { type: 'public' })).includes('check:publiccookie'));
});
test('cookie values and their identifiers never come out', () => {
  const r = run(H('set-cookie: wp_woocommerce_session_0123abc=SECRETVALUE; path=/', 'set-cookie: PHPSESSID=OTHERSECRET', 'x-cache: HIT'));
  const all = JSON.stringify(r) + V.render(r, 'en') + V.message(r, 'es');
  assert.ok(!/SECRET|0123abc/.test(all)); assert.ok(/wp_woocommerce_session_…/.test(all));
});
test('a Cart-Token in a stored copy is a session too, and its value is not shown', () => {
  const r = run(H('cache-control: no-store', 'cart-token: eyJTOKENVALUE', 'x-litespeed-cache: hit'), { type: 'api' });
  assert.ok(codes(r).includes('fix:cookiehit')); assert.ok(!/TOKENVALUE/.test(JSON.stringify(r) + V.render(r, 'en')));
  assert.ok(V.isSession('wordpress_4789b315e6e1cd522adb881b3437ff53')); assert.ok(!V.isSession('wordpress_test_cookie')); assert.ok(!V.isSession('woocommerce_items_in_cart'));
});
test('redirect, error and 304 do not settle anything', () => {
  for (const [s, c] of [[302, 'redirect'], [404, 'error'], [304, 's304'], [500, 'error']]) { const r = run('HTTP/2 ' + s + '\nlocation: /login/?token=abc'); assert.equal(r.verdict, 'inconclusive'); assert.equal(codes(r)[0], 'check:' + c); assert.ok(!V.render(r, 'en').includes('token')); assert.equal(V.message(r, 'en'), ''); }
  assert.equal(run('HTTP/2 302\nlocation: /x\ncf-cache-status: HIT').verdict, 'copy');
});
test('private window: a redirect is fine, a copy is not', () => {
  assert.equal(run(H(PRIV), { other: 'HTTP/2 302\nlocation: /login/' }).verdict, 'ok');
  assert.equal(run(H(PRIV), { other: H(PRIV, 'cf-cache-status: HIT') }).verdict, 'copy');
  // The login page itself may lack an instruction: that is not a problem
  assert.equal(run(H(PRIV), { other: H('content-type: text/html') }).verdict, 'ok');
});
test('LiteSpeed Cache versions: the day of each limit', () => {
  for (const [v, c] of [['7.9.1', 'fix:lscve'], ['6.5', 'fix:lscve'], ['7.9.2', 'check:lsguest'], ['7.9.5', 'check:lsguest'], ['7.9.6', 'ok:lsok'], ['7.10', 'ok:lsok'], ['v7.9.6 ', 'ok:lsok']]) assert.ok(codes(run(H(PRIV), { lscache: v })).includes(c), v);
  assert.ok(codes(run(H(PRIV, 'x-litespeed-cache: hit,private'))).includes('info:lsask'));
  assert.equal(V.analyze({ lscache: '7.9.1' }).verdict, 'exposed');
});
test('addresses: personal pages in several languages, products are not', () => {
  for (const [u, t] of [['https://a.example/my-account/orders/', 'account'], ['https://a.example/mi-cuenta/', 'account'], ['https://a.example/carrito', 'cart'], ['https://a.example/finalizar-compra/', 'checkout'], ['https://a.example/wp-json/wc/store/v1/cart', 'api'], ['https://a.example/?wc-ajax=get_refreshed_fragments', 'api'], ['https://a.example/product/cart-cover/', null], ['https://a.example/', null], ['nonsense', null]]) assert.equal(V.typeOf(u), t, u);
});
test('HAR: personal pages only, worst visit wins, browser copies skipped, errors said', () => {
  const r = V.analyze({ har: fs.readFileSync(path.join(__dirname, '../fixtures/visit.har'), 'utf8') });
  assert.deepEqual(r.pages.map(p => p.path), ['/my-account/', '/cart/', '/wp-json/wc/store/v1/cart']);
  assert.equal(r.verdict, 'copy'); assert.equal(r.har.browser, 1); assert.equal(r.har.sawCookie, false);
  assert.ok(V.message(r, 'es').includes('/wp-json/wc/store/v1/cart: '));
  assert.equal(V.analyze({ har: '{}' }).error, 'badhar'); assert.equal(V.analyze({ har: 'x' }).error, 'badhar'); assert.equal(V.analyze({ har: '{"log":{"entries":[]}}' }).error, 'emptyhar');
});
test('nothing, noise and hostile input', () => {
  assert.equal(V.analyze({}).verdict, 'empty'); assert.equal(run('hello world').error, 'nothing'); assert.equal(run('hola: mundo raro').pages.length, 1);
  assert.doesNotThrow(() => run('__proto__: x\nconstructor: y\n' + H('cache-control: "', 'cache-status: ;;;', 'age: -4')));
  const t = Date.now(); run('a'.repeat(3e5) + '\n' + 'x-cache: ' + '"'.repeat(3000)); assert.ok(Date.now() - t < 2000);
});
test('both languages have the same texts and placeholders', () => {
  const walk = (a, b, p) => { assert.equal(typeof a, typeof b, p); if (typeof a === 'string') assert.deepEqual((a.match(/\{\w+\}/g) || []).sort(), (b.match(/\{\w+\}/g) || []).sort(), p); else { assert.deepEqual(Object.keys(a), Object.keys(b), p); Object.keys(a).forEach(k => walk(a[k], b[k], p + '.' + k)); } };
  walk(V.T.en, V.T.es, 'T');
  for (const d of Object.values(V.DEMOS)) for (const l of ['en', 'es']) assert.ok(!/\{\w+\}|undefined/.test(V.render(V.analyze(d), l).replace(/function \(\) \{[^]*/, '')));
});
test('real WooCommerce headers, captured locally', () => {
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/real-woocommerce.json'), 'utf8'));
  for (const p of real.pages) assert.equal(V.analyze({ mine: p.headers, type: p.type }).verdict, p.expected, p.path);
});
test('a real cache on this computer that ignores no-store: leak found, then corrected', async () => {
  const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
  const site = http.createServer((q, s) => { s.setHeader('cache-control', 'private, no-store'); s.end('Hello ' + (q.headers.cookie || 'visitor')); });
  const port = await listen(site); let store = {}, skip = false;
  const cache = http.createServer((q, s) => {
    const hit = !skip && store[q.url];
    if (hit) { s.writeHead(200, Object.assign({}, hit.h, { 'x-cache': 'HIT', age: '1' })); return s.end(hit.b); }
    http.get({ port, path: q.url, headers: { cookie: q.headers.cookie || '' } }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => { const h = { 'cache-control': r.headers['cache-control'] }; if (!skip) store[q.url] = { h, b }; s.writeHead(200, Object.assign({ 'x-cache': 'MISS' }, h)); s.end(b); }); });
  });
  const cp = await listen(cache);
  const get = cookie => new Promise(r => http.get({ port: cp, path: '/my-account/', agent: false, headers: cookie ? { cookie } : {} }, x => { let b = ''; x.on('data', d => b += d); x.on('end', () => r({ b, t: 'HTTP/1.1 200 OK\n' + Object.entries(x.headers).map(([k, v]) => k + ': ' + v).join('\n') })); }));
  await get('ana'); const ana = await get('ana'), stranger = await get();
  assert.equal(stranger.b, 'Hello ana');
  assert.equal(V.analyze({ mine: ana.t, other: stranger.t, seen: 'mine' }).verdict, 'leak'); assert.equal(V.analyze({ mine: ana.t }).verdict, 'copy');
  skip = true; store = {}; const a2 = await get('ana'), s2 = await get();
  assert.equal(s2.b, 'Hello visitor'); assert.equal(V.analyze({ mine: a2.t, other: s2.t, seen: 'other' }).verdict, 'ok');
  site.close(); cache.close();
});
test('CLI: exit codes, JSON, message, standard input and errors', () => {
  const x = (a, input) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', input });
  assert.equal(x(['--demo', 'healthy']).status, 0); assert.equal(x(['--demo', 'leak']).status, 1);
  assert.equal(JSON.parse(x(['--mine', '-', '--json'], H(PRIV)).stdout).verdict, 'ok');
  assert.ok(x(['--demo', 'litespeed', '--message', '--lang', 'es']).stdout.startsWith('Hola:'));
  for (const a of [[], ['--nope'], ['--mine', 'missing.txt'], ['--type', 'x'], ['--mine']]) assert.equal(x(a).status, 2, a.join(' '));
  assert.equal(x(['--mine', '-'], 'nothing here').status, 2);
});
test('the page forbids itself the network', () => {
  const h = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'); assert.ok(h.includes("connect-src 'none'"));
  assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|innerHTML|localStorage)\b/.test(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8')));
});
