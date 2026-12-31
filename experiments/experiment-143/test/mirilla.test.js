'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');
const M = require('../mirilla.js'), CLI = path.join(__dirname, '../mirilla.js'), FX = path.join(__dirname, '../fixtures');
const A = 'a'.repeat(32), B = 'b'.repeat(32), STORE = 'https://clients2.google.com/service/update2/crx';
const settings = map => JSON.stringify({ extensions: { settings: map } });
const entry = (name, o = {}) => ({ location: 1, disable_reasons: [], withholding_permissions: false, manifest: { manifest_version: 3, name, version: '1.0', update_url: STORE }, active_permissions: { api: o.api || [], explicit_host: o.hosts || [], scriptable_host: o.scripts || [] }, ...o.v });
const one = (e, sites) => M.analyze(M.readText(settings({ [A]: e })).list, sites).extensions[0];
const codes = e => e.findings.map(f => f.code);
const man = (m, sites) => M.analyze(M.readText(JSON.stringify({ manifest_version: 3, name: 'X', version: '1', ...m })).list, sites).extensions[0];
const files = o => Object.keys(o).map(p => ({ path: p, size: o[p].length, read: async () => o[p] }));

test('match patterns follow the Chrome documentation', () => {
  for (const [p, h, want] of [['<all_urls>', 'claude.ai', true], ['*://*/*', 'claude.ai', true], ['https://*/*', 'claude.ai', true], ['http://*/*', 'claude.ai', false], ['*://*.google.com/*', 'mail.google.com', true], ['*://*.google.com/*', 'google.com', true], ['*://*.google.com/*', 'notgoogle.com', false], ['https://claude.ai/*', 'claude.ai', true], ['https://claude.ai/*', 'x.claude.ai', false], ['https://claude.ai:443/*', 'claude.ai', true], ['file:///*', 'claude.ai', false], ['nonsense', 'claude.ai', false]]) assert.equal(M.covers(p, h), want, p + ' ' + h);
});
test('real Edge 159: always, on click, one site and switched off', () => {
  const r = M.analyze(M.readText(fs.readFileSync(path.join(FX, 'real-edge-159-access.json'), 'utf8')).list), by = n => r.extensions.find(e => e.name === 'x_' + n);
  assert.equal(r.extensions.length, 4); assert.equal(r.active, 3); assert.equal(r.readChats, 2);
  assert.deepEqual([by('always').reach.ai, by('always').all], ['yes', true]);
  assert.deepEqual([by('onclick').reach.ai, by('onclick').all], ['click', false]);
  assert.deepEqual([by('onesite').reach.ai, by('onesite').reach.mail, by('onesite').all], ['yes', 'click', false]);
  assert.equal(by('switchedoff').enabled, false); assert.ok(codes(by('switchedoff')).includes('off'));
});
test('real Edge 159: the parts of the browser itself are left out', () => {
  const l = M.readText(fs.readFileSync(path.join(FX, 'real-edge-159.json'), 'utf8')).list;
  assert.deepEqual(l.map(e => e.name), ['ext1']); assert.ok(l[0].apis.includes('cookies'));
});
test('reported list: 79 well-formed IDs, 76 to remove and 3 that weaken', () => {
  const k = Object.keys(M.REPORTED); assert.equal(k.length, 79); k.forEach(i => assert.match(i, /^[a-p]{32}$/));
  assert.equal(k.filter(i => M.REPORTED[i][1] === 'weakens').length, 3);
  for (const i of k) for (const l of ['en', 'es']) assert.ok(M.T[l].f['rep_' + M.REPORTED[i][1]], i);
});
test('a reported extension is REMOVE even when switched off, with no contradictory advice', () => {
  const id = 'fnmihdojmnkclgjpcoonokmkhjpjechg';
  for (const v of [{}, { disable_reasons: [1] }]) { const r = M.analyze(M.readText(settings({ [id]: entry('AI', { hosts: ['<all_urls>'], api: ['cookies'], v }) })).list); assert.equal(r.verdict, 'remove'); assert.deepEqual(codes(r.extensions[0]), ['rep_chats']); }
});
test('the three that weaken sites are CHECK, not REMOVE', () => {
  const r = M.analyze(M.readText('icapcpllhdnnpcmfdcgpnbgchfenmjmg').list); assert.equal(r.verdict, 'check'); assert.equal(M.policy(r), null);
});
test('AI extension on every page is LIMIT; the same access without AI in the name is CHECK', () => {
  assert.equal(one(entry('Super AI Writer', { hosts: ['<all_urls>'] })).level, 'limit');
  assert.equal(one(entry('Ad blocker', { hosts: ['*://*/*'] })).level, 'check');
  for (const n of ['Mail helper', 'Paint', 'Gmail notifier', 'Diario', 'Maintenance']) assert.equal(one(entry(n, { hosts: ['<all_urls>'] })).level, 'check', n);
});
test('http and https written apart count as every page', () => assert.equal(one(entry('X', { hosts: ['http://*/*', 'https://*/*'] })).all, true));
test('content scripts alone are enough to read a page', () => {
  assert.equal(man({ content_scripts: [{ matches: ['https://chatgpt.com/*'], js: ['a.js'] }] }).reach.ai, 'yes');
  assert.equal(one(entry('X', { scripts: ['https://mail.google.com/*'] })).reach.mail, 'yes');
});
test('excluded sites are respected, a partial exclusion is not taken as one', () => {
  const s = not => man({ content_scripts: [{ matches: ['<all_urls>'], exclude_matches: [not] }] }, 'mybank.example').reach.own;
  assert.equal(s('*://*.mybank.example/*'), 'no'); assert.equal(s('*://*.mybank.example/help'), 'yes');
});
test('old manifests keep sites inside permissions', () => { const e = man({ manifest_version: 2, permissions: ['tabs', 'https://*/*'] }); assert.equal(e.all, true); assert.deepEqual(e.apis, ['tabs']); });
test('activeTab is a click, never permanent access', () => { const e = man({ permissions: ['activeTab'] }); assert.equal(e.reach.ai, 'click'); assert.equal(e.level, 'ok'); });
test('cookies matter only with access to some site', () => {
  assert.ok(codes(one(entry('X', { api: ['cookies'], hosts: ['https://a.example/*'] }))).includes('cookies'));
  assert.ok(!codes(one(entry('X', { api: ['cookies'] }))).includes('cookies'));
  assert.ok(!codes(one(entry('X', { api: ['cookies'], hosts: ['<all_urls>'], v: { withholding_permissions: true } }))).includes('cookies'));
});
test('switched-off reasons: old number, new list, and a pending update', () => {
  assert.deepEqual(codes(one(entry('X', { hosts: ['<all_urls>'], v: { disable_reasons: 1 } }))), ['off']);
  assert.deepEqual(codes(one(entry('X', { v: { disable_reasons: 2 } }))), ['pending']);
  assert.deepEqual(codes(one(entry('X', { v: { disable_reasons: [2, 1] } }))), ['pending']);
  assert.equal(one(entry('X', { v: { disable_reasons: 0 } })).enabled, true); assert.equal(one(entry('X', { v: { state: 0 } })).enabled, false);
  assert.equal(one(entry('X', { v: { disable_reasons: 1 << 27 } })).enabled, false);
});
test('where it came from', () => {
  for (const [l, c] of [[4, 'unpacked'], [8, 'unpacked'], [3, 'program'], [7, 'policy'], [9, 'policy']]) assert.ok(codes(one(entry('X', { v: { location: l } }))).includes(c), c);
  const up = u => codes(one(entry('X', { v: { manifest: { manifest_version: 3, name: 'X', update_url: u } } })));
  assert.ok(!up(STORE).includes('nostore')); assert.ok(!up('https://edge.microsoft.com/extensionwebstorebase/v1/crx').includes('nostore')); assert.ok(up('https://evil.example/clients2.google.com/service/update2/crx').includes('nostore'));
});
test('own sites: addresses are cleaned and www counts', () => {
  assert.deepEqual(M.cleanSites('https://www.MyBank.example/login, *.shop.example;x <b>.y mybank.example'), ['mybank.example', 'shop.example']);
  assert.equal(one(entry('X', { hosts: ['https://www.mybank.example/*'] }), 'mybank.example').reach.own, 'yes'); assert.equal(one(entry('X')).reach.own, null);
});
test('rules that strip headers: any site, some sites, forged origin, harmless', () => {
  const r = (action, condition) => M.stripping([{ id: 1, action: { type: 'modifyHeaders', ...action }, condition }]), csp = { responseHeaders: [{ header: 'Content-Security-Policy', operation: 'remove' }] };
  assert.equal(r(csp, { resourceTypes: ['main_frame'] }).any, true); assert.equal(r(csp, { urlFilter: '*' }).any, true); assert.equal(r(csp, { requestDomains: ['chatgpt.com'] }).any, false); assert.equal(r(csp, { urlFilter: '||chatgpt.com' }).any, false);
  assert.equal(r({ requestHeaders: [{ header: 'Sec-Fetch-Site', operation: 'set', value: 'same-origin' }] }, {}).forged, true);
  assert.equal(r({ responseHeaders: [{ header: 'x-test', operation: 'remove' }] }, {}), null); assert.equal(M.stripping({ a: 1 }), null);
});
test('folder: newest version, translated name, rules, and unreadable ones declared', async () => {
  const p = `Extensions/${A}/`, m = v => JSON.stringify({ manifest_version: 3, name: '__MSG_AppName__', default_locale: 'en', version: v, declarative_net_request: { rule_resources: [{ path: 'r/one.json' }, { path: 'gone.json' }] } });
  const l = await M.readFiles(files({ [p + '1.9.0_0/manifest.json']: m('1.9.0'), [p + '1.10.0_0/manifest.json']: m('1.10.0'), [p + '1.10.0_0/_locales/en/messages.json']: '{"appname":{"message":"Side Panel AI"}}', [p + '1.10.0_0/r/one.json']: '[{"action":{"type":"modifyHeaders","responseHeaders":[{"header":"x-frame-options","operation":"remove"}]},"condition":{}}]' }));
  assert.equal(l.length, 1); assert.deepEqual([l[0].name, l[0].version, l[0].unread, l[0].id], ['Side Panel AI', '1.10.0', 1, A]);
  const c = codes(M.analyze(l).extensions[0]); assert.ok(c.includes('strips') && c.includes('unread'));
});
test('folder and settings are joined by ID; the settings decide the state', async () => {
  const f = await M.readFiles(files({ [`Extensions/${A}/1_0/manifest.json`]: '{"manifest_version":3,"name":"X","version":"1","host_permissions":["<all_urls>"]}', [`Extensions/${B}/1_0/manifest.json`]: '{"manifest_version":3,"name":"Y","version":"1"}' }));
  const l = M.merge(M.readText(settings({ [A]: entry('X', { hosts: ['<all_urls>'], v: { withholding_permissions: true } }) })).list, f);
  assert.equal(l.length, 2); assert.equal(M.analyze(l).extensions.find(e => e.id === A).reach.ai, 'click');
});
test('the folder of a single extension also works', async () => {
  const l = await M.readFiles(files({ 'my-ext/manifest.json': '{"manifest_version":3,"name":"Mine","version":"1"}', 'my-ext/sub/manifest.json': '{"manifest_version":3,"name":"Inner","version":"1"}' })); assert.deepEqual(l.map(e => e.name), ['Mine']);
});
test('pasted text: IDs from the extensions page, comments in a manifest, wrong files', () => {
  const r = M.analyze(M.readText(`Something\nID: ${A}\nService worker\nID: himipdblnokdafogmdlmajgokiopcbjk`).list); assert.equal(r.verdict, 'remove'); assert.equal(r.known, false);
  assert.equal(M.analyze(M.readText(A).list).verdict, 'partial'); assert.equal(M.readText('// note\n{"manifest_version":3,"name":"X"}').kind, 'manifest');
  assert.equal(M.readText('{"profile":{}}').kind, 'nosettings'); assert.equal(M.readText('hello').kind, 'unknown'); assert.equal(M.readText(' ').kind, 'empty'); assert.equal(M.readText('a'.repeat(40)).kind, 'unknown');
});
test('hostile input: odd types, inherited names, invisible characters', () => {
  for (const x of ['null', '[]', '{"extensions":{"settings":[]}}', settings({ [A]: null, odd: 1 }), settings({ [A]: { manifest: { name: { a: 1 }, permissions: 'x', content_scripts: [null, { matches: 5 }] } } }), settings({ [A]: { active_permissions: { api: [null, { usbDevices: [] }, 3], explicit_host: 'x' } } }), '{"manifest_version":3,"name":"constructor","permissions":["__proto__"]}']) assert.doesNotThrow(() => { const r = M.analyze(M.readText(x).list, 'constructor.example'); M.steps(r, 'es'); M.policy(r); }, x);
  assert.equal(one(entry('Good\u202egpj\u0007\u200b')).name, 'Goodgpj'); assert.equal(one(entry('x'.repeat(500))).name.length, 90);
});
test('policy: valid JSON, own sites blocked for all, reported ones removed, debugger warning', () => {
  const id = 'inhcgfpbfdjbjogdfjbclgolkmhnooop', r = M.analyze(M.readText(settings({ [id]: entry('AI'), [A]: entry('Agent', { api: ['debugger'] }) })).list, 'mybank.example'), p = M.policy(r);
  assert.deepEqual(JSON.parse(p.json), { '*': { runtime_blocked_hosts: ['*://*.mybank.example'] }, [id]: { installation_mode: 'removed' } }); assert.equal(p.debug, true);
  assert.equal(M.policy(M.analyze(M.readText(A).list)), null);
});
test('both languages have the same texts and no hole is left in them', () => {
  const keys = (o, p = '') => Object.keys(o).flatMap(k => o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? keys(o[k], p + k + '.') : [p + k]); assert.deepEqual(keys(M.T.en), keys(M.T.es));
  for (const l of ['en', 'es']) for (const c of Object.keys(M.T[l].f)) { const x = M.text({ code: c, data: { list: ['$&'], n: 1, any: true } }, l); assert.doesNotMatch(x.title + x.why + x.fix, /\{\w+\}|undefined/, c); }
});
test('command line: demos, exit codes, JSON and errors', () => {
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });
  assert.equal(run('--demo', 'office').status, 1); const ok = run('--demo', 'limited', '--lang', 'es'); assert.equal(ok.status, 0); assert.match(ok.stdout, /No hay nada que corregir/);
  assert.equal(JSON.parse(run(path.join(FX, 'real-edge-159-access.json'), '--json').stdout).readChats, 2); assert.match(run('--demo', 'office', '--message').stdout, /Please remove today/);
  for (const a of [[], ['--nope'], ['no-such-file'], ['--demo', 'constructor'], ['--lang', 'xx', '--demo', 'office']]) assert.equal(run(...a).status, 2, a.join(' '));
});
test('--here reads every profile of each browser and skips folders of removed extensions', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mirilla-')), put = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
  try {
    const ud = M.roots({}, 'linux', home)[0][1], m = '{"manifest_version":3,"name":"Z","version":"1"}';
    put(path.join(ud, 'Default', 'Preferences'), settings({ [A]: entry('Uno') })); put(path.join(ud, 'Default', 'Extensions', A, '1_0', 'manifest.json'), m); put(path.join(ud, 'Default', 'Extensions', B, '1_0', 'manifest.json'), m);
    put(path.join(ud, 'Profile 2', 'Secure Preferences'), settings({ [A]: entry('Dos') })); put(path.join(ud, 'Guest Profile', 'Preferences'), settings({ [B]: entry('No') }));
    const l = await M.readHere({}, 'linux', home); assert.deepEqual(l.map(e => [e.name, e.profile, !!e.folder]), [['Uno', 'Chrome Default', true], ['Dos', 'Chrome Profile 2', false]]);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
test('the page forbids itself any network request and writes no HTML from input', () => {
  const h = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'), a = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  assert.match(h, /connect-src 'none'/); assert.doesNotMatch(h, /<script(?! src="(reported|mirilla|app)\.js")/); assert.doesNotMatch(a, /innerHTML|fetch\(|XMLHttp|localStorage/);
});
