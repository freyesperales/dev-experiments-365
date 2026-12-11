'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const R = require('../rastro.js');
const D = require('../../experiment-120/derrame.js');

const K = D._fakeKeys();
const CLI = path.join(__dirname, '..', 'rastro.js');
const NOW = '2026-12-11';

function commit(sha, date, subject, files, refs) {
  const out = ['commit ' + sha + (refs ? ' (' + refs + ')' : ''), 'Author: T <t@example.com>', 'Date:   ' + date, '', '    ' + subject, ''];
  for (const f of files) {
    out.push('diff --git a/' + f.path + ' b/' + (f.to || f.path));
    if (f.status === 'add') out.push('new file mode 100644');
    if (f.status === 'delete') out.push('deleted file mode 100644');
    if (f.to) { out.push('similarity index 100%', 'rename from ' + f.path, 'rename to ' + f.to); continue; }
    out.push('index 1111111..2222222 100644');
    out.push('--- ' + (f.status === 'add' ? '/dev/null' : 'a/' + f.path));
    out.push('+++ ' + (f.status === 'delete' ? '/dev/null' : 'b/' + f.path));
    out.push('@@ -1,1 +1,1 @@');
    for (const l of f.lines) out.push(l);
  }
  out.push('');
  return out.join('\n');
}
const sha = (c) => c.repeat(40);

test('dates: default, iso, short, RFC 2822 and unix', () => {
  assert.strictEqual(R.parseDate('Thu Nov 26 18:02:11 2026 -0300'), '2026-11-26');
  assert.strictEqual(R.parseDate('2026-12-01 09:00:00 +0100'), '2026-12-01');
  assert.strictEqual(R.parseDate('2026-12-01'), '2026-12-01');
  assert.strictEqual(R.parseDate('Tue, 1 Dec 2026 09:00:00 +0100'), '2026-12-01');
  assert.strictEqual(R.parseDate('1796000000 +0000'), '2026-11-30');
  assert.strictEqual(R.parseDate('yesterday'), null);
});

test('shop demo: deleted .env, key moved out of code, backup, public Maps key', () => {
  const r = R.analyze(R.samples().shop, { visibility: 'public', now: NOW });
  assert.strictEqual(r.kind, 'log');
  assert.strictEqual(r.commits, 3);
  assert.strictEqual(r.order, 'newest-first');
  assert.strictEqual(r.verdict, 'act');
  assert.strictEqual(r.exposedSince, '2026-09-30');
  const stripe = r.secrets.find((s) => s.provider === 'stripe');
  assert.strictEqual(stripe.state, 'history');
  assert.strictEqual(stripe.removed.sha, '9f2c4e1a');
  assert.strictEqual(stripe.removed.date, '2026-11-26');
  assert.strictEqual(stripe.first.sha, '1e3f5a7b');
  assert.strictEqual(stripe.severity, 'high');
  const mc = r.secrets.find((s) => s.provider === 'mailchimp');
  assert.strictEqual(mc.state, 'history');
  assert.strictEqual(mc.removed.fileDeleted, true);
  const maps = r.secrets.find((s) => s.rule === 'google-api-key');
  assert.strictEqual(maps.state, 'present');
  assert.deepStrictEqual(maps.stillIn, ['public/config.js']);
  const env = r.files.find((f) => f.path === '.env');
  assert.strictEqual(env.state, 'history');
  assert.strictEqual(env.keysFound, 3);
  const dump = r.files.find((f) => f.id === 'dump');
  assert.strictEqual(dump.kind, 'data');
  assert.strictEqual(dump.binary, true);
  assert.strictEqual(dump.severity, 'high');
  assert.strictEqual(r.placeholdersSkipped, 2);
  assert.strictEqual(r.plan.rewrite, 'required');
  assert.deepStrictEqual(r.plan.purgePaths.sort(), ['.env', 'backups/shop-2026-09-30.sql']);
  // Stripe sits in ordinary code: replace its value; the Maps key is meant to be public: restrict, do not purge.
  assert.deepStrictEqual(r.plan.replace.map((s) => s.provider), ['stripe']);
});

test('the plan comes in GitHub\'s order: rotate, logs, rewrite, other copies, prevent', () => {
  const text = R.render(R.analyze(R.samples().shop, { visibility: 'public', now: NOW }), 'en');
  const order = ['1. Rotate first', '2. Check each provider', '3. Take them out', '4. Rewrite the history', '5. Clean the other copies', '6. Stop the next one'].map((s) => text.indexOf(s));
  order.forEach((i) => assert.ok(i > 0));
  assert.deepStrictEqual(order, order.slice().sort((a, b) => a - b));
  assert.match(text, /git-filter-repo --sensitive-data-removal --invert-paths --path "backups\/shop-2026-09-30\.sql" --path "\.env"/);
  assert.match(text, /git push --force --mirror origin/);
  assert.match(text, /git branch -a --contains 1e3f5a7b/);
  assert.match(text, /GitHub Support/);
});

test('no key value is ever printed, in text or JSON', () => {
  const r = R.analyze(R.samples().shop, { visibility: 'public', now: NOW });
  const out = R.render(r, 'en') + R.render(r, 'es') + JSON.stringify(r);
  for (const v of [K.stripeLive, K.github, K.mailchimp, K.google, K.dbPass]) assert.ok(!out.includes(v), 'leaked ' + v.slice(0, 6));
});

test('private repository: a key that is only in history drops from FIX to CHECK, and GitHub Support is not suggested', () => {
  const r = R.analyze(R.samples().shop, { visibility: 'private', now: NOW });
  assert.strictEqual(r.secrets.find((s) => s.provider === 'stripe').severity, 'medium');
  assert.strictEqual(r.secrets.find((s) => s.rule === 'google-api-key').state, 'present');
  assert.ok(!R.render(r, 'en').includes('GitHub Support'));
});

test('wordpress demo in Spanish: wp-config.php deleted, DB password and salt still in history', () => {
  const r = R.analyze(R.samples().wordpress, { visibility: 'private', now: NOW });
  assert.strictEqual(r.files.length, 1);
  assert.strictEqual(r.files[0].path, 'wp-config.php');
  assert.strictEqual(r.files[0].removed.sha, '77aa11bb');
  assert.deepStrictEqual(r.secrets.map((s) => s.rule).sort(), ['wordpress-db-password', 'wordpress-salt']);
  assert.strictEqual(r.plan.rewrite, 'optional');
  const es = R.render(r, 'es');
  assert.match(es, /Rota primero/);
  assert.match(es, /Reescribir el historial es opcional/);
});

test('a log without -p is refused with the command to run', () => {
  const r = R.analyze('commit ' + sha('a') + '\nAuthor: x\nDate: 2026-01-01\n\n    hi\n');
  assert.strictEqual(r.kind, 'log-no-patch');
  assert.strictEqual(r.verdict, 'noPatch');
  assert.match(R.render(r, 'en'), /git log --all -p/);
  assert.strictEqual(R.analyze('').verdict, 'empty');
});

test('--reverse output is detected from the dates', () => {
  const log = commit(sha('1'), '2026-01-01', 'add', [{ path: '.env', status: 'add', lines: ['+GITHUB_TOKEN=' + K.github] }]) +
              commit(sha('2'), '2026-02-01', 'remove', [{ path: '.env', status: 'delete', lines: ['-GITHUB_TOKEN=' + K.github] }]);
  const r = R.analyze(log, { now: NOW });
  assert.strictEqual(r.order, 'oldest-first');
  const gh = r.secrets[0];
  assert.strictEqual(gh.state, 'history');
  assert.strictEqual(gh.first.date, '2026-01-01');
  assert.strictEqual(gh.removed.date, '2026-02-01');
});

test('a key removed and added back is still present', () => {
  const log = commit(sha('3'), '2026-03-01', 'back', [{ path: 'config.json', lines: ['+  "token": "' + K.github + '"'] }]) +
              commit(sha('2'), '2026-02-01', 'gone', [{ path: 'config.json', lines: ['-  "token": "' + K.github + '"'] }]) +
              commit(sha('1'), '2026-01-01', 'first', [{ path: 'config.json', status: 'add', lines: ['+  "token": "' + K.github + '"'] }]);
  const s = R.analyze(log, { now: NOW }).secrets[0];
  assert.strictEqual(s.state, 'present');
  assert.strictEqual(s.first.date, '2026-01-01');
});

test('a changed value is a new secret: the old one stays in history', () => {
  const log = commit(sha('2'), '2026-02-01', 'rotate', [{ path: '.env', lines: ['-GITHUB_TOKEN=' + K.github, '+GITHUB_TOKEN=' + 'gh' + 'p_' + D._fake(36, null, 99)] }]) +
              commit(sha('1'), '2026-01-01', 'first', [{ path: '.env', status: 'add', lines: ['+GITHUB_TOKEN=' + K.github] }]);
  const r = R.analyze(log, { now: NOW });
  assert.strictEqual(r.secrets.length, 2);
  assert.deepStrictEqual(r.secrets.map((s) => s.state).sort(), ['history', 'present']);
});

test('a rename carries the file and its keys to the new path', () => {
  const log = commit(sha('3'), '2026-03-01', 'delete', [{ path: 'old/.env', status: 'delete', lines: ['-GITHUB_TOKEN=' + K.github] }]) +
              commit(sha('2'), '2026-02-01', 'move', [{ path: '.env', to: 'old/.env' }]) +
              commit(sha('1'), '2026-01-01', 'first', [{ path: '.env', status: 'add', lines: ['+GITHUB_TOKEN=' + K.github] }]);
  const r = R.analyze(log, { now: NOW });
  assert.deepStrictEqual(r.files[0].paths, ['.env', 'old/.env']);
  assert.strictEqual(r.files[0].state, 'history');
  assert.strictEqual(r.secrets[0].state, 'history');
  assert.deepStrictEqual(r.plan.purgePaths, ['.env', 'old/.env']);
});

test('names in source code count only for plain literals, never for expressions', () => {
  const log = commit(sha('1'), '2026-01-01', 'code', [{ path: 'src/db.js', status: 'add', lines: [
    "+const DB_PASSWORD = process.env.DB_PASSWORD || '';",
    "+  'DB_PASSWORD=' + k.dbPass,",
    "+  password: 'Xq7pLm2vRt9w',"
  ] }]);
  const r = R.analyze(log, { now: NOW });
  assert.strictEqual(r.secrets.length, 1);
  assert.strictEqual(r.secrets[0].name, 'password');
  assert.ok(r.codeNamesSkipped >= 1);
  assert.ok(R.isConfigPath('wp-config.php') && R.isConfigPath('config/app.yml') && R.isConfigPath('.env.production'));
  assert.ok(!R.isConfigPath('src/app.js'));
});

test('keys that only live in test folders are LOW and stay out of the plan', () => {
  const log = commit(sha('1'), '2026-01-01', 'tests', [{ path: 'test/fixtures/.env', status: 'add', lines: ['+GITHUB_TOKEN=' + K.github] }]);
  const r = R.analyze(log, { visibility: 'public', now: NOW });
  assert.strictEqual(r.secrets[0].severity, 'low');
  assert.strictEqual(r.files[0].severity, 'low');
  assert.strictEqual(r.verdict, 'minor');
  assert.strictEqual(r.plan.providers.length, 0);
  assert.match(R.render(r, 'en'), /confirm it is a fake/);
});

test('.env.example is not sensitive; customer exports and private keys are', () => {
  assert.strictEqual(R.classifyPath('.env.example'), null);
  assert.strictEqual(R.classifyPath('config/.env.local').id, 'dotenv');
  assert.strictEqual(R.classifyPath('exports/clientes-2026.csv').kind, 'data');
  assert.strictEqual(R.classifyPath('deploy/id_ed25519').id, 'sshkey');
  assert.strictEqual(R.classifyPath('src/index.js'), null);
});

test('--oneline, --decorate refs, colours and a bare diff are read', () => {
  const oneline = [
    '\x1b[33m9f2c4e1\x1b[m (HEAD -> main, tag: v1) Add token',
    'diff --git a/.npmrc b/.npmrc',
    'new file mode 100644',
    '--- /dev/null',
    '+++ b/.npmrc',
    '@@ -0,0 +1 @@',
    '+//registry.npmjs.org/:_authToken=' + K.npm
  ].join('\n');
  const r = R.analyze(oneline, { now: NOW });
  assert.strictEqual(r.kind, 'log');
  assert.deepStrictEqual(r.refs, ['main', 'tag: v1']);
  assert.strictEqual(r.files[0].id, 'tokens');
  assert.strictEqual(r.secrets[0].provider, 'npm');
  const bare = R.analyze(['diff --git a/.env b/.env', '--- a/.env', '+++ b/.env', '@@ -1 +1 @@', '+GITHUB_TOKEN=' + K.github].join('\n'), { now: NOW });
  assert.strictEqual(bare.kind, 'diff');
  assert.strictEqual(bare.secrets[0].first.sha, null);
});

test('merge commits are counted and say nothing on their own', () => {
  const log = 'commit ' + sha('e') + '\nMerge: aaaaaaa bbbbbbb\nAuthor: x\nDate: 2026-02-02\n\n    Merge branch\n\n' +
    commit(sha('1'), '2026-01-01', 'clean', [{ path: 'README.md', status: 'add', lines: ['+hello world'] }]);
  const r = R.analyze(log, { now: NOW });
  assert.strictEqual(r.merges, 1);
  assert.strictEqual(r.verdict, 'clear');
});

test('a private key block is one finding, not one per line', () => {
  const log = commit(sha('1'), '2026-01-01', 'key', [{ path: 'deploy/id_rsa', status: 'add', lines: ['+-----BEGIN RSA PRIVATE KEY-----', '+' + K.saPem, '+-----END RSA PRIVATE KEY-----'] }]);
  const r = R.analyze(log, { now: NOW });
  assert.strictEqual(r.secrets.filter((s) => s.rule === 'private-key').length, 1);
  assert.strictEqual(r.files[0].id, 'sshkey');
});

test('CLI: exit codes, JSON and Spanish', () => {
  const clean = spawnSync(process.execPath, [CLI, '--demo', 'clean']);
  assert.strictEqual(clean.status, 0);
  const shop = spawnSync(process.execPath, [CLI, '--demo', 'shop', '--visibility', 'public']);
  assert.strictEqual(shop.status, 1);
  const never = spawnSync(process.execPath, [CLI, '--demo', 'shop', '--fail-on', 'never']);
  assert.strictEqual(never.status, 0);
  const nopatch = spawnSync(process.execPath, [CLI, '-'], { input: 'commit ' + sha('a') + '\nDate: 2026-01-01\n' });
  assert.strictEqual(nopatch.status, 2);
  const j = JSON.parse(spawnSync(process.execPath, [CLI, '--demo', 'wordpress', '--json']).stdout.toString());
  assert.strictEqual(j.tool, 'rastro');
  assert.match(execFileSync(process.execPath, [CLI, '--demo', 'shop', '--lang', 'es', '--fail-on', 'never'], { encoding: 'utf8' }), /Qué hacer, en este orden/);
});

test('CLI --repo reads a real local repository', () => {
  const os = require('os'); const fs = require('fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rastro-'));
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' });
  try {
    git('init', '-q');
    fs.writeFileSync(path.join(dir, '.env'), 'GITHUB_TOKEN=' + K.github + '\n');
    git('add', '.env'); git('commit', '-q', '-m', 'add env');
    git('rm', '-q', '.env'); git('commit', '-q', '-m', 'remove env');
    const out = spawnSync(process.execPath, [CLI, '--repo', dir, '--json']);
    const r = JSON.parse(out.stdout.toString());
    assert.strictEqual(r.commits, 2);
    assert.strictEqual(r.secrets[0].provider, 'github');
    assert.strictEqual(r.secrets[0].state, 'history');
    assert.strictEqual(r.files[0].state, 'history');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
