'use strict';
// Every workflow here is a local fixture written for the test. No key is real and nothing is sent anywhere.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const T = require('../timbre.js');

const CLI = path.join(__dirname, '..', 'timbre.js');
const B = 'n8n-nodes-base.', L = '@n8n/n8n-nodes-langchain.';
const node = (name, type, parameters = {}, extra = {}) => Object.assign({ name, type, typeVersion: 1, parameters }, extra);
const main = (to) => ({ main: [[{ node: to, type: 'main', index: 0 }]] });
const tool = (to) => ({ ai_tool: [[{ node: to, type: 'ai_tool', index: 0 }]] });
const run = (wf, opts) => T.analyze(JSON.stringify(wf), opts).workflows[0];
const ids = (r) => r.findings.map((f) => f.id);
const get = (r, id) => r.findings.find((f) => f.id === id);

test('empty input, broken JSON and JSON that is not a workflow give a clear error', () => {
  assert.strictEqual(T.analyze('').error, 'empty');
  assert.strictEqual(T.analyze('{"nodes": [').error, 'notjson');
  assert.strictEqual(T.analyze('{"hello": "world"}').error, 'noworkflow');
  assert.match(T.verdictText(T.analyze('nope'), 'es'), /JSON válido/);
});

test('a webhook without the authentication parameter is open: n8n omits the default "none"', () => {
  const r = run({ nodes: [node('Hook', B + 'webhook', { path: 'x' })], connections: {} });
  assert.strictEqual(r.doors[0].open, true);
  assert.ok(ids(r).includes('door_open_webhook'));
  assert.strictEqual(r.verdict, 'check');
});

test('header auth, basic auth and JWT close the webhook', () => {
  for (const a of ['headerAuth', 'basicAuth', 'jwtAuth']) {
    const r = run({ nodes: [node('Hook', B + 'webhook', { authentication: a })], connections: {} });
    assert.strictEqual(r.doors[0].open, false, a);
    assert.ok(!ids(r).includes('door_open_webhook'));
    assert.ok(ids(r).includes('door_locked'));
    assert.strictEqual(r.verdict, 'ok');
  }
});

test('an IP allowlist counts as a lock and is named as such', () => {
  const r = run({ nodes: [node('Hook', B + 'webhook', { options: { ipWhitelist: '203.0.113.7' } })], connections: {} });
  assert.strictEqual(r.doors[0].open, false);
  assert.match(T.doorWho(r.doors[0], 'en'), /allowlist/);
  assert.match(get(r, 'door_locked').items[0], /IP allowlist/);
});

test('a chat trigger is private until "public" is true', () => {
  const priv = run({ nodes: [node('Chat', L + 'chatTrigger', {})], connections: {} });
  assert.strictEqual(priv.doors[0].open, false);
  assert.match(T.doorWho(priv.doors[0], 'en'), /not public/);
  const pub = run({ nodes: [node('Chat', L + 'chatTrigger', { public: true })], connections: {} });
  assert.strictEqual(pub.doors[0].open, true);
  assert.ok(ids(pub).includes('door_open_chat'));
});

test('public chat with a password but CORS "*" is only a note', () => {
  const r = run({ nodes: [node('Chat', L + 'chatTrigger', { public: true, authentication: 'basicAuth' })], connections: {} });
  assert.strictEqual(get(r, 'cors_star').level, 'info');
  assert.strictEqual(r.verdict, 'ok');
  const own = run({ nodes: [node('Chat', L + 'chatTrigger', { public: true, authentication: 'basicAuth', options: { allowedOrigins: 'https://example.com' } })], connections: {} });
  assert.ok(!ids(own).includes('cors_star'));
});

test('an MCP server trigger without authentication is a FIX and lists the tools it offers', () => {
  const r = T.analyze(T.DEMOS.mcp).workflows[0];
  const f = get(r, 'mcp_open');
  assert.strictEqual(f.level, 'fix');
  assert.strictEqual(f.items.length, 2);
  assert.match(T.doorReach(r.doors[0], 'en').join(' '), /run commands on the server/);
  const locked = run({ nodes: [node('MCP', L + 'mcpTrigger', { authentication: 'bearerAuth' })], connections: {} });
  assert.ok(!ids(locked).includes('mcp_open'));
});

test('open chat + agent with a data tool and a sending tool = the three-part leak finding', () => {
  const r = T.analyze(T.DEMOS.agent).workflows[0];
  const f = get(r, 'agent_trifecta');
  assert.strictEqual(f.level, 'fix');
  assert.strictEqual(f.data.agent, 'Support agent');
  assert.strictEqual(f.items.length, 3);
  assert.ok(ids(r).includes('credits'));
  assert.strictEqual(r.doors[0].level, 'fix');
});

test('the same agent behind a password is not reported', () => {
  const wf = JSON.parse(T.DEMOS.agent);
  wf.nodes[0].parameters.authentication = 'basicAuth';
  const r = run(wf);
  assert.ok(!ids(r).some((i) => /^agent_|credits/.test(i)));
});

test('an agent with a Code tool reachable from an email inbox is agent_exec', () => {
  const r = run({ nodes: [node('Inbox', B + 'emailReadImap'), node('Agent', L + 'agent'), node('Script', L + 'toolCode', { jsCode: 'return 1' })],
    connections: { Inbox: main('Agent'), Script: tool('Agent') } });
  assert.strictEqual(r.doors[0].kind, 'content');
  assert.strictEqual(get(r, 'agent_exec').level, 'fix');
  assert.ok(!ids(r).includes('door_open_webhook'));
});

test('agent with only a calculator is a note; with only a sending tool it is a CHECK', () => {
  const plain = run({ nodes: [node('Form', B + 'formTrigger'), node('Agent', L + 'agent'), node('Calc', L + 'toolCalculator')], connections: { Form: main('Agent'), Calc: tool('Agent') } });
  assert.strictEqual(get(plain, 'agent_plain').level, 'info');
  const acts = run({ nodes: [node('Form', B + 'formTrigger'), node('Agent', L + 'agent'), node('Slack', B + 'slackTool')], connections: { Form: main('Agent'), Slack: tool('Agent') } });
  assert.strictEqual(get(acts, 'agent_acts').level, 'check');
  assert.ok(!ids(acts).includes('agent_trifecta'));
});

test('sub-workflow and MCP client tools are reported as powers this file cannot show', () => {
  const r = run({ nodes: [node('Tg', B + 'telegramTrigger'), node('Agent', L + 'agent'), node('Sub', L + 'toolWorkflow'), node('Remote', L + 'mcpClientTool')],
    connections: { Tg: main('Agent'), Sub: tool('Agent'), Remote: tool('Agent') } });
  const f = get(r, 'agent_blind');
  assert.strictEqual(f.level, 'check');
  assert.strictEqual(f.items.length, 2);
});

test('tools of an agent used as a tool are counted for the parent agent', () => {
  const r = run({ nodes: [node('Hook', B + 'webhook'), node('Boss', L + 'agent'), node('Helper', L + 'agentTool'), node('Shell', B + 'executeCommandTool', { command: 'ls' })],
    connections: { Hook: main('Boss'), Helper: tool('Boss'), Shell: tool('Helper') } });
  assert.strictEqual(get(r, 'agent_exec').data.agent, 'Boss');
});

test('a command built from an expression after an open webhook is a FIX; a fixed command is a CHECK', () => {
  const expr = run({ nodes: [node('Hook', B + 'webhook'), node('Run', B + 'executeCommand', { command: '=convert {{ $json.body.file }} out.png' })], connections: { Hook: main('Run') } });
  assert.strictEqual(get(expr, 'cmd_from_input').level, 'fix');
  const fixed = run({ nodes: [node('Hook', B + 'webhook'), node('Run', B + 'executeCommand', { command: '/opt/backup.sh' })], connections: { Hook: main('Run') } });
  assert.strictEqual(get(fixed, 'shell_reach').level, 'check');
  assert.ok(!ids(fixed).includes('cmd_from_input'));
});

test('the walk follows the whole chain, passes through disabled nodes and ignores unconnected ones', () => {
  const r = run({ nodes: [node('Hook', B + 'webhook'), node('If', B + 'if'), node('Off', B + 'set', {}, { disabled: true }), node('Ssh', B + 'ssh', { command: '=echo {{ $json.x }}' }), node('Lonely', B + 'executeCommand', { command: '={{ $json.y }}' })],
    connections: { Hook: main('If'), If: main('Off'), Off: main('Ssh') } });
  assert.strictEqual(get(r, 'cmd_from_input').data.node, 'Ssh');
  assert.strictEqual(r.findings.filter((f) => f.id === 'cmd_from_input').length, 1);
  assert.deepStrictEqual(get(r, 'disabled').items, ['Off']);
});

test('a disabled trigger is not a door', () => {
  const r = run({ nodes: [node('Hook', B + 'webhook', {}, { disabled: true })], connections: {} });
  assert.strictEqual(r.doors.length, 0);
  assert.ok(ids(r).includes('no_doors'));
});

test('expression inside a SQL query after an open door is reported; a query without expression is not', () => {
  const r = T.analyze(T.DEMOS.template).workflows[0];
  assert.strictEqual(get(r, 'sql_expr').data.node, 'Save');
  const ok = run({ nodes: [node('Hook', B + 'webhook'), node('Db', B + 'postgres', { query: 'SELECT 1' })], connections: { Hook: main('Db') } });
  assert.ok(!ids(ok).includes('sql_expr'));
});

test('keys by format are found, named once, and never printed in full', () => {
  const r = T.analyze(T.DEMOS.template).workflows[0];
  const f = get(r, 'secret_literal');
  assert.strictEqual(f.level, 'fix');
  assert.strictEqual(f.items.length, 2);
  assert.ok(f.items.some((i) => /OpenAI API key/.test(i)));
  assert.ok(f.items.some((i) => /Bearer token/.test(i)));
  const text = T.report(T.analyze(T.DEMOS.template), 'en');
  assert.ok(!text.includes('EXAMPLEexampleEXAMPLE'));
  assert.ok(!text.includes('9f8e7d6c5b4a39281706f5e4d3c2b1a0'));
});

test('secret formats: provider keys, URL passwords and named header values', () => {
  const kinds = (s) => T._findSecrets(s).map((x) => x.kind);
  assert.deepStrictEqual(kinds('sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA'), ['Anthropic API key']);
  assert.deepStrictEqual(kinds('AKIAIOSFODNN7EXAMPLE'), ['AWS access key']);
  assert.deepStrictEqual(kinds('ghp_' + 'a'.repeat(36)), ['GitHub token']);
  assert.deepStrictEqual(kinds('postgres://admin:hunter2secret@db.example.com/shop'), ['Password inside a URL']);
  assert.deepStrictEqual(kinds('https://api.example.com/v1?api_key=abcdef1234567890'), ['Key inside a URL']);
  assert.deepStrictEqual(kinds('=Bearer {{ $env.TOKEN }}'), []);
  assert.deepStrictEqual(kinds('https://example.com/docs?page=2'), []);
  const named = run({ nodes: [node('Call', B + 'httpRequest', { headerParameters: { parameters: [{ name: 'X-API-Key', value: 'my-own-format-1234' }, { name: 'Accept', value: 'application/json' }, { name: 'x-api-key', value: '={{ $json.key }}' }] } })], connections: {} });
  assert.deepStrictEqual(get(named, 'secret_literal').items.length, 1);
});

test('a key inside a Code node is found', () => {
  const r = run({ nodes: [node('Code', B + 'code', { jsCode: 'const k = "xoxb-1234567890-abcdefghij";\nreturn items;' })], connections: {} });
  assert.match(get(r, 'secret_literal').items[0], /Slack token/);
});

test('pinned test data: counted, emails counted, and a key inside it raises the level', () => {
  const r = T.analyze(T.DEMOS.template).workflows[0];
  const f = get(r, 'share_pindata');
  assert.strictEqual(f.level, 'check');
  assert.strictEqual(f.data.emails, 2);
  const withKey = run({ nodes: [node('Hook', B + 'webhook', { authentication: 'headerAuth' })], connections: {}, pinData: { Hook: [{ json: { headers: { authorization: 'Bearer abcdefghijklmnop1234' } } }] } });
  assert.strictEqual(get(withKey, 'share_pindata').level, 'fix');
  const empty = run({ nodes: [node('Hook', B + 'webhook', { authentication: 'headerAuth' })], connections: {}, pinData: {} });
  assert.ok(!ids(empty).includes('share_pindata'));
});

test('the clean copy removes test data, instance id, credential names, webhook ids and recognised keys', () => {
  const out = T.clean(T.DEMOS.template);
  const wf = JSON.parse(out);
  assert.strictEqual(wf.pinData, undefined);
  assert.strictEqual(wf.meta.instanceId, undefined);
  assert.strictEqual(wf.nodes[0].webhookId, undefined);
  assert.ok(!out.includes('ACME production DB'));
  assert.ok(!out.includes('sk-proj-') && !out.includes('live_9f8e'));
  assert.ok(!out.includes('maria.perez'));
  assert.strictEqual(wf.nodes.length, 4);
  assert.deepStrictEqual(wf.connections, JSON.parse(T.DEMOS.template).connections);
  const again = T.analyze(out).workflows[0];
  assert.ok(!again.findings.some((f) => f.id === 'secret_literal' || f.id === 'share_pindata'));
  assert.strictEqual(T.clean('not json'), null);
});

test('version check against the nine verified advisories', () => {
  const v = (x) => run({ nodes: [node('Hook', B + 'webhook')], connections: {} }, { version: x });
  const old = get(v('1.120.0'), 'version_vuln');
  assert.strictEqual(old.data.hits.length, 9);
  assert.ok(old.data.hits.some((h) => h.id === 'CVE-2025-68613' && h.kev === '2026-03-11'));
  assert.deepStrictEqual(get(v('1.121.0'), 'version_vuln').data.hits.map((h) => h.id).includes('CVE-2026-21858'), false);
  assert.deepStrictEqual(get(v('2.17.2'), 'version_vuln').data.hits.map((h) => h.id), ['CVE-2026-42231', 'CVE-2026-44789', 'CVE-2026-44791']);
  assert.deepStrictEqual(get(v('1.123.43'), 'version_vuln').data.hits.map((h) => h.id), ['CVE-2025-68668']);
  assert.ok(ids(v('2.22.1')).includes('version_ok'));
  assert.ok(ids(v('v2.49.9')).includes('version_ok'));
  assert.ok(ids(v('')).includes('version_unknown'));
  assert.match(T.finding(old, 'es').items[0], /CISA/);
});

test('community nodes and inactive workflows are mentioned', () => {
  const r = run({ active: false, nodes: [node('Hook', B + 'webhook'), node('X', 'n8n-nodes-somebody.thing')], connections: { Hook: main('X') } });
  assert.deepStrictEqual(get(r, 'community').items, ['n8n-nodes-somebody.thing']);
  assert.ok(ids(r).includes('inactive'));
});

test('several workflows in one file (n8n export:workflow --all) are all read', () => {
  const all = T.analyze(JSON.stringify([JSON.parse(T.DEMOS.clean), JSON.parse(T.DEMOS.mcp)]));
  assert.strictEqual(all.workflows.length, 2);
  assert.strictEqual(all.verdict, 'fix');
  assert.strictEqual(T.analyze(JSON.stringify({ data: [JSON.parse(T.DEMOS.clean)] })).workflows.length, 1);
});

test('odd input does not crash: nodes without parameters, unknown connections, wrong types', () => {
  const r = T.analyze(JSON.stringify({ nodes: [null, 5, { name: 'A', type: B + 'webhook' }, { name: 'B' }], connections: { A: { main: [[{ node: 'Ghost' }], null] }, Ghost: main('A'), B: 7 }, pinData: null, meta: null }));
  assert.strictEqual(r.workflows[0].doors.length, 1);
  assert.strictEqual(r.workflows[0].nodeCount, 1);
});

test('every finding has English and Spanish text with no unfilled placeholder', () => {
  const samples = [T.DEMOS.agent, T.DEMOS.template, T.DEMOS.mcp, T.DEMOS.clean];
  const seen = new Set();
  for (const s of samples) for (const version of ['1.0.0', '9.0.0', null]) {
    for (const f of T.analyze(s, { version }).workflows[0].findings) {
      seen.add(f.id);
      for (const lang of ['en', 'es']) {
        const t = T.finding(f, lang);
        assert.ok(t.title && t.title !== f.id, f.id);
        assert.ok(!/\{\w+\}/.test(t.title + t.body + t.fix.replace('{{ … }}', '')), f.id + ' ' + lang);
      }
    }
  }
  assert.ok(seen.size >= 12);
  assert.match(T.report(T.analyze(T.DEMOS.agent), 'es'), /Puertas: quién puede iniciar este flujo/);
});

test('command line: exit codes, Spanish output, JSON output without key values, --clean', () => {
  const ok = spawnSync(process.execPath, [CLI, '--demo', 'clean']);
  assert.strictEqual(ok.status, 0);
  const bad = spawnSync(process.execPath, [CLI, '--demo', 'mcp', '--lang', 'es']);
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout.toString(), /ARREGLAR/);
  assert.strictEqual(spawnSync(process.execPath, [CLI, 'does-not-exist.json']).status, 2);
  const piped = spawnSync(process.execPath, [CLI, '-', '--json'], { input: T.DEMOS.template });
  assert.strictEqual(piped.status, 1);
  const parsed = JSON.parse(piped.stdout.toString());
  assert.strictEqual(parsed.verdict, 'fix');
  assert.ok(!piped.stdout.toString().includes('EXAMPLEexample'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timbre-'));
  const src = path.join(dir, 'in.json'), dst = path.join(dir, 'out.json');
  fs.writeFileSync(src, T.DEMOS.template);
  assert.strictEqual(spawnSync(process.execPath, [CLI, src, '--clean', dst]).status, 1);
  assert.ok(!fs.readFileSync(dst, 'utf8').includes('sk-proj-'));
  fs.rmSync(dir, { recursive: true, force: true });
});
