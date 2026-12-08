'use strict';
// Every message here is invented. Domains are example.com / .example or the
// real Shopify domains the tool must recognise; phone numbers use 555-01xx.
// No network.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const C = require('../carnada.js');

const CLI = path.join(__dirname, '..', 'carnada.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const has = (r, k, level) => r.findings.some((f) => f.key === k && (!level || f.level === level));
const msg = (headers, body) => headers.join('\r\n') + '\r\n\r\n' + body;
const AR = (s) => 'Authentication-Results: mx.example.com; ' + s;

test('the four official sending domains from the Shopify Help Center are recognised', () => {
  for (const d of ['shopify.com', 'email.shopify.com', 'em.shopify.com', 'shopify-billpay.melio.com']) {
    const r = C.analyze(msg(['From: Shopify <notice@' + d + '>', AR('dkim=pass header.d=' + d + '; dmarc=pass header.from=' + d), 'Subject: Hello'], 'Hi Ana, your report is ready.'));
    assert.strictEqual(r.senderKind, 'shopify', d);
    assert.ok(has(r, 'fromShopify', 'ok'), d);
    assert.ok(has(r, 'authPass', 'ok'), d);
    assert.strictEqual(r.verdict, 'ok', d);
  }
});

test('an official From with a failing DMARC result is a forgery, and the From is not shown as good news', () => {
  const r = C.analyze(C.DEMOS.suspended);
  assert.ok(has(r, 'authFailOfficial', 'fix'));
  assert.ok(!has(r, 'fromShopify'));
  assert.ok(has(r, 'fromShopifyClaim', 'info'));
  assert.strictEqual(r.verdict, 'fix');
});

test('a free mailbox that says it is Shopify is phishing (the Shopify Community pattern)', () => {
  const r = C.analyze(C.DEMOS.gmail);
  assert.strictEqual(r.senderKind, 'free');
  assert.ok(has(r, 'fromFree', 'fix'));
  assert.ok(has(r, 'contactFree', 'fix'));
  assert.ok(has(r, 'lureGeneric'));
  assert.ok(has(r, 'lureUrgent'));
});

test('look-alike names: shopify plus a word, typos and punycode; Spotify is not a look-alike', () => {
  const b = C._.borrowsShopify;
  assert.strictEqual(b('shopify-partners-desk.example'), 'name');
  assert.strictEqual(b('accounts-shopify-store.example.de'), 'name');
  assert.strictEqual(b('shopiffy.example'), 'typo');
  assert.strictEqual(b('shopifiy-help.example'), 'typo');
  assert.strictEqual(b('sh0pify.example'), 'name');
  assert.strictEqual(b('xn--shpify-9wa.example'), 'punycode');
  assert.strictEqual(b('spotify.com'), null);
  assert.strictEqual(b('shopper.example'), null);
  assert.strictEqual(b('admin.shopify.com'), null);
  assert.strictEqual(b('click.shopifysvc.com'), null);
  assert.strictEqual(b('demo.myshopify.com'), null);
});

test('links: open hosting, shorteners, bare IPs and look-alikes are dangerous; shopifysvc.com is Shopify', () => {
  const k = (u) => C._.classifyHost(new URL(u).hostname);
  assert.deepStrictEqual([k('https://bucket-1.s3.amazonaws.com/x.html').cls, k('https://bucket-1.s3.amazonaws.com/x.html').what], ['bad', 'Amazon S3']);
  assert.strictEqual(k('https://s3.eu-west-1.amazonaws.com/b/x.html').what, 'Amazon S3');
  assert.strictEqual(k('https://bit.ly/abc').what, 'a link shortener');
  assert.strictEqual(k('https://evil.pages.dev/').what, 'Cloudflare Pages');
  assert.strictEqual(k('http://203.0.113.9/login').why, 'ip');
  assert.strictEqual(k('https://shopify-login.example/').why, 'lookalike');
  assert.strictEqual(k('https://click.shopifysvc.com/ls').why, 'svc');
  assert.strictEqual(k('https://admin.shopify.com/store/x').cls, 'shopify');
  assert.strictEqual(k('https://cdn.shopify.com/s/files/1/logo.png').cls, 'shopify');
  assert.strictEqual(k('https://demo-store.myshopify.com/').cls, 'store');
  assert.strictEqual(k('https://www.example.org/').cls, 'other');
});

test('link text that shows one domain and goes to another is flagged', () => {
  const r = C.analyze(C.DEMOS.triplewhale);
  assert.ok(has(r, 'linkMismatch', 'fix'));
  const f = r.findings.find((x) => x.key === 'linkMismatch');
  assert.strictEqual(f.vars.host, 'triplewhale-secure.example');
});

test('Triple Whale from any domain other than triplewhale.com is flagged, with the no-calls note', () => {
  const r = C.analyze(C.DEMOS.triplewhale);
  assert.strictEqual(r.brand, 'Triple Whale');
  assert.ok(has(r, 'fromNotBrand', 'fix'));
  assert.ok(has(r, 'lureCode', 'fix'));
  assert.ok(has(r, 'tripleWhaleCalls', 'info'));
  const real = C.analyze(msg(['From: Triple Whale <support@triplewhale.com>', AR('dkim=pass header.d=triplewhale.com; dmarc=pass header.from=triplewhale.com')], 'Your weekly Triple Whale summary is ready.'));
  assert.strictEqual(real.senderKind, 'brand');
  assert.ok(has(real, 'authPass', 'ok'));
  assert.strictEqual(real.verdict, 'ok');
});

test('a store email relayed by shopifyemail.com is real infrastructure with a stranger\'s words', () => {
  const r = C.analyze(C.DEMOS.refund);
  assert.strictEqual(r.senderKind, 'relay');
  assert.ok(has(r, 'fromRelay', 'check'));
  assert.ok(has(r, 'authRelay', 'info'));
  assert.ok(has(r, 'phoneInsideReal', 'fix'));
  assert.deepStrictEqual(r.phones, ['+1 (555) 010-2389']);
});

test('phone numbers: real formats found, dates, prices and order numbers ignored', () => {
  const p = C._.findPhones('Call +1 (555) 010-4477 or 555-010-4478 or +56 9 5550 1234. Order #1043 on 2026-12-08, total 339.96, ref 123456789012345678.');
  assert.deepStrictEqual(p, ['+1 (555) 010-4477', '555-010-4478', '+56 9 5550 1234']);
});

test('Reply-To to another mailbox is flagged, and is dangerous when the From is official', () => {
  const r = C.analyze(C.DEMOS.suspended);
  assert.ok(has(r, 'replyTo', 'fix'));
  const benign = C.analyze(msg(['From: News <news@example.com>', 'Reply-To: team@example.com'], 'Hello'));
  assert.ok(!has(benign, 'replyTo'));
});

test('only the top Authentication-Results is trusted', () => {
  const t = msg([
    AR('spf=fail smtp.mailfrom=bad.example; dkim=none; dmarc=fail header.from=shopify.com'),
    'Authentication-Results: forged; dkim=pass header.d=shopify.com; dmarc=pass header.from=shopify.com',
    'From: Shopify <support@shopify.com>'
  ], 'Verify your account now.');
  const r = C.analyze(t);
  assert.strictEqual(r.auth.dmarc.result, 'fail');
  assert.ok(has(r, 'authFailOfficial', 'fix'));
  assert.ok(has(r, 'authMany', 'info'));
});

test('a verified Shopify message about payouts is information, but a code request is not', () => {
  const ok = C.analyze(msg(['From: Shopify <mailer@email.shopify.com>', AR('dkim=pass header.d=shopify.com; dmarc=pass header.from=email.shopify.com')], 'Your payout of $120.00 was sent to your bank account.'));
  assert.ok(has(ok, 'lurePayout', 'info'));
  assert.strictEqual(ok.verdict, 'ok');
  const code = C.analyze(msg(['From: Shopify <mailer@email.shopify.com>', AR('dkim=pass header.d=shopify.com; dmarc=pass header.from=email.shopify.com')], 'Reply with your verification code to keep your store active.'));
  assert.ok(has(code, 'lureCode', 'fix'));
  assert.strictEqual(code.verdict, 'fix');
});

test('the collaborator demo: look-alike sender and link, collaborator-code lure', () => {
  const r = C.analyze(C.DEMOS.collaborator);
  assert.ok(has(r, 'fromLookalike', 'fix'));
  assert.ok(has(r, 'linkLookalike', 'fix'));
  assert.ok(has(r, 'lureCollab', 'check'));
  assert.ok(has(r, 'authPassOther', 'info'));
});

test('MIME: quoted-printable, base64 parts and encoded-word subjects are decoded', () => {
  const html = '<p>Your store is suspended. <a href="https://bit.ly/x">Verify</a></p>';
  const b64 = Buffer.from(html, 'utf8').toString('base64');
  const subj = '=?UTF-8?B?' + Buffer.from('Tu tienda será suspendida', 'utf8').toString('base64') + '?=';
  const t = msg([
    'From: =?UTF-8?Q?Soporte_Shopify?= <soporte.tienda@outlook.com>',
    'Subject: ' + subj,
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="b1"'
  ], [
    '--b1', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '',
    'Tu cuenta ser=C3=A1 suspendida en 24 horas. Escribe a ayuda.tiendas@gmail.com y env=\r\n=C3=ADa tu c=C3=B3digo de verificaci=C3=B3n.',
    '--b1', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64, '--b1--', ''
  ].join('\r\n'));
  const r = C.analyze(t);
  assert.strictEqual(r.subject, 'Tu tienda será suspendida');
  assert.strictEqual(r.from.name, 'Soporte Shopify');
  assert.strictEqual(r.senderKind, 'free');
  assert.ok(has(r, 'fromFree', 'fix'));
  assert.ok(has(r, 'lureCode', 'fix'), 'Spanish code request found after quoted-printable soft line break');
  assert.ok(has(r, 'lureSuspend'));
  assert.ok(has(r, 'contactFree', 'fix'));
  assert.ok(r.links.some((l) => l.host === 'bit.ly'), 'link found inside the base64 HTML part');
});

test('text pasted without headers still works, and says the signature cannot be checked', () => {
  const r = C.analyze('Dear account holder, your Shopify payouts are on hold. Confirm your bank details at https://shopify-payouts.example/confirm within 24 hours.');
  assert.ok(!r.hasHeaders);
  assert.ok(has(r, 'noHeaders', 'info'));
  assert.ok(has(r, 'nofrom', 'info'));
  assert.ok(has(r, 'linkLookalike', 'fix'));
  assert.ok(has(r, 'lurePayout'));
  assert.strictEqual(r.verdict, 'fix');
});

test('a display name that carries another address is flagged', () => {
  const r = C.analyze(msg(['From: "support@shopify.com" <random@mailer.example>'], 'Your store needs verification.'));
  assert.ok(has(r, 'nameHasAddr', 'fix'));
});

test('a message that never mentions Shopify is information only', () => {
  const r = C.analyze(msg(['From: Ana <ana@example.com>', 'Subject: Lunch'], 'See you at noon.'));
  assert.ok(has(r, 'noClaim', 'info'));
  assert.strictEqual(r.verdict, 'info');
});

test('org domains handle two-level endings', () => {
  assert.strictEqual(C._.orgDomain('mail.tienda.com.mx'), 'tienda.com.mx');
  assert.strictEqual(C._.orgDomain('a.b.example.co.uk'), 'example.co.uk');
  assert.strictEqual(C._.orgDomain('em.shopify.com'), 'shopify.com');
});

test('every finding key has English and Spanish words', () => {
  const keys = new Set();
  for (const d of Object.keys(C.DEMOS)) C.analyze(C.DEMOS[d]).findings.forEach((f) => keys.add(f.key));
  ['nofrom', 'noHeaders', 'noAuth', 'authMany', 'linkIp', 'linkPunycode', 'linkStore', 'linkSvc', 'linkShopify', 'lureCode', 'lurePassword', 'lurePayout', 'lureAttach', 'appAlert', 'fromUnicode', 'nameHasAddr', 'dmarcFail', 'authUnclear', 'signedByShopifyInfra', 'fromShopifyClaim', 'fromBrandClaim', 'authRelay', 'noClaim', 'fromNotShopify'].forEach((k) => keys.add(k));
  for (const k of keys) {
    assert.ok(Array.isArray(C.T.en[k]) && C.T.en[k][0], 'en ' + k);
    assert.ok(Array.isArray(C.T.es[k]) && C.T.es[k][0], 'es ' + k);
  }
});

test('the December 2026 app notices are explained', () => {
  const r = C.analyze(msg(['From: Shopify <no-reply@shopify.com>', AR('dkim=pass header.d=shopify.com; dmarc=pass header.from=shopify.com')], 'We noticed suspicious app activity on your store. Was this you?'));
  assert.ok(has(r, 'appAlert', 'info'));
});

test('CLI: exit 1 for phishing, 0 for the real example, 2 for empty input; Spanish output', () => {
  const a = run(['--demo', 'suspended']);
  assert.strictEqual(a.status, 1);
  assert.match(a.stdout, /Treat this as phishing/);
  const b = run(['--demo', 'real']);
  assert.strictEqual(b.status, 0);
  assert.match(b.stdout, /The sender checks out/);
  const c = run(['-'], '   ');
  assert.strictEqual(c.status, 2);
  const d = run(['--lang', 'es', '-'], C.DEMOS.gmail);
  assert.strictEqual(d.status, 1);
  assert.match(d.stdout, /Trátalo como phishing/);
  const e = run(['--json', '--demo', 'refund']);
  assert.strictEqual(JSON.parse(e.stdout).senderKind, 'relay');
});
