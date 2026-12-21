'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const path = require('path');
const { spawnSync } = require('child_process');
const P = require('../precinto.js');

const D = 'example.com';
const enc = (s) => new TextEncoder().encode(s);
const rep = (o) => P.makeReport(Object.assign({ org: 'Mailbox Provider A', day: 1 }, o));
const file = (r, name) => ({ name: name || 'r.json', data: JSON.stringify(r) });
const cleanDays = (org, from, to, extra) => {
  const out = [];
  for (let d = from; d <= to; d++) out.push(file(rep(Object.assign({ org, day: d, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 10 }] }, extra || {})), org + d + '.json'));
  return out;
};
const POLICY = 'version: STSv1\nmode: testing\nmx: *.mailhost.example\nmax_age: 604800\n';
const only = (res) => { assert.strictEqual(res.domains.length, 1); return res.domains[0]; };
const keysOf = (d) => d.findings.map((f) => f.key + (f.p.type ? ':' + f.p.type : ''));

// Minimal stored (method 0) zip writer for the tests.
function zipStored(entries) {
  const parts = [], central = []; let offset = 0;
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const e of entries) {
    const name = Buffer.from(e.name), data = Buffer.from(e.data), c = crc(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(c, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(c, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat(parts.concat([cd, end])));
}

test('demo verdicts: ready, fetch, moved, enforce', () => {
  const s = P.samples();
  const v = (n) => only(P.read(s[n].files, { policy: s[n].policy, mx: s[n].mx })).verdict;
  assert.strictEqual(v('ready'), 'ready');
  assert.strictEqual(v('fetch'), 'fix-first');
  assert.strictEqual(v('moved'), 'fix-first');
  assert.strictEqual(v('enforce'), 'refusing');
});

test('reads .json.gz, gzip twice, .zip and the .eml the report came in', () => {
  const json = JSON.stringify(rep({ policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 7 }] }));
  const gz = new Uint8Array(zlib.gzipSync(json));
  assert.strictEqual(P.read([{ name: 'a.json.gz', data: gz }]).reportCount, 1);
  assert.strictEqual(P.read([{ name: 'a.json.gz', data: new Uint8Array(zlib.gzipSync(gz)) }]).reportCount, 1);
  assert.strictEqual(P.read([{ name: 'a.zip', data: zipStored([{ name: 'x!example.com!1!2.json', data: json }]) }]).reportCount, 1);
  const b64 = Buffer.from(gz).toString('base64').replace(/(.{76})/g, '$1\r\n');
  const eml = 'From: noreply-smtp-tls-reporting@reporter.example\r\nTo: tls@example.com\r\nSubject: Report Domain: example.com\r\nDate: Mon, 21 Dec 2026 00:00:00 +0000\r\nMIME-Version: 1.0\r\n' +
    'Content-Type: multipart/report; boundary="b1"\r\n\r\n--b1\r\nContent-Type: text/plain\r\n\r\nThis is an aggregate TLS report.\r\n--b1\r\n' +
    'Content-Type: application/tlsrpt+gzip; name="r.json.gz"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="r.json.gz"\r\n\r\n' + b64 + '\r\n--b1--\r\n';
  const res = P.read([{ name: 'report.eml', data: enc(eml) }]);
  assert.strictEqual(res.reportCount, 1);
  assert.strictEqual(only(res).ok, 7);
});

test('a DMARC XML report is skipped and pointed to Recuento; broken JSON is skipped', () => {
  const res = P.read([{ name: 'dmarc.xml', data: '<?xml version="1.0"?><feedback><report_metadata/></feedback>' }, { name: 'bad.json', data: '{"policies": [' }]);
  assert.deepStrictEqual(res.skipped.map((s) => s.reason).sort(), ['bad-json', 'dmarc-report']);
  assert.match(P.render(res, 'en'), /Recuento/);
});

test('the same report delivered twice is counted once', () => {
  const r = rep({ policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 5 }] });
  const res = P.read([file(r, 'a.json'), file(r, 'b.json')]);
  assert.strictEqual(res.duplicates, 1);
  assert.strictEqual(only(res).ok, 5);
});

test('real-world quirks: empty sending-mta-ip, mx-host as list, numbers as strings, missing summary', () => {
  const r = rep({ mxAsList: true, policies: [{ domain: D, mx: ['a.mailhost.example', 'b.mailhost.example'], ok: 3, failures: [{ type: 'starttls-not-supported', mx: 'a.mailhost.example', ip: '', n: 2 }] }] });
  r.policies[0].summary['total-successful-session-count'] = '3';
  const res = P.read([file(r)]);
  const d = only(res);
  assert.strictEqual(d.ok, 3);
  assert.strictEqual(d.bad, 2);
  assert.ok(res.quirks['blank-sending-ip']);
  assert.ok(res.quirks['mx-host-list']);
  assert.deepStrictEqual(d.mxPatterns, ['a.mailhost.example', 'b.mailhost.example']);
  const r2 = rep({ policies: [{ domain: D, mx: ['x.mailhost.example'], ok: 0, failures: [{ type: 'certificate-expired', mx: 'x.mailhost.example', n: 4 }] }] });
  delete r2.policies[0].summary;
  const d2 = only(P.read([file(r2)]));
  assert.strictEqual(d2.bad, 4, 'failures are counted from failure-details when the summary is missing');
});

test('RFC 8461 section 4.1: a wildcard covers exactly one left-most label', () => {
  assert.ok(P.mxMatches('*.example.net', 'mail.example.net'));
  assert.ok(!P.mxMatches('*.example.net', 'example.net'));
  assert.ok(!P.mxMatches('*.example.net', 'foo.bar.example.net'));
  assert.ok(P.mxMatches('MX1.Example.NET.', 'mx1.example.net'));
  assert.ok(!P.mxMatches('mx1.example.net', 'mx2.example.net'));
});

test('policy file checks: HTML instead of the file, bad mode, max_age, duplicates, no mx, bad pattern', () => {
  const k = (policy) => keysOf(only(P.analyze([], { policy, domain: D })));
  assert.ok(k('<!DOCTYPE html><html><body>Checking your browser…</body></html>').includes('policy-html'));
  assert.ok(k('version: STSv1\nmode: enforcing\nmx: a.example.net\nmax_age: 604800').includes('policy-bad-mode'));
  assert.ok(k('version: STSv1\nmode: testing\nmx: a.example.net\nmax_age: 99999999').includes('policy-max-age'));
  assert.ok(k('version: STSv1\nmode: testing\nmx: a.example.net\nmax_age: 3600').includes('policy-short-age'));
  assert.ok(k('version: STSv1\nmode: testing\nmode: enforce\nmx: a.example.net\nmax_age: 604800').includes('policy-dup'));
  assert.ok(k('version: STSv1\nmode: testing\nmax_age: 604800').includes('policy-no-mx'));
  assert.ok(k('version: STSv1\nmode: testing\nmx: mail.*.example.net\nmax_age: 604800').includes('policy-bad-mx'));
  assert.ok(k('version: STSv1\r\nmode: none\r\nmax_age: 86400\r\n').every((x) => x !== 'policy-no-mx'), 'mode none needs no mx');
  assert.deepStrictEqual(k(POLICY).filter((x) => x.startsWith('policy-')), []);
});

test('MX list: dig, nslookup and one host per line', () => {
  assert.deepStrictEqual(P.parseMx('example.com. 3600 IN MX 10 mx1.mail.example.\n;; comment\nexample.com.\t3600\tIN\tMX\t20 mx2.mail.example.'), ['mx1.mail.example', 'mx2.mail.example']);
  assert.deepStrictEqual(P.parseMx('example.com\tMX preference = 10, mail exchanger = mx1.mail.example'), ['mx1.mail.example']);
  assert.deepStrictEqual(P.parseMx('mx1.mail.example\n\nmx1.mail.example\nMX2.mail.example.'), ['mx1.mail.example', 'mx2.mail.example']);
});

test('clean but short, or only one sender: wait, not ready', () => {
  const short = P.read(cleanDays('Mailbox Provider A', 1, 5).concat(cleanDays('Mailbox Provider B', 1, 5)), { policy: POLICY });
  assert.strictEqual(only(short).verdict, 'wait');
  const one = only(P.read(cleanDays('Mailbox Provider A', 1, 20), { policy: POLICY }));
  assert.strictEqual(one.verdict, 'wait');
  assert.ok(keysOf(one).includes('one-reporter'));
  const ok = P.read(cleanDays('Mailbox Provider A', 1, 14).concat(cleanDays('Mailbox Provider B', 1, 14)), { policy: POLICY });
  assert.strictEqual(only(ok).verdict, 'ready');
  assert.strictEqual(only(P.read(cleanDays('Mailbox Provider A', 1, 14).concat(cleanDays('Mailbox Provider B', 1, 14)), { policy: POLICY, minDays: 30 })).verdict, 'wait');
});

test('every report says no-policy-found: senders do not see MTA-STS', () => {
  const files = [1, 2, 3].map((d) => file(rep({ day: d, policies: [{ type: 'no-policy-found', domain: D, ok: 20 }] }), d + '.json'));
  const d = only(P.read(files));
  assert.strictEqual(d.verdict, 'not-seen');
});

test('senders still apply the old mode: the id was not changed', () => {
  const files = cleanDays('Mailbox Provider A', 1, 14).concat(cleanDays('Mailbox Provider B', 1, 14));
  const d = only(P.read(files, { policy: POLICY.replace('testing', 'enforce') }));
  assert.ok(keysOf(d).includes('mode-stale'));
  assert.strictEqual(d.mode, 'enforce');
  assert.strictEqual(d.verdict, 'enforced');
});

test('a tiny failure seen by one sender only is CHECK, not FIX', () => {
  const files = cleanDays('Mailbox Provider A', 1, 14).concat(cleanDays('Mailbox Provider B', 1, 14));
  files.push(file(rep({ org: 'Mailbox Provider B', day: 15, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 1, failures: [{ type: 'certificate-not-trusted', mx: 'mx1.mailhost.example', n: 1 }] }] }), 'x.json'));
  const d = only(P.read(files, { policy: POLICY }));
  const f = d.findings.find((x) => x.key === 'failure');
  assert.strictEqual(f.level, 'check');
  assert.ok(f.p.demoted);
  assert.strictEqual(d.verdict, 'check-first');
});

test('a day like the RFC 8460 example: expired certificate, no STARTTLS, generic failure', () => {
  const r = rep({ policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 900, failures: [
    { type: 'certificate-expired', mx: 'mx1.mailhost.example', n: 30 },
    { type: 'starttls-not-supported', mx: 'mx2.mailhost.example', n: 60 },
    { type: 'validation-failure', mx: 'mx2.mailhost.example', n: 2, reason: 'X509_V_ERR_PROXY_PATH_LENGTH_EXCEEDED' }] }] });
  const d = only(P.read([file(r), file(rep({ org: 'Mailbox Provider B', policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 10 }] }), 'b.json')]));
  assert.strictEqual(d.verdict, 'fix-first');
  assert.deepStrictEqual(keysOf(d).filter((k) => k.startsWith('failure')), ['failure:starttls-not-supported', 'failure:certificate-expired', 'failure:validation-failure']);
  const w = P.words(d.findings.find((f) => f.p.type === 'validation-failure'), 'en', D);
  assert.match(w.why, /X509_V_ERR_PROXY_PATH_LENGTH_EXCEEDED/);
});

test('an unknown result type is CHECK and named', () => {
  const d = only(P.read([file(rep({ policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 1, failures: [{ type: 'new-thing-2027', mx: 'mx1.mailhost.example', n: 50 }] }] }))]));
  const f = d.findings.find((x) => x.key === 'failure');
  assert.strictEqual(f.level, 'check');
  assert.match(P.words(f, 'es', D).title, /new-thing-2027/);
});

test('servers the reports name but the policy does not list are flagged', () => {
  const r = rep({ policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 5, failures: [{ type: 'certificate-host-mismatch', mx: 'mx.other.example', n: 5 }] }] });
  const d = only(P.read([file(r)], { policy: POLICY }));
  assert.ok(keysOf(d).includes('mx-uncovered-reported'));
  assert.ok(d.findings.find((f) => f.key === 'failure').p.notInPolicy);
});

test('render: no placeholder or undefined left, in English and Spanish, for every demo', () => {
  const s = P.samples();
  for (const n of Object.keys(s)) for (const lang of ['en', 'es']) {
    const out = P.render(P.read(s[n].files, { policy: s[n].policy, mx: s[n].mx }), lang);
    assert.doesNotMatch(out, /undefined|NaN|\{[a-z]+\}/, n + ' ' + lang);
  }
  assert.match(P.render(P.read(s.fetch.files, { policy: s.fetch.policy }), 'es'), /Corrige primero/);
});

test('CLI: exit codes 0 (ready), 1 (fix), 2 (usage) and reading a .json.gz from disk', () => {
  const cli = path.join(__dirname, '..', 'precinto.js');
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8' });
  assert.strictEqual(run('--demo', 'ready').status, 0);
  assert.strictEqual(run('--demo', 'fetch').status, 1);
  assert.strictEqual(run().status, 2);
  assert.strictEqual(run('--demo', 'nope').status, 2);
  const fx = path.join(__dirname, '..', 'fixtures');
  const r = run(path.join(fx, 'reports'), '--policy', path.join(fx, 'mta-sts.txt'), '--mx', path.join(fx, 'mx.txt'), '--json');
  const j = JSON.parse(r.stdout);
  assert.strictEqual(j.domains[0].verdict, 'fix-first');
  assert.ok(j.reportCount >= 2);
});
