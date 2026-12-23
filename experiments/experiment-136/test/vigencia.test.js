'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
const V = require('../vigencia.js'), NOW = { now: '2026-12-23' };
const fx = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const rec = (over) => Object.assign({ domain: 'a.com', registrar: null, registrarUrl: null, holder: null, created: null, changed: null, transferred: null, expires: '2027-09-14T10:00:00Z', registrarExpires: null, status: ['clientTransferProhibited'], unknownStatus: [], nameservers: [], signed: null }, over);
const codes = r => r.findings.map(f => f.level + ':' + f.code);
const run = (o, n) => V.analyze(rec(o), n || NOW);

test('cleanDomain accepts addresses, emails and accents, refuses the rest', () => {
  for (const [a, b] of [['https://www.Example.com/path?x=1', 'example.com'], [' ventas@example.cl ', 'example.cl'], ['example.com.', 'example.com'], ['panadería.es', 'xn--panadera-i2a.es'], ['example.com:443', 'example.com']]) assert.equal(V.cleanDomain(a), b);
  for (const x of ['', 'localhost', '192.168.1.1', 'two words.com', '<b>', '-a.com', null]) assert.equal(V.cleanDomain(x), null, String(x));
});
test('servers: exact ending, none for .es and .cl', () => {
  assert.equal(V.serverFor('a.com'), 'https://rdap.verisign.com/com/v1/');
  assert.equal(V.serverFor('a.es'), null); assert.equal(V.serverFor('a.cl'), null); assert.equal(V.serverFor('a.om'), null);
  assert.ok(V.searchPage('a.cl').startsWith('https://www.nic.cl/'));
});
test('dates: ISO, month names, Chilean time keeps its day, ambiguous order refused', () => {
  assert.equal(V.readDate('2027-08-13T04:00:00Z'), '2027-08-13T04:00:00Z');
  assert.equal(V.readDate('2030-02-08 21:00:00 CLST'), '2030-02-08T21:00:00-03:00');
  assert.equal(V.readDate('14-Dec-2027'), '2027-12-14'); assert.equal(V.readDate('25/03/2027'), '2027-03-25');
  assert.equal(V.readDate('03/04/2027'), null); assert.equal(V.readDate('03/04/2027', true), '2027-04-03');
  assert.equal(V.readDate('2027-02-30'), null); assert.equal(V.readDate('soon'), null);
});
test('status codes read the same from RDAP and WHOIS', () => {
  assert.equal(V.readStatus('client transfer prohibited'), 'clientTransferProhibited');
  assert.equal(V.readStatus('clientTransferProhibited https://icann.org/epp#clientTransferProhibited'), 'clientTransferProhibited');
  assert.equal(V.readStatus('redemption period'), 'redemptionPeriod'); assert.equal(V.readStatus('locked'), null);
});
test('RDAP JSON', () => {
  const r = V.read(fx('registry.json')).record;
  assert.equal(r.domain, 'store.example'); assert.equal(r.registrar, 'Example Registrar, Inc.'); assert.equal(r.registrarUrl, 'https://rdap.registrar.example/domain/STORE.EXAMPLE');
  assert.deepEqual(r.nameservers, ['ns1.host.example', 'ns2.host.example']); assert.deepEqual(r.status, ['clientTransferProhibited', 'autoRenewPeriod']); assert.equal(r.signed, false);
});
test('NIC Chile: port 43 text, web page lines, and the page copied as one line', () => {
  const who = 'Registrant name: Example SpA\nRegistrant organisation: \nRegistrar name: NIC Chile\nCreation date: 1997-08-29 00:00:00 CLST\nExpiration date: 2030-02-08 21:00:00 CLST\nName server: a.host.example (192.0.2.1)\nName server: a.host.example (2001:db8::1)\n%%\n%% See https://www.nic.cl/registry/Whois.do?d=ejemplo.cl\n%%';
  const a = V.read(who).record; assert.equal(a.domain, 'ejemplo.cl'); assert.equal(a.holder, 'Example SpA'); assert.equal(a.registrar, 'NIC Chile'); assert.deepEqual(a.nameservers, ['a.host.example']);
  const one = 'ejemplo.cl Titular: UNIVERSIDAD INVENTADA Agente Registrador: NIC Chile Fecha de creación: Anterior a 1997-09-09 Fecha de última modificación: 2025-07-09 11:48:35 CLT Fecha de expiración: 2030-02-08 21:00:00 CLST Renovar ahora Servidor de Nombre: a.nic.example Servidor de Nombre: b.nic.example Sitio web: x';
  const b = V.read(one).record; assert.equal(b.domain, 'ejemplo.cl'); assert.equal(b.holder, 'UNIVERSIDAD INVENTADA'); assert.equal(b.expires, '2030-02-08T21:00:00-03:00'); assert.equal(b.registrar, 'NIC Chile'); assert.deepEqual(b.nameservers, ['a.nic.example', 'b.nic.example']);
  const c = V.read(V.DEMOS.cl).record; assert.equal(c.domain, 'ejemplo.cl');
});
test('labels on their own line, tabs, and .es dates day first', () => {
  const r = V.read('Dominio\nejemplo.es\nTitular\nEmpresa Inventada SL\nFecha de caducidad\n03/04/2027\nAgente Registrador\tAgente Inventado').record;
  assert.equal(r.domain, 'ejemplo.es'); assert.equal(r.expires, '2027-04-03'); assert.equal(r.holder, 'Empresa Inventada SL'); assert.equal(r.registrar, 'Agente Inventado');
  const bad = V.analyze(V.read('Domain Name: a.com\nExpiration Date: 03/04/2027\nDomain Status: clientTransferProhibited').record, NOW);
  assert.ok(codes(bad).includes('check:baddate')); assert.match(V.words(bad.findings[0], 'en').why, /03\/04\/2027/);
});
test('unreadable, empty, broken and not-found inputs are told apart', () => {
  for (const [a, b] of [['', 'empty'], ['hello there', 'unreadable'], ['{"a":', 'json'], ['{"objectClassName":"entity"}', 'notdomain'], ['{"errorCode":404}', 'notfound'], ['No match for "A.COM".', 'notfound']]) assert.equal(V.read(a).error, b, a);
});
test('expiry thresholds: 31, 30, 7, 0 days and past', () => {
  const at = d => codes(run({ expires: d + 'T23:00:00Z' })).filter(c => /soon|expired/.test(c))[0];
  assert.equal(at('2027-01-23'), undefined); assert.equal(at('2027-01-22'), 'check:soon'); assert.equal(at('2026-12-30'), 'fix:soon'); assert.equal(at('2026-12-31'), 'check:soon'); assert.equal(at('2026-12-23'), 'fix:soon'); assert.equal(at('2026-12-22'), 'fix:expired');
  assert.equal(V.words(run({ expires: '2026-12-23T08:00:00Z' }).findings[0], 'en').title, 'It expired today');
  assert.equal(V.words(run({ expires: '2026-12-22T08:00:00Z' }).findings[0], 'es').title, 'Venció hace 1 día');
});
test('deleted names: restorable, being restored, about to be released', () => {
  const a = run({ status: ['pendingDelete', 'redemptionPeriod'], expires: '2026-11-02', changed: '2026-12-12T08:00:00Z' });
  assert.deepEqual(codes(a), ['fix:redemption', 'info:changed']); assert.equal(a.findings[0].until, '2027-01-11'); assert.deepEqual(a.timeline, []);
  assert.equal(run({ status: ['pendingDelete', 'pendingRestore'] }).findings[0].code, 'restoring');
  assert.equal(run({ status: ['pendingDelete'] }).findings[0].code, 'deleting');
});
test('holds name who set them; hold is not repeated on a deleted name', () => {
  assert.equal(run({ status: ['clientHold', 'clientTransferProhibited'] }).findings[0].who, 'registrar');
  assert.match(V.words(run({ status: ['serverHold'] }).findings[0], 'es').why, /registro \(serverHold\)/);
  assert.ok(!codes(run({ status: ['redemptionPeriod', 'serverHold'] })).includes('fix:hold'));
});
test('transfer lock: missing in .com, not judged in country endings, unknown without codes', () => {
  assert.ok(codes(run({ status: ['ok'] })).includes('check:unlocked')); assert.ok(codes(run({})).includes('ok:locked'));
  assert.ok(codes(run({ status: ['serverTransferProhibited'] })).includes('ok:locked'));
  assert.ok(codes(run({ status: [] })).includes('info:lockunknown'));
  for (const d of ['a.cl', 'a.es', 'a.co.uk', 'a.cat']) assert.ok(codes(run({ domain: d, status: ['ok'] })).includes('info:lockcc'), d);
  assert.ok(codes(run({ status: ['pendingTransfer'] })).includes('fix:transferring'));
});
test('the registry renewed by itself: a healthy date is not trusted', () => {
  const r = V.analyze(V.read(fx('registry.json')).record, NOW); assert.equal(r.verdict, 'check'); assert.ok(codes(r).includes('check:autorenew'));
  const both = V.analyze(V.merge(V.read(fx('registry.json')).record, V.read(fx('registrar.txt')).record), NOW);
  assert.equal(both.verdict, 'fix'); assert.equal(both.findings[0].code, 'expired'); assert.equal(both.date, '2026-12-15T09:00:00Z'); assert.equal(both.record.holder, 'Example Shop Ltd'); assert.ok(!codes(both).includes('check:autorenew'));
});
test('two dates: hours apart is the same date, a year apart is not; other domain refused', () => {
  assert.ok(!codes(run({ registrarExpires: '2027-09-14T04:00:00Z' })).includes('check:twodates'));
  const r = run({ expires: '2028-09-14T04:00:00Z', registrarExpires: '2027-09-14T04:00:00Z' }); assert.ok(codes(r).includes('check:twodates')); assert.equal(r.date.slice(0, 4), '2027');
  assert.throws(() => V.merge(rec({}), rec({ domain: 'b.com' })), e => e.code === 'other');
});
test('timelines: .com, .es, .cl and other countries', () => {
  const t = (d, e) => run({ domain: d, expires: e }).timeline.map(x => x.key + ' ' + x.date);
  assert.deepEqual(t('a.com', '2027-03-01T00:00:00Z'), ['g-30 2027-01-30', 'g-7 2027-02-22', 'g0 2027-03-01', 'g5 2027-03-06', 'g30 2027-03-31', 'g35 2027-04-05']);
  assert.deepEqual(t('a.es', '2027-03-01'), ['e0 2027-03-01', 'e5 2027-03-06', 'e10 2027-03-11']);
  assert.deepEqual(t('a.cl', '2030-02-08T21:00:00-03:00'), ['c0 2030-02-08', 'c30 2030-03-10']);
  assert.deepEqual(t('a.co.uk', '2027-03-01'), ['o0 2027-03-01']);
});
test('recent transfer and recent change', () => {
  assert.ok(codes(run({ transferred: '2026-12-01T00:00:00Z' })).includes('check:moved')); assert.ok(!codes(run({ transferred: '2026-10-01T00:00:00Z' })).includes('check:moved'));
  assert.ok(codes(run({ changed: '2026-12-20T00:00:00Z' })).includes('info:changed')); assert.ok(!codes(run({ changed: '2026-12-01T00:00:00Z' })).includes('info:changed'));
});
test('a date typed by hand is enough for .es', async () => {
  const r = V.analyze(V.typed('a.es', '2027-05-04'), NOW); assert.equal(r.verdict, 'ok'); assert.deepEqual(r.timeline.map(x => x.date), ['2027-05-04', '2027-05-09', '2027-05-14']);
  assert.equal(V.typed('a.es', 'soon'), null); let o = ''; assert.equal(await V.cli(['a.es', '--expires', '2027-05-04', '--today', '2026-12-23'], { out: s => { o += s; }, err: () => {} }), 0); assert.match(o, /9 May|2027-05-09/);
});
test('no date is a question, never "fine"', () => { const r = run({ expires: null }); assert.equal(r.verdict, 'check'); assert.ok(codes(r).includes('check:nodate')); assert.equal(V.ics(r, 'en'), ''); });
test('lookup: subdomain climbs one level, errors told apart, only the name is sent', async () => {
  const seen = [], ok = JSON.parse(fx('registry.json')); ok.ldhName = 'STORE.COM';
  const f = async (u, o) => { seen.push(u); assert.equal(o.credentials, 'omit'); return u.endsWith('/store.com') ? { status: 200, ok: true, json: async () => ok } : { status: 404, ok: false }; };
  assert.equal((await V.lookup('blog.store.com', f)).record.domain, 'store.com'); assert.deepEqual(seen, ['https://rdap.verisign.com/com/v1/domain/blog.store.com', 'https://rdap.verisign.com/com/v1/domain/store.com']);
  assert.equal((await V.lookup('gone.com', f)).error, 'notfound'); assert.equal((await V.lookup('a.cl', f)).error, 'nordap');
  assert.equal((await V.lookup('a.com', async () => ({ status: 429 }))).error, 'limit'); assert.equal((await V.lookup('a.com', async () => ({ status: 403, ok: false }))).error, 'network'); assert.equal((await V.lookup('a.com', async () => { throw new TypeError('x'); })).error, 'network');
});
test('calendar: future reminders only, lines within 75 bytes, none once expired', () => {
  const r = V.analyze(V.read(V.DEMOS.soon).record, NOW), c = V.ics(r, 'es');
  assert.equal((c.match(/BEGIN:VEVENT/g) || []).length, 2); assert.ok(c.includes('DTSTART;VALUE=DATE:20270104')); c.split('\r\n').forEach(l => assert.ok(Buffer.byteLength(l) <= 75, l));
  assert.equal(V.ics(run({ expires: '2026-12-01' }), 'en'), '');
});
test('every finding and error has words in both languages, no holes', () => {
  const src = fs.readFileSync(path.join(__dirname, '../vigencia.js'), 'utf8'), all = new Set([...src.matchAll(/add\((?:rec\.badDate \? )?'([a-z]+)'/g)].map(m => m[1])); all.add('nodate');
  assert.ok(all.size >= 20);
  for (const code of all) for (const lang of ['en', 'es']) for (const fam of ['gtld', 'es', 'cl', 'other']) {
    const w = V.words({ code, level: 'check', date: '2027-01-02', registry: '2028-01-02', registrar: '2027-01-02', left: 3, ago: 2, fam, who: 'registry', status: 'serverHold', tld: 'cl', raw: 'x', list: ['y'] }, lang);
    assert.ok(w.title && w.title !== code && w.why, code); assert.ok(!/undefined|NaN|null/.test(w.title + w.why + w.fix), code);
  }
  assert.deepEqual(Object.keys(V.T.en.err), Object.keys(V.T.es.err)); assert.deepEqual(Object.keys(V.TIME.en), Object.keys(V.TIME.es));
});
test('message asks for the lock only when it is missing', () => {
  assert.match(V.message(V.analyze(V.read(V.DEMOS.soon).record, NOW), 'es'), /bloqueo de traslado/); assert.doesNotMatch(V.message(V.analyze(V.read(V.DEMOS.locked).record, NOW), 'es'), /bloqueo de traslado/);
});
test('CLI: demos, exit codes, files, both records, json, bad input', async () => {
  const go = async a => { let o = '', e = ''; const c = await V.cli(a, { out: s => { o += s; }, err: s => { e += s; } }); return { c, o, e }; };
  assert.equal((await go(['--demo', 'locked'])).c, 0); assert.equal((await go(['--demo', 'soon'])).c, 1); assert.equal((await go([])).c, 2); assert.equal((await go(['--help'])).c, 0); assert.equal((await go(['--nope'])).c, 2); assert.equal((await go(['--demo', 'x'])).c, 2);
  const f = n => path.join(__dirname, '../fixtures', n), j = await go(['--file', f('registry.json'), '--registrar', f('registrar.txt'), '--json', '--today', '2026-12-23']);
  assert.equal(j.c, 1); assert.equal(JSON.parse(j.o).verdict, 'fix');
  const cal = path.join(os.tmpdir(), 'vigencia-test-' + process.pid + '.ics'); await go(['--demo', 'locked', '--ics', cal]); assert.match(fs.readFileSync(cal, 'utf8'), /^BEGIN:VCALENDAR/); fs.unlinkSync(cal);
  assert.equal((await go(['--file', 'missing.txt'])).c, 2); assert.equal((await go(['not a domain'])).c, 2); assert.equal((await go(['a.cl'])).c, 2); assert.equal((await go(['--demo', 'soon', '--today', '2026-13-40'])).c, 2);
});
