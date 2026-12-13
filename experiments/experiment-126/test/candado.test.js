'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('../candado.js');
const FX = n => path.join(__dirname, '..', 'fixtures', n);
const json = n => JSON.parse(fs.readFileSync(FX(n), 'utf8'));
const txt = n => fs.readFileSync(FX(n), 'utf8');
const ids = r => r.findings.map(f => f.id);
const NOW = '2026-11-18T12:00:00Z';
const run = (domain, zone, extra) => C.analyze(domain, Object.assign({ resolver: C.fixtureResolver(json(zone)), now: NOW }, extra || {}));
const CLI = path.join(__dirname, '..', 'candado.js');

test('normalizeDomain accepts URLs, emails and wildcards, rejects junk', () => {
  assert.strictEqual(C.normalizeDomain('https://Shop.Example.com/path?x=1'), 'shop.example.com');
  assert.strictEqual(C.normalizeDomain('ventas@example.com'), 'example.com');
  assert.strictEqual(C.normalizeDomain('*.example.com'), 'example.com');
  assert.strictEqual(C.normalizeDomain('example.com.'), 'example.com');
  assert.strictEqual(C.normalizeDomain('not a domain'), null);
  assert.strictEqual(C.normalizeDomain('localhost'), null);
});

test('parseCaa reads DoH CAA data, flags, params and extra quotes', () => {
  const a = C.parseCaa('0 issue "letsencrypt.org; validationmethods=dns-01; accounturi=https://acme-v02.api.letsencrypt.org/acme/acct/1"');
  assert.strictEqual(a.tag, 'issue');
  assert.strictEqual(a.issuer, 'letsencrypt.org');
  assert.strictEqual(a.params.validationmethods, 'dns-01');
  assert.strictEqual(a.extraQuotes, false);
  const b = C.parseCaa('0 issue "\\"letsencrypt.org\\""');
  assert.strictEqual(b.extraQuotes, true);
  assert.strictEqual(b.issuer, 'letsencrypt.org');
  const c = C.parseCaa('128 tbs "x"');
  assert.strictEqual(c.critical, true);
  assert.strictEqual(C.parseCaa('0 issuewild ";"').issuer, '');
});

test('allowedIssuers: issuewild overrides issue for wildcards, ";" and broken quotes allow nobody', () => {
  const recs = ['0 issue "letsencrypt.org"', '0 issuewild ";"', '0 iodef "mailto:a@b.c"'].map(C.parseCaa);
  assert.deepStrictEqual(C.allowedIssuers(recs, false), ['letsencrypt.org']);
  assert.deepStrictEqual(C.allowedIssuers(recs, true), []);
  assert.strictEqual(C.allowedIssuers([C.parseCaa('0 iodef "mailto:a@b.c"')], false), null);
  assert.deepStrictEqual(C.allowedIssuers([C.parseCaa('0 issue "\\"pki.goog\\""')], false), []);
});

test('CA mapping comes from the CCADB identifiers and catches typos', () => {
  assert.strictEqual(C.caForIssuer("C=US, O=Let's Encrypt, CN=R12").ids[0], 'letsencrypt.org');
  assert.strictEqual(C.caForIssuer('C=US, O=Google Trust Services, CN=WE1').ids[0], 'pki.goog');
  assert.strictEqual(C.caForIssuer('C=US, O=SSL Corporation, CN=Cloudflare TLS Issuing ECC CA 3').ids[0], 'ssl.com');
  assert.strictEqual(C.caForIssuer('C=AT, O=ZeroSSL, CN=ZeroSSL RSA Domain Secure Site CA').ids[0], 'sectigo.com');
  assert.strictEqual(C.caForIssuer('C=XX, O=Unknown CA'), null);
  assert.strictEqual(C.suggestId('actalis.com'), 'actalis.it');
  assert.strictEqual(C.suggestId('letsencrypt.com'), 'letsencrypt.org');
  assert.ok(C.KNOWN_IDS.has('pki.goog') && C.KNOWN_IDS.has('certainly.com'));
});

test('lifetime schedule follows CA/B Forum BR 2.3.1 (200 / 100 / 47 days)', () => {
  assert.strictEqual(C.lifetimeLimitOn(new Date('2026-03-14T00:00:00Z')), 398);
  assert.strictEqual(C.lifetimeLimitOn(new Date('2026-11-18T00:00:00Z')), 200);
  assert.strictEqual(C.lifetimeLimitOn(new Date('2027-03-15T00:00:00Z')), 100);
  assert.strictEqual(C.lifetimeLimitOn(new Date('2029-03-15T00:00:00Z')), 47);
  assert.deepStrictEqual(C.nextLifetimeStep(new Date(NOW)), { from: '2027-03-15', days: 100 });
});

test('good domain: A+, only the Let\'s Encrypt info note, precert duplicates collapsed', async () => {
  const r = await run('example.org', 'good-zone.json', { ctEntries: json('good-ct.json'), securityTxt: txt('good-security.txt') });
  assert.deepStrictEqual(ids(r), ['cert-le-no-email']);
  assert.strictEqual(r.grade, 'A+');
  assert.strictEqual(r.dnssec.state, 'signed');
  assert.strictEqual(r.certificate.certs, 2); // 3 CT rows: one precert/leaf pair + an older cert
  assert.strictEqual(r.certificate.daysLeft, 69);
  assert.strictEqual(r.securityTxt.expires, '2027-09-30T00:00:00.000Z');
});

test('bad CAA: extra quotes, typo issuer, critical unknown tag, and it blocks the current CA (normal and wildcard)', async () => {
  const r = await run('shop.example.com', 'bad-zone.json', { ctEntries: json('bad-ct.json'), securityTxt: txt('bad-security.txt') });
  const i = ids(r);
  for (const id of ['caa-extra-quotes', 'caa-unknown-issuer', 'caa-critical-unknown', 'caa-blocks-current-ca']) assert.ok(i.includes(id), id);
  assert.strictEqual(r.caa.foundAt, 'example.com', 'CAA is inherited from the parent (RFC 8659 tree climbing)');
  const blocks = r.findings.filter(f => f.id === 'caa-blocks-current-ca');
  assert.strictEqual(blocks.length, 2);
  assert.match(blocks[0].fix.en, /0 issue "pki\.goog"/);
  assert.match(blocks[1].fix.en, /0 issuewild "pki\.goog"/);
  assert.match(r.findings.find(f => f.id === 'caa-unknown-issuer').fix.en, /actalis\.it/);
  assert.strictEqual(r.grade, 'F');
});

test('certificates: renewal late, long manual lifetime, suggested CAA from CT issuers', async () => {
  const r = await run('shop.example.com', 'bad-zone.json', { ctEntries: json('bad-ct.json'), securityTxt: '' });
  const i = ids(r);
  assert.ok(i.includes('cert-renewal-late'), 'newest cert: 74 of 90 days used, 15 left, no renewal yet');
  assert.ok(i.includes('cert-long-lifetime'), 'a 396-day Sectigo cert means manual renewal');
  assert.deepStrictEqual(r.suggestedCaa.lines.slice(0, 2), ['shop.example.com. CAA 0 issue "pki.goog"', 'shop.example.com. CAA 0 issue "sectigo.com"']);
  const late = await run('example.org', 'good-zone.json', { ctEntries: json('good-ct.json'), now: '2027-01-10T00:00:00Z', securityTxt: txt('good-security.txt') });
  assert.ok(ids(late).includes('cert-renewal-late'), '73 of 90 days elapsed without renewal');
  const soon = await run('example.org', 'good-zone.json', { ctEntries: json('good-ct.json'), now: '2027-01-15T00:00:00Z', securityTxt: txt('good-security.txt') });
  assert.ok(ids(soon).includes('cert-expiring-soon'), '12 days left');
  const dying = await run('example.org', 'good-zone.json', { ctEntries: json('good-ct.json'), now: '2027-01-24T00:00:00Z', securityTxt: txt('good-security.txt') });
  assert.ok(ids(dying).includes('cert-expiring'));
  const none = await run('example.org', 'good-zone.json', { ctEntries: [], securityTxt: txt('good-security.txt') });
  assert.ok(ids(none).includes('cert-none'));
});

test('DNSSEC: broken (DS left behind), DS missing, off, and NXDOMAIN', async () => {
  const b = await run('broken.example.net', 'bad-zone.json', { ct: false });
  assert.strictEqual(b.dnssec.state, 'bogus');
  assert.ok(ids(b).includes('dnssec-bogus'));
  assert.ok(ids(b).includes('caa-lookup-fail'), 'CAs must refuse when the CAA lookup fails');
  assert.match(b.findings.find(f => f.id === 'dnssec-bogus').msg.en, /EDE\(9\)/);
  const u = await run('unlinked.example.net', 'bad-zone.json', { ct: false });
  assert.strictEqual(u.dnssec.state, 'unlinked');
  const off = await run('shop.example.com', 'bad-zone.json', { ct: false });
  assert.ok(ids(off).includes('dnssec-off'));
  const gone = await run('gone.example.net', 'bad-zone.json', { ct: false });
  assert.deepStrictEqual(ids(gone), ['dns-nxdomain']);
});

test('security.txt (RFC 9116): bad file, missing file, HTML 404 page, PGP-signed file', async () => {
  const bad = await run('shop.example.com', 'bad-zone.json', { ct: false, securityTxt: txt('bad-security.txt') });
  for (const id of ['sectxt-expired', 'sectxt-contact-uri', 'sectxt-expires-dup', 'sectxt-syntax', 'sectxt-canonical']) assert.ok(ids(bad).includes(id), id);
  const missing = await run('shop.example.com', 'bad-zone.json', { ct: false, securityTxt: '' });
  assert.ok(ids(missing).includes('sectxt-missing'));
  const html = await run('shop.example.com', 'bad-zone.json', { ct: false, securityTxt: '<!doctype html><title>Not found</title>' });
  assert.ok(ids(html).includes('sectxt-html'));
  assert.ok(!ids(html).includes('sectxt-missing'));
  const signed = '-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\nContact: mailto:security@example.org\nExpires: 2027-06-01T00:00:00.000Z\n-----BEGIN PGP SIGNATURE-----\nabc\n-----END PGP SIGNATURE-----\n';
  const s = await run('example.org', 'good-zone.json', { ct: false, securityTxt: signed });
  assert.strictEqual(s.securityTxt.signed, true);
  assert.deepStrictEqual(s.securityTxt.contact, ['mailto:security@example.org']);
  assert.ok(!ids(s).some(x => x.startsWith('sectxt')));
  const noContact = await run('example.org', 'good-zone.json', { ct: false, securityTxt: 'Expires: 2027-06-01T00:00:00.000Z\n' });
  assert.ok(ids(noContact).includes('sectxt-no-contact'));
});

test('BIMI mark certificates (VMC) in CT are ignored; quoted O= values still map to a CA', async () => {
  const vmc = { issuer_ca_id: 1, issuer_name: 'C=US, O="DigiCert, Inc.", CN=DigiCert Verified Mark RSA4096 SHA256 2021 CA1', name_value: 'example.org', id: 9, not_before: '2026-06-11T00:00:00', not_after: '2027-06-13T23:59:59', serial_number: 'vm1' };
  const certs = C.summarizeCt(json('good-ct.json').concat([vmc]), 'example.org', new Date(NOW));
  assert.ok(certs.every(c => c.id !== 9));
  const junk = [
    { issuer_ca_id: 2, issuer_name: 'Issuer Not Found', name_value: 'example.org\nuser@example.org', id: 10, not_before: '2023-01-27T01:21:18', not_after: '2033-01-24T01:21:18', serial_number: 'x1' },
    { issuer_ca_id: 3, issuer_name: 'C=GB, O=Test Lab, CN=Test Intermediate', name_value: 'Test Intermediate - example.org', id: 11, not_before: '2021-08-31T15:55:23', not_after: '2031-08-29T15:55:23', serial_number: 'x2' }
  ];
  assert.deepStrictEqual(C.summarizeCt(junk, 'example.org', new Date(NOW)), [], 'untrusted issuers and names with spaces are not website certificates');
  assert.strictEqual(C.caForIssuer('C=US, O="DigiCert, Inc.", CN=DigiCert Global G2 TLS RSA SHA256 2020 CA1').ids[0], 'digicert.com');
});

test('crt.sh being down degrades to an info note, never a crash', async () => {
  const r = await run('example.org', 'good-zone.json', { ct: async () => { throw new Error('crt.sh HTTP 502'); }, securityTxt: txt('good-security.txt') });
  assert.deepStrictEqual(ids(r), ['ct-unavailable']);
  assert.strictEqual(r.ctAvailable, false);
});

test('dohResolver parses AD, CAA answers and EDE, falls back to the second endpoint', async () => {
  let calls = 0;
  const fake = async (url) => {
    calls++;
    if (url.startsWith('https://first')) throw new Error('blocked');
    assert.match(url, /cd=true/);
    return { ok: true, json: async () => ({ Status: 0, AD: true, Answer: [{ type: 257, data: '0 issue "pki.goog"' }, { type: 5, data: 'x.' }], Comment: ['EDE(0): test'] }) };
  };
  const resolve = C.dohResolver({ fetch: fake, endpoints: [(n, t) => 'https://first/' + n, (n, t, cd) => `https://second/?name=${n}&type=${t}${cd ? '&cd=true' : ''}`] });
  const r = await resolve('example.org', 'CAA', { cd: true });
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(r.answers, ['0 issue "pki.goog"']);
  assert.strictEqual(r.ad, true);
  assert.match(r.ede, /EDE\(0\)/);
});

test('icsReminder writes a valid all-day event 10 days before expiry', () => {
  const ics = C.icsReminder('example.org', '2027-01-27T08:00:00.000Z', new Date(NOW));
  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270117/);
  assert.match(ics, /SUMMARY:Check certificate of example\.org/);
});

test('CLI: text output, Spanish, JSON and exit codes', () => {
  const base = ['--zone', FX('bad-zone.json'), '--ct', FX('bad-ct.json'), '--security-txt', FX('bad-security.txt'), '--now', NOW];
  const bad = spawnSync(process.execPath, [CLI, 'shop.example.com', ...base, '--lang', 'es'], { encoding: 'utf8' });
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout, /La próxima renovación será rechazada/);
  const js = spawnSync(process.execPath, [CLI, 'shop.example.com', ...base, '--json', '--fail-on', 'never'], { encoding: 'utf8' });
  assert.strictEqual(js.status, 0);
  assert.strictEqual(JSON.parse(js.stdout).domain, 'shop.example.com');
  const good = spawnSync(process.execPath, [CLI, 'example.org', '--zone', FX('good-zone.json'), '--ct', FX('good-ct.json'), '--security-txt', FX('good-security.txt'), '--now', NOW], { encoding: 'utf8' });
  assert.strictEqual(good.status, 0);
  assert.match(good.stdout, /grade A\+/);
  const usage = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
  assert.strictEqual(usage.status, 2);
});

// ---------------------------------------------------------------- 1.1: short-lived certificates
test('1.1 short-lived (160-hour) Let\'s Encrypt certificate that renews fine is NOT "expiring"', async () => {
  const r = await run('short.example.net', 'short-zone.json', { ctEntries: json('short-ct.json'), securityTxt: txt('good-security.txt') });
  const i = ids(r);
  assert.ok(!i.includes('cert-expiring') && !i.includes('cert-expiring-soon'), i.join());
  assert.ok(i.includes('cert-short-lived'));
  assert.ok(!i.includes('cert-le-no-email'), 'the 90/64/45-day note does not apply to shortlived');
  assert.strictEqual(r.certificate.latest.lifetimeHours, 160);
  assert.strictEqual(r.certificate.latest.profile, 'shortlived');
  assert.strictEqual(r.certificate.latest.shortLived, true);
  assert.strictEqual(r.certificate.hoursLeft, 144);
  assert.ok(!r.findings.some(f => f.sev === 'high' || f.sev === 'medium'), JSON.stringify(r.findings.map(f => f.id)));
});

test('1.1 short-lived certificate: medium under a quarter of the lifetime, high under a sixth, shown in hours', async () => {
  const mid = await run('short.example.net', 'short-zone.json', { ctEntries: json('short-ct.json'), securityTxt: txt('good-security.txt'), now: '2026-11-23T00:00:00Z' });
  assert.ok(ids(mid).includes('cert-expiring-soon'));
  assert.match(mid.findings.find(f => f.id === 'cert-expiring-soon').msg.en, /36 hour/);
  const late = await run('short.example.net', 'short-zone.json', { ctEntries: json('short-ct.json'), securityTxt: txt('good-security.txt'), now: '2026-11-23T20:00:00Z' });
  const f = late.findings.find(x => x.id === 'cert-expiring');
  assert.ok(f, ids(late).join());
  assert.match(f.msg.es, /16 hora/);
  assert.match(f.msg.en, /2026-11-24 12:00 UTC/);
});

test('1.1 90-day thresholds are unchanged (7 / 14 days) and profiles are recognised', async () => {
  const r = await run('example.org', 'good-zone.json', { ctEntries: json('good-ct.json'), securityTxt: txt('good-security.txt'), now: '2027-01-21T08:00:00Z' });
  assert.ok(ids(r).includes('cert-expiring'), '7 days left on a 90-day certificate is still high');
  assert.strictEqual(r.certificate.latest.profile, 'classic');
  assert.strictEqual(C.leProfile(160), 'shortlived');
  assert.strictEqual(C.leProfile(45 * 24), 'tlsserver');
  assert.strictEqual(C.leProfile(64 * 24), 'classic');
  assert.strictEqual(C.leProfile(30 * 24), null);
});

test('1.1 icsReminder: a quarter of the lifetime for short certificates, none under 10 days', () => {
  assert.strictEqual(C.icsReminder('a.example', '2026-11-24T12:00:00Z', new Date(NOW), 160 / 24), null);
  const ics = C.icsReminder('a.example', '2027-01-04T00:00:00Z', new Date(NOW), 45);
  assert.match(ics, /DTSTART;VALUE=DATE:20261225/); // 45 / 4 = 11.25 > 10, so 10 days before
  const ics20 = C.icsReminder('a.example', '2026-12-08T00:00:00Z', new Date(NOW), 20);
  assert.match(ics20, /DTSTART;VALUE=DATE:20261203/); // 20 / 4 = 5 days before
  assert.match(ics20, /experiment-126/);
});

// ---------------------------------------------------------------- 1.1: RFC 8657 CAA parameters
test('1.1 CAA accounturi: staging account, foreign account, other CA before 2027-03-15, and the renewal it blocks', async () => {
  const r = await run('params.example.com', 'params-zone.json', { ctEntries: json('params-ct.json'), securityTxt: txt('good-security.txt') });
  const i = ids(r);
  for (const id of ['caa-accounturi-staging', 'caa-accounturi-foreign', 'caa-params-2027', 'caa-vm-le-none', 'caa-params-block-current-ca']) assert.ok(i.includes(id), id + ' in ' + i.join());
  assert.ok(!i.includes('caa-blocks-current-ca'), 'the generic message is replaced by the parameter one');
  assert.strictEqual(i.filter(x => x === 'caa-params-block-current-ca').length, 2, 'normal and wildcard');
  assert.strictEqual(r.findings.find(f => f.id === 'caa-accounturi-foreign').sev, 'high');
  assert.match(r.findings.find(f => f.id === 'caa-accounturi-foreign').msg.en, /2027-03-15/);
});

test('1.1 CAA parameters: repeated accounturi, empty method list, spaces, bad URI', async () => {
  const r = await run('dup.example.com', 'params-zone.json', { ct: false, securityTxt: txt('good-security.txt') });
  const i = ids(r);
  for (const id of ['caa-accounturi-repeated', 'caa-vm-empty', 'caa-vm-spaces', 'caa-vm-2027', 'caa-accounturi-format']) assert.ok(i.includes(id), id + ' in ' + i.join());
  assert.match(r.findings.find(f => f.id === 'caa-accounturi-format').msg.en, /may ignore it/);
  const after = await run('dup.example.com', 'params-zone.json', { ct: false, securityTxt: txt('good-security.txt'), now: '2027-03-15T00:00:00Z' });
  assert.match(after.findings.find(f => f.id === 'caa-accounturi-format').msg.en, /refused now/);
  assert.ok(!ids(after).includes('caa-vm-2027'), 'no "from 2027" warning once the date has passed');
});

test('1.1 a correctly pinned Let\'s Encrypt account is information, not a problem; unsatisfiable records allow nobody', async () => {
  const r = await run('short.example.net', 'short-zone.json', { ctEntries: json('short-ct.json'), securityTxt: txt('good-security.txt') });
  const pin = r.findings.find(f => f.id === 'caa-accounturi-pinned');
  assert.strictEqual(pin.sev, 'info');
  assert.match(pin.msg.en, /dry-run/);
  assert.strictEqual(r.findings.find(f => f.id === 'caa-vm-le-other').sev, 'info');
  const recs = ['0 issue "letsencrypt.org; validationmethods="'].map(C.parseCaa);
  recs[0].unsatisfiable = { now: true };
  assert.deepStrictEqual(C.allowedIssuers(recs, false), []);
  const p = C.parseCaa('0 issue "letsencrypt.org; accounturi=x; accounturi=y; junk"');
  assert.deepStrictEqual(p.dupParams, ['accounturi']);
  assert.deepStrictEqual(p.badParams, ['junk']);
});

test('1.1 CLI: hours in the text report, no .ics for short-lived certificates', () => {
  const os = require('os');
  const out = path.join(os.tmpdir(), 'candado-test-' + process.pid + '.ics');
  const res = spawnSync(process.execPath, [CLI, 'short.example.net', '--zone', FX('short-zone.json'), '--ct', FX('short-ct.json'), '--security-txt', FX('good-security.txt'), '--now', NOW, '--ics', out], { encoding: 'utf8' });
  assert.strictEqual(res.status, 0, res.stderr);
  assert.match(res.stdout, /Candado 1\.1\.0/);
  assert.match(res.stdout, /144 hours left, 160-hour lifetime/);
  assert.match(res.stdout, /profile shortlived/);
  assert.match(res.stderr, /No \.ics written/);
  assert.ok(!fs.existsSync(out));
});

test('1.1 a pinned account next to a plain record for the same CA protects nothing (RFC 8657, Cloudflare Universal SSL)', async () => {
  const zone = { 'cf.example.com': { A: ['192.0.2.50'], CAA: [
    '0 issue "letsencrypt.org; accounturi=https://acme-v02.api.letsencrypt.org/acme/acct/42"',
    '0 issue "letsencrypt.org"', '0 issue "pki.goog; cansignhttpexchanges=yes"', '0 iodef "mailto:a@cf.example.com"'] } };
  const r = await C.analyze('cf.example.com', { resolver: C.fixtureResolver(zone), now: NOW, ct: false, securityTxt: txt('good-security.txt') });
  const f = r.findings.filter(x => x.id === 'caa-accounturi-bypassed');
  assert.strictEqual(f.length, 1);
  assert.match(f[0].msg.en, /Cloudflare/);
});
