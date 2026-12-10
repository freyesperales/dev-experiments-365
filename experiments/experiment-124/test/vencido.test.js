'use strict';
// Every configuration here is invented. The live check is tested with a fake
// registry (fetchJson stub): these tests never touch the network.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const V = require('../vencido.js');

const CLI = path.join(__dirname, '..', 'vencido.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const keys = (r, name) => r.servers.find((s) => s.name === name).findings.map((f) => f.key + ':' + f.level);
const has = (r, name, key, level) => r.servers.find((s) => s.name === name).findings.some((f) => f.key === key && (!level || f.level === level));
const cfg = (servers) => JSON.stringify({ mcpServers: servers });
const NOW = '2026-12-10T12:00:00Z';

// A fake registry: npm and PyPI documents plus OSV answers, keyed by URL.
function fakeRegistry(map, osv) {
  const calls = [];
  const fetchJson = (url, body) => {
    calls.push({ url, body });
    if (url.indexOf('api.osv.dev') >= 0) {
      return Promise.resolve({ status: 200, json: { results: body.queries.map((q) => ({ vulns: (osv[q.package.name + '@' + q.version] || []).map((id) => ({ id })) })) } });
    }
    if (!(url in map)) return Promise.resolve({ status: 404, json: null });
    return Promise.resolve({ status: 200, json: map[url] });
  };
  return { fetchJson, calls };
}
const npmDoc = (latest, versions, extra) => Object.assign({
  'dist-tags': { latest },
  versions: Object.fromEntries(Object.entries(versions).map(([v, dep]) => [v, dep ? { deprecated: dep } : {}])),
  time: Object.assign({ created: '2025-01-01T00:00:00Z' }, Object.fromEntries(Object.keys(versions).map((v) => [v, '2026-11-01T00:00:00Z'])))
}, extra || {});
const NPM = (n) => 'https://registry.npmjs.org/' + n.replace('/', '%2f');
const PYPI = (n) => 'https://pypi.org/pypi/' + n + '/json';

test('reads Claude Desktop / Cursor mcpServers, VS Code servers, JSONC comments and trailing commas', () => {
  assert.strictEqual(V.parseConfig(cfg({ a: { command: 'npx', args: ['-y', 'x'] } })).servers.length, 1);
  const vs = V.parseConfig('{ // VS Code\n "inputs": [], "servers": { "gh": { "type": "http", "url": "https://api.githubcopilot.com/mcp/" }, }, }');
  assert.strictEqual(vs.format, 'vscode');
  assert.strictEqual(vs.servers[0].url, 'https://api.githubcopilot.com/mcp/');
  const nested = V.parseConfig(JSON.stringify({ projects: { '/home/ana/shop': { mcpServers: { db: { command: 'uvx', args: ['some-db-mcp'] } } } } }));
  assert.strictEqual(nested.servers[0].name, 'db');
  const bad = V.analyze('{ "mcpServers": { ');
  assert.strictEqual(bad.error, 'json');
});

test('reads Codex config.toml and plain launch commands, including claude mcp add', () => {
  const t = V.parseConfig('[mcp_servers.docs]\ncommand = "npx"\nargs = ["-y", "@example/docs-mcp@1.2.3"]\n[mcp_servers.docs.env]\nAPI_KEY = "x"\n\n[mcp_servers.remote]\nurl = "https://mcp.example.com/mcp"\n');
  assert.strictEqual(t.format, 'toml');
  assert.deepStrictEqual(t.servers.map((s) => s.name), ['docs', 'remote']);
  assert.deepStrictEqual(t.servers[0].args, ['-y', '@example/docs-mcp@1.2.3']);
  const c = V.parseConfig('claude mcp add --scope user notes -- npx -y @example/notes-mcp\nuvx mcp-server-fetch\n');
  assert.deepStrictEqual(c.servers.map((s) => s.name), ['notes', 'line 2']);
  assert.strictEqual(V.resolveLaunch(c.servers[0]).pkg, '@example/notes-mcp');
});

test('resolves what each launcher downloads: npx, cmd /c npx, pnpm dlx, bunx, uvx --from, pipx --spec, docker', () => {
  const R = (command, args) => V.resolveLaunch({ command, args, url: '' });
  assert.deepStrictEqual((({ kind, pkg, version, pin }) => ({ kind, pkg, version, pin }))(R('npx', ['-y', '@scope/srv@1.4.0', '--flag'])), { kind: 'npm', pkg: '@scope/srv', version: '1.4.0', pin: 'exact' });
  assert.strictEqual(R('cmd', ['/c', 'npx', '-y', 'srv']).pkg, 'srv');
  assert.strictEqual(R('C:\\Program Files\\nodejs\\npx.cmd', ['-y', 'srv@^2.0.0']).pin, 'range');
  assert.strictEqual(R('pnpm', ['dlx', 'srv@latest']).pin, 'latest');
  assert.strictEqual(R('npx', ['--package=@a/b@1.0.0', 'b-cli']).pkg, '@a/b');
  assert.strictEqual(R('bunx', ['srv@2.0.0']).pin, 'exact');
  const u = R('uvx', ['--python', '3.12', '--from', 'mcp-server-time==2026.12.5', 'mcp-server-time']);
  assert.deepStrictEqual([u.kind, u.pkg, u.version, u.pin], ['pypi', 'mcp-server-time', '2026.12.5', 'exact']);
  assert.strictEqual(R('uvx', ['Some_Server@1.0']).pkg, 'some-server');
  assert.strictEqual(R('uvx', ['some-server>=1.0']).pin, 'range');
  assert.strictEqual(R('pipx', ['run', '--spec', 'tool==0.3', 'tool']).pin, 'exact');
  const d = R('docker', ['run', '-i', '--rm', '-e', 'TOKEN', '-v', '/home/ana:/data', 'ghcr.io/example/srv:1.2']);
  assert.deepStrictEqual([d.kind, d.pkg, d.version, d.pin], ['docker', 'ghcr.io/example/srv', '1.2', 'tag']);
  assert.deepStrictEqual(d.bigMounts, ['/home/ana:/data']);
  assert.strictEqual(R('docker', ['run', 'localhost:5000/srv']).pin, 'none');
  assert.strictEqual(R('npx', ['-y', 'github:someone/repo']).kind, 'git');
  assert.strictEqual(R('node', ['./server.js']).kind, 'local');
  assert.strictEqual(R('sh', ['-c', 'npx -y srv@1.0.0']).pkg, 'srv');
});

test('the archived reference servers are FIX with the npm notice and a replacement', () => {
  const r = V.analyze(V.DEMOS.claude);
  assert.ok(has(r, 'github', 'archived', 'fix'));
  const f = r.servers.find((s) => s.name === 'github').findings[0];
  assert.strictEqual(f.key, 'archived');
  assert.match(V.words(f, 'en').detail, /Archived and unmaintained/);
  assert.match(V.words(f, 'en').fix, /github-mcp-server/);
  assert.match(V.words(f, 'es').title, /archivado/);
  // Unpinned is demoted to INFO once the server is already FIX.
  assert.ok(has(r, 'github', 'unpinned', 'info'));
  // Slack's notice is the other npm wording.
  const s = V.analyze(cfg({ s: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-slack'] } }));
  assert.match(V.words(s.servers[0].findings[0], 'en').detail, /Package no longer supported/);
  assert.strictEqual(Object.keys(V.ARCHIVED_NPM).length, 12);
});

test('archived Python servers and @stripe/mcp are recognised', () => {
  const r = V.analyze(cfg({ q: { command: 'uvx', args: ['mcp-server-sqlite', '--db-path', 'shop.db'] }, st: { command: 'npx', args: ['-y', '@stripe/mcp'] } }));
  assert.ok(has(r, 'q', 'archivedPy', 'fix'));
  assert.ok(has(r, 'st', 'deprecatedKnown', 'fix'));
  assert.match(V.words(r.servers[1].findings[0], 'en').fix, /docs\.stripe\.com\/mcp/);
});

test('mcp-remote below 0.1.16 is CVE-2025-6514 offline; 0.1.16 and later are not', () => {
  const r = V.analyze(cfg({ a: { command: 'npx', args: ['mcp-remote@0.1.15', 'https://x.example/sse'] }, b: { command: 'npx', args: ['mcp-remote@0.1.16', 'https://x.example/sse'] }, c: { command: 'npx', args: ['mcp-remote@0.0.4', 'https://x.example/sse'] } }));
  assert.ok(has(r, 'a', 'knownVuln', 'fix'));
  assert.ok(!has(r, 'b', 'knownVuln'));
  assert.ok(has(r, 'b', 'pinned', 'ok'));
  assert.ok(!has(r, 'c', 'knownVuln'), 'affected range starts at 0.0.5');
});

test('pinning levels: none and @latest and ranges are CHECK, an exact version is OK', () => {
  const r = V.analyze(cfg({ a: { command: 'npx', args: ['-y', 'srv'] }, b: { command: 'npx', args: ['srv@latest'] }, c: { command: 'npx', args: ['srv@~1.2.0'] }, d: { command: 'npx', args: ['srv@1.2.3'] }, e: { command: 'npx', args: ['srv@next'] } }));
  assert.ok(has(r, 'a', 'unpinned', 'check'));
  assert.ok(has(r, 'b', 'latestTag', 'check'));
  assert.ok(has(r, 'c', 'range', 'check'));
  assert.ok(has(r, 'd', 'pinned', 'ok'));
  assert.ok(has(r, 'e', 'range', 'check'), 'a dist-tag such as next moves too');
  assert.strictEqual(r.verdict, 'check');
});

test('remote servers: plain http to another host is FIX, localhost is fine, provider addresses are recognised', () => {
  const r = V.analyze(cfg({ a: { url: 'http://crm.example.com/mcp' }, b: { url: 'http://localhost:3000/mcp' }, c: { type: 'http', url: 'https://api.githubcopilot.com/mcp/' } }));
  assert.ok(has(r, 'a', 'remotePlainHttp', 'fix'));
  assert.ok(!has(r, 'b', 'remotePlainHttp'));
  assert.ok(has(r, 'c', 'remoteOfficial', 'ok'));
});

test('containers: floating tag, digest, --privileged and home-folder mounts', () => {
  const r = V.analyze(V.DEMOS.codex);
  assert.ok(has(r, 'docs', 'dockerFloating', 'check'));
  assert.ok(has(r, 'docs', 'dockerMount', 'check'));
  assert.ok(has(r, 'helper', 'gitSource', 'check'));
  const p = V.analyze(cfg({ x: { command: 'docker', args: ['run', '--privileged', '-v', '/var/run/docker.sock:/var/run/docker.sock', 'img@sha256:' + 'a'.repeat(64)] } }));
  assert.ok(has(p, 'x', 'dockerDigest', 'ok'));
  assert.ok(has(p, 'x', 'dockerPrivileged', 'fix'));
  assert.ok(has(p, 'x', 'dockerMount', 'check'));
});

test('keys written in the file are named, never shown; placeholders and ${VAR} are not keys', () => {
  const r = V.analyze(cfg({ a: { command: 'npx', args: ['srv@1.0.0'], env: { API_KEY: 'sk-live-0123456789abcdef', OTHER_TOKEN: '${OTHER_TOKEN}', HOST: 'db.example.com', PASS: 'your-password-here' } } }));
  assert.deepStrictEqual(r.secrets, ['a · API_KEY']);
  const text = V.toText(r, 'en');
  assert.ok(text.indexOf('sk-live-0123456789abcdef') < 0);
  assert.match(text, /Leashcheck/);
});

test('live: a package that does not exist on npm is FIX and replaces the unpinned warning', async () => {
  const r = V.analyze(cfg({ ghost: { command: 'npx', args: ['-y', 'mcp-server-made-up'] } }));
  const { fetchJson, calls } = fakeRegistry({}, {});
  await V.liveCheck(r, { fetchJson, now: NOW });
  assert.deepStrictEqual(keys(r, 'ghost'), ['notFound:fix']);
  assert.strictEqual(r.verdict, 'fix');
  assert.strictEqual(calls.length, 1, 'no OSV call for a missing package');
});

test('live: a deprecation notice from npm is FIX and quoted; versions that do not exist are FIX', async () => {
  const r = V.analyze(cfg({ old: { command: 'npx', args: ['-y', '@acme/mcp'] }, typo: { command: 'npx', args: ['@acme/other@9.9.9'] } }));
  const { fetchJson } = fakeRegistry({
    [NPM('@acme/mcp')]: npmDoc('2.0.0', { '1.0.0': null, '2.0.0': 'Use the hosted server instead' }),
    [NPM('@acme/other')]: npmDoc('1.1.0', { '1.1.0': null })
  }, {});
  await V.liveCheck(r, { fetchJson, now: NOW });
  assert.ok(has(r, 'old', 'deprecated', 'fix'));
  const f = r.servers[0].findings.find((x) => x.key === 'deprecated');
  assert.match(V.words(f, 'en').detail, /Use the hosted server instead/);
  assert.ok(has(r, 'typo', 'versionMissing', 'fix'));
});

test('live: the npm notice replaces the stored wording for archived servers (no duplicate finding)', async () => {
  const r = V.analyze(cfg({ gh: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] } }));
  const { fetchJson } = fakeRegistry({ [NPM('@modelcontextprotocol/server-github')]: npmDoc('2025.4.8', { '2025.4.8': 'Archived and unmaintained; no security guarantees. See https://github.com/modelcontextprotocol/servers-archived' }) }, {});
  await V.liveCheck(r, { fetchJson, now: NOW });
  assert.deepStrictEqual(keys(r, 'gh').filter((k) => /fix/.test(k)), ['archived:fix']);
  assert.match(r.servers[0].findings[0].data.msg, /servers-archived/);
});

test('live: OSV vulnerabilities are FIX, checked against the newest version when unpinned', async () => {
  const r = V.analyze(cfg({ a: { command: 'npx', args: ['-y', 'srv'] }, b: { command: 'uvx', args: ['--from', 'pysrv==1.0.0', 'pysrv'] } }));
  const { fetchJson, calls } = fakeRegistry({
    [NPM('srv')]: npmDoc('3.1.0', { '3.1.0': null }),
    [PYPI('pysrv')]: { info: { version: '1.2.0' }, releases: { '1.0.0': [{ upload_time: '2026-01-01T00:00:00', yanked: false }], '1.2.0': [{ upload_time: '2026-11-20T00:00:00', yanked: false }] } }
  }, { 'srv@3.1.0': ['GHSA-aaaa-bbbb-cccc'], 'pysrv@1.0.0': [] });
  await V.liveCheck(r, { fetchJson, now: NOW });
  const osvCall = calls.find((c) => c.url.indexOf('osv') >= 0);
  assert.deepStrictEqual(osvCall.body.queries, [{ package: { name: 'srv', ecosystem: 'npm' }, version: '3.1.0' }, { package: { name: 'pysrv', ecosystem: 'PyPI' }, version: '1.0.0' }]);
  assert.ok(has(r, 'a', 'osv', 'fix'));
  assert.match(V.words(r.servers[0].findings.find((f) => f.key === 'osv'), 'en').detail, /newest version/);
  assert.ok(has(r, 'b', 'osvClean', 'ok'));
  assert.ok(has(r, 'b', 'behind', 'info'));
});

test('live: only package names and versions leave the computer, never env values or arguments', async () => {
  const r = V.analyze(cfg({ db: { command: 'npx', args: ['-y', 'pg-mcp@1.0.0', 'postgresql://admin:Secret123@db.internal/shop'], env: { PGPASSWORD: 'Secret123' } } }));
  const { fetchJson, calls } = fakeRegistry({ [NPM('pg-mcp')]: npmDoc('1.0.0', { '1.0.0': null }) }, {});
  await V.liveCheck(r, { fetchJson, now: NOW });
  const sent = JSON.stringify(calls);
  assert.ok(sent.indexOf('Secret123') < 0 && sent.indexOf('db.internal') < 0);
  assert.deepStrictEqual(r.live.asked, ['https://registry.npmjs.org/pg-mcp', 'https://api.osv.dev/v1/querybatch']);
});

test('live: stale packages, brand-new packages and yanked PyPI releases', async () => {
  const r = V.analyze(cfg({ old: { command: 'npx', args: ['oldsrv@1.0.0'] }, fresh: { command: 'npx', args: ['freshsrv@0.1.0'] }, y: { command: 'uvx', args: ['ysrv@2.0'] } }));
  const { fetchJson } = fakeRegistry({
    [NPM('oldsrv')]: { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} }, time: { created: '2024-01-01T00:00:00Z', '1.0.0': '2024-02-01T00:00:00Z' } },
    [NPM('freshsrv')]: { 'dist-tags': { latest: '0.1.0' }, versions: { '0.1.0': {} }, time: { created: '2026-12-06T00:00:00Z', '0.1.0': '2026-12-06T00:00:00Z' } },
    [PYPI('ysrv')]: { info: { version: '2.1' }, releases: { '2.0': [{ upload_time: '2026-10-01T00:00:00', yanked: true, yanked_reason: 'broken build' }], '2.1': [{ upload_time: '2026-10-02T00:00:00' }] } }
  }, {});
  await V.liveCheck(r, { fetchJson, now: NOW });
  assert.ok(has(r, 'old', 'stale', 'check'));
  assert.strictEqual(r.servers[0].findings.find((f) => f.key === 'stale').data.months, 34);
  assert.ok(has(r, 'fresh', 'newPackage', 'check'));
  assert.strictEqual(r.servers[1].findings.find((f) => f.key === 'newPackage').data.days, 4);
  assert.ok(has(r, 'y', 'yanked', 'fix'));
});

test('live: a registry or OSV outage is INFO, never a false pass', async () => {
  const r = V.analyze(cfg({ a: { command: 'npx', args: ['-y', 'srv'] } }));
  await V.liveCheck(r, { fetchJson: () => Promise.reject(new Error('offline')), now: NOW });
  assert.ok(has(r, 'a', 'liveError', 'info'));
  assert.ok(has(r, 'a', 'unpinned', 'check'));
  assert.strictEqual(r.verdict, 'check');
});

test('offline OK never claims the versions are current; findings come FIX first', () => {
  const r = V.analyze(V.DEMOS.pinned);
  assert.strictEqual(r.verdict, 'ok');
  assert.match(V.verdictText(r, 'en').detail, /online check/);
  assert.match(V.verdictText(r, 'es').detail, /revisión en línea/);
  const mixed = V.analyze(cfg({ a: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] } }));
  assert.strictEqual(mixed.servers[0].findings[0].level, 'fix');
});

test('every finding key has English and Spanish wording', () => {
  const samples = [V.DEMOS.claude, V.DEMOS.cursor, V.DEMOS.pinned, V.DEMOS.codex].map((d) => V.analyze(d));
  samples.forEach((r) => r.servers.forEach((s) => s.findings.forEach((f) => {
    for (const lang of ['en', 'es']) { const w = V.words(f, lang); assert.ok(w.title && w.title.length > 5, f.key + ' ' + lang); }
  })));
  assert.deepStrictEqual(Object.keys(V.T.en.f).sort(), Object.keys(V.T.es.f).sort());
});

test('CLI: demo, exit codes, Spanish, JSON, bad input', () => {
  const a = run(['--demo', 'claude']);
  assert.strictEqual(a.status, 1);
  assert.match(a.stdout, /server-github is archived/);
  const b = run(['--demo', 'pinned', '--lang', 'es']);
  assert.strictEqual(b.status, 0);
  assert.match(b.stdout, /versión fija/);
  const c = run(['--json', '-'], cfg({ a: { command: 'npx', args: ['srv@1.0.0'] } }));
  assert.strictEqual(JSON.parse(c.stdout).verdict, 'ok');
  assert.strictEqual(run(['-'], '{ broken').status, 2);
  assert.strictEqual(run(['--demo', 'nope']).status, 2);
});
