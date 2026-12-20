'use strict';
// Tests for what Matasellos 1.1 adds. Every input is invented (example.com,
// example.org, documentation IP ranges). Reply texts follow the wording that
// each provider documents, as listed in RESEARCH.md.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const M = require('../matasellos.js');

const CLI = path.join(__dirname, '..', 'matasellos.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const keyOf = (line) => M._.findBounces(line).map((b) => b.key);
const has = (r, k, level) => r.findings.some((f) => f.key === k && (!level || f.level === level));

test('version is 1.1.0', () => {
  assert.strictEqual(M.VERSION, '1.1.0');
});

test('5.7.509 is now explained as documented by Microsoft (1.0 said it was undocumented)', () => {
  const r = M.analyze(M.DEMOS.es365);
  assert.strictEqual(r.kind, 'bounce');
  assert.strictEqual(r.verdict.key, 'v-bounce-ms-509');
  const t = M.finding(r.findings[0], 'en');
  assert.match(t.body, /Exchange Online NDR table/);
  assert.doesNotMatch(t.body, /does not document/);
});

test('Spanish Microsoft 365 bounce: subject recognised, original headers read, permanent explained', () => {
  const r = M.analyze(M.DEMOS.es365);
  assert.strictEqual(r.from, 'example.com');
  assert.ok(has(r, 'bounce-perm', 'info'));
  assert.ok(!has(r, 'bounce-temp'));
  assert.ok(M.toText(r, 'es').includes('Rechazo definitivo'));
});

test('Yahoo [TSS04] deferral: TS family, temporary, nothing to fix by resending', () => {
  const r = M.analyze(M.DEMOS.yahoo);
  assert.deepStrictEqual(r.bounces.map((b) => b.key), ['yahoo-ts']);
  assert.strictEqual(r.bounces[0].temporary, true);
  assert.ok(has(r, 'bounce-yahoo-ts', 'check'));
  assert.ok(has(r, 'bounce-temp', 'info'));
  const t = M.finding(r.findings.find((f) => f.key === 'bounce-temp'), 'es');
  assert.match(t.fix, /No lo reenvíes a mano/);
  const proc = run(['--demo', 'yahoo']);
  assert.strictEqual(proc.status, 0, 'a temporary deferral is not a FIX, so the exit code is 0');
});

test('Yahoo [TSS09] permanent deferral is not told to wait', () => {
  const line = '553 5.7.2 [TSS09] All messages from 203.0.113.7 will be permanently deferred; Retrying will NOT succeed. See https://postmaster.yahooinc.com/error-codes';
  const b = M._.findBounces(line)[0];
  assert.strictEqual(b.key, 'yahoo-ts-perm');
  assert.strictEqual(b.temporary, false);
  const r = M.analyze('From: MAILER-DAEMON@example.net\nSubject: Undelivered Mail\n\n' + line);
  assert.ok(r.findings.some((f) => f.key === 'bounce-yahoo-ts-perm' && f.level === 'fix'));
  assert.ok(!r.findings.some((f) => f.key === 'bounce-temp'));
});

test('Yahoo families without a bracket label: temporary, authentication, permanent', () => {
  assert.deepStrictEqual(keyOf('mta6.am0.yahoodns.net said: 451 4.3.2 Internal error'), ['yahoo-temp']);
  assert.deepStrictEqual(keyOf('yahoo.com: 550 5.7.9 This mail has been blocked because the sender is unauthenticated. Yahoo requires all senders to authenticate with either SPF or DKIM.'), ['yahoo-auth']);
  assert.deepStrictEqual(keyOf('aol.com: 554 5.7.9 Message not accepted for policy reasons'), ['yahoo-perm']);
  assert.deepStrictEqual(keyOf('yahoo.com said: 554 5.7.9 Message not accepted for policy reasons [PH01]'), ['yahoo-ph']);
});

test('Yahoo 5.7.9 explanation warns that the registry meaning differs', () => {
  const r = M.analyze('From: MAILER-DAEMON@example.net\nSubject: Undelivered Mail\n\nyahoo.com said: 554 5.7.9 Message not accepted, not authenticated');
  const f = r.findings.find((x) => x.key === 'bounce-yahoo-auth');
  assert.ok(f);
  assert.match(M.finding(f, 'en').body, /official code registry/);
});

test('Apple iCloud: bracketed labels are not guessed; requirements and contact are given', () => {
  const k = keyOf('mx01.mail.icloud.com said: 554 5.7.1 [CS01] Message rejected due to local policy. Please visit https://support.apple.com/en-us/HT204137');
  assert.deepStrictEqual(k, ['apple-tag']);
  const r = M.analyze('From: Mail Delivery System <MAILER-DAEMON@example.net>\nSubject: Undelivered Mail Returned to Sender\n\n<ana@icloud.com>: host mx01.mail.icloud.com said: 554 5.7.1 [HM08] Message rejected');
  const t = M.finding(r.findings.find((f) => f.key === 'bounce-apple-tag'), 'en');
  assert.match(t.body, /does not publish/);
  assert.match(t.fix, /icloudadmin@apple\.com/);
  // The same label without any Apple context is not claimed for Apple.
  assert.deepStrictEqual(keyOf('550 5.7.1 [CS01] rejected'), ['other']);
});

test('Outlook.com postmaster codes without an enhanced status code are read', () => {
  assert.deepStrictEqual(keyOf('550 SC-001 (BAY004-MC1F12) Unfortunately, messages from 203.0.113.9 weren\'t sent.'), ['olc-reputation']);
  assert.deepStrictEqual(keyOf('421 RP-001 (COL004-MC2F7) Unfortunately, some messages from 203.0.113.9 weren\'t sent.'), ['olc-rate']);
  assert.deepStrictEqual(keyOf('550 SC-004 Unfortunately, messages from 203.0.113.9 weren\'t sent.'), ['olc-complaints']);
  assert.deepStrictEqual(keyOf('550 DY-001 Unfortunately, messages from 203.0.113.9 weren\'t sent.'), ['olc-dynamic']);
  assert.deepStrictEqual(keyOf('550 OU-001 Unfortunately, messages from 203.0.113.9 weren\'t sent.'), ['olc-policy']);
  const b = M._.findBounces('421 RP-002 rate limit')[0];
  assert.strictEqual(b.temporary, true);
  assert.strictEqual(b.code, 'RP-002');
});

test('GMX: basic code only, the case link is passed to the explanation', () => {
  const text = [
    '554-gmx.net (mxgmx104) Nemesis ESMTP Service not available',
    '554-No SMTP service',
    '554-IP address is block listed.',
    '554 For explanation visit https://postmaster.gmx.net/en/case?c=r0201&i=ip&v=198.51.100.42&r=1MNcgj-1ue23t3pyV-00S2YR'
  ].join('\n');
  const bs = M._.findBounces(text);
  assert.strictEqual(bs.length, 1);
  assert.strictEqual(bs[0].key, 'gmx-case');
  assert.strictEqual(bs[0].url, 'https://postmaster.gmx.net/en/case?c=r0201&i=ip&v=198.51.100.42&r=1MNcgj-1ue23t3pyV-00S2YR');
  const r = M.analyze(text);
  assert.match(M.finding(r.findings.find((f) => f.key === 'bounce-gmx-case'), 'es').body, /postmaster\.gmx\.net\/en\/case/);
  // Without a GMX link nothing is invented.
  assert.deepStrictEqual(M._.findBounces('554 No SMTP service'), []);
});

test('Gmail codes from the page updated 2026-12-17', () => {
  assert.deepStrictEqual(keyOf('550 5.7.28 There is an unusual rate of unsolicited email originating from your IP address. gsmtp'), ['gmail-rate']);
  assert.deepStrictEqual(keyOf('421 4.7.28 Gmail has detected an unusual rate of email. gsmtp'), ['gmail-rate']);
  assert.deepStrictEqual(keyOf('550 5.7.1 This email has been rate limited. gsmtp'), ['gmail-rate']);
  assert.deepStrictEqual(keyOf('550 5.7.1 Messages missing a valid Message-ID: header are not accepted. gsmtp'), ['gmail-msgid']);
  assert.deepStrictEqual(keyOf('550 5.7.1 Encoded-word syntax is not permitted in message header Subject. gsmtp'), ['gmail-rfc']);
  assert.deepStrictEqual(keyOf('530 5.7.0 Must issue a STARTTLS command first. gsmtp'), ['tls-required']);
  assert.deepStrictEqual(keyOf('421 4.7.0 TLS required for RCPT domain, closing connection. gsmtp'), ['tls-required']);
  // The 1.0 Gmail codes still classify the same way.
  assert.deepStrictEqual(keyOf('550 5.7.26 Unauthenticated email from example.com is not accepted due to domain\'s DMARC policy.'), ['gmail-dmarc-policy']);
});

test('Exchange Online NDR codes a small business meets', () => {
  const cases = {
    '550 5.1.8 Access denied, bad outbound sender': 'ms-518',
    '550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient not found by SMTP address lookup': 'no-such-user',
    '550 5.5.0 Requested action not taken: mailbox unavailable': 'no-such-user',
    '550 5.7.23 The message was rejected because of Sender Policy Framework violation': 'spf-violation',
    '550 5.7.367 Remote server returned not permitted to relay': 'ms-367',
    '550 5.7.57 Client was not authenticated to send anonymous mail during MAIL FROM': 'ms-smtp-auth',
    '550 5.7.133 RESOLVER.RST.SenderNotAuthenticatedForGroup; Sender not authenticated for group': 'ms-internal-only',
    '550 5.7.124 Sender not in allowed-senders list': 'ms-group-allowed',
    '550 5.7.501 Access denied, spam abuse detected': 'ms-banned-sender',
    '550 5.7.511 Access denied, banned sender[203.0.113.4]': 'ms-banned-ip',
    '550 5.7.606 Access denied, banned sending IP [203.0.113.4]': 'ms-banned-ip',
    '550 5.7.513 Service unavailable, Client host [203.0.113.4] blocked by example.org using Customer Block list (AS16012607)': 'ms-customer-block',
    '550 5.7.520 Access denied, Your organization does not allow external forwarding. AS(7555)': 'ms-forwarding-blocked',
    '550 5.7.708 Access denied, traffic not accepted from this IP': 'ms-tenant-banned',
    '550 5.7.750 Service unavailable. Client blocked from sending from unregistered domains': 'ms-unregistered-domain',
    '554 5.2.2 mailbox full; STOREDRV.Deliver.Exception:QuotaExceededException': 'mailbox-full',
    '554 5.2.2 Submission quota exceeded': 'ms-limit',
    '550 5.1.90 Your message can\'t be sent because you\'ve reached your daily limit for message recipients': 'ms-limit',
    '451 4.7.500 Server busy. Please try again later from [203.0.113.4]. (AS843) Access denied, please try again later': 'ms-temp-restricted',
    '550 5.7.1 Unable to relay': 'relay-denied',
    '550 5.4.1 Relay Access Denied': 'relay-denied',
    '550 5.4.1 Recipient address rejected: Access denied': 'no-such-user',
    '500 4.4.7 Message expired': 'expired'
  };
  for (const [line, key] of Object.entries(cases)) assert.deepStrictEqual(keyOf(line), [key], line);
});

test('recipient-side bounces are CHECK, not FIX: nothing to change in your own DNS', () => {
  const r = M.analyze('From: Microsoft Outlook <MicrosoftExchange1@example.com>\nSubject: Undeliverable: hi\n\nRemote server returned \'550 5.7.133 Sender not authenticated for group\'');
  assert.ok(has(r, 'bounce-ms-internal-only', 'check'));
  assert.ok(!r.findings.some((f) => f.level === 'fix'));
});

test('a bounce in Spanish without any code asks for the technical part instead of saying "no headers"', () => {
  const r = M.analyze('From: Microsoft Outlook <MicrosoftExchange1@example.com>\nSubject: No se pudo entregar: Pedido\n\nNo se pudo entregar el mensaje a cliente@example.org.');
  assert.strictEqual(r.kind, 'bounce');
  assert.ok(has(r, 'bounce-no-code', 'check'));
  assert.ok(!has(r, 'need-headers'));
  assert.match(M.finding(r.findings.find((f) => f.key === 'bounce-no-code'), 'es').title, /no muestra el código/);
});

test('domain not found, in Spanish, is explained as a typo or autocomplete entry', () => {
  const r = M.analyze('From: Microsoft Outlook <MicrosoftExchange1@example.com>\nSubject: No se puede entregar: hola\n\nNo se ha encontrado la dirección cliente@example.invalid porque no se ha encontrado el dominio example.invalid.');
  assert.ok(has(r, 'bounce-no-domain', 'check'));
  assert.match(M.finding(r.findings.find((f) => f.key === 'bounce-no-domain'), 'es').fix, /autocompletar/);
});

test('every bounce key the parser can return has English and Spanish text', () => {
  const src = require('node:fs').readFileSync(CLI, 'utf8');
  const keys = new Set(['temp', 'perm', 'no-code', 'no-domain', 'gmx-case', 'other']);
  for (const m of src.matchAll(/return '([a-z0-9-]+)'/g)) keys.add(m[1]);
  for (const name of ['GMAIL', 'MS', 'OLC']) {
    const body = src.match(new RegExp('var ' + name + ' = \\{([\\s\\S]*?)\\};'))[1];
    for (const m of body.matchAll(/: '([a-z0-9-]+)'/g)) keys.add(m[1]);
  }
  keys.delete('bounce-no-domain'); keys.delete('bounce-no-code'); // returned with their prefix already
  for (const k of keys) {
    if (/^ca/.test(k)) continue; // compauth helpers, not bounce keys
    for (const lang of ['en', 'es']) {
      const w = M.words(lang)['bounce-' + k];
      assert.ok(w && w[0] && w[1], 'missing ' + lang + ' text for bounce-' + k);
    }
  }
});

test('CLI: both new demos run; --help lists them', () => {
  assert.match(run(['--help']).stdout, /yahoo\|es365/);
  const es = run(['--demo', 'es365', '--lang', 'es']);
  assert.strictEqual(es.status, 1);
  assert.match(es.stdout, /5\.7\.509/);
});
