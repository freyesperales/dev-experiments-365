'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs'), { spawnSync } = require('child_process');
const P = require('../piloto.js'), dir = path.join(__dirname, '..'), NOW = Date.parse('2026-12-29T12:00:00Z');
const CFG = '<?php\n';
const OK = { ftp: 'no', git: 'no' };
const run = (config, site, answers, now) => P.analyze({ config, site, answers: answers || OK, now: now || NOW });
const def = (n, v) => `<?php\ndefine( '${n}', ${v} );\n`;
const lane = (r, id) => r.lanes.find((l) => l.id === id), gate = (r, id) => r.gates.find((g) => g.id === id);
const health = (o) => { o = Object.assign({ wp: '7.2', php: '8.3.1', lang: 'en_US', theme: 'auto_update: Disabled\n', plugins: 'A: version: 1.0, author: X, Auto-updates enabled\n' }, o); return `\`\n### wp-core ###\n\nversion: ${o.wp}\nuser_language: ${o.lang}\nmultisite: false\n\n### wp-active-theme ###\n\nname: T (t)\nversion: 1.0\n${o.theme}\n### wp-plugins-active (1) ###\n\n${o.plugins}\n### wp-server ###\n\nphp_version: ${o.php} 64bit\n\n\``; };

test('PHP truthiness: what really switches the updater off', () => {
  for (const [v, off] of [['true', 1], ['TRUE', 1], ['1', 1], ["'false'", 1], ["'yes'", 1], ['false', 0], ['0', 0], ["''", 0], ["'0'", 0], ['null', 0], ['! false', 1], ['(true)', 1]])
    for (const n of ['AUTOMATIC_UPDATER_DISABLED', 'DISALLOW_FILE_MODS']) assert.equal(run(def(n, v)).blocked, !!off, n + ' = ' + v);
});
test('a quoted "false" is explained', () => {
  assert.equal(run(def('DISALLOW_FILE_MODS', "'false'")).notes.find((n) => n.id === 'quoted').effect, 'on');
  assert.equal(run(def('WP_AUTO_UPDATE_CORE', "'false'")).notes.find((n) => n.id === 'quoted').effect, 'ignored');
});
test('WP_AUTO_UPDATE_CORE follows should_update_to_version (strict comparison)', () => {
  const t = { true: [true, true], false: [false, false], "'minor'": [true, false], "'beta'": [true, true], "'rc'": [true, true], "'development'": [true, true], "'branch-development'": [true, true], "'true'": [true, null], "'major'": [true, null], 1: [true, null] };
  for (const v in t) { const r = run(def('WP_AUTO_UPDATE_CORE', v)); assert.deepEqual([lane(r, 'minor').setting, lane(r, 'major').setting], t[v], v); }
  assert.equal(run(def('WP_AUTO_UPDATE_CORE', 'false')).verdict, 'security');
});
test('WP_AUTO_UPDATE_CORE does not touch the plugins', () => {
  const r = run(def('WP_AUTO_UPDATE_CORE', 'false'), health({})); assert.equal(lane(r, 'plugins').state, 'runs'); assert.equal(lane(r, 'minor').state, 'off');
});
test('comments are not code', () => {
  for (const c of ["// define('DISALLOW_FILE_MODS', true);", "# define('DISALLOW_FILE_MODS', true);", "/* define('DISALLOW_FILE_MODS', true);\n */", "$x = \"define('DISALLOW_FILE_MODS', true);\";", "// it's\n"]) assert.equal(run('<?php\n' + c + '\n' + "define('WP_AUTO_UPDATE_CORE', true);").blocked, false, c);
  assert.equal(run("<?php // it's a comment\ndefine('DISALLOW_FILE_MODS', true);").blocked, true);
});
test('the first definition wins, and line numbers are right', () => {
  const r = run("<?php\n\ndefine('AUTOMATIC_UPDATER_DISABLED', false);\ndefine('AUTOMATIC_UPDATER_DISABLED', true);");
  assert.equal(r.blocked, false); assert.deepEqual(r.notes[0], { id: 'twice', name: 'AUTOMATIC_UPDATER_DISABLED', line: 4, first: 3 });
  assert.equal(gate(run('\n\n<?php\n\ndefine("DISALLOW_FILE_MODS", true);'), 'mods').line, 5);
});
test('conditions give doubt, except the usual "not defined yet" guard', () => {
  for (const c of ["if ( ! defined( 'DISALLOW_FILE_MODS' ) ) {\n define( 'DISALLOW_FILE_MODS', true );\n}", "if (!defined('DISALLOW_FILE_MODS')) define('DISALLOW_FILE_MODS', true);", "defined('DISALLOW_FILE_MODS') || define('DISALLOW_FILE_MODS', true);", "defined('DISALLOW_FILE_MODS') or define('DISALLOW_FILE_MODS', true);", "const DISALLOW_FILE_MODS = true;", "Config::define('DISALLOW_FILE_MODS', true);"]) assert.equal(gate(run('<?php ' + c), 'mods').state, 'block', c);
  for (const c of ["if ( $prod ) { define( 'DISALLOW_FILE_MODS', true ); }", "if ($prod) define('DISALLOW_FILE_MODS', true);", "if ($a) { } else { define('DISALLOW_FILE_MODS', true); }", "if ($p):\n define('DISALLOW_FILE_MODS', true);\nendif;", "define('DISALLOW_FILE_MODS', getenv('X'));", "$p && define('DISALLOW_FILE_MODS', true);"]) { const r = run('<?php ' + c); assert.equal(gate(r, 'mods').state, 'unknown', c); assert.equal(r.verdict, 'check', c); }
  assert.equal(gate(run("<?php if ($p):\n $x=1;\nendif;\ndefine('DISALLOW_FILE_MODS', true);"), 'mods').state, 'block');
});
test('filters override constants, as in WordPress', () => {
  const f = (h, c) => `add_filter( '${h}', '${c}' );\n`;
  assert.equal(run(def('AUTOMATIC_UPDATER_DISABLED', 'true') + f('automatic_updater_disabled', '__return_false')).blocked, false);
  assert.equal(run('<?php ' + f('automatic_updater_disabled', '__return_true')).blocked, true);
  assert.equal(run('<?php ' + f('file_mod_allowed', '__return_false')).blocked, true);
  assert.equal(lane(run('<?php ' + f('auto_update_plugin', '__return_true')), 'plugins').setting, true);
  assert.equal(lane(run('<?php ' + f('auto_update_plugin', '__return_false'), health({})), 'plugins').state, 'off');
  assert.equal(run('<?php ' + f('auto_update_core', '__return_false')).verdict, 'security');
  assert.equal(gate(run('<?php ' + f('automatic_updates_is_vcs_checkout', '__return_false'), '', { ftp: 'no', git: 'yes' }), 'vcs'), undefined);
  assert.equal(gate(run("<?php add_filter('automatic_updater_disabled', function () { return true; });"), 'updater').state, 'unknown');
});
test('curly quotes and lines after wp-settings.php are reported', () => {
  assert.equal(run('<?php define( \u2018DISALLOW_FILE_MODS\u2019, true );').notes[0].id, 'curly');
  assert.equal(run("<?php\nrequire_once ABSPATH . 'wp-settings.php';\n" + "define('WP_AUTO_UPDATE_CORE', true);").notes[0].id, 'late');
});
test('secrets in a pasted wp-config.php never reach the output', () => {
  const s = "<?php\ndefine('DB_PASSWORD', 'S3cr3t-pass');\ndefine('AUTH_KEY', 'k3y-abc');\n$table_prefix='wp_x9_';\ndefine('FTP_PASS','ftpS3cret');\ndefine('DISALLOW_FILE_MODS', true);";
  const r = run(s); for (const out of [JSON.stringify(r), P.report(r, 'en'), P.report(r, 'es')]) assert.doesNotMatch(out, /S3cr3t|k3y-abc|wp_x9_|ftpS3cret/);
});
test('Site Health: a missing auto-update column proves the updater is off', () => {
  const r = run('', health({ theme: '', plugins: 'A: version: 1.0, author: X\n' })); assert.equal(gate(r, 'updater').why, 'health'); assert.equal(r.verdict, 'nothing');
  assert.equal(run('', health({ wp: '5.4.2', theme: '', plugins: 'A: version: 1.0, author: X\n' })).gates.length, 0, 'before 5.5 there was no column');
  assert.equal(run('', health({ lang: 'de_DE', theme: 'auto_update: Aktiviert\n', plugins: 'A: version: 1.0, author: X, Automatische Aktualisierungen aktiviert\n' })).blocked, false);
});
test('an unread language is said, not guessed', () => {
  const r = run('', health({ lang: 'de_DE', theme: 'x: y\n', plugins: 'A: version: 1.0, author: X, Automatische Aktualisierungen aktiviert\n' }).replace(/### wp-active-theme ###[\s\S]*?(?=###)/, ''));
  assert.equal(r.notes[0].id, 'language'); assert.equal(lane(r, 'plugins').state, 'unknown');
});
test('file and Site Health disagree: doubt, not a verdict', () => {
  const r = run(def('AUTOMATIC_UPDATER_DISABLED', 'true'), health({})); assert.equal(r.blocked, false); assert.equal(r.verdict, 'check'); assert.ok(r.notes.some((n) => n.id === 'contradiction'));
});
test('plugins: on, off, pending; names with colons and commas in authors', () => {
  const r = run(CFG, health({ plugins: 'Akismet Anti-spam: Spam Protection: version: 5.7.2, author: Automattic - Anti-spam Team, Auto-updates enabled\nB: version: 1.0, author: Me, Inc. (latest version: 2.0), Auto-updates disabled\nC: version: 1.0, author: Z (latest version: 1.1), Actualizaciones automáticas activadas\n' })), p = lane(r, 'plugins');
  assert.deepEqual([p.on, p.off, p.total, p.waiting, p.manual], [2, 1, 3, ['C'], ['B']]); assert.equal(r.plugins[0].name, 'Akismet Anti-spam: Spam Protection'); assert.equal(r.verdict, 'plugins');
});
test('WordPress screen messages, English and Spanish', () => {
  for (const [m, id] of [['The folder /home/x/ was detected as being under version control (.git).', 'vcs'], ['La carpeta /home/x/ ha sido detectada bajo control de versiones (.git).', 'vcs'], ['Automatic update will not run because this site appears to be under version control.', 'vcs'], ['Your installation of WordPress prompts for FTP credentials to perform updates.', 'ftp'], ['La actualización automática no se ejecutará porque WordPress necesita credenciales FTP para actualizar los archivos.', 'ftp'], ['A plugin has prevented updates by disabling <code>wp_version_check()</code>.', 'hook'], ['Automatic update not scheduled. There may be a problem with WP-Cron.', 'cron'], ['All automatic updates are disabled.', 'updater'], ['Algunos archivos no son editables por WordPress:', 'files']]) assert.equal((gate(run('', m, {}), id) || {}).state, 'block', m);
  const ok = run('', 'The folder /x/ was detected as being under version control (.git), but the automatic_updates_is_vcs_checkout filter is allowing updates.\nTu instalación de WordPress no necesita credenciales de FTP para realizar las actualizaciones.', {}); assert.equal(ok.gates.length, 0);
  assert.equal(run('', 'Background updates are working', {}).gates.length, 0);
  assert.equal(lane(run('', 'This site is automatically kept up to date with each new version of WordPress.'), 'major').setting, true);
  assert.equal(lane(run('', 'Este sitio se mantiene al día automáticamente solo con las versiones de mantenimiento y seguridad de WordPress.'), 'major').setting, false);
  assert.equal(run('', 'This site will not receive automatic updates for new versions of WordPress.').verdict, 'security');
});
test('overdue: hours are a doubt, days are a block', () => {
  assert.equal(gate(run('', 'Automatic update overdue by 5 hours. There may be a problem with WP-Cron.'), 'cron').state, 'unknown');
  assert.equal(gate(run('', 'Automatic update check overdue by 3 days. There may be a problem with WP-Cron.'), 'cron').state, 'block');
  assert.equal(gate(run('', 'Actualización automática con un retraso de 2 semanas. Puede que haya un problema con WP-Cron.'), 'cron').state, 'block');
});
test('wp cron event list: table, CSV, JSON', () => {
  const row = (h, d, r) => `| ${h} | ${d} | ${r} | 12 hours |`;
  const t = (d, r) => '| hook | next_run_gmt | next_run_relative | recurrence |\n' + row('wp_version_check', d, r) + '\n' + row('wp_update_plugins', d, r);
  assert.equal(gate(run('', t('2026-12-29 15:00:00', '3 hours')), 'cron'), undefined);
  assert.equal(gate(run('', t('2026-12-20 15:00:00', 'now')), 'cron').state, 'block');
  assert.equal(gate(run('', t('2026-12-29 11:30:00', 'now')), 'cron').state, 'unknown');
  assert.equal(gate(run(def('DISABLE_WP_CRON', 'true'), t('2026-12-29 15:00:00', '3 hours')), 'cron'), undefined, 'a healthy list beats the constant');
  assert.equal(gate(run('', 'hook,next_run_gmt,next_run_relative,recurrence\na_b,"2026-12-29 15:00:00","3 hours",x\nc_d,"2026-12-29 15:00:00",x,x\ne_f,"2026-12-29 15:00:00",x,x'), 'cron').why, 'missing');
  assert.equal(gate(run('', '[{"hook":"wp_version_check","next_run":"2026-12-01 10:15:13"}]'), 'cron').state, 'block');
});
test('DISABLE_WP_CRON alone is a question, not a fault', () => {
  const c = def('DISABLE_WP_CRON', 'true'); assert.equal(run(c).verdict, 'check'); assert.equal(gate(run(c, '', { serverCron: 'yes', ...OK }), 'cron'), undefined); assert.equal(run(c, '', { serverCron: 'no', ...OK }).verdict, 'nothing');
});
test('the server minimum stops new versions, not security releases', () => {
  const r = run(def('WP_AUTO_UPDATE_CORE', 'true'), health({ wp: '6.9.12', php: '7.3.33' })); assert.equal(lane(r, 'major').needs, 'PHP 7.4'); assert.equal(lane(r, 'major').state, 'blocked'); assert.equal(lane(r, 'minor').state, 'runs');
  assert.equal(lane(run(def('WP_AUTO_UPDATE_CORE', 'true'), health({ wp: '6.9.12', php: '7.4.1' })), 'major').needs, undefined);
});
test('versions: behind in its own line, no longer served, newer than the snapshot, test build', () => {
  const r = run('', health({ wp: '7.1.2' })); assert.equal(lane(r, 'minor').behind, '7.1.5'); assert.equal(lane(r, 'minor').state, 'unknown'); assert.equal(r.verdict, 'check');
  assert.equal(run('', health({ wp: '4.6.1' })).verdict, 'ended'); assert.equal(lane(run('', health({ wp: '7.3' })), 'major').newest, true); assert.equal(run('', health({ wp: '7.3-alpha-61000' })).notes[0].id, 'dev');
});
test('failed updates: critical stops WordPress only', () => {
  const r = run('', health({}) + '\nauto_core_update_failed: {"attempted":"7.2","current":"7.1.5","critical":true}'); assert.equal(lane(r, 'minor').critical, true); assert.equal(lane(r, 'plugins').state, 'runs'); assert.equal(r.verdict, 'security');
  assert.equal(run('', 'auto_core_update_failed: {"attempted":"7.1.5","current":"7.1.4","retry":false}').notes[0].id, 'failed');
  assert.equal(run('', 'auto_core_update_failed: false\nauto_update_core_major: enabled').lanes[1].setting, true);
});
test('the misleading screen note appears only before 7.2', () => {
  const m = '\nThis site appears to be under version control. Automatic updates are disabled.';
  assert.ok(run('', health({ wp: '7.1.5' }) + m).notes.some((n) => n.id === 'screen')); assert.ok(!run('', health({ wp: '7.2' }) + m).notes.some((n) => n.id === 'screen'));
});
test('both languages have the same keys and no unfilled text', () => {
  const keys = (o, p) => Object.keys(o).flatMap((k) => typeof o[k] === 'object' ? keys(o[k], p + k + '.') : [p + k]); assert.deepEqual(keys(P.T.en, ''), keys(P.T.es, ''));
  for (const s of Object.values(P.samples())) for (const l of ['en', 'es']) { const o = P.report(P.analyze({ ...s, now: NOW }), l); assert.doesNotMatch(o, /undefined|null|\{\w+\}|\[object/); }
});
test('hostile and broken input finishes fast', () => {
  const t0 = Date.now();
  for (const s of ['define('.repeat(50000), "define('DISALLOW_FILE_MODS', " + '('.repeat(50000), '/*' + 'a'.repeat(1e6), "<?php '" + 'x'.repeat(1e6), '{'.repeat(1e5) + "define('A',1);", '### wp-plugins-active (1) ###\n' + 'a: version: '.repeat(2e4), '|'.repeat(5e5), '[{"hook"'.repeat(3000), 'Automatic update overdue by '.repeat(20000), '\u0000\ufeff', '### wp-core ###\nversion: <img src=x onerror=alert(1)>']) assert.ok(P.report(run(s, s), 'en').length);
  assert.ok(Date.now() - t0 < 8000, 'took ' + (Date.now() - t0) + ' ms');
});
test('command line: exit codes and stdin', () => {
  const cli = (a, input) => spawnSync(process.execPath, [path.join(dir, 'piloto.js'), ...a], { encoding: 'utf8', input });
  assert.equal(cli(['--demo', 'agency']).status, 1); assert.equal(cli(['--demo', 'healthy']).status, 0); assert.equal(cli([]).status, 2); assert.equal(cli(['nope.txt']).status, 2); assert.equal(cli(['--git', 'maybe']).status, 2);
  const r = cli(['fixtures/wp-config.php', 'fixtures/site-health.txt', '--json'].map((x) => x.startsWith('fix') ? path.join(dir, x) : x)); assert.equal(JSON.parse(r.stdout).verdict, 'nothing');
  assert.equal(cli(['-', '--git', 'no', '--ftp', 'no'], "define('WP_AUTO_UPDATE_CORE', true);").status, 0);
});
test('the page forbids network requests and uses the same engine', () => {
  const h = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'); assert.match(h, /connect-src 'none'/); assert.match(h, /src="versions.js"[\s\S]*src="piloto.js"[\s\S]*src="app.js"/); assert.doesNotMatch(fs.readFileSync(path.join(dir, 'app.js'), 'utf8'), /innerHTML|fetch\(/);
});
test('same answer as a real WordPress 7.2 (run locally with WordPress Playground)', () => {
  const real = JSON.parse(fs.readFileSync(path.join(dir, 'fixtures/real-wordpress-7.2.json'), 'utf8'));
  for (const [id, x] of Object.entries(real)) {
    const both = run('<?php\n' + x.config, x.site), w = x.wordpress; assert.equal(both.blocked, w.DISABLED, id); assert.equal(lane(both, 'minor').setting, w.MINOR, id);
    if (lane(both, 'major').setting !== null) assert.equal(lane(both, 'major').setting, w.MAJOR, id);
    const alone = run('', x.site); assert.equal(alone.blocked, w.DISABLED, id + ': Site Health alone shows whether the updater is off'); assert.notEqual(lane(alone, 'minor').state, 'runs', id);
  }
});
test('Site Health alone never promises security releases', () => {
  const r = run('', health({})); assert.equal(lane(r, 'minor').state, 'unknown'); assert.equal(r.verdict, 'check'); assert.match(P.report(r, 'en'), /WP_AUTO_UPDATE_CORE/);
  for (const m of ['Background updates are working', 'This site is automatically kept up to date with maintenance and security releases of WordPress only.']) assert.equal(lane(run('', health({}) + '\n' + m), 'minor').state, 'runs', m);
});
