#!/usr/bin/env node
'use strict';
/*
 * Rebuilds advisories.js from public data. Run it whenever n8n publishes a security update:
 *     node build-advisories.js
 * Sources: the advisories n8n publishes in its own repository, and the reviewed
 * entries of the GitHub Advisory Database, which carry cleaner version ranges.
 * No account needed (GitHub allows 60 anonymous requests per hour; this uses about 6).
 */
var fs = require('fs'), path = require('path');

function parse(v) { var m = /(\d+)\.(\d+)\.(\d+)/.exec(v); return m ? [+m[1], +m[2], +m[3]] : null; }
function cmp(a, b) { for (var i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }
function str(v) { return v.join('.'); }

// Reviewed entries: one range per release line, lower bounds already written.
function rangesFromReviewed(vulns) {
  var out = [];
  vulns.forEach(function (v) {
    if (!v.package || v.package.name !== 'n8n') return;
    var r = v.vulnerable_version_range || '';
    var exact = /^\s*=\s*(\d+\.\d+\.\d+)/.exec(r), min = />=?\s*(\d+\.\d+\.\d+)/.exec(r), max = /<\s*(\d+\.\d+\.\d+)/.exec(r), incl = /<=\s*(\d+\.\d+\.\d+)/.exec(r);
    var fixed = v.first_patched_version && parse(v.first_patched_version.identifier || v.first_patched_version);
    if (exact) out.push([exact[1], fixed ? str(fixed) : null]);
    else if (max) out.push([min ? min[1] : null, max[1]]);
    else if (incl) { var p = parse(incl[1]); out.push([min ? min[1] : null, fixed ? str(fixed) : str([p[0], p[1], p[2] + 1])]); }
  });
  return tidy(out);
}
// n8n's own entries often say "< 1.123.112", "< 2.50.19", "< 3.8.1" side by side. Read literally,
// 1.123.112 would still be "< 2.50.19". Each fixed version closes only its own line, so the lower
// bound is the start of that line: the minor after the previous fix of the same major, or x.0.0.
function rangesFromVendor(vulns) {
  var fixes = [], mins = {};
  vulns.forEach(function (v) {
    var both = (v.vulnerable_version_range || '') + ' , ' + (v.patched_versions || '');
    (both.match(/<\s*\d+\.\d+\.\d+/g) || []).forEach(function (s) { fixes.push(str(parse(s))); });
    (String(v.patched_versions || '').match(/\d+\.\d+\.\d+/g) || []).forEach(function (s) { fixes.push(s); });
    (v.vulnerable_version_range || '').replace(/>=?\s*(\d+\.\d+\.\d+)[\s,]*<\s*(\d+\.\d+\.\d+)/g, function (m, lo, hi) { mins[str(parse(hi))] = lo; return m; });
  });
  var list = fixes.filter(function (f, i) { return fixes.indexOf(f) === i; }).map(parse).sort(cmp);
  return tidy(list.map(function (f, i) {
    if (mins[str(f)]) return [mins[str(f)], str(f)];
    var prev = list[i - 1];
    if (!prev) return [null, str(f)];
    if (prev[0] !== f[0]) return [f[0] + '.0.0', str(f)];
    return [str([f[0], prev[1] + 1, 0]), str(f)];
  }));
}
function tidy(rs) {
  var seen = {};
  return rs.filter(function (r) { var k = r.join('|'); if (!r[1] || r[0] === r[1] || seen[k]) return false; seen[k] = 1; return true; })
    .sort(function (a, b) { return cmp(parse(a[1]), parse(b[1])); });
}

// Node types. n8n names them in the text of most advisories ("n8n-nodes-base.git"); the title adds the ones the text leaves out.
var TITLES = [
  [/MySQL (v1 )?Node|MySQL Nodes|MySQL, PostgreSQL/i, ['mySql']], [/Postgres v1|PostgreSQL, and/i, ['postgres']], [/Microsoft SQL/i, ['microsoftSql']],
  [/Chat Trigger|Unauthenticated Chat Execution/i, ['chatTrigger']], [/Asana Trigger/i, ['asanaTrigger']], [/Vector Store \(OracleDB\)/i, ['vectorStoreOracleDB']],
  [/NocoDB/i, ['nocoDb']], [/Outlook and SharePoint/i, ['microsoftOutlook', 'microsoftSharePoint']], [/SeaTable Trigger/i, ['seaTableTrigger']],
  [/Slack Trigger/i, ['slackTrigger']], [/Webflow Trigger/i, ['webflowTrigger']], [/Supabase Node/i, ['supabase']], [/MongoDB Chat Memory/i, ['memoryMongoDbChat']],
  [/Wekan and Baserow/i, ['wekan', 'baserow']], [/in the n8n Node Redirects/i, ['n8n']], [/OpenAI Chat Model/i, ['lmChatOpenAi']], [/Workflow Tool\b/i, ['toolWorkflow']],
  [/GitHub (Webhook )?Trigger/i, ['githubTrigger']], [/GraphQL Node/i, ['graphql']], [/SearXNG/i, ['toolSearXng']], [/JavaScript Code Node|JS Task Runner|JavaScript Task Runner|Disclosure in Task Runner/i, ['code']],
  [/Snowflake/i, ['snowflake']], [/Send Email Node/i, ['emailSend']], [/MCP Client Node/i, ['mcpClient', 'mcpClientTool']], [/Filter and Switch Node/i, ['filter', 'switch']],
  [/HTTP Request (Pagination|Node)/i, ['httpRequest']], [/Stripe/i, ['stripeTrigger']], [/Agent 365 Trigger/i, ['microsoftAgent365Trigger']], [/Merge Node/i, ['merge']], [/GSuiteAdmin/i, ['gSuiteAdmin']],
  [/SSH Node/i, ['ssh']], [/\bGit Node|Git Operations/i, ['git']], [/Guardrail Node/i, ['guardrails']], [/Zendesk Trigger/i, ['zendeskTrigger']],
  [/Legacy ExecuteWorkflow|Execute Sub-workflow/i, ['executeWorkflow']], [/Respond to Webhook/i, ['respondToWebhook']], [/Read\/Write File/i, ['readWriteFile']],
  [/Form Trigger/i, ['formTrigger']], [/Form Node/i, ['form', 'formTrigger']], [/Webhook Request Handling/i, ['webhook', 'formTrigger']],
  [/XML Webhook|public webhooks|Webhook Path-Only|IP Whitelist/i, ['webhook']], [/MCP Server Trigger/i, ['mcpTrigger']], [/AWS Bedrock/i, ['lmChatAwsBedrock', 'embeddingsAwsBedrock']]
];
function nodesOf(a) {
  var out = [];
  (String(a.description || '').match(/(?:n8n-nodes-base|n8n-nodes-langchain)\.\w+/g) || []).forEach(function (t) { t = t.split('.')[1]; if (out.indexOf(t) < 0) out.push(t); });
  TITLES.forEach(function (t) { if (t[0].test(a.summary)) t[1].forEach(function (n) { if (out.indexOf(n) < 0) out.push(n); }); });
  return out.sort();
}
function vectorOf(a) {
  var s = a.cvss_severities || {};
  return (s.cvss_v3 && s.cvss_v3.vector_string) || (s.cvss_v4 && s.cvss_v4.vector_string) || (a.cvss && a.cvss.vector_string) || '';
}
// Entries that neither list returns in a usable form; read by hand, with their page.
var EXTRA = [{
  id: 'CVE-2026-159204', ghsa: 'GHSA-q8r4-cmhj-735j', sev: 'high', date: '2026-12-24', anon: false,
  title: 'NVIDIA, Azure AI Foundry and Custom Endpoint Nodes Send Host AI Secrets to a Server Chosen by a Member',
  ranges: [['2.22.0', '2.50.19'], ['3.0.0', '3.7.5'], ['3.8.0', '3.8.1']], nodes: ['lmChatAzureOpenAi', 'lmChatNvidia'], global: true
}];
var KEV = { 'CVE-2025-68613': '2026-03-11' };

function build(repo, reviewed, extra) {
  var byId = {}, out = [];
  reviewed.forEach(function (g) { byId[g.ghsa_id] = g; });
  function row(a, g, isGlobal) {
    var ranges = g ? rangesFromReviewed(g.vulnerabilities || []) : [];
    if (!ranges.length) ranges = rangesFromVendor(a.vulnerabilities || []);
    var r = { id: a.cve_id || a.ghsa_id, ghsa: a.ghsa_id, sev: a.severity, date: a.published_at.slice(0, 10), anon: /\/PR:N\//.test(vectorOf(a)), title: a.summary.replace(/\s+/g, ' ').trim(), ranges: ranges, nodes: nodesOf(a) };
    if (isGlobal) r.global = true;
    if (KEV[r.id]) r.kev = KEV[r.id];
    return r;
  }
  repo.forEach(function (a) { out.push(row(a, byId[a.ghsa_id])); });
  reviewed.forEach(function (g) {
    if (/^Duplicate Advisory/i.test(g.summary) || g.withdrawn_at || out.some(function (o) { return o.ghsa === g.ghsa_id; })) return;
    out.push(row(g, g, true));
  });
  (extra || []).forEach(function (e) { if (!out.some(function (o) { return o.ghsa === e.ghsa || o.id === e.id; })) out.push(e); });
  return out.filter(function (o) { return o.ranges.length; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.ghsa < b.ghsa ? -1 : 1; });
}
function render(list, date) {
  return "/* n8n security advisories. Generated by build-advisories.js on " + date + "; do not edit by hand.\n" +
    " * anon: the CVSS vector says no privileges are required (PR:N). ranges: [from (null = the beginning), first fixed version). */\n" +
    "(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.TimbreAdvisories = factory(); })(typeof self !== 'undefined' ? self : this, function () {\n" +
    "  return { date: '" + date + "', list: [\n" + list.map(function (a) { return '    ' + JSON.stringify(a); }).join(',\n') + "\n  ] };\n});\n";
}
async function pages(url) {
  var out = [];
  while (url) {
    var r = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'timbre-build' } });
    if (!r.ok) throw new Error('GitHub answered ' + r.status + ' for ' + url);
    out = out.concat(await r.json());
    var next = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get('link') || ''); url = next && next[1];
  }
  return out;
}
module.exports = { build: build, render: render, rangesFromVendor: rangesFromVendor, rangesFromReviewed: rangesFromReviewed, nodesOf: nodesOf, EXTRA: EXTRA };

if (require.main === module) (async function () {
  var api = 'https://api.github.com/';
  var got = await Promise.all([pages(api + 'repos/n8n-io/n8n/security-advisories?per_page=100&state=published'), pages(api + 'advisories?ecosystem=npm&affects=n8n&per_page=100')]);
  var list = build(got[0], got[1], EXTRA), date = new Date().toISOString().slice(0, 10);
  if (list.length < 200) throw new Error('only ' + list.length + ' advisories came back; advisories.js was left as it was');
  fs.writeFileSync(path.join(__dirname, 'advisories.js'), render(list, date));
  console.log(list.length + ' advisories written to advisories.js (' + date + ')');
})().catch(function (e) { console.error('build-advisories: ' + e.message); process.exit(1); });
