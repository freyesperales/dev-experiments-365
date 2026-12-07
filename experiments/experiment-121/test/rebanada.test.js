'use strict';
// Every key here is generated on the fly with node:crypto or comes from the
// invented demos; every name is example.com / example.net. No network: DNS
// answers are fixtures in the JSON shape Cloudflare and Google DoH return.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const R = require('../rebanada.js');

const CLI = path.join(__dirname, '..', 'rebanada.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const keys = (fs) => fs.map((f) => f.key);
const has = (fs, k, level) => fs.some((f) => f.key === k && (!level || f.level === level));

function rsaKey(bits, form) {
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: bits });
  return publicKey.export({ type: form || 'spki', format: 'der' }).toString('base64');
}
function edKey() {
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  return publicKey.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64');
}
const K2048 = rsaKey(2048);
const REC = 'v=DKIM1; k=rsa; p=' + K2048;
const doh = (data, extra) => Object.assign({ Status: 0, Answer: [].concat(data).map((d) => ({ name: 'google._domainkey.example.com.', type: 16, TTL: 3600, data: d })) }, extra || {});
const cf = (strings) => strings.map((s) => '"' + s + '"').join(' ');

test('key size is read from the DER, for every size a provider can hand out', () => {
  for (const bits of [1024, 2048, 3072, 4096]) {
    assert.strictEqual(R._.keyInfo(rsaKey(bits), 'rsa').bits, bits);
  }
  assert.strictEqual(R._.keyInfo(rsaKey(2048, 'pkcs1'), 'rsa').form, 'pkcs1');
  assert.strictEqual(R._.keyInfo(rsaKey(2048, 'pkcs1'), 'rsa').bits, 2048);
  const ed = R._.keyInfo(edKey(), 'ed25519');
  assert.strictEqual(ed.bits, 256);
  assert.strictEqual(ed.b64len, 44);
});

test('2048-bit Google-style record: OK, needs 2 strings, every piece at most 255', () => {
  const r = R.analyze(REC);
  assert.strictEqual(r.verdict, 'ok');
  assert.ok(has(r.findings, 'rsa.ok', 'ok'));
  assert.ok(has(r.findings, 'len.split', 'info'));
  assert.ok(has(r.findings, 'len.1024', 'info'));
  assert.strictEqual(r.formats.parts.length, 2);
  assert.ok(r.formats.parts.every((p) => p.length <= 255));
  assert.strictEqual(r.formats.parts.join(''), REC);
  assert.ok(/^"v=DKIM1; k=rsa; p=.*" ".*"$/.test(r.formats.split));
  assert.ok(r.formats.bind.includes('IN TXT ('));
});

test('slicing round-trips: the split format read back gives the same key', () => {
  for (const w of [255, 200, 100, 64]) {
    const r = R.analyze(REC, { width: w });
    const back = R.analyze(r.formats.split);
    assert.strictEqual(back.input.value, REC, 'width ' + w);
    assert.strictEqual(back.key.bits, 2048);
  }
});

test('a key cut by a 255-character panel is caught as truncated', () => {
  const r = R.analyze(REC.slice(0, 255));
  assert.strictEqual(r.verdict, 'fix');
  assert.ok(has(r.findings, 'p.truncated', 'fix'));
  assert.ok(!has(r.findings, 'len.fits'));
  const f = r.findings.find((x) => x.key === 'p.truncated');
  assert.strictEqual(f.vars.need, 392);
  assert.ok(!R.toText(r, 'en').includes('IN TXT ('), 'no split format offered for a broken key');
});

test('1024 is CHECK, under 1024 is FIX (RFC 8301), above 4096 is CHECK', () => {
  assert.ok(has(R.analyze('v=DKIM1; k=rsa; p=' + rsaKey(1024)).findings, 'rsa.1024', 'check'));
  assert.ok(has(R.analyze('v=DKIM1; k=rsa; p=' + rsaKey(512)).findings, 'rsa.weak', 'fix'));
  // 8192 takes long to generate; build a fake 8192-bit RSAPublicKey DER instead.
  const n = Buffer.alloc(1025); n[0] = 0; n[1] = 0x80;
  const intN = Buffer.concat([Buffer.from([0x02, 0x82, 0x04, 0x01]), n]);
  const intE = Buffer.from([0x02, 0x03, 0x01, 0x00, 0x01]);
  const body = Buffer.concat([intN, intE]);
  const der = Buffer.concat([Buffer.from([0x30, 0x82, body.length >> 8, body.length & 255]), body]);
  assert.ok(has(R.analyze('k=rsa; p=' + der.toString('base64')).findings, 'rsa.huge', 'check'));
});

test('Ed25519: raw key OK plus the "sign with RSA too" note; SPKI form is a FIX', () => {
  const r = R.analyze('v=DKIM1; k=ed25519; p=' + edKey());
  assert.ok(has(r.findings, 'ed.ok', 'ok'));
  assert.ok(has(r.findings, 'ed.pair', 'info'));
  assert.ok(!has(r.findings, 'len.split'));
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  assert.ok(has(R.analyze('v=DKIM1; k=ed25519; p=' + spki).findings, 'ed.spki', 'fix'));
});

test('input shapes: quoted, zone file with comment, dig output, broken lines', () => {
  const zone = 'google._domainkey.example.com. 3600 IN TXT ( "v=DKIM1; k=rsa; " ; first part\n  "p=' + K2048.slice(0, 180) + '"\n  "' + K2048.slice(180) + '" )';
  const z = R.analyze(zone);
  assert.strictEqual(z.input.host, 'google._domainkey.example.com');
  assert.strictEqual(z.input.value, REC);
  assert.ok(has(z.findings, 'str.already', 'ok'));
  const dig = 'google._domainkey.example.com. 300 IN TXT "' + REC.slice(0, 250) + '" "' + REC.slice(250) + '"';
  assert.strictEqual(R.analyze(dig).key.bits, 2048);
  const lines = 'v=DKIM1; k=rsa;\n  p=' + K2048.slice(0, 90) + '\n' + K2048.slice(90, 300) + '\n' + K2048.slice(300);
  assert.strictEqual(R.analyze(lines).key.bits, 2048);
  const esc = '"v=DKIM1; k=rsa; p=' + K2048.slice(0, 10) + '\\' + '065' + K2048.slice(11) + '"';
  assert.strictEqual(R._.readQuoted(esc)[0][28], 'A');
});

test('wrong things pasted: SPF, DMARC, empty, a private key', () => {
  assert.ok(has(R.analyze('v=spf1 include:_spf.google.com ~all').findings, 'input.spf', 'fix'));
  assert.ok(has(R.analyze('v=DMARC1; p=none; rua=mailto:d@example.com').findings, 'input.dmarc', 'fix'));
  assert.ok(has(R.analyze('   ').findings, 'input.empty', 'fix'));
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
  const priv = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  assert.ok(has(R.analyze('v=DKIM1; k=rsa; p=' + priv).findings, 'p.notkey', 'fix'));
});

test('tag problems: quotes inside, v= not first or wrong, duplicates, t=y, h=sha1, s=, revoked', () => {
  assert.ok(has(R.analyze('v=DKIM1; k=rsa; p=' + K2048.slice(0, 100) + '\\"' + K2048.slice(100)).findings, 'p.badchars', 'fix'));
  assert.ok(has(R.analyze('k=rsa; v=DKIM1; p=' + K2048).findings, 'v.notfirst', 'fix'));
  assert.ok(has(R.analyze('v=DKIM2; k=rsa; p=' + K2048).findings, 'v.wrong', 'fix'));
  assert.ok(has(R.analyze('v=DKIM1; k=rsa; k=rsa; p=' + K2048).findings, 'tag.dup', 'fix'));
  assert.ok(has(R.analyze('v=DKIM1; t=y; k=rsa; p=' + K2048).findings, 't.y', 'check'));
  assert.ok(!has(R.analyze('v=DKIM1; t=s; k=rsa; p=' + K2048).findings, 't.y'));
  assert.ok(has(R.analyze('v=DKIM1; h=sha1; k=rsa; p=' + K2048).findings, 'h.sha1', 'fix'));
  assert.ok(!has(R.analyze('v=DKIM1; h=sha1:sha256; k=rsa; p=' + K2048).findings, 'h.sha1'));
  assert.ok(has(R.analyze('v=DKIM1; s=web; k=rsa; p=' + K2048).findings, 's.notemail', 'fix'));
  assert.ok(has(R.analyze('v=DKIM1; k=rsa; p=').findings, 'p.revoked', 'info'));
  assert.ok(has(R.analyze('v=DKIM1; k=dsa; p=' + K2048).findings, 'k.unknown', 'fix'));
});

test('strings longer than 255 that the user already split are flagged', () => {
  const r = R.analyze('"v=DKIM1; k=rsa; " "p=' + K2048 + '"');
  assert.ok(has(r.findings, 'str.toolong', 'fix'));
});

test('DoH JSON: Cloudflare keeps the string boundaries, Google joins them, CNAME chain kept', () => {
  const c = R.parseDohJson(doh(cf([REC.slice(0, 255), REC.slice(255)])), 'n');
  assert.deepStrictEqual(c.records[0].strings, [REC.slice(0, 255), REC.slice(255)]);
  assert.strictEqual(c.records[0].value, REC);
  const g = R.parseDohJson(doh(REC), 'n');
  assert.strictEqual(g.records[0].strings, null);
  assert.strictEqual(g.records[0].value, REC);
  const cn = R.parseDohJson({ Status: 0, Answer: [{ type: 5, data: 's1.domainkey.u1.wl1.example.net.' }, { type: 16, data: '"k=rsa; p=' + K2048 + '"' }] }, 'n');
  assert.deepStrictEqual(cn.cname, ['s1.domainkey.u1.wl1.example.net']);
  assert.strictEqual(R.parseDohJson({ Status: 3 }, 'n').status, 'nxdomain');
  assert.strictEqual(R.parseDohJson({ Status: 2 }, 'n').status, 'error');
});

test('compare: match, cut short at 255, reordered, damaged, other key, many records, quotes stored', () => {
  const pub = (strings) => R.parseDohJson(doh(cf(strings)), 'google._domainkey.example.com');
  assert.ok(has(R.compare(REC, pub([REC.slice(0, 255), REC.slice(255)])), 'dns.match', 'ok'));
  assert.ok(has(R.compare(REC, R.parseDohJson(doh(REC.replace('; p=', ';p=')), 'x')), 'dns.match', 'ok'));
  const cut = R.compare(REC, pub([REC.slice(0, 255)]));
  assert.ok(has(cut, 'dns.truncated', 'fix'));
  assert.strictEqual(cut.find((f) => f.key === 'dns.truncated').vars.missing, REC.length - 255);
  assert.ok(has(R.compare(REC, pub([REC.slice(255), REC.slice(0, 255)])), 'dns.reordered', 'fix'));
  const three = [REC.slice(0, 150), REC.slice(150, 300), REC.slice(300)];
  assert.ok(has(R.compare(REC, pub([three[2], three[0], three[1]])), 'dns.reordered', 'fix'));
  const damaged = REC.slice(0, 200) + REC.slice(210);
  assert.ok(has(R.compare(REC, pub([damaged.slice(0, 255), damaged.slice(255)])), 'dns.corrupt', 'fix'));
  assert.ok(has(R.compare(REC, pub(['v=DKIM1; k=rsa; p=' + rsaKey(1024)])), 'dns.otherkey', 'fix'));
  const many = R.parseDohJson(doh([cf([REC.slice(0, 255), REC.slice(255)]), cf(['v=DKIM1; k=rsa; p=' + rsaKey(1024)])]), 'x');
  assert.ok(has(R.compare(REC, many), 'dns.many', 'fix'));
  const quoted = R.parseDohJson(doh('"\\"' + REC.slice(0, 200) + '\\" \\"' + REC.slice(200) + '\\""'), 'x');
  assert.ok(has(R.compare(REC, quoted), 'dns.quotes', 'fix'));
});

test('compare: nothing there, CNAME to a provider, DNS error, nothing to compare with', () => {
  assert.ok(has(R.compare(REC, { name: 'x', status: 'nxdomain', records: [] }), 'dns.missing', 'fix'));
  assert.ok(has(R.compare(REC, { name: 'x', status: 'nxdomain', records: [], doubled: 'x.example.com' }), 'dns.doubled', 'fix'));
  const cn = R.parseDohJson({ Status: 0, Answer: [{ type: 5, data: 'selector1-example-com._domainkey.example.onmicrosoft.com.' }, { type: 16, data: '"v=DKIM1; k=rsa; p=' + K2048 + '"' }] }, 'selector1._domainkey.example.com');
  assert.ok(has(R.compare('', cn), 'dns.cname', 'info'));
  assert.ok(has(R.compare('', cn), 'dns.found', 'info'));
  assert.ok(has(R.compare(REC, { name: 'x', status: 'error', error: 'HTTP 503' }), 'dns.error', 'check'));
});

test('lookup: Cloudflare first, Google as fallback, doubled name detected, bad input refused', async () => {
  const calls = [];
  const fake = (answers) => (url) => {
    calls.push(url);
    const name = new URL(url).searchParams.get('name');
    const host = new URL(url).hostname;
    const a = answers(host, name);
    if (a instanceof Error) return Promise.reject(a);
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(a) });
  };
  let r = await R.lookup('google', 'example.com', fake((h) => (h === 'cloudflare-dns.com' ? new Error('blocked') : doh(REC))));
  assert.strictEqual(r.resolver, 'google');
  assert.strictEqual(r.records[0].value, REC);
  assert.ok(calls[0].startsWith('https://cloudflare-dns.com/dns-query?name=google._domainkey.example.com'));
  r = await R.lookup('google', 'Example.com.', fake((h, n) => (n === 'google._domainkey.example.com.example.com' ? doh(cf([REC])) : { Status: 3 })));
  assert.strictEqual(r.doubled, 'google._domainkey.example.com.example.com');
  assert.ok(has(R.compare(REC, r), 'dns.doubled', 'fix'));
  r = await R.lookup('bad selector', 'example.com', fake(() => ({ Status: 0 })));
  assert.strictEqual(r.status, 'error');
  r = await R.lookup('google', 'localhost', fake(() => ({ Status: 0 })));
  assert.strictEqual(r.status, 'error');
});

test('only a domain and selector: the published key itself is checked (silent cut at 255 found)', () => {
  const ok = R.fromPublished(R.parseDohJson(doh(cf([REC.slice(0, 255), REC.slice(255)])), 'google._domainkey.example.com'));
  assert.strictEqual(ok.analysis.source, 'dns');
  assert.strictEqual(ok.analysis.key.bits, 2048);
  assert.ok(has(ok.dns, 'dns.reading', 'info'));
  assert.ok(!has(ok.analysis.findings, 'len.split'));
  assert.ok(R.toText(ok.analysis, 'en', ok.dns).includes('The published key is complete and fine'));
  const cut = R.fromPublished(R.parseDohJson(doh(cf([REC.slice(0, 255)])), 'google._domainkey.example.com'));
  assert.ok(has(cut.analysis.findings, 'p.truncated', 'fix'));
  const none = R.fromPublished({ name: 'x', status: 'nxdomain', records: [] });
  assert.strictEqual(none.analysis, null);
  assert.ok(has(none.dns, 'dns.missing', 'fix'));
});

test('every finding key has English and Spanish text', () => {
  const src = require('fs').readFileSync(CLI, 'utf8');
  const used = new Set([...src.matchAll(/F\('(?:fix|check|ok|info)', '([a-z0-9.]+)'/g)].map((m) => m[1]));
  assert.ok(used.size > 30);
  for (const k of used) {
    for (const lang of ['en', 'es']) assert.ok(Array.isArray(R.words(lang)[k]), lang + ' ' + k);
  }
  const es = R.toText(R.analyze(REC.slice(0, 255)), 'es');
  assert.ok(es.includes('La clave está cortada'));
});

test('CLI: demos, exit codes, JSON, stdin, help', () => {
  let p = run(['--demo', 'google2048']);
  assert.strictEqual(p.status, 0);
  assert.ok(p.stdout.includes('RSA 2048 bits'));
  assert.ok(p.stdout.includes('IN TXT ('));
  p = run(['--demo', 'cut255']);
  assert.strictEqual(p.status, 1);
  p = run(['--demo', 'reordered', '--lang', 'es']);
  assert.strictEqual(p.status, 1);
  assert.ok(p.stdout.includes('en otro orden'));
  p = run(['-', '--json'], REC);
  assert.strictEqual(p.status, 0);
  assert.strictEqual(JSON.parse(p.stdout).analysis.key.bits, 2048);
  p = run(['--demo', 'nope']);
  assert.strictEqual(p.status, 2);
  p = run(['--help']);
  assert.strictEqual(p.status, 0);
  assert.ok(p.stdout.includes('--selector'));
});
