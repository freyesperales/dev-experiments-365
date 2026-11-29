'use strict';
// Vigía 1.1 tests: server software, must-use plugins, drop-ins, closed-flag fix,
// curated "exploited, not yet in KEV" list. Data recorded from the live APIs on 2026-11-29.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const V = require('../vigia.js');
const KEV = require('../kev-snapshot.js');

const fx = (f) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', f), 'utf8');
const API = JSON.parse(fx('api-2026-11-29.json'));
const NOW = '2026-11-29';

function offlineFetch(store, log) {
  return (url) => {
    if (log) log.push(url);
    const hit = store[url];
    if (!hit) return Promise.resolve({ status: 599, text: () => Promise.resolve('') });
    return Promise.resolve({ status: hit.status, text: () => Promise.resolve(JSON.stringify(hit.body)) });
  };
}
const run = (text, extra = {}) => V.check(text, Object.assign({ fetch: offlineFetch(API, extra.log), now: NOW, kev: KEV.ids, kevVersion: KEV.version }, extra));
const byName = (report, slug) => report.results.find((r) => r.slug === slug);
const srvOf = (report, kind) => report.results.find((r) => r.type === 'server' && r.kind === kind);
const codes = (r) => r.findings.map((f) => f.severity + ':' + f.code);

test('Site Health must-use plugins are read (1.0 skipped the whole section)', () => {
  const p = V.parseInput(fx('site-health-1.1.txt'));
  const mu = p.items.find((i) => i.name === 'Hosting Helper');
  assert.ok(mu, 'wp-mu-plugins section parsed');
  assert.equal(mu.status, 'must-use');
  assert.equal(mu.version, null);
  assert.deepEqual(p.dropins, ['advanced-cache.php', 'object-cache.php']);
});

test('server software is read from wp-server, wp-database and wp-media', () => {
  const p = V.parseInput(fx('site-health-1.1.txt'));
  assert.deepEqual(p.server.map((s) => [s.kind, s.version]), [
    ['imagemagick', '6.9.11-60'], ['apache', '2.4.58'], ['php', '8.2.20'], ['curl', '8.5.0'], ['mariadb', '10.6.18']
  ]);
  assert.ok(p.items.every((i) => i.type === 'plugin' || i.type === 'theme'));
});

test('database, web server and plain-line variants', () => {
  const one = (t) => V.parseInput(t).server[0];
  assert.deepEqual([one('mysql 8.0.36').kind, one('mysql 8.0.36').version], ['mysql', '8.0.36']);
  assert.deepEqual([one('mariadb 10.11.6').kind, one('mariadb 10.11.6').version], ['mariadb', '10.11.6']);
  assert.deepEqual([one('PHP: 8.3.1').kind, one('PHP: 8.3.1').version], ['php', '8.3.1']);
  assert.deepEqual([one('Server: nginx/1.24.0').kind, one('Server: nginx/1.24.0').version], ['nginx', '1.24.0']);
  const db = (v) => V.parseInput('### wp-core ###\n\nversion: 7.1.5\n\n### wp-database ###\n\nserver_version: ' + v + '\n').server[0];
  assert.deepEqual([db('5.5.5-10.11.6-MariaDB').kind, db('5.5.5-10.11.6-MariaDB').version], ['mariadb', '10.11.6'], 'old MariaDB replication prefix');
  assert.deepEqual([db('10.6.18-MariaDB-log').kind, db('8.4.3').kind], ['mariadb', 'mysql']);
  const web = (v) => V.parseInput('### wp-core ###\n\nversion: 7.1.5\n\n### wp-server ###\n\nhttpd_software: ' + v + '\n').server[0];
  assert.equal(web('Apache').version, null, 'hidden Apache version');
  assert.equal(web('LiteSpeed').notCovered, true);
  assert.equal(V.parseInput('php 8.2.20\nakismet 5.7.2').items.length, 1, 'a "php" line is not a plugin called php');
});

test('hidden or uncovered web servers are noted, not guessed', async () => {
  const r = await run('### wp-core ###\n\nversion: 7.1.5\n\n### wp-server ###\n\nhttpd_software: LiteSpeed\n');
  assert.deepEqual(codes(srvOf(r, 'litespeed')), ['info:server-not-covered']);
  const r2 = await run('### wp-core ###\n\nversion: 7.1.5\n\n### wp-server ###\n\nhttpd_software: Apache\n');
  assert.deepEqual(codes(srvOf(r2, 'apache')), ['info:server-hidden']);
});

test('only the server release branch leaves the computer, never the exact version', async () => {
  const log = [];
  await run(fx('site-health-1.1.txt'), { log });
  const srv = log.filter((u) => /wpvulnerability\.net\/(php|apache|nginx|mariadb|mysql|curl|imagemagick)\//.test(u));
  assert.deepEqual(srv.map((u) => u.replace('https://www.wpvulnerability.net', '')).sort(), ['/apache/2.4/', '/curl/8.5/', '/imagemagick/6.9/', '/mariadb/10.6/', '/php/8.2/']);
  for (const u of log) {
    assert.ok(!/8\.2\.20|2\.4\.58|10\.6\.18|6\.9\.11|8\.5\.0|3\.23\.1|10\.3\.5/.test(u), 'exact version leaked in ' + u);
    assert.ok(!/Hosting%20Helper|hosting-helper/.test(u), 'unversioned must-use plugin looked up: ' + u);
  }
});

test('full check with data recorded on 2026-11-29', async () => {
  const r = await run(fx('site-health-1.1.txt'));
  assert.equal(r.kevVersion, '2026.11.27');
  const core = r.results.find((x) => x.type === 'core');
  assert.deepEqual(codes(core), ['high:core-insecure'], '7.1.4 became insecure when 7.1.5 shipped');
  assert.equal(core.latest, '7.1.5');

  const php = srvOf(r, 'php');
  assert.deepEqual(codes(php), ['high:server-kev', 'medium:server-eol-soon', 'medium:server-vuln']);
  assert.deepEqual(php.findings[0].cves.slice().sort(), ['CVE-2026-109618', 'CVE-2026-109619']);
  assert.equal(php.findings[0].fixedIn, '8.2.35');
  assert.match(php.findings[1].message, /2026-12-31 \(in 33 days\)/);

  assert.ok(codes(srvOf(r, 'mariadb')).includes('medium:server-eol'), 'MariaDB 10.6 support ended 2026-07-06');
  assert.ok(codes(srvOf(r, 'apache')).includes('high:server-kev'));
  for (const k of ['curl', 'imagemagick']) {
    assert.ok(!codes(srvOf(r, k)).some((c) => /eol/.test(c)), k + ': no end-of-life claim');
    assert.ok(srvOf(r, k).findings.every((f) => f.severity === 'low'), k + ' stays low');
    assert.equal(srvOf(r, k).supportEnds, null, k + ': no support date shown');
  }
  for (const s of r.results.filter((x) => x.type === 'server')) assert.ok(s.findings.every((f) => f.severity !== 'critical'), s.kind + ' capped below critical');

  const rocket = byName(r, 'wp-rocket');
  assert.equal(rocket.findings[0].code, 'exploited');
  assert.equal(rocket.findings[0].severity, 'critical');
  assert.match(rocket.findings[0].fix, /3\.24\.2/);
  assert.equal(rocket.findings.filter((f) => f.severity === 'critical').length, 1, 'plain vuln finding capped to high');

  const mu = r.results.find((x) => x.name === 'Hosting Helper');
  assert.deepEqual(codes(mu), ['info:must-use']);
  const drop = r.results.find((x) => x.type === 'dropins');
  assert.deepEqual(drop.findings[0].files, ['advanced-cache.php', 'object-cache.php']);
  assert.match(V.formatText(r), /Drop-ins: advanced-cache\.php, object-cache\.php/);
  assert.equal(r.grade, 'F');
});

test('PHP past its end of life is HIGH', async () => {
  const r = await run('php 8.2.36', { now: '2027-01-15' });
  const php = srvOf(r, 'php');
  assert.equal(php.findings[0].code, 'server-eol');
  assert.equal(php.findings[0].severity, 'high');
  assert.match(php.findings[0].message, /stopped receiving security fixes on 2026-12-31/);
});

test('wordpress.org wins over a WPVulnerability "closed" flag', () => {
  const ctx = { lang: 'en', now: Date.parse(NOW), kev: {} };
  const item = () => ({ type: 'plugin', slug: 'some-plugin', name: 'some-plugin', version: '2.0', slugSource: 'exact' });
  const wpvClosed = { status: 200, body: { error: 0, data: { closed: 1, closed_date: '2026-11-01', closed_reason: 'Security Issue', vulnerability: [] } } };
  const open = { status: 200, body: { name: 'Some Plugin', version: '2.0', last_updated: '2026-10-01 10:00am GMT' } };
  assert.ok(!codes(V.assessItem(item(), open, wpvClosed, ctx)).some((c) => /closed/.test(c)), 'listed on wordpress.org: not closed');
  const missing = { status: 404, body: { error: 'Plugin not found.' } };
  assert.ok(codes(V.assessItem(item(), missing, wpvClosed, ctx)).includes('high:closed'), 'not on wordpress.org: WPVulnerability flag still used');
});

test('the curated exploited list respects fixed versions and KEV', () => {
  const ctx = { lang: 'es', now: Date.parse(NOW), kev: {} };
  const empty = { status: 200, body: { error: 0, data: { vulnerability: [] } } };
  const it = (v) => ({ type: 'plugin', slug: 'wp-rocket', name: 'WP Rocket', version: v, slugSource: 'exact' });
  const hit = V.assessItem(it('3.24.1'), null, empty, ctx);
  assert.equal(hit.findings[0].code, 'exploited');
  assert.match(hit.findings[0].message, /EXPLOTADA ACTIVAMENTE desde el 2026-11-25/);
  assert.ok(!codes(V.assessItem(it('3.24.2'), null, empty, ctx)).includes('critical:exploited'));
  for (const x of V.EXPLOITED) {
    assert.match(x.source, /^https:\/\//);
    assert.match(x.cve, /^CVE-\d{4}-\d+$/);
    assert.ok(!KEV.ids.includes(x.cve), x.cve + ' is in KEV now: remove it from EXPLOITED');
  }
});

test('wp plugin list must-use and dropin rows', () => {
  const t = V.parseInput('+---+\n| name | status | update | version |\n| akismet | active | none | 5.7.2 |\n| my-loader | must-use | none | 1.0 |\n| object-cache.php | dropin | none | |\n');
  assert.deepEqual(t.items.map((i) => [i.slug, i.status]), [['akismet', 'active'], ['my-loader', 'must-use']]);
  assert.deepEqual(t.dropins, ['object-cache.php']);
});

test('Spanish output has no missing strings', async () => {
  const r = await run(fx('site-health-1.1.txt'), { lang: 'es' });
  const txt = V.formatText(r);
  assert.doesNotMatch(txt, /undefined|\[object|function \(/);
  assert.match(txt, /Servidor: PHP 8\.2\.20/);
  assert.match(txt, /deja de recibir correcciones de seguridad el 2026-12-31/);
  assert.match(txt, /lo corrige la PHP 8\.2\.35 o posterior/);
});
