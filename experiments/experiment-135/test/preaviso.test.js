'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const P = require('../preaviso.js');

const T = '2026-12-22';
const one = (a, today) => P.analyze([Object.assign({ name: 'X', type: 'store', ip: 'yes', tokens: 'yes' }, a)], { today: today || T }).apps[0];
const keys = (a) => a.findings.map((f) => f.key);
const get = (a, k) => a.findings.find((f) => f.key === k);
const CLI = path.join(__dirname, '..', 'preaviso.js');
const run = (args, input) => spawnSync(process.execPath, [CLI].concat(args), { encoding: 'utf8', input });

test('App Store app without IP restriction: uninstalled on 15 January 2027', () => {
  const f = get(one({ ip: 'no' }), 'removal');
  assert.deepStrictEqual([f.level, f.date, f.left, f.past], ['fix', '2027-01-15', 24, false]);
});
test('removal notice alone is enough; notice plus IP restriction on is a contradiction to check', () => {
  assert.deepStrictEqual(keys(one({ ip: '?', notice: 'yes' })), ['removal']);
  const c = one({ ip: 'yes', notice: 'yes' });
  assert.deepStrictEqual(keys(c), ['notice-conflict']); assert.strictEqual(c.level, 'check');
});
test('the day itself counts as passed, the day before does not', () => {
  assert.strictEqual(get(one({ ip: 'no' }, '2027-01-14'), 'removal').past, false);
  const f = get(one({ ip: 'no' }, '2027-01-15'), 'removal');
  assert.strictEqual(f.past, true); assert.match(P.words(f, 'en').title, /was due/); assert.match(P.words(f, 'en').fix, /30 days/);
});
test('non-expiring tokens: App Store apps stop on 1 April 2027', () => {
  const f = get(one({ tokens: 'no' }), 'tokens-off'); assert.deepStrictEqual([f.level, f.date], ['fix', '2027-04-01']);
});
test('the IP removal and token cut-off never apply to agency or own apps', () => {
  for (const type of ['agency', 'own']) for (const k of ['removal', 'tokens-off', 'ip-unknown', 'tokens-unknown']) assert.ok(!keys(one({ type, ip: 'no', tokens: 'no', notice: 'yes' })).includes(k), type + ' ' + k);
});
test('agency app without IP restriction is CHECK (no uninstall was announced); own apps are exempt', () => {
  const f = get(one({ type: 'agency', ip: 'no' }), 'agency-ip');
  assert.deepStrictEqual([f.level, f.date], ['check', '2027-01-01']); assert.match(P.words(f, 'en').why, /has not announced/);
  assert.strictEqual(one({ type: 'own', ip: 'no' }).level, 'ok');
});
test('custom app tokens: created from 1 December 2026 breaks the rule, before it is allowed', () => {
  assert.ok(keys(one({ type: 'own', tokens: 'no', created: '2026-12-01' })).includes('new-tokens'));
  assert.ok(keys(one({ type: 'own', tokens: 'no', created: '2026-11-30' })).includes('old-tokens'));
  assert.ok(keys(one({ type: 'own', tokens: 'no' })).includes('old-tokens'), 'no date: never accuse');
});
test('an old key is CHECK only with delicate permissions and no IP restriction', () => {
  const lvl = (o) => get(one(Object.assign({ type: 'agency', tokens: 'no' }, o)), 'old-tokens').level;
  assert.strictEqual(lvl({ ip: 'no', scopes: 'read_orders' }), 'check');
  assert.strictEqual(lvl({ ip: 'yes', scopes: 'read_orders' }), 'info');
  assert.strictEqual(lvl({ ip: 'no', scopes: 'read_locales' }), 'info');
});
test('180 idle days: own app paused, others only unused; 150 days warns with the date', () => {
  const day = (n) => new Date(Date.parse(T) - n * 864e5).toISOString().slice(0, 10);
  assert.ok(get(one({ type: 'own', activity: day(180) }), 'paused'));
  const s = get(one({ type: 'own', activity: day(179) }), 'pause-soon'); assert.strictEqual(s.left, 1);
  assert.deepStrictEqual(keys(one({ type: 'own', activity: day(149) })), []);
  assert.deepStrictEqual(keys(one({ type: 'store', activity: day(200) })), ['unused']);
});
test('script tags stop on 1 March 2027 for every kind of app; own apps get the theme advice', () => {
  for (const type of ['store', 'agency', 'own']) assert.strictEqual(get(one({ type, scripttag: 'yes' }), 'script-tag').date, '2027-03-01');
  assert.match(P.words(get(one({ type: 'own', scripttag: 'yes' }), 'script-tag'), 'en').fix, /into the theme/);
});
test('unknown answers and unknown origin are questions, never verdicts', () => {
  const a = one({ ip: '?', tokens: '?' }); assert.deepStrictEqual(keys(a), ['ip-unknown', 'tokens-unknown']); assert.strictEqual(a.level, 'check');
  assert.deepStrictEqual(keys(one({ type: '?', ip: 'no', tokens: 'no' })), ['type']);
});
test('impossible, ambiguous and future dates are reported, not guessed', () => {
  assert.ok(keys(one({ activity: '2026-02-30' })).includes('bad-date'));
  assert.ok(keys(one({ activity: '03/04/2026' })).includes('bad-date'));
  assert.ok(keys(one({ activity: '2027-05-01' })).includes('bad-date'));
});
test('permissions: toml line, commas or spaces; unknown text ignored; groups', () => {
  assert.deepStrictEqual(P.parseScopes('scopes = "read_orders,write_themes, read_orders"'), ['read_orders', 'write_themes']);
  assert.deepStrictEqual(P.parseScopes('hello world'), []);
  assert.deepStrictEqual(get(one({ scopes: 'write_themes write_gift_cards read_locales' }), 'permissions').p.groups, ['storefront', 'money']);
});
test('Yotpo is matched as a word and the text does not claim the store was affected', () => {
  const f = get(one({ name: 'Yotpo Reviews' }), 'incident'); assert.match(P.words(f, 'en').why, /does not mean your store/);
  assert.ok(!get(one({ name: 'Notyotpox' }), 'incident'));
});
test('CSV: semicolons, BOM, Spanish headers and values, quoted fields', () => {
  const r = P.readList('\uFEFFnombre;tipo;ip restringida;aviso;última actividad;permisos\r\n"Reseñas; ""Plus""";pública;no;sí;2026-12-01;"read_orders, write_themes"\r\n');
  const a = P.analyze(r.apps, { today: T }).apps[0];
  assert.deepStrictEqual([a.name, a.type, a.ip, a.notice, a.tokens, a.scopes.length], ['Reseñas; "Plus"', 'store', 'no', 'yes', '?', 2]);
  assert.strictEqual(P.readList('foo,bar\n1,2').error, 'header'); assert.strictEqual(P.readList(' \n').error, 'empty');
});
test('CSV round trip keeps the answers and defuses spreadsheet formulas', () => {
  const back = P.analyze(P.readList(P.toCsv(P.demo())).apps, { today: T });
  assert.deepStrictEqual(back, P.analyze(P.demo(), { today: T }));
  assert.match(P.toCsv([{ name: '=HYPERLINK("x")', type: 'store' }]), /"'=HYPERLINK/);
});
test('order: what stops first goes first; calendar groups apps by date', () => {
  const r = P.analyze([{ name: 'late', type: 'store', ip: 'yes', tokens: 'no' }, { name: 'ok', type: 'store', ip: 'yes', tokens: 'yes' }, { name: 'a', type: 'store', ip: 'no', tokens: 'yes' }, { name: 'b', type: 'store', ip: 'no', tokens: 'yes' }], { today: T });
  assert.deepStrictEqual(r.apps.map((a) => a.name), ['a', 'b', 'late', 'ok']);
  assert.deepStrictEqual(r.calendar.map((c) => [c.date, c.apps.length]), [['2027-01-15', 2], ['2027-04-01', 1]]);
});
test('message: only the questions that apply, none for own or compliant apps', () => {
  const m = P.message(one({ name: 'Acme', ip: 'no' }), 'en'); assert.match(m, /Acme/); assert.match(m, /IP allowlist/); assert.doesNotMatch(m, /1 April/);
  assert.strictEqual(P.message(one({ type: 'own', tokens: 'no' }), 'en'), null); assert.strictEqual(P.message(one({}), 'en'), null);
});
test('calendar file: folded to 75 octets, escaped, skips past dates', () => {
  const c = P.ics(P.analyze([{ name: 'Reseñas, puntos y más; ' + 'ñ'.repeat(60), type: 'store', ip: 'no', tokens: 'no' }], { today: '2027-02-01' }), 'es');
  assert.ok(c.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)); assert.match(c.replace(/\r\n /g, ''), /Reseñas\\, puntos y más\\;/);
  assert.strictEqual((c.match(/BEGIN:VEVENT/g) || []).length, 1); assert.match(c, /VALUE=DATE:20270401/);
  assert.strictEqual(P.ics(P.analyze([], { today: T }), 'en'), null);
});
test('both languages: same keys and no unfilled placeholder, before and after every date', () => {
  assert.deepStrictEqual(Object.keys(P.T.en.f), Object.keys(P.T.es.f)); assert.deepStrictEqual(Object.keys(P.T.en.msg), Object.keys(P.T.es.msg));
  const list = P.demo().concat([{ name: 'Yotpo', type: 'store' }, { name: 'n', type: '?', activity: 'zz' }, { name: 'c', type: 'store', ip: 'yes', notice: 'yes' }, { name: 'p', type: 'own', activity: '2026-07-10', tokens: 'no', created: '2026-12-05' }]);
  for (const today of [T, '2027-06-01']) for (const l of ['en', 'es']) assert.doesNotMatch(P.render(P.analyze(list, { today }), l, true), /\{\w+\}|undefined|NaN|null/);
});
test('CLI: exit codes, JSON, errors, calendar file is never overwritten', () => {
  assert.strictEqual(run(['--demo']).status, 1);
  assert.strictEqual(run(['-', '--today', T], 'app,type,ip_restricted,expiring_tokens\nA,store,yes,yes\n').status, 0);
  assert.strictEqual(JSON.parse(run(['--demo', '--json']).stdout).counts.fix, 3);
  for (const a of [[], ['nope.csv'], ['--lang', 'fr', '--demo'], ['--lang', 'constructor', '--demo'], ['--today', '1/2/27', '--demo'], ['--what']]) assert.strictEqual(run(a).status, 2, a.join(' '));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preaviso-')), f = path.join(dir, 'd.ics');
  assert.strictEqual(run(['--demo', '--ics', f]).status, 1); assert.ok(fs.existsSync(f)); assert.strictEqual(run(['--demo', '--ics', f]).status, 2);
});
