'use strict';
// All data here is invented: example.com / example.net / example.org and the
// documentation address ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const M = require('../matasellos.js');

const CLI = path.join(__dirname, '..', 'matasellos.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const keys = (r) => r.findings.map((f) => f.key);
const has = (r, k, level) => r.findings.some((f) => f.key === k && (!level || f.level === level));

test('Authentication-Results: Gmail style with authserv-id, comments and quoted values', () => {
  const ar = M._.parseAR('mx.google.com; dkim=pass header.i=@example.com header.s=google header.b=Zm9v; spf=pass (google.com: domain of a@example.com designates 192.0.2.1 as permitted sender) smtp.mailfrom="a@example.com"; dmarc=pass (p=REJECT sp=NONE dis=NONE) header.from=example.com');
  assert.strictEqual(ar.authservId, 'mx.google.com');
  assert.deepStrictEqual(ar.results.map((x) => x.method + '=' + x.result), ['dkim=pass', 'spf=pass', 'dmarc=pass']);
  assert.strictEqual(ar.results[1].props['smtp.mailfrom'], 'a@example.com');
  assert.strictEqual(ar.results[2].policy, 'reject');
  assert.strictEqual(ar.results[2].disposition, 'none');
});

test('Authentication-Results: Microsoft style without authserv-id, compauth and reason', () => {
  const ar = M._.parseAR('spf=pass (sender IP is 192.0.2.1) smtp.mailfrom=example.com; dkim=fail (body hash did not verify) header.d=example.com;dmarc=fail action=oreject header.from=example.com;compauth=fail reason=000');
  assert.strictEqual(ar.authservId, null);
  const m = Object.fromEntries(ar.results.map((x) => [x.method, x]));
  assert.strictEqual(m.dkim.comment, 'body hash did not verify');
  assert.strictEqual(m.dmarc.action, 'oreject');
  assert.strictEqual(m.compauth.props.reason, '000');
});

test('header blocks: folded lines are joined, CRLF and quoted (>) headers are read', () => {
  const text = 'Received: from a\r\n  by b; Mon, 30 Nov 2026\r\nFrom: A <a@example.com>\r\nSubject: x\r\n\r\nbody text\r\n';
  const b = M._.findBlocks(text);
  assert.strictEqual(b.length, 1);
  assert.strictEqual(b[0].headers[0].value, 'from a by b; Mon, 30 Nov 2026');
  const quoted = M._.findBlocks('> From: A <a@example.com>\n> Received: from x by y\n> Subject: hi');
  assert.strictEqual(quoted[0].headers.length, 3);
});

test('addresses and organisational domains', () => {
  assert.strictEqual(M._.domainOfAddress('"Shop, Inc." <News@Example.COM>'), 'example.com');
  assert.strictEqual(M._.domainOfAddress('bounces+1234@em.sendgrid.net'), 'em.sendgrid.net');
  assert.strictEqual(M._.orgOf('mail.shop.example.co.uk'), 'example.co.uk');
  assert.strictEqual(M._.orgOf('news.example.com.ar'), 'example.com.ar');
  assert.strictEqual(M._.orgOf('em.example.cl'), 'example.cl');
});

test('demo newsletter: a sending service signs with its own domain -> fix, named', () => {
  const r = M.analyze(M.DEMOS.newsletter);
  assert.strictEqual(r.verdict.key, 'v-service-unaligned');
  const f = r.findings.find((x) => x.key === 'service-unaligned');
  assert.strictEqual(f.vars.svc, 'SendGrid');
  assert.ok(has(r, 'policy-quarantine'));
  assert.strictEqual(r.alignment.spfAligned, false);
});

test('demo mailing list: body hash broken by the list, ARC shows it passed before', () => {
  const r = M.analyze(M.DEMOS.mailinglist);
  assert.strictEqual(r.verdict.key, 'v-list-modified');
  assert.ok(has(r, 'arc-earlier-pass'));
  assert.ok(has(r, 'arc-historic'));
  assert.ok(r.mailingList && r.forwarded);
  assert.strictEqual(r.arc[0].d, 'googlegroups.com');
});

test('demo Microsoft: no DMARC, no DKIM, SPF softfail, compauth 001, SFV:SPM, CAT:SPOOF', () => {
  const r = M.analyze(M.DEMOS.microsoft);
  ['no-proof', 'no-dmarc', 'spf-softfail', 'no-dkim', 'compauth', 'sfv', 'cat'].forEach((k) => assert.ok(has(r, k), k));
  assert.strictEqual(r.findings.find((f) => f.key === 'compauth').vars.text, 'ca001');
  // header.d=none must not show up as a signature
  assert.strictEqual(r.alignment.dkim.length, 0);
});

test('demo bounce: Gmail 5.7.26 DMARC rejection plus the original signed by the hosting provider', () => {
  const r = M.analyze(M.DEMOS.bounce);
  assert.strictEqual(r.kind, 'bounce');
  assert.strictEqual(r.bounces[0].key, 'gmail-dmarc-policy');
  assert.strictEqual(r.bounces[0].temporary, false);
  assert.ok(has(r, 'sent-unaligned-dkim', 'fix'));
  assert.ok(!has(r, 'no-ar'), 'original headers inside a bounce never have a receiver verdict');
  assert.strictEqual(r.from, 'example.com');
});

test('demo pass: DMARC pass via aligned DKIM, plus the "pass is not trust" note', () => {
  const r = M.analyze(M.DEMOS.pass);
  assert.strictEqual(r.verdict.key, 'v-pass');
  assert.ok(has(r, 'dmarc-pass', 'ok'));
  assert.ok(has(r, 'pass-not-trust'));
  assert.ok(!r.findings.some((f) => f.level === 'fix'));
});

test('only the top Authentication-Results counts; a forged lower one is reported, not trusted', () => {
  const text = [
    'Authentication-Results: mx.example.net; spf=fail smtp.mailfrom=example.com; dkim=none; dmarc=fail (p=REJECT) header.from=example.com',
    'Received: from unknown (203.0.113.9) by mx.example.net',
    'Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=example.com; dkim=pass header.d=example.com; dmarc=pass header.from=example.com',
    'From: Boss <boss@example.com>',
    'Subject: urgent transfer'
  ].join('\n');
  const r = M.analyze(text);
  assert.strictEqual(r.trusted.authservId, 'mx.example.net');
  assert.strictEqual(r.dmarc.result, 'fail');
  assert.ok(has(r, 'no-proof', 'fix'));
  assert.ok(has(r, 'other-ar'));
  assert.ok(has(r, 'policy-reject'));
});

test('Google Workspace default key (gappssmtp.com) is called out as such', () => {
  const text = [
    'Authentication-Results: mx.google.com; dkim=pass header.i=@example-com.20230601.gappssmtp.com header.s=20230601; spf=softfail smtp.mailfrom=info@example.com; dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=example.com',
    'From: info@example.com', 'Subject: hi'
  ].join('\n');
  const r = M.analyze(text);
  assert.strictEqual(r.verdict.key, 'v-default-key');
  assert.ok(has(r, 'policy-none'));
});

test('Gmail sealing its own inbound mail (ARC i=1 by google.com) is not forwarding', () => {
  const text = [
    'ARC-Seal: i=1; a=rsa-sha256; t=1795950000; cv=none; d=google.com; s=arc-20240605; b=AAAA',
    'ARC-Authentication-Results: i=1; mx.google.com; dkim=pass header.i=@sendgrid.net; spf=pass smtp.mailfrom=bounces@em.sendgrid.net; dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=example.com',
    'Authentication-Results: mx.google.com; dkim=pass header.i=@sendgrid.net header.s=smtpapi; spf=pass smtp.mailfrom=bounces@em.sendgrid.net; dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=example.com',
    'From: news@example.com', 'Subject: x'
  ].join('\n');
  const r = M.analyze(text);
  assert.strictEqual(r.forwarded, false);
  assert.strictEqual(r.arcExternal, 0);
  assert.strictEqual(r.verdict.key, 'v-service-unaligned');
  assert.ok(!has(r, 'arc-historic') && !has(r, 'arc-seen'));
});

test('own DKIM broken (aligned signature fails without body-hash reason)', () => {
  const r = M.analyze('Authentication-Results: mx.example.net; dkim=fail (bad signature) header.d=example.com header.s=s1; spf=fail smtp.mailfrom=example.com; dmarc=fail header.from=example.com\nFrom: a@example.com\nSubject: x');
  assert.strictEqual(r.verdict.key, 'v-own-dkim-broken');
  assert.strictEqual(r.findings[0].vars.sel, 's1');
});

test('body changed after signing, not forwarded', () => {
  const r = M.analyze('Authentication-Results: mx.example.net; dkim=fail (body hash did not verify) header.d=example.com header.s=s1; spf=fail smtp.mailfrom=example.com; dmarc=fail header.from=example.com\nFrom: a@example.com\nSubject: x');
  assert.strictEqual(r.verdict.key, 'v-body-changed');
});

test('SRS-forwarded message with aligned DKIM still passes', () => {
  const text = [
    'Authentication-Results: mx.example.net; dkim=pass header.d=example.com header.s=s1; spf=pass smtp.mailfrom=SRS0=abcd=XY=example.com=ana@forward.example.org; dmarc=pass header.from=example.com',
    'Return-Path: <SRS0=abcd=XY=example.com=ana@forward.example.org>',
    'From: Ana <ana@example.com>', 'Subject: hi'
  ].join('\n');
  const r = M.analyze(text);
  assert.ok(r.srs && r.forwarded);
  assert.strictEqual(r.verdict.key, 'v-pass');
  assert.ok(has(r, 'spf-other-domain'));
});

test('DKIM signature hygiene: l=, rsa-sha1 and From not signed', () => {
  const text = [
    'Authentication-Results: mx.example.net; dkim=pass header.d=example.com; spf=pass smtp.mailfrom=example.com; dmarc=pass header.from=example.com',
    'DKIM-Signature: v=1; a=rsa-sha1; d=example.com; s=old; l=120; h=to:subject; bh=AAAA; b=BBBB',
    'From: a@example.com', 'Subject: x'
  ].join('\n');
  const r = M.analyze(text);
  assert.ok(has(r, 'dkim-l')); assert.ok(has(r, 'dkim-sha1', 'fix')); assert.ok(has(r, 'dkim-no-from', 'fix'));
});

test('bounce codes: Gmail multi-line reply, temporary vs permanent, Microsoft codes', () => {
  const g = M._.findBounces('550-5.7.26 Unauthenticated email from example.com is not accepted due to\n550-5.7.26 domain\'s DMARC policy. Contact the administrator\n550 5.7.26 of example.com domain.');
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].key, 'gmail-dmarc-policy');
  const t = M._.findBounces('421 4.7.32 Your email has been rate limited because the From: header (RFC5322) in this message isn\'t aligned');
  assert.strictEqual(t[0].key, 'gmail-align'); assert.strictEqual(t[0].temporary, true);
  assert.strictEqual(M._.findBounces('550 5.7.515 Access denied, sending domain example.com does not meet the required authentication level.')[0].key, 'ms-515');
  assert.strictEqual(M._.findBounces('550 5.7.1 Message rejected: Message lacks SPF/DKIM/DMARC Auth Records (AS9031519)')[0].key, 'ms-as9031519');
  assert.strictEqual(M._.findBounces('550 5.7.26 The (E)MAIL FROM domain [example.com] has an SPF record with a hard fail policy (-all)')[0].key, 'gmail-spf-hardfail');
  assert.strictEqual(M._.findBounces('504 5.7.40 Unrecognized authentication type.')[0].key, 'other');
  assert.strictEqual(M._.findBounces('550 5.1.1 The email account that you tried to reach does not exist.')[0].key, 'no-such-user');
});

test('bounce text alone (no headers) is explained from the code', () => {
  const r = M.analyze('Remote server returned 550 5.7.515 Access denied, sending domain example.com does not meet the required authentication level.');
  assert.strictEqual(r.kind, 'bounce');
  assert.strictEqual(r.verdict.key, 'v-bounce-ms-515');
  assert.ok(has(r, 'bounce-no-original'));
});

test('plain text with no headers asks for the full headers', () => {
  const r = M.analyze('Hi, my emails go to spam, why?');
  assert.strictEqual(r.kind, 'empty');
  assert.strictEqual(r.verdict.key, 'v-need-headers');
});

test('compauth reason table covers ranges and the ARC override', () => {
  assert.strictEqual(M._.compauthText('130'), 'ca130');
  assert.strictEqual(M._.compauthText('702'), 'ca70x');
  assert.strictEqual(M._.compauthText('399'), 'ca3xx');
  const r = M.analyze('Authentication-Results: spf=fail smtp.mailfrom=example.org; dkim=fail header.d=example.org; dmarc=fail action=none header.from=example.org; compauth=pass reason=130\nARC-Seal: i=1; cv=none; d=forward.example.net; s=a\nFrom: x@example.org\nSubject: y');
  assert.ok(has(r, 'arc-override'));
});

test('every finding and verdict has English and Spanish text', () => {
  const all = Object.values(M.DEMOS).map((d) => M.analyze(d));
  all.push(M.analyze('550 5.7.29 This message was blocked because it wasn\'t sent over a TLS connection.'));
  for (const r of all) {
    for (const f of r.findings) {
      for (const lang of ['en', 'es']) {
        const t = M.finding(f, lang);
        assert.ok(t.title && !/\{\w+\}/.test(t.title + t.body + t.fix), lang + ' ' + f.key);
      }
    }
    assert.ok(M.verdictText(r, 'es'));
  }
  assert.strictEqual(Object.keys(M.words('en')).sort().join(), Object.keys(M.words('es')).sort().join());
});

test('CLI: demo, Spanish, JSON, stdin and exit codes', () => {
  const a = run(['--demo', 'newsletter']);
  assert.strictEqual(a.status, 1); assert.match(a.stdout, /SendGrid sends as example\.com/);
  const b = run(['--demo', 'pass', '--lang', 'es']);
  assert.strictEqual(b.status, 0); assert.match(b.stdout, /DMARC aprobado para example\.com/);
  const c = run(['--json', '-'], M.DEMOS.microsoft);
  assert.strictEqual(JSON.parse(c.stdout).compauth.reason, '001');
  const d = run(['--demo', 'nope']);
  assert.strictEqual(d.status, 2);
});
