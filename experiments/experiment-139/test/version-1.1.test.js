'use strict';
// Timbre 1.1: the version check against every n8n advisory, and the nodes n8n 3 removed. Local fixtures only.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const T = require('../timbre.js');
const A = require('../advisories.js');
const build = require('../build-advisories.js');

const CLI = path.join(__dirname, '..', 'timbre.js');
const B = 'n8n-nodes-base.', L = '@n8n/n8n-nodes-langchain.';
const DAY = '2026-12-28';
const node = (name, type, parameters = {}, extra = {}) => Object.assign({ name, type, typeVersion: 1, parameters }, extra);
const wf = (...nodes) => JSON.stringify({ nodes, connections: {} });
const inst = (version, text = '') => T.analyze(text, { version, today: DAY }).instance;
const get = (r, id) => r.findings.find((f) => f.id === id);
const ids = (r) => r.findings.map((f) => f.id);

test('regression: 1.0 called 2.49.9 clean; it is below the fixes of 10 and 23 December 2026', () => {
  const r = inst('2.49.9');
  const f = get(r, 'version_vuln');
  assert.strictEqual(f.level, 'fix');
  assert.strictEqual(f.data.target, '2.50.19');
  const hits = T._advisoriesFor('2.49.9').hits.map((a) => a.ghsa);
  for (const g of ['GHSA-35pc-7m6h-6c56', 'GHSA-p92p-r46p-g8gw', 'GHSA-grmv-q83v-hvpr', 'GHSA-2mww-g3mx-q2gq', 'GHSA-74cg-w924-5fhq', 'GHSA-crff-57pm-j5ph', 'GHSA-wmc2-39vm-5q69', 'GHSA-q8r4-cmhj-735j']) assert.ok(hits.includes(g), g);
});

test('the versions n8n names as patched on 23 December come out clean, the ones just before do not', () => {
  for (const v of ['2.50.19', '3.7.5', '3.8.1', '2.50.20', '3.7.6', '3.8.2']) assert.strictEqual(T._advisoriesFor(v).hits.length, 0, v);
  for (const v of ['2.50.18', '3.7.4', '3.8.0', '1.123.111']) assert.ok(T._advisoriesFor(v).hits.length >= 6, v);
});

test('the suggested version stays in the same line', () => {
  assert.strictEqual(inst('2.30.0').target, '2.50.19');
  assert.strictEqual(inst('3.5.2').target, '3.7.5');
  assert.strictEqual(inst('3.8.0').target, '3.8.1');
  assert.strictEqual(inst('1.90.0').target, '1.123.112');
  assert.ok(ids(inst('3.7.4')).includes('version_vuln3'));
  assert.doesNotMatch(T.finding(get(inst('3.7.4'), 'version_vuln3'), 'en').fix, /install n8n 3/);
});

test('1.x: flaws without a stated 1.x range are "unclear", not counted as holes; the end of support is said', () => {
  const r = T._advisoriesFor('1.123.112');
  assert.deepStrictEqual(r.hits.map((a) => a.id).sort(), ['CVE-2025-68668', 'CVE-2025-68697', 'CVE-2025-68949', 'CVE-2026-21894']);
  assert.ok(r.unclear.length > 50);
  assert.ok(r.unclear.every((a) => !a.ranges.some((x) => x[1].startsWith('1.'))));
  const i = inst('1.123.112');
  assert.ok(ids(i).includes('version_end') && ids(i).includes('version_v1'));
  assert.match(T.finding(get(i, 'version_v1'), 'es').title, /31 de enero de 2027/);
  assert.ok(!ids(inst('2.50.19')).includes('version_v1'));
});

test('known cases kept from 1.0', () => {
  const has = (v, id) => T._advisoriesFor(v).hits.some((a) => a.id === id);
  assert.ok(has('1.120.0', 'CVE-2026-21858') && !has('1.121.0', 'CVE-2026-21858'));
  assert.ok(has('2.17.2', 'CVE-2026-42231') && !has('2.17.4', 'CVE-2026-42231') && has('2.18.0', 'CVE-2026-42231'));
  assert.ok(has('2.5.0', 'CVE-2026-1470') && !has('2.5.1', 'CVE-2026-1470'));
  assert.match(T.finding(get(inst('1.120.0'), 'version_kev'), 'es').items[0], /CVE-2025-68613.*CISA desde 2026-03-11/);
});

test('flaws are split by who can use them and by the nodes of the workflow', () => {
  const edit = inst('2.50.18', wf(node('Resize', B + 'editImage')));
  assert.deepStrictEqual(get(edit, 'version_nodes').list.map((a) => a.ghsa), ['GHSA-grmv-q83v-hvpr']);
  assert.ok(!get(inst('2.50.18', wf(node('Resize', B + 'editImage', {}, { disabled: true }))), 'version_nodes'));
  // a node used as an AI tool counts as that node
  assert.ok(get(inst('2.50.18', wf(node('Q', B + 'mySqlTool'))), 'version_nodes').list.some((a) => a.ghsa === 'GHSA-w8hp-vwfm-fppx'));
  // a flaw of the Slack trigger that needs no account only matters if the trigger is there
  const slack = (t) => get(inst('2.42.0', wf(node('X', B + t))), 'version_anon').list.some((a) => a.ghsa === 'GHSA-3c3p-5959-3ghr');
  assert.strictEqual(slack('slackTrigger'), true);
  assert.strictEqual(slack('webhook'), false);
  // the groups add up to the total
  const r = inst('2.30.0', T.DEMOS.agent), n = (id) => (get(r, id) ? get(r, id).data.count : 0);
  assert.strictEqual(n('version_anon') + n('version_nodes') + n('version_rest'), get(r, 'version_vuln').data.count);
});

test('what people type: image names, v prefix, tags and half versions', () => {
  assert.strictEqual(inst('v2.50.19').version, '2.50.19');
  assert.strictEqual(inst('docker.n8n.io/n8nio/n8n:2.49.9').version, '2.49.9');
  assert.strictEqual(inst('n8n@1.123.90').version, '1.123.90');
  for (const t of ['latest', 'n8nio/n8n:stable', '2', '2.50', 'n8nio/n8n:2']) assert.deepStrictEqual(ids(inst(t)), ['version_tag'], t);
});

test('an old list says it is old', () => {
  const at = (today) => T.analyze('', { version: '2.50.19', today }).instance;
  const day = (n) => new Date(Date.parse(A.date) + n * 864e5).toISOString();
  assert.ok(!ids(at(day(14))).includes('version_stale'));
  assert.strictEqual(get(at(day(40)), 'version_stale').data.days, 40);
  assert.strictEqual(T.analyze('', { version: '2.50.19', today: day(40) }).verdict, 'check');
});

test('nodes that n8n 3 removed are named with their replacement', () => {
  const text = wf(node('Tick', B + 'cron'), node('Calc', B + 'function'), node('Lc', L + 'code'), node('Js', B + 'code', {}, { typeVersion: 2 }), node('Old agent', L + 'agent', {}, { typeVersion: 1.7 }),
    node('Agent', L + 'agent', {}, { typeVersion: 3.1 }), node('Img', B + 'editImage', {}, { typeVersion: 2 }), node('GPT', L + 'openAi', {}, { typeVersion: 2.3 }), node('Old GPT', B + 'openAi'),
    node('Sub', B + 'executeWorkflow', { source: 'url' }), node('Set', B + 'set', { v: '={{ $getPairedItem(1) }}' }), node('Off', B + 'interval', {}, { disabled: true }));
  const f = T.analyze(text, { version: '2.50.19', today: DAY }).workflows[0].findings.find((x) => x.id === 'v3_soon');
  assert.deepStrictEqual(f.items.map((i) => i.split(' — ')[0]), ['Tick', 'Calc', 'Lc', 'Old agent', 'Old GPT', 'Sub', 'Set']);
  const es = T.finding(f, 'es').items;
  assert.match(es[0], /⇒ Schedule Trigger$/);
  assert.match(es[2], /⇒ sin reemplazo directo$/);
  assert.ok(T.analyze(text, { version: '3.7.5', today: DAY }).workflows[0].findings.some((x) => x.id === 'v3_gone'));
  assert.ok(!T.analyze(T.DEMOS.agent).workflows[0].findings.some((x) => /^v3_/.test(x.id)));
});

test('ranges: n8n\'s "< a, < b, < c" side by side closes each line on its own', () => {
  const v = (r, p) => ({ package: { name: 'n8n' }, vulnerable_version_range: r, patched_versions: p });
  assert.deepStrictEqual(build.rangesFromVendor([v('< 1.123.112', '>= 1.123.112'), v('< 2.50.19', '>= 2.50.19'), v('< 3.8.1', '>= 3.8.1'), v('< 3.7.5', '>= 3.7.5')]),
    [[null, '1.123.112'], ['2.0.0', '2.50.19'], ['3.0.0', '3.7.5'], ['3.8.0', '3.8.1']]);
  assert.deepStrictEqual(build.rangesFromVendor([v('< 2.50.19', '>= 2.50.19')]), [[null, '2.50.19']]);
  const g = (r, f) => ({ package: { name: 'n8n' }, vulnerable_version_range: r, first_patched_version: f });
  assert.deepStrictEqual(build.rangesFromReviewed([g('>= 2.21.0, < 2.22.1', '2.22.1'), g('= 2.14.0', '2.14.1'), g('< 1.123.43', '1.123.43')]), [[null, '1.123.43'], ['2.14.0', '2.14.1'], ['2.21.0', '2.22.1']]);
});

test('the generated list is well formed', () => {
  assert.ok(A.list.length >= 266);
  assert.strictEqual(new Set(A.list.map((a) => a.ghsa)).size, A.list.length);
  for (const a of A.list) {
    assert.match(a.ghsa, /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
    assert.ok(['critical', 'high', 'medium', 'low'].includes(a.sev), a.ghsa);
    assert.ok(a.ranges.length && a.ranges.every((r) => /^\d+\.\d+\.\d+$/.test(r[1]) && (r[0] === null || /^\d+\.\d+\.\d+$/.test(r[0]))), a.ghsa);
    assert.ok(!/^Duplicate Advisory/.test(a.title));
  }
});

test('command line: a version on its own', () => {
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });
  const bad = run('--n8n-version', '2.49.9', '--lang', 'es');
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout, /Actualiza a 2\.50\.19 o posterior/);
  assert.strictEqual(run('--n8n-version', '2.50.19').status, 0);
  assert.strictEqual(run().status, 2);
});
