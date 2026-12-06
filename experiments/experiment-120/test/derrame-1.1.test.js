'use strict';
// Tests for what Derrame 1.1 added. Every key is fake and assembled at run time, so the
// repository never holds a string in a real key format.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const D = require('../derrame.js');

const K = D._fakeKeys();
const S = D.samples();
const fake = D._fake;
const HEX = '0123456789abcdef';
const CLI = path.join(__dirname, '..', 'derrame.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { input, encoding: 'utf8' });
const rules = (r) => r.findings.map((f) => f.rule);
const one = (text) => { const r = D.analyze(text); assert.strictEqual(r.findings.length, 1, JSON.stringify(rules(r))); return r.findings[0]; };

test('version is 1.1.0', () => {
  assert.strictEqual(D.VERSION, '1.1.0');
});

test('shop sample: every new provider is recognised, with the right severity', () => {
  const r = D.analyze(S.shop);
  for (const id of ['woocommerce-consumer-key', 'woocommerce-consumer-secret', 'mercadopago-access-token', 'stripe-webhook-secret', 'twilio-account-sid', 'brevo-api-key', 'telegram-bot-token', 'gemini-api-key', 'openrouter-api-key', 'discord-webhook-url', 'cloudflare-api-token']) {
    assert.ok(rules(r).includes(id), 'missing ' + id);
  }
  assert.strictEqual(r.verdict, 'act');
  assert.strictEqual(r.placeholdersSkipped, 1, 'RESEND_API_KEY=re_your_key_here is a placeholder');
  const sid = r.findings.find((f) => f.rule === 'twilio-account-sid');
  assert.strictEqual(sid.severity, 'info');
  assert.strictEqual(sid.level, 'id');
  const token = r.findings.find((f) => f.name === 'TWILIO_AUTH_TOKEN');
  assert.strictEqual(token.provider, 'twilio');
  assert.strictEqual(token.severity, 'high');
  assert.deepStrictEqual(token.notes, ['providerByName']);
});

test('raw values of the new keys never appear in any output', () => {
  const secrets = [K.woo, K.wooSecret, K.mercadopago, K.twilioToken, K.brevo, K.telegram, K.gemini, K.openrouter, K.whsec, K.discord, K.cloudflare, K.saPem, K.saKeyId];
  for (const name of ['shop', 'serviceaccount']) {
    const r = D.analyze(S[name]);
    const outputs = [JSON.stringify(r), D.render(r, 'en'), D.render(r, 'es'), D.planText(r, 'en').join('\n')];
    for (const out of outputs) for (const s of secrets) assert.ok(!out.includes(s), 'raw value in output of ' + name);
  }
});

test('a Google key named for Gemini is a secret; under NEXT_PUBLIC_ it ships to the browser', () => {
  const f = one('NEXT_PUBLIC_GEMINI_API_KEY=' + K.gemini);
  assert.strictEqual(f.provider, 'gemini');
  assert.strictEqual(f.level, 'secret');
  assert.ok(f.notes.includes('geminiByName'));
  assert.ok(f.notes.includes('shippedToBrowser'));
  assert.strictEqual(f.severity, 'high');
  for (const name of ['GOOGLE_AI_KEY', 'GENAI_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY']) assert.strictEqual(one(name + '=' + K.gemini).provider, 'gemini', name);
});

test('any other Google key stays "restrict" but now warns about Gemini billing', () => {
  const f = one('NEXT_PUBLIC_MAPS_KEY=' + K.gemini);
  assert.strictEqual(f.provider, 'google');
  assert.strictEqual(f.severity, 'medium');
  assert.deepStrictEqual(f.notes, ['googleRestrict', 'googleGemini', 'publicPrefixOk']);
  assert.match(D.PROVIDERS.google.warn.en, /Gemini API \(Generative Language API\)/);
});

test('Google service-account JSON: one finding for the key file, not for private_key_id or client_id', () => {
  const r = D.analyze(S.serviceaccount);
  assert.strictEqual(r.kind, 'json');
  assert.strictEqual(r.findings.length, 1, JSON.stringify(rules(r)));
  const f = r.findings[0];
  assert.strictEqual(f.provider, 'google_sa');
  assert.strictEqual(f.rule, 'google-service-account-key');
  assert.ok(f.notes.includes('serviceAccount'));
  assert.match(D.render(r, 'es'), /cuenta de servicio de Google Cloud/);
});

test('a private key outside a service-account file is still a generic private key', () => {
  const f = one('-----BEGIN ' + 'OPENSSH PRIVATE KEY-----\n' + fake(70, null, 90) + '\n-----END OPENSSH PRIVATE KEY-----');
  assert.strictEqual(f.provider, 'privatekey');
});

test('WooCommerce: exactly ck_/cs_ plus 40 lowercase hex characters (wc_rand_hash)', () => {
  assert.strictEqual(one('key=' + 'c' + 'k_' + fake(40, HEX, 91)).rule, 'woocommerce-consumer-key');
  assert.strictEqual(one('secret=' + 'c' + 's_' + fake(40, HEX, 92)).rule, 'woocommerce-consumer-secret');
  for (const bad of ['c' + 'k_' + fake(39, HEX, 93), 'c' + 'k_' + fake(41, HEX, 94), 'c' + 's_' + fake(40, 'GHIJKL', 95)]) {
    assert.ok(!rules(D.analyze('x=' + bad)).some((id) => id.startsWith('woocommerce')), bad.length + ' chars should not match');
  }
});

test('Mercado Pago: the documented example shape matches and is treated as production', () => {
  const f = one('Authorization: Bearer ' + 'APP' + '_USR-' + '12345678-031820-X-12345678');
  assert.strictEqual(f.provider, 'mercadopago');
  assert.ok(f.notes.includes('mpTestAlike'));
  assert.match(D.PROVIDERS.mercadopago.warn.en, /12 hours/);
});

test('OpenRouter: sk-or-v1- plus exactly 64 lowercase hex', () => {
  assert.strictEqual(one('k=' + K.openrouter).rule, 'openrouter-api-key');
  assert.strictEqual(K.openrouter.length, 73);
  assert.ok(!rules(D.analyze('k=' + 's' + 'k-or-v1-' + fake(63, HEX, 96))).includes('openrouter-api-key'));
  assert.ok(!rules(D.analyze('k=' + 's' + 'k-or-v1-' + fake(64, 'ABCDEF', 97))).includes('openrouter-api-key'));
});

test('Telegram: bot id, colon, AA and 30 to 40 more characters; times and ports do not match', () => {
  assert.strictEqual(one('bot=' + K.telegram).provider, 'telegram');
  for (const text of ['starts at 12:30', 'http://localhost:8080/x', 'id 123456:AB' + fake(33, null, 98), 'version 2026:AA']) {
    assert.ok(!rules(D.analyze(text)).includes('telegram-bot-token'), text);
  }
});

test('Discord: webhook URLs on discord.com and discordapp.com; other Discord links are ignored', () => {
  assert.strictEqual(one(K.discord).provider, 'discord');
  assert.strictEqual(one('https://canary.discordapp.com/api/v10/web' + 'hooks/' + fake(18, '0123456789', 99) + '/' + fake(60, null, 100)).rule, 'discord-webhook-url');
  assert.strictEqual(D.analyze('join us https://discord.com/invite/abcdef').findings.length, 0);
});

test('Cloudflare scannable formats, Stripe webhook secret, Brevo, Mailgun and Meta', () => {
  assert.strictEqual(one('a=' + 'cf' + 'k_' + fake(40, null, 101) + fake(8, null, 102)).rule, 'cloudflare-global-api-key');
  assert.strictEqual(one('a=' + 'cf' + 'at_' + fake(40, null, 103) + fake(8, null, 104)).rule, 'cloudflare-api-token');
  assert.strictEqual(one('a=' + 'cf' + 'ast_' + fake(48, null, 105)).rule, 'cloudflare-access-service-token-secret');
  const w = one('a=' + K.whsec);
  assert.strictEqual(w.provider, 'stripe_webhook');
  assert.ok(w.notes.includes('webhookForgery'));
  assert.strictEqual(one('a=' + K.brevo).provider, 'brevo');
  assert.strictEqual(one('a=' + 'ke' + 'y-' + fake(32, HEX, 106)).provider, 'mailgun');
  assert.strictEqual(one('a=' + 'EA' + 'A' + fake(120, null, 107)).provider, 'meta');
  assert.strictEqual(D.analyze('a=' + 'EA' + 'A' + fake(20, null, 108)).findings.length, 0, 'short EAA strings are not tokens');
});

test('Twilio SIDs are identifiers (info), the auth token is found by name', () => {
  const r = D.analyze('TWILIO_API_KEY_SID=' + 'S' + 'K' + fake(32, HEX, 109) + '\nTWILIO_API_KEY_SECRET=' + fake(32, null, 110));
  const sid = r.findings.find((f) => f.rule === 'twilio-api-key-sid');
  assert.strictEqual(sid.severity, 'info');
  assert.ok(sid.notes.includes('twilioId'));
  const secret = r.findings.find((f) => f.name === 'TWILIO_API_KEY_SECRET');
  assert.strictEqual(secret.provider, 'twilio');
  assert.strictEqual(secret.severity, 'high');
});

test('provider hints by name: known names get the provider, unknown names stay a guess, public names are skipped', () => {
  assert.strictEqual(one('RESEND_API_KEY=' + fake(30, null, 111)).provider, 'resend');
  assert.strictEqual(one('VERCEL_TOKEN=' + fake(24, null, 112)).provider, 'vercel');
  assert.strictEqual(one('WHATSAPP_ACCESS_TOKEN=' + fake(40, null, 113)).provider, 'meta');
  const unknown = one('ACME_API_KEY=' + fake(30, null, 114));
  assert.strictEqual(unknown.provider, 'generic');
  assert.strictEqual(unknown.severity, 'medium');
  assert.strictEqual(D.analyze('TWILIO_ACCOUNT_ID=' + fake(30, null, 115)).findings.length, 0);
  assert.strictEqual(D.analyze('RESEND_API_KEY=re_your_key_here').findings.length, 0);
});

test('every rule points at a provider, and every provider has an https link and both languages', () => {
  for (const rule of D.RULES) assert.ok(D.PROVIDERS[rule.provider], rule.id);
  for (const [id, p] of Object.entries(D.PROVIDERS)) {
    assert.match(p.link, /^https:\/\//, id);
    assert.ok(p.how.en && p.how.es, id);
    if (p.warn) assert.ok(p.warn.en && p.warn.es, id);
  }
  for (const k of Object.keys(D.T.en.note)) assert.ok(D.T.es.note[k], 'missing Spanish note ' + k);
  for (const k of Object.keys(D.T.en.level)) assert.ok(D.T.es.level[k], 'missing Spanish level ' + k);
});

test('Supabase deprecation date follows the current docs (early 2027)', () => {
  assert.match(D.PROVIDERS.supabase.warn.en, /early 2027/);
});

test('CLI: --demo shop exits 1 and prints the plan in Spanish; --demo serviceaccount works', () => {
  const a = run(['--demo', 'shop', '--lang', 'es']);
  assert.strictEqual(a.status, 1);
  assert.match(a.stdout, /Derrame 1\.1\.0/);
  assert.match(a.stdout, /12 horas/);
  assert.match(a.stdout, /@BotFather/);
  const b = run(['--demo', 'serviceaccount', '--json']);
  assert.strictEqual(b.status, 1);
  assert.strictEqual(JSON.parse(b.stdout).findings[0].provider, 'google_sa');
  assert.match(run(['--help']).stdout, /shop\|serviceaccount/);
});
