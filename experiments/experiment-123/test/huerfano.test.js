'use strict';
// Every zone here is invented (example.com, .example). The DNS answers are
// mocked: these tests never touch the network.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const H = require('../huerfano.js');

const CLI = path.join(__dirname, '..', 'huerfano.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const find = (r, key, name) => r.findings.filter((f) => f.key === key && (!name || f.name === name));
const has = (r, key, name, level) => find(r, key, name).some((f) => !level || f.level === level);

// A fake DoH server: answers[name|type] = Status (and optional Answer list).
function fakeFetch(answers, log) {
  return async (url) => {
    const u = new URL(url), name = u.searchParams.get('name'), type = u.searchParams.get('type');
    if (log) log.push(name + '|' + type);
    const a = answers[name + '|' + type] || answers[name + '|*'] || answers['*|*'] || { Status: 3 };
    if (a === 'down') return { ok: false, status: 503, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => a };
  };
}
const NOERROR = (type, data) => ({ Status: 0, Answer: [{ type, data }] });

test('parses a Cloudflare BIND export: origin, absolute names, proxied tag, quoted SPF', () => {
  const z = H.parse(H.DEMOS.cloudflare);
  assert.strictEqual(z.domain, 'example.com');
  assert.strictEqual(z.domainFrom, '$ORIGIN');
  const blog = z.records.find((r) => r.name === 'blog.example.com');
  assert.strictEqual(blog.type, 'CNAME');
  assert.strictEqual(blog.target, 'example-blog-2019.herokuapp.com');
  assert.strictEqual(blog.proxied, true);
  const spf = z.records.find((r) => r.type === 'TXT' && /spf1/.test(r.value));
  assert.match(spf.value, /include:mail\.oldnewsletter\.example/);
});

test('parses a cPanel zone with a multi-line SOA, @, relative names and $TTL', () => {
  const z = H.parse(H.DEMOS.cpanel);
  assert.strictEqual(z.domain, 'example.com');
  assert.ok(z.records.some((r) => r.type === 'SOA'), 'SOA joined across lines');
  assert.ok(z.records.find((r) => r.name === 'tienda.example.com' && r.target === 'mitienda-antigua.netlify.app'));
  assert.strictEqual(z.skipped.length, 0);
});

test('parses rows copied from a DNS panel (type first, Auto TTL, header row)', () => {
  const z = H.parse(H.DEMOS.panel);
  assert.strictEqual(z.domain, 'example.com');
  assert.ok(z.records.find((r) => r.name === 'news.example.com' && r.target === 'example-news.ghost.io'));
  assert.ok(z.records.find((r) => r.name === '*.example.com' && r.target === 'example-landing.surge.sh'));
  assert.ok(z.records.find((r) => r.type === 'MX' && r.target === 'mx1.forwardemail.example'));
});

test('parses dig answer lines and a single-label target relative to the zone', () => {
  const z = H.parse('$ORIGIN example.com.\nwww 300 IN CNAME web\nlegacy.example.com. 300 IN CNAME foo.trafficmanager.net.\n');
  assert.strictEqual(z.records[0].target, 'web.example.com');
  assert.strictEqual(z.records[1].target, 'foo.trafficmanager.net');
});

test('a doubled zone name in a target is undone (panels that append the zone)', () => {
  const z = H.parse('$ORIGIN example.com.\nwww IN CNAME app.example.com.example.com\n');
  assert.strictEqual(z.records[0].target, 'app.example.com');
});

test('the --domain option wins over guessing', () => {
  const z = H.parse('blog CNAME foo.herokuapp.com\n', { domain: 'example.org' });
  assert.strictEqual(z.domain, 'example.org');
  assert.strictEqual(z.records[0].name, 'blog.example.org');
});

test('a list of hostnames is kept for the live check', () => {
  const z = H.parse(H.DEMOS.list);
  assert.strictEqual(z.hosts.length, 4);
  assert.strictEqual(z.records.length, 0);
});

test('services from OWASP and can-i-take-over-xyz are recognised by their address', () => {
  const cases = { 'x.herokuapp.com': 'heroku', 'abc.herokudns.com': 'heroku', 'b.s3.amazonaws.com': 's3', 'b.s3-website-us-east-1.amazonaws.com': 's3', 'b.s3-website.eu-west-1.amazonaws.com': 's3',
    'e.us-east-1.elasticbeanstalk.com': 'beanstalk', 'a.azurewebsites.net': 'azure', 'p.trafficmanager.net': 'azure', 'c.azureedge.net': 'azure', 'f.azurefd.net': 'azure', 'x.blob.core.windows.net': 'azure',
    'u.github.io': 'github', 'shops.myshopify.com': 'shopify', 's.netlify.app': 'netlify', 'cname.vercel-dns-0.com': 'vercel', 'd.cloudfront.net': 'cloudfront', 'x.ghost.io': 'ghost', 'stats.uptimerobot.com': 'uptimerobot' };
  for (const [host, id] of Object.entries(cases)) assert.strictEqual((H._.matchService(host) || {}).id, id, host);
  assert.strictEqual(H._.matchService('example.com'), null);
  assert.strictEqual(H._.matchService('notgithub.io.example'), null);
});

test('registrable domain handles two-label public suffixes', () => {
  assert.strictEqual(H._.registrable('a.b.example.co.uk'), 'example.co.uk');
  assert.strictEqual(H._.registrable('mail.tienda.com.mx'), 'tienda.com.mx');
  assert.strictEqual(H._.registrable('x.y.example.cl'), 'example.cl');
});

test('offline: the Cloudflare demo flags every takeover-prone record as CHECK', () => {
  const r = H.analyze(H.DEMOS.cloudflare);
  assert.strictEqual(r.verdict, 'check');
  for (const n of ['blog.example.com', 'promo.example.com', 'docs.example.com', 'shop.example.com', 'old.example.com', 'status.example.com']) assert.ok(has(r, 'service', n, 'check'), n);
  assert.ok(has(r, 'delegation', 'dev.example.com', 'check'));
  assert.strictEqual(find(r, 'delegation').length, 1, 'two NS records, one finding');
  assert.ok(has(r, 'privateIp', 'vpn.example.com', 'check'));
  assert.ok(!r.findings.some((f) => f.name === 'www.example.com'), 'a CNAME inside the zone is fine');
  assert.ok(has(r, 'spfOutside', 'example.com', 'info'));
  assert.ok(find(r, 'spfOutside').some((f) => f.target === '_spf.google.com' && f.level === 'ok'), 'Google SPF is shared infrastructure');
});

test('offline: a wildcard to a claimable service is called out', () => {
  const r = H.analyze(H.DEMOS.panel);
  assert.ok(has(r, 'wildService', '*.example.com', 'check'));
});

test('offline: a clean zone is OK and exits 0', () => {
  const r = H.analyze(H.DEMOS.clean);
  assert.strictEqual(r.verdict, 'ok');
  const c = run(['--demo', 'clean']);
  assert.strictEqual(c.status, 0);
  assert.match(c.stdout, /No forgotten record/);
});

test('SPF parsing keeps include, redirect, a, mx and exists, and skips macros', () => {
  const d = H._.spfDomains('v=spf1 ip4:1.2.3.4 include:_spf.example.net a:web.example.org mx:m.example.org redirect=_spf.example.com exists:%{i}.x.example ~all');
  assert.deepStrictEqual(d.map((x) => x.mech + ':' + x.domain), ['include:_spf.example.net', 'a:web.example.org', 'mx:m.example.org', 'redirect:_spf.example.com']);
  assert.deepStrictEqual(H._.spfDomains('v=DMARC1; p=none'), []);
});

test('private addresses (IPv4 and IPv6) are recognised', () => {
  for (const ip of ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '127.0.0.1', '100.64.0.1', 'fd00::1', 'fe80::1']) assert.ok(H._.privateIp(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '203.0.113.5', '2001:db8::1']) assert.ok(!H._.privateIp(ip), ip);
});

test('live: a deleted Azure resource (NXDOMAIN) becomes FIX, a live one becomes INFO', async () => {
  const r = H.analyze('$ORIGIN example.com.\nold IN CNAME gone-app.azurewebsites.net.\nnew IN CNAME live-app.azurewebsites.net.\n');
  await H.live(r, fakeFetch({ 'gone-app.azurewebsites.net|A': { Status: 3 }, 'live-app.azurewebsites.net|A': NOERROR(1, '20.1.2.3') }));
  assert.ok(has(r, 'gone', 'old.example.com', 'fix'));
  assert.ok(has(r, 'serviceAlive', 'new.example.com', 'info'));
  assert.strictEqual(r.verdict, 'fix');
});

test('live: an S3 bucket that still resolves stays CHECK (DNS cannot prove the bucket exists)', async () => {
  const r = H.analyze('$ORIGIN example.com.\npromo IN CNAME b.s3-website-us-east-1.amazonaws.com.\n');
  await H.live(r, fakeFetch({ 'b.s3-website-us-east-1.amazonaws.com|A': NOERROR(1, '52.1.2.3') }));
  assert.ok(has(r, 'service', 'promo.example.com', 'check'));
});

test('live: a CNAME to an unregistered domain is FIX with the domain to buy named', async () => {
  const r = H.analyze('$ORIGIN example.com.\ncdn IN CNAME assets.oldvendor.example.\n');
  const log = [];
  await H.live(r, fakeFetch({ 'assets.oldvendor.example|A': { Status: 3 }, 'oldvendor.example|NS': { Status: 3 } }, log));
  const f = find(r, 'unregistered', 'cdn.example.com')[0];
  assert.ok(f && f.level === 'fix');
  assert.strictEqual(f.regDomain, 'oldvendor.example');
  assert.deepStrictEqual(log, ['assets.oldvendor.example|A', 'oldvendor.example|NS']);
});

test('live: an SPF include of an unregistered domain is FIX; of a vanished name is CHECK', async () => {
  const r = H.analyze('$ORIGIN example.com.\n@ IN TXT "v=spf1 include:spf.deadvendor.example include:spf.alivevendor.example ~all"\n');
  await H.live(r, fakeFetch({ 'spf.deadvendor.example|TXT': { Status: 3 }, 'deadvendor.example|NS': { Status: 3 }, 'spf.alivevendor.example|TXT': { Status: 3 }, 'alivevendor.example|NS': NOERROR(2, 'ns1.alivevendor.example.') }));
  assert.ok(find(r, 'spfUnregistered').some((f) => f.regDomain === 'deadvendor.example' && f.level === 'fix'));
  assert.ok(find(r, 'spfGone').some((f) => f.target === 'spf.alivevendor.example' && f.level === 'check'));
});

test('live: a delegated subdomain whose servers refuse (SERVFAIL) is FIX', async () => {
  const r = H.analyze(H.DEMOS.cloudflare);
  await H.live(r, fakeFetch({ 'dev.example.com|SOA': { Status: 2 }, '*|*': { Status: 0 } }));
  assert.ok(has(r, 'delegationBroken', 'dev.example.com', 'fix'));
});

test('live: an MX pointing at a name that no longer exists is FIX', async () => {
  const r = H.analyze('$ORIGIN example.com.\n@ IN MX 10 mx.mailvendor.example.\n');
  await H.live(r, fakeFetch({ 'mx.mailvendor.example|A': { Status: 3 }, 'mailvendor.example|NS': NOERROR(2, 'ns.mailvendor.example.') }));
  assert.ok(has(r, 'mxGone', 'example.com', 'fix'));
});

test('live: bare hostnames are resolved and classified by where they point', async () => {
  const r = H.analyze('blog.example.com\nwww.example.com\n');
  await H.live(r, fakeFetch({ 'blog.example.com|A': { Status: 0, Answer: [{ type: 5, data: 'foo.herokuapp.com.' }, { type: 1, data: '1.2.3.4' }] }, 'www.example.com|A': NOERROR(1, '203.0.113.1'), 'foo.herokuapp.com|A': NOERROR(1, '1.2.3.4') }));
  assert.ok(has(r, 'service', 'blog.example.com', 'check'));
  assert.ok(has(r, 'hostPlain', 'www.example.com', 'ok'));
  assert.ok(!has(r, 'hostOnly'));
});

test('live: when DNS-over-HTTPS is unreachable nothing is invented', async () => {
  const r = H.analyze(H.DEMOS.cloudflare);
  await H.live(r, fakeFetch({ '*|*': 'down' }));
  assert.ok(!r.findings.some((f) => f.level === 'fix'), 'no FIX without an answer');
  assert.strictEqual(r.live.errors, r.live.asked);
  assert.match(H.toText(r, 'en'), /without answer/);
});

test('live: the resolver falls back from Cloudflare to Google and caches answers', async () => {
  const seen = [];
  const f = async (url) => { seen.push(new URL(url).host); if (url.includes('cloudflare')) return { ok: false, status: 500 }; return { ok: true, json: async () => ({ Status: 3 }) }; };
  const resolve = H._.makeResolver(f);
  const a = await resolve('x.example', 'A'); const b = await resolve('x.example', 'A');
  assert.strictEqual(a.status, 'nxdomain'); assert.strictEqual(a.resolver, 'google'); assert.strictEqual(a, b);
  assert.deepStrictEqual(seen, ['cloudflare-dns.com', 'dns.google']);
});

test('Spanish output and every finding key has words in both languages', () => {
  const r = H.analyze(H.DEMOS.cloudflare);
  const es = H.toText(r, 'es');
  assert.match(es, /Algunos registros entregan parte de tu dominio/);
  assert.match(es, /\[REVISAR\]/);
  const keys = ['service', 'serviceNoFp', 'wildService', 'serviceAlive', 'serviceLow', 'gone', 'wildGone', 'unregistered', 'outside', 'wildOutside', 'outsideShared', 'delegation', 'delegationBroken', 'mxService', 'mxOutside', 'mxGone', 'mxUnregistered', 'spfOutside', 'spfGone', 'spfUnregistered', 'privateIp', 'hostOnly', 'hostPlain'];
  for (const k of keys) for (const l of ['en', 'es']) { assert.ok(Array.isArray(H.T[l][k]) && H.T[l][k][0], l + ' ' + k); assert.ok(!/\{\w+\}/.test(H.words({ key: k, level: 'check', name: 'a.example.com', target: 't.example', regDomain: 'r.example', live: 'servfail', service: 'heroku' }, l).title), l + ' ' + k); }
});

test('CLI: exit codes, JSON and bad input', () => {
  const j = run(['--demo', 'cloudflare', '--json']);
  assert.strictEqual(j.status, 0);
  assert.strictEqual(JSON.parse(j.stdout).verdict, 'check');
  assert.strictEqual(run(['-'], 'hello world\n').status, 2);
  assert.strictEqual(run(['--demo', 'nope']).status, 2);
  const s = run(['-', '--domain', 'example.com'], 'old CNAME x.azurewebsites.net\n');
  assert.strictEqual(s.status, 0);
  assert.match(s.stdout, /old\.example\.com points to Microsoft Azure/);
});

test('a list of names without --live asks for the DNS check instead of saying all is well', () => {
  const r = H.analyze(H.DEMOS.list);
  assert.strictEqual(r.verdict, 'hosts');
  assert.match(H.toText(r, 'en'), /Only names/);
});
