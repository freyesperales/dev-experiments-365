'use strict';
// Every config here is a local fixture written for the test. No key is real and nothing is sent anywhere.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const C = require('../cuarentena.js');

const CLI = path.join(__dirname, '..', 'cuarentena.js');
const file = (name, body) => '=== ' + name + ' ===\n' + body + '\n';
const ids = (r, level) => r.findings.filter((f) => !level || f.level === level).map((f) => f.id);
const get = (r, id, tool) => r.findings.find((f) => f.id === id && (!tool || f.tool === tool));
const layer = (r, tool) => r.layers.find((l) => l.tool === tool);

test('empty input and text that is no config give a clear message in both languages', () => {
  assert.strictEqual(C.analyze('').error, 'empty');
  assert.strictEqual(C.analyze('hello world, nothing here').error, 'nofile');
  assert.match(C.verdictText(C.analyze(''), 'es'), /Pega al menos un archivo/);
  assert.match(C.verdictText(C.analyze('just words'), 'en'), /=== \.npmrc ===/);
});

test('npm counts in days: min-release-age=7 is 7 days', () => {
  const r = C.analyze(file('.npmrc', 'min-release-age=7'));
  assert.strictEqual(layer(r, 'npm').days, 7);
  assert.ok(ids(r, 'ok').includes('wait_set'));
});

test('an .npmrc without min-release-age has no wait, and the fix line is in days', () => {
  const r = C.analyze(file('.npmrc', 'registry=https://registry.npmjs.org/'));
  assert.strictEqual(layer(r, 'npm').state, 'none');
  assert.strictEqual(r.verdict, 'fix');
  assert.match(C.finding(get(r, 'wait_none'), 'en', 7).fix, /min-release-age=7/);
});

test('pnpm counts in minutes: 10080 is 7 days, and a bare 7 is flagged as 7 minutes', () => {
  const good = C.analyze(file('pnpm-workspace.yaml', 'minimumReleaseAge: 10080'));
  assert.strictEqual(layer(good, 'pnpm').days, 7);
  const bad = C.analyze(file('pnpm-workspace.yaml', 'minimumReleaseAge: 7'));
  const f = get(bad, 'unit_trap');
  assert.ok(f);
  assert.match(C.finding(f, 'en').title, /7 minutes/);
  assert.match(C.finding(f, 'es').title, /7 minutos/);
  assert.match(C.finding(f, 'en').fix, /minimumReleaseAge: 10080/);
});

test('pnpm without the setting uses its 1-day default; pnpm 10 in packageManager has none', () => {
  const now = C.analyze(file('pnpm-workspace.yaml', 'packages:\n  - "apps/*"'));
  assert.strictEqual(layer(now, 'pnpm').state, 'default');
  assert.strictEqual(layer(now, 'pnpm').days, 1);
  const old = C.analyze(file('pnpm-workspace.yaml', 'packages:\n  - "apps/*"') + file('package.json', '{"packageManager":"pnpm@10.12.1"}'));
  assert.strictEqual(layer(old, 'pnpm').state, 'none');
  assert.ok(ids(old, 'fix').includes('wait_none'));
});

test('pnpm: zero switches the wait off; non-strict mode and trustLockfile are flagged', () => {
  const r = C.analyze(file('pnpm-workspace.yaml', 'minimumReleaseAge: 0\nminimumReleaseAgeStrict: false\ntrustLockfile: true\nblockExoticSubdeps: false\nstrictDepBuilds: false'));
  assert.ok(ids(r, 'fix').includes('wait_zero'));
  for (const id of ['not_strict', 'trust_lockfile', 'git_open', 'strict_builds_off']) assert.ok(ids(r, 'check').includes(id), id);
});

test('Bun counts in seconds and also reads units; the key must sit under [install]', () => {
  assert.strictEqual(layer(C.analyze(file('bunfig.toml', '[install]\nminimumReleaseAge = 259200')), 'bun').days, 3);
  assert.strictEqual(layer(C.analyze(file('bunfig.toml', '[install]\nminimumReleaseAge = "2 weeks"')), 'bun').days, 14);
  assert.ok(get(C.analyze(file('bunfig.toml', '[install]\nminimumReleaseAge = 7')), 'unit_trap'));
  const outside = C.analyze(file('bunfig.toml', 'minimumReleaseAge = 604800\n[install]\nexact = true'));
  assert.ok(get(outside, 'wrong_key'));
  assert.strictEqual(layer(outside, 'bun').state, 'none');
});

test('Yarn: a duration with unit is read, a bare number is minutes, and absence means the 1d default', () => {
  assert.strictEqual(layer(C.analyze(file('.yarnrc.yml', 'npmMinimalAgeGate: "1w"')), 'yarn').days, 7);
  assert.ok(get(C.analyze(file('.yarnrc.yml', 'npmMinimalAgeGate: 3')), 'unit_trap'));
  const def = C.analyze(file('.yarnrc.yml', 'nodeLinker: node-modules'));
  assert.strictEqual(layer(def, 'yarn').state, 'default');
  const older = C.analyze(file('.yarnrc.yml', 'nodeLinker: node-modules') + file('package.json', '{"packageManager":"yarn@4.9.1"}'));
  assert.ok(ids(older, 'check').includes('wait_default_unsure'));
});

test('a pnpm key inside .npmrc protects nothing and is said so', () => {
  const r = C.analyze(file('.npmrc', 'minimum-release-age=10080'));
  const f = get(r, 'wrong_key');
  assert.ok(f);
  assert.strictEqual(layer(r, 'npm').state, 'none');
  assert.match(C.finding(f, 'en').body, /pnpm/);
  const y = C.analyze(file('pnpm-workspace.yaml', 'min-release-age: 7'));
  assert.ok(get(y, 'wrong_key'));
});

test('npm older than 11.10.0 does not know min-release-age; npm older than 12 runs every install script', () => {
  const r = C.analyze(file('.npmrc', 'min-release-age=7') + file('package.json', '{"packageManager":"npm@10.9.2"}'));
  assert.ok(ids(r, 'fix').includes('npm_too_old'));
  assert.ok(ids(r, 'check').includes('scripts_default_old_npm'));
  const r12 = C.analyze(file('.npmrc', 'min-release-age=7') + file('package.json', '{"packageManager":"npm@12.2.3"}'));
  assert.ok(!ids(r12).includes('npm_too_old'));
  assert.ok(!ids(r12).includes('scripts_default_old_npm'));
  assert.strictEqual(r12.verdict, 'ok');
});

test('a token written in .npmrc is shown shortened, never whole; ${VAR} is fine', () => {
  const token = 'npm_FixtureOnlyNotARealToken000000000000';
  const r = C.analyze(file('.npmrc', 'min-release-age=7\n//registry.npmjs.org/:_authToken=' + token));
  const f = get(r, 'token_literal');
  assert.ok(f);
  assert.ok(!JSON.stringify(r).includes(token));
  assert.ok(!C.report(r, 'en').includes(token));
  const env = C.analyze(file('.npmrc', 'min-release-age=7\n//registry.npmjs.org/:_authToken=${NPM_TOKEN}'));
  assert.ok(!get(env, 'token_literal'));
  assert.ok(get(env, 'token_env'));
  const bare = C.analyze(file('.npmrc', 'min-release-age=7\n_authToken=${NPM_TOKEN}'));
  assert.ok(get(bare, 'token_unscoped'));
});

test('npm: all-scripts switch, open git sources and TLS off are found; ignore-scripts cancels approvals', () => {
  const r = C.analyze(file('.npmrc', 'min-release-age=7\ndangerously-allow-all-scripts=true\nallow-git=all\nstrict-ssl=false\nregistry=http://npm.example.internal/'));
  for (const id of ['scripts_all', 'tls_off', 'http_registry']) assert.ok(ids(r, 'fix').includes(id), id);
  assert.ok(ids(r, 'check').includes('git_open'));
  const c = C.analyze(file('.npmrc', 'min-release-age=7\nignore-scripts=true') + file('package.json', '{"allowScripts":{"sharp@0.34.1":true,"esbuild":true}}'));
  assert.ok(get(c, 'ignore_scripts_conflict'));
  assert.deepStrictEqual(get(c, 'scripts_unpinned').data.items, ['esbuild']);
});

test('package.json: "*" and "latest" are flagged, git dependencies are listed', () => {
  const r = C.analyze(file('package.json', JSON.stringify({ dependencies: { a: '*', b: 'latest', c: '^1.2.3', d: 'github:acme/d#main', e: 'https://example.com/e.tgz' } })));
  assert.deepStrictEqual(get(r, 'loose_ranges').data.items, ['a: "*"', 'b: "latest"']);
  assert.strictEqual(get(r, 'exotic_deps').data.items.length, 2);
  assert.strictEqual(layer(r, 'npm').assumed, true);
});

test('Composer: period in words or seconds, "policy": false, allow-plugins true, tokens in config', () => {
  const ok = C.analyze(file('composer.json', '{"require":{"php":">=8.2"},"config":{"policy":{"cooldown":{"period":"7 days"}}}}'));
  assert.strictEqual(layer(ok, 'composer').days, 7);
  const secs = C.analyze(file('composer.json', '{"require":{},"config":{"policy":{"cooldown":{"period":604800}}}}'));
  assert.strictEqual(layer(secs, 'composer').days, 7);
  assert.ok(get(C.analyze(file('composer.json', '{"require":{},"config":{"policy":{"cooldown":{"period":7}}}}')), 'unit_trap'));
  const off = C.analyze(file('composer.json', '{"require":{},"config":{"policy":false,"allow-plugins":true,"secure-http":false,"github-oauth":{"github.com":"ghp_fixtureonly"}}}'));
  for (const id of ['policy_off', 'scripts_all', 'http_registry', 'token_literal']) assert.ok(ids(off, 'fix').includes(id), id);
  assert.ok(!JSON.stringify(off).includes('ghp_fixtureonly'));
  const none = C.analyze(file('composer.json', '{"require":{"php":">=8.2"}}'));
  assert.match(C.finding(get(none, 'wait_none'), 'es').fix, /"period": "7 days"/);
});

test('pip accepts only P<n>D or a date; extra-index-url and trusted-host are flagged', () => {
  assert.strictEqual(layer(C.analyze(file('pip.conf', '[install]\nuploaded-prior-to = P7D')), 'pip').days, 7);
  assert.ok(get(C.analyze(file('pip.conf', '[install]\nuploaded-prior-to = 7 days')), 'wait_unreadable'));
  assert.ok(get(C.analyze(file('pip.conf', '[install]\nuploaded-prior-to = 2026-11-01T00:00:00Z')), 'wait_date'));
  const r = C.analyze(file('pip.conf', '[global]\nextra-index-url = https://pkgs.example.internal/simple\ntrusted-host = pkgs.example.internal'));
  assert.ok(ids(r, 'check').includes('extra_index'));
  assert.ok(ids(r, 'fix').includes('tls_off'));
});

test('uv: friendly and ISO durations, a fixed date, pyproject [tool.uv], unsafe index strategy', () => {
  assert.strictEqual(layer(C.analyze(file('uv.toml', 'exclude-newer = "1 week"')), 'uv').days, 7);
  assert.strictEqual(layer(C.analyze(file('uv.toml', 'exclude-newer = "PT24H"')), 'uv').days, 1);
  assert.ok(get(C.analyze(file('uv.toml', 'exclude-newer = "2026-10-01T00:00:00Z"')), 'wait_date'));
  const p = C.analyze(file('pyproject.toml', '[project]\nname = "x"\n\n[tool.uv]\nexclude-newer = "7 days"\nindex-strategy = "unsafe-best-match"\nallow-insecure-host = ["pkgs.example.internal"]'));
  assert.strictEqual(layer(p, 'uv').days, 7);
  assert.ok(ids(p, 'check').includes('extra_index'));
  assert.ok(ids(p, 'fix').includes('tls_off'));
  assert.ok(get(C.analyze(file('pyproject.toml', '[project]\nname = "x"')), 'pyproject_no_uv'));
});

test('Dependabot: 3-day default per entry, explicit days, and the gap with a package manager that does not wait', () => {
  const yml = 'version: 2\nupdates:\n  - package-ecosystem: "npm"\n    directory: "/"\n    schedule:\n      interval: "weekly"\n    cooldown:\n      default-days: 5\n      exclude:\n        - "*"\n  - package-ecosystem: "composer"\n    directory: "/"\n    schedule:\n      interval: "daily"\n';
  const r = C.analyze(file('.github/dependabot.yml', yml) + file('.npmrc', 'registry=https://registry.npmjs.org/'));
  const ls = r.layers.filter((l) => l.tool === 'dependabot');
  assert.strictEqual(ls.length, 2);
  assert.strictEqual(ls[0].days, 5);
  assert.strictEqual(ls[1].state, 'default');
  assert.strictEqual(ls[1].days, 3);
  assert.ok(get(r, 'exclude_broad', 'dependabot'));
  const gap = get(r, 'bot_gap');
  assert.strictEqual(gap.data.manager, 'npm');
  assert.match(C.finding(gap, 'en').title, /Dependabot waits 5 days, but npm waits for nothing/);
});

test('a bot that waits less than the package manager is flagged; Renovate without the setting is a check', () => {
  const r = C.analyze(file('renovate.json', '{"extends":["config:recommended"],"minimumReleaseAge":"3 days"}') + file('pnpm-workspace.yaml', 'minimumReleaseAge: 10080'));
  const f = get(r, 'bot_shorter');
  assert.ok(f);
  assert.match(C.finding(f, 'en').fix, /"minimumReleaseAge": "7 days"/);
  const none = C.analyze(file('renovate.json', '// our bot\n{"extends":["config:recommended"],}'));
  assert.ok(ids(none, 'check').includes('wait_none_bot'));
  const preset = C.analyze(file('renovate.json', '{"extends":["security:minimumReleaseAgeNpm"]}'));
  assert.ok(get(preset, 'renovate_preset'));
});

test('files are told apart without a name line', () => {
  assert.strictEqual(C.typeByContent('minimumReleaseAge: 1440\npackages:\n  - a'), 'pnpm');
  assert.strictEqual(C.typeByContent('npmMinimalAgeGate: 1d'), 'yarn');
  assert.strictEqual(C.typeByContent('[install]\nminimumReleaseAge = 1'), 'bun');
  assert.strictEqual(C.typeByContent('[global]\nindex-url = https://pypi.org/simple'), 'pip');
  assert.strictEqual(C.typeByContent('exclude-newer = "7 days"'), 'uv');
  assert.strictEqual(C.typeByContent('version: 2\nupdates:\n  - package-ecosystem: npm'), 'dependabot');
  assert.strictEqual(C.typeByContent('{"require":{"php":"^8"}}'), 'composer');
  assert.strictEqual(C.typeByContent('{"extends":["config:recommended"]}'), 'renovate');
  assert.strictEqual(C.typeByContent('{"name":"x","dependencies":{}}'), 'packagejson');
  assert.strictEqual(C.typeByContent('min-release-age=7'), 'npmrc');
});

test('the same wait is written in each tool\'s own unit', () => {
  const l = Object.fromEntries(C.lines(3).map((x) => [x.tool, x.text]));
  assert.strictEqual(l.npm, 'min-release-age=3');
  assert.strictEqual(l.pnpm, 'minimumReleaseAge: 4320');
  assert.strictEqual(l.yarn, 'npmMinimalAgeGate: "3d"');
  assert.match(l.bun, /minimumReleaseAge = 259200/);
  assert.match(l.pip, /uploaded-prior-to = P3D/);
  assert.match(l.composer, /"period": "3 days"/);
  assert.match(l.dependabot, /default-days: 3/);
});

test('every finding of every demo has a title in English and Spanish', () => {
  for (const name of Object.keys(C.DEMOS)) {
    const r = C.analyze(C.DEMOS[name]);
    assert.ok(r.findings.length > 0, name);
    for (const f of r.findings) for (const lang of ['en', 'es']) {
      const t = C.finding(f, lang, 7);
      assert.ok(t.title && t.title !== f.id, name + ' ' + f.id + ' ' + lang);
      assert.ok(!/undefined|NaN/.test(t.title + t.body + t.fix), name + ' ' + f.id + ' ' + lang + ': ' + t.title + t.body + t.fix);
    }
  }
  assert.strictEqual(C.analyze(C.DEMOS.clean).verdict, 'ok');
  assert.strictEqual(C.analyze(C.DEMOS.units).verdict, 'fix');
});

test('command line: files, --dir, --json, stdin and exit codes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuarentena-'));
  fs.writeFileSync(path.join(dir, '.npmrc'), 'min-release-age=7\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"packageManager":"npm@12.2.3","dependencies":{"a":"^1.0.0"}}');
  const ok = spawnSync(process.execPath, [CLI, '--dir', dir, '--lang', 'es'], { encoding: 'utf8' });
  assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /npm espera 7 días/);
  const j = spawnSync(process.execPath, [CLI, path.join(dir, '.npmrc'), '--json'], { encoding: 'utf8' });
  assert.strictEqual(JSON.parse(j.stdout).layers[0].days, 7);
  const bad = spawnSync(process.execPath, [CLI], { input: 'minimumReleaseAge: 7\n', encoding: 'utf8' });
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout, /7 minutes/);
  const none = spawnSync(process.execPath, [CLI], { input: '', encoding: 'utf8' });
  assert.strictEqual(none.status, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});
