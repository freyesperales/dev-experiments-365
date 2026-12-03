#!/usr/bin/env node
'use strict';
/*
 * Timbre — who can ring your n8n workflow, and what happens when they do.
 * Reads the JSON export of an n8n workflow, offline. Zero dependencies.
 * Node names, parameter names and defaults were read from the n8n source code
 * on 2026-12-03 (see RESEARCH.md). MIT licence.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Timbre = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // ---------- node catalogue (short type name -> meaning) ----------
  var CONTENT_DOORS = { emailReadImap: 1, gmailTrigger: 1, microsoftOutlookTrigger: 1, telegramTrigger: 1, whatsAppTrigger: 1, slackTrigger: 1, typeformTrigger: 1, jotFormTrigger: 1 };
  var INTERNAL_DOORS = { manualTrigger: 1, scheduleTrigger: 1, cron: 1, interval: 1, start: 1, executeWorkflowTrigger: 1, errorTrigger: 1, manualChatTrigger: 1, n8nTrigger: 1, workflowTrigger: 1, localFileTrigger: 1 };
  var POWER = {
    executeCommand: 'shell', ssh: 'shell',
    code: 'code', 'function': 'code', functionItem: 'code', toolCode: 'code',
    readWriteFile: 'files', readBinaryFile: 'files', readBinaryFiles: 'files', writeBinaryFile: 'files', ftp: 'files',
    postgres: 'data', mySql: 'data', microsoftSql: 'data', mongoDb: 'data', supabase: 'data', googleSheets: 'data', airtable: 'data', notion: 'data', googleDrive: 'data', baserow: 'data', nocoDb: 'data', toolVectorStore: 'data',
    httpRequest: 'http', toolHttpRequest: 'http',
    emailSend: 'send', gmail: 'mail', microsoftOutlook: 'mail', telegram: 'send', whatsApp: 'send', slack: 'send', discord: 'send', twilio: 'send', sendGrid: 'send', mailgun: 'send',
    git: 'files',
    mcpClientTool: 'mcp', mcpClient: 'mcp', mcpRegistryClientTool: 'mcp',
    toolWorkflow: 'subflow', executeWorkflow: 'subflow',
    toolCalculator: 'none', toolThink: 'none', toolWikipedia: 'none', toolWolframAlpha: 'none', toolSearXng: 'none'
  };
  var READS = { data: 1, files: 1, mail: 1 };            // can reach private data
  var SPEAKS = { http: 1, send: 1, mail: 1 };            // can send something out
  var EXEC = { shell: 1, code: 1 };
  var BLIND = { mcp: 1, subflow: 1 };                    // powers we cannot see from this file

  // Critical advisories for the n8n npm package, read from the GitHub Advisory
  // Database API on 2026-12-03. ranges: [min inclusive or null, fixed exclusive].
  var ADVISORIES = [
    { id: 'CVE-2025-68613', ghsa: 'GHSA-v98v-ff95-f3cp', score: 9.9, kev: '2026-03-11', what: { en: 'remote code execution through expressions', es: 'ejecución remota de código mediante expresiones' }, ranges: [['0.211.0', '1.120.4'], ['1.121.0', '1.121.1']] },
    { id: 'CVE-2025-68668', ghsa: 'GHSA-62r4-hw23-cc8v', score: 9.9, what: { en: 'command execution through the Python Code node', es: 'ejecución de comandos mediante el nodo Code en Python' }, ranges: [['1.0.0', '2.0.0']] },
    { id: 'CVE-2026-21877', ghsa: 'GHSA-v364-rw7m-3263', score: 9.9, what: { en: 'remote code execution through a file write', es: 'ejecución remota de código mediante escritura de archivos' }, ranges: [['0.123.0', '1.121.3']] },
    { id: 'CVE-2026-21858', ghsa: 'GHSA-v4pr-fm98-w9pg', score: 10.0, what: { en: 'file access without login through webhook and form requests', es: 'acceso a archivos sin iniciar sesión mediante webhooks y formularios' }, ranges: [['1.65.0', '1.121.0']] },
    { id: 'CVE-2026-1470', ghsa: 'GHSA-5xrp-6693-jjx9', score: 9.9, what: { en: 'remote code execution through expressions', es: 'ejecución remota de código mediante expresiones' }, ranges: [[null, '1.123.17'], ['2.0.0', '2.4.5'], ['2.5.0', '2.5.1']] },
    { id: 'CVE-2026-27493', ghsa: 'GHSA-75g8-rv7v-32f7', score: 9.0, what: { en: 'expression evaluation without login through the Form node', es: 'evaluación de expresiones sin iniciar sesión mediante el nodo Form' }, ranges: [[null, '1.123.22'], ['2.0.0', '2.9.3'], ['2.10.0', '2.10.1']] },
    { id: 'CVE-2026-42231', ghsa: 'GHSA-q5f4-99jv-pgg5', score: 10.0, what: { en: 'remote code execution through XML sent to a webhook', es: 'ejecución remota de código mediante XML enviado a un webhook' }, ranges: [[null, '1.123.32'], ['2.17.0', '2.17.4'], ['2.18.0', '2.18.1']] },
    { id: 'CVE-2026-44789', ghsa: 'GHSA-c8xv-5998-g76h', score: 9.9, what: { en: 'remote code execution through the HTTP Request node', es: 'ejecución remota de código mediante el nodo HTTP Request' }, ranges: [[null, '1.123.43'], ['2.0.0', '2.20.7'], ['2.21.0', '2.22.1']] },
    { id: 'CVE-2026-44791', ghsa: 'GHSA-wrwr-h859-xh2r', score: 9.9, what: { en: 'remote code execution through the XML node', es: 'ejecución remota de código mediante el nodo XML' }, ranges: [[null, '1.123.43'], ['2.0.0', '2.20.7'], ['2.21.0', '2.22.1']] }
  ];
  var ADVISORIES_DATE = '2026-12-03';

  var SECRET_PATTERNS = [
    ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
    ['OpenAI API key', /\bsk-(?!ant-)(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}/g],
    ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/g],
    ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g],
    ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/g],
    ['Slack webhook URL', /hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g],
    ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
    ['Stripe live key', /\b[sr]k_live_[A-Za-z0-9]{16,}/g],
    ['SendGrid API key', /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g],
    ['Telegram bot token', /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g],
    ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
    ['JSON Web Token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
    ['Bearer token', /\bBearer\s+(?!\{\{)[A-Za-z0-9._~+/-]{16,}=*/g],
    ['Basic auth header', /\bBasic\s+[A-Za-z0-9+/]{12,}={0,2}/g],
    ['Password inside a URL', /:\/\/[^/\s:@{]+:[^/\s@{]{3,}@/g],
    ['Key inside a URL', /[?&](?:api[_-]?key|apikey|key|token|access_token|secret)=[^&\s{"']{12,}/gi]
  ];
  var PLACEHOLDER = 'REMOVED-BY-TIMBRE';   // what clean() writes where a key was
  var SECRET_FIELD = /^(authorization|proxy-authorization|x-api-key|api-key|apikey|api_key|x-auth-token|token|access[_-]?token|secret|client[_-]?secret|password|x-[a-z-]*-(?:key|token))$/i;

  // ---------- helpers ----------
  function shortType(t) { t = String(t || ''); var i = t.lastIndexOf('.'); return i < 0 ? t : t.slice(i + 1); }
  function pkgOf(t) { t = String(t || ''); var i = t.lastIndexOf('.'); return i < 0 ? '' : t.slice(0, i); }
  function isLangchain(t) { return /langchain/i.test(pkgOf(t)); }
  function powerOf(type) {
    var s = shortType(type);
    if (POWER[s]) return POWER[s];
    if (/Tool$/.test(s) && POWER[s.replace(/Tool$/, '')]) return POWER[s.replace(/Tool$/, '')];
    return null;
  }
  function hasExpr(v) { return typeof v === 'string' && v.indexOf('{{') !== -1; }
  function mask(s) { s = String(s); return s.length <= 8 ? '••••' : s.slice(0, 4) + '…' + s.slice(-2) + ' (' + s.length + ')'; }
  function cmpVer(a, b) { for (var i = 0; i < 3; i++) { var d = (a[i] || 0) - (b[i] || 0); if (d) return d < 0 ? -1 : 1; } return 0; }
  function parseVer(v) { var m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(v || '')); return m ? [+m[1], +m[2], +(m[3] || 0)] : null; }
  var RANK = { fix: 3, check: 2, info: 1, ok: 0 };

  function walkStrings(value, path, cb) {
    if (typeof value === 'string') cb(value, path);
    else if (Array.isArray(value)) value.forEach(function (v, i) { walkStrings(v, path.concat(i), cb); });
    else if (value && typeof value === 'object') Object.keys(value).forEach(function (k) { walkStrings(value[k], path.concat(k), cb); });
  }
  function findSecrets(str) {
    var out = [], taken = [];
    SECRET_PATTERNS.forEach(function (p) {
      p[1].lastIndex = 0; var m;
      while ((m = p[1].exec(str))) {
        var a = m.index, b = a + m[0].length;
        if (m[0].indexOf(PLACEHOLDER) !== -1 || taken.some(function (t) { return a < t[1] && b > t[0]; })) continue;
        taken.push([a, b]); out.push({ kind: p[0], value: m[0] });
      }
    });
    return out;
  }
  // name/value pairs of the HTTP Request node (headers, query, body) with a secret-looking name and a literal value
  function namedSecrets(params) {
    var out = [];
    ['headerParameters', 'queryParameters', 'bodyParameters'].forEach(function (group) {
      var list = params && params[group] && params[group].parameters;
      if (!Array.isArray(list)) return;
      list.forEach(function (p) {
        if (!p || typeof p.value !== 'string' || typeof p.name !== 'string') return;
        var v = p.value.replace(/^=/, '');
        if (SECRET_FIELD.test(p.name.trim()) && !hasExpr(v) && v.indexOf(PLACEHOLDER) === -1 && v.trim().length >= 8) out.push({ kind: 'Value of "' + p.name.trim() + '"', value: v.trim() });
      });
    });
    return out;
  }

  // ---------- parsing ----------
  function parseInput(text) {
    var t = String(text == null ? '' : text).replace(/^﻿/, '').trim();
    if (!t) return { error: 'empty' };
    var data;
    try { data = JSON.parse(t); } catch (e) { return { error: 'notjson', detail: e.message }; }
    var list = [];
    (function collect(d, depth) {
      if (!d || typeof d !== 'object' || depth > 3) return;
      if (Array.isArray(d)) { d.forEach(function (x) { collect(x, depth + 1); }); return; }
      if (Array.isArray(d.nodes)) { list.push(d); return; }
      ['data', 'workflow', 'workflows'].forEach(function (k) { if (d[k]) collect(d[k], depth + 1); });
    })(data, 0);
    if (!list.length) return { error: 'noworkflow' };
    return { workflows: list };
  }

  // ---------- analysis of one workflow ----------
  function analyzeOne(wf, opts) {
    var nodes = wf.nodes.filter(function (n) { return n && typeof n === 'object' && typeof n.type === 'string'; });
    var byName = {};
    nodes.forEach(function (n) { n.parameters = n.parameters && typeof n.parameters === 'object' ? n.parameters : {}; byName[n.name] = n; });
    var next = {}, attached = {};   // main edges; sub-nodes attached to a parent (ai_tool etc.)
    var conns = wf.connections && typeof wf.connections === 'object' ? wf.connections : {};
    Object.keys(conns).forEach(function (src) {
      var kinds = conns[src]; if (!kinds || typeof kinds !== 'object') return;
      Object.keys(kinds).forEach(function (kind) {
        (Array.isArray(kinds[kind]) ? kinds[kind] : []).forEach(function (outs) {
          (Array.isArray(outs) ? outs : []).forEach(function (c) {
            if (!c || !byName[c.node] || !byName[src]) return;
            if (kind === 'main') (next[src] = next[src] || []).push(c.node);
            else { attached[c.node] = attached[c.node] || {}; (attached[c.node][kind] = attached[c.node][kind] || []).push(src); }
          });
        });
      });
    });
    function toolsOf(name, seen) {
      seen = seen || {}; var out = [];
      ((attached[name] || {}).ai_tool || []).forEach(function (t) {
        if (seen[t]) return; seen[t] = 1;
        var n = byName[t]; if (n.disabled) return;
        out.push({ name: t, type: n.type, power: powerOf(n.type) || 'other' });
        out = out.concat(toolsOf(t, seen));   // an agent used as a tool brings its own tools
      });
      return out;
    }

    // doors
    var doors = [], findings = [];
    function add(id, level, items, data) { findings.push({ id: id, level: level, items: items || [], data: data || {} }); }
    nodes.forEach(function (n) {
      if (n.disabled) return;
      var s = shortType(n.type), p = n.parameters, o = p.options && typeof p.options === 'object' ? p.options : {}, d = null;
      if (s === 'webhook') d = { kind: 'webhook', isPublic: true, auth: p.authentication || 'none', ipAllow: !!String(o.ipWhitelist || '').trim() };
      else if (s === 'formTrigger') d = { kind: 'form', isPublic: true, auth: p.authentication || 'none' };
      else if (s === 'chatTrigger') d = { kind: 'chat', isPublic: p.public === true, auth: p.authentication || 'none', origins: o.allowedOrigins || '*' };
      else if (s === 'mcpTrigger') d = { kind: 'mcp', isPublic: true, auth: p.authentication || 'none' };
      else if (CONTENT_DOORS[s]) d = { kind: 'content', isPublic: false, auth: 'service' };
      else if (INTERNAL_DOORS[s]) d = { kind: 'internal', isPublic: false, auth: 'internal' };
      else if (/Trigger$/.test(s)) d = { kind: 'service', isPublic: false, auth: 'service' };
      if (!d) return;
      d.name = n.name; d.type = n.type; d.path = typeof p.path === 'string' ? p.path : null;
      d.open = d.isPublic && d.auth === 'none' && !d.ipAllow;
      d.untrusted = d.open || d.kind === 'content';
      // walk the main path
      var seen = {}, queue = [n.name], reach = [], agents = [], llm = false;
      seen[n.name] = 1;
      while (queue.length) {
        var cur = queue.shift();
        (next[cur] || []).forEach(function (t) { if (!seen[t]) { seen[t] = 1; queue.push(t); } });
        if (cur === n.name) continue;
        var node = byName[cur]; if (node.disabled) continue;
        var sh = shortType(node.type), pw = powerOf(node.type);
        if (isLangchain(node.type)) llm = true;
        if (sh === 'agent' || sh === 'agentTool') agents.push({ name: cur, tools: toolsOf(cur) });
        else if (pw && pw !== 'none') {
          var field = node.parameters.command || node.parameters.query || node.parameters.url || node.parameters.jsCode || '';
          reach.push({ name: cur, type: node.type, power: pw, expr: hasExpr(pw === 'code' ? '' : field) });
        }
      }
      d.reach = reach; d.agents = agents; d.llm = llm;
      d.tools = d.kind === 'mcp' ? toolsOf(n.name) : [];
      doors.push(d);
    });

    // findings per door
    doors.forEach(function (d) {
      var tag = d.name;
      if (d.kind === 'mcp' && d.auth === 'none') add('mcp_open', 'fix', d.tools.map(function (t) { return t.name + ' — ' + shortType(t.type); }), { door: tag });
      if (d.open && d.kind !== 'mcp') {
        var worst = d.reach.length || d.agents.length ? 'check' : 'info';
        add('door_open_' + d.kind, d.kind === 'form' && worst === 'info' ? 'info' : 'check', [], { door: tag, path: d.path });
        if (d.llm) add('credits', 'check', [], { door: tag });
      }
      if (d.kind === 'chat' && d.isPublic && d.auth !== 'none' && String(d.origins).trim() === '*') add('cors_star', 'info', [], { door: tag });
      if (d.untrusted) {
        d.reach.forEach(function (r) {
          if (r.power === 'shell') add(r.expr ? 'cmd_from_input' : 'shell_reach', r.expr ? 'fix' : 'check', [], { door: tag, node: r.name, short: shortType(r.type) });
          else if (r.power === 'files' && d.open) add('files_reach', 'check', [], { door: tag, node: r.name, short: shortType(r.type) });
          else if (r.power === 'data' && r.expr) add('sql_expr', 'check', [], { door: tag, node: r.name });
          else if (r.power === 'http' && r.expr && d.open) add('http_expr', 'check', [], { door: tag, node: r.name });
        });
        d.agents.forEach(function (a) {
          var powers = {}; a.tools.forEach(function (t) { powers[t.power] = 1; });
          var items = a.tools.map(function (t) { return t.name + ' — ' + shortType(t.type) + ' → ' + t.power; });
          var data = { door: tag, agent: a.name, doorKind: d.kind };
          var exec = Object.keys(powers).some(function (k) { return EXEC[k]; });
          var reads = Object.keys(powers).some(function (k) { return READS[k]; });
          var speaks = Object.keys(powers).some(function (k) { return SPEAKS[k]; });
          var blind = Object.keys(powers).some(function (k) { return BLIND[k]; });
          if (exec) add('agent_exec', 'fix', items, data);
          else if (reads && speaks) add('agent_trifecta', 'fix', items, data);
          else if (reads || speaks) add('agent_acts', 'check', items, data);
          else if (blind) add('agent_blind', 'check', items, data);
          else add('agent_plain', 'info', items, data);
          if (blind && (exec || reads || speaks)) add('agent_blind', 'check', a.tools.filter(function (t) { return BLIND[t.power]; }).map(function (t) { return t.name + ' — ' + shortType(t.type); }), data);
        });
      }
    });

    // secrets written in the nodes
    var secretItems = [], secretValues = [];
    nodes.forEach(function (n) {
      var found = [];
      walkStrings(n.parameters, [], function (str) { found = found.concat(findSecrets(str)); });
      // a named field (Authorization, x-api-key...) is reported only when no known key format was found inside it
      namedSecrets(n.parameters).forEach(function (f) { if (!found.some(function (g) { return f.value.indexOf(g.value) !== -1; })) found.push(f); });
      var seenV = {};
      found.forEach(function (f) {
        if (seenV[f.value]) return; seenV[f.value] = 1;
        secretItems.push(n.name + ' — ' + f.kind + ': ' + mask(f.value.replace(/^(Bearer|Basic)\s+/, ''))); secretValues.push(f.value);
      });
    });
    if (secretItems.length) add('secret_literal', 'fix', secretItems, { n: secretItems.length });

    // what travels with the file when you share it
    var pinned = wf.pinData && typeof wf.pinData === 'object' ? Object.keys(wf.pinData).filter(function (k) { var v = wf.pinData[k]; return Array.isArray(v) ? v.length : !!v; }) : [];
    if (pinned.length) {
      var pinText = JSON.stringify(wf.pinData), emails = (pinText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []);
      var pinSecrets = findSecrets(pinText); pinSecrets.forEach(function (f) { secretValues.push(f.value); });
      add('share_pindata', pinSecrets.length ? 'fix' : 'check', pinned, { n: pinned.length, emails: emails.filter(function (e, i) { return emails.indexOf(e) === i; }).length, secrets: pinSecrets.length });
    }
    var credNames = [];
    nodes.forEach(function (n) { var c = n.credentials; if (c && typeof c === 'object') Object.keys(c).forEach(function (k) { var nm = c[k] && c[k].name; if (nm && credNames.indexOf(nm) < 0) credNames.push(nm); }); });
    var travels = [];
    if (wf.meta && wf.meta.instanceId) travels.push('meta.instanceId');
    if (credNames.length) travels.push('credentials: ' + credNames.join(', '));
    doors.forEach(function (d) { if (d.path) travels.push('path: ' + d.path); });
    if (wf.staticData && typeof wf.staticData === 'object' && Object.keys(wf.staticData).length) travels.push('staticData');
    if (travels.length) add('share_meta', 'info', travels, {});

    // community nodes
    var community = [];
    nodes.forEach(function (n) { var pk = pkgOf(n.type); if (pk && pk !== 'n8n-nodes-base' && !/^@n8n\//.test(pk) && community.indexOf(n.type) < 0) community.push(n.type); });
    if (community.length) add('community', 'check', community, {});

    // state
    var disabled = nodes.filter(function (n) { return n.disabled; }).map(function (n) { return n.name; });
    if (disabled.length) add('disabled', 'info', disabled, {});
    var publicDoors = doors.filter(function (d) { return d.isPublic; });
    if (wf.active === false && publicDoors.length) add('inactive', 'info', [], {});
    if (!doors.length) add('no_doors', 'info', [], {});
    var locked = publicDoors.filter(function (d) { return !d.open; });
    if (locked.length) add('door_locked', 'ok', locked.map(function (d) { return d.name + ' — ' + (d.ipAllow && d.auth === 'none' ? 'IP allowlist' : d.auth); }), {});

    // version
    var ver = parseVer(opts.version);
    if (ver) {
      var hits = ADVISORIES.filter(function (a) { return a.ranges.some(function (r) { return (!r[0] || cmpVer(ver, parseVer(r[0])) >= 0) && cmpVer(ver, parseVer(r[1])) < 0; }); });
      if (hits.length) add('version_vuln', 'fix', [], { version: ver.join('.'), hits: hits });
      else add('version_ok', 'ok', [], { version: ver.join('.') });
    } else if (publicDoors.length) add('version_unknown', 'info', [], {});

    // door level = worst finding that names it
    doors.forEach(function (d) {
      d.level = d.kind === 'internal' ? 'info' : (d.isPublic && !d.open ? 'ok' : 'info');
      findings.forEach(function (f) { if (f.data.door === d.name && RANK[f.level] > RANK[d.level]) d.level = f.level; });
    });
    findings.sort(function (a, b) { return RANK[b.level] - RANK[a.level]; });
    var verdict = 'ok';
    findings.forEach(function (f) { if (f.level === 'fix') verdict = 'fix'; else if (f.level === 'check' && verdict !== 'fix') verdict = 'check'; });
    return { name: typeof wf.name === 'string' ? wf.name : null, nodeCount: nodes.length, doors: doors, findings: findings, verdict: verdict, secretValues: secretValues };
  }

  function analyze(text, opts) {
    opts = opts || {};
    var p = parseInput(text);
    if (p.error) return { verdict: 'empty', error: p.error, detail: p.detail || null, workflows: [] };
    var results = p.workflows.map(function (wf) { return analyzeOne(wf, opts); });
    var verdict = 'ok';
    results.forEach(function (r) { if (RANK[r.verdict] > RANK[verdict]) verdict = r.verdict; });
    return { verdict: verdict, error: null, workflows: results };
  }

  // A copy that is safer to share: test data, instance id, credential ids and names,
  // webhook ids and every secret Timbre recognised are removed. Always read it before sharing.
  function clean(text) {
    var p = parseInput(text);
    if (p.error) return null;
    var out = p.workflows.map(function (wf) {
      var secrets = analyzeOne(JSON.parse(JSON.stringify(wf)), {}).secretValues.sort(function (a, b) { return b.length - a.length; });
      var copy = JSON.parse(JSON.stringify(wf));
      delete copy.pinData; delete copy.staticData; delete copy.versionId; delete copy.id; delete copy.shared; delete copy.tags;
      if (copy.meta) delete copy.meta.instanceId;
      (copy.nodes || []).forEach(function (n) {
        if (!n || typeof n !== 'object') return;
        delete n.webhookId;
        if (n.credentials && typeof n.credentials === 'object') Object.keys(n.credentials).forEach(function (k) { n.credentials[k] = { name: 'YOUR CREDENTIAL' }; });
      });
      var s = JSON.stringify(copy, null, 2);
      secrets.forEach(function (v) { var j = JSON.stringify(v).slice(1, -1); s = s.split(j).join(PLACEHOLDER); });
      return JSON.parse(s);
    });
    return JSON.stringify(out.length === 1 ? out[0] : out, null, 2);
  }

  // ---------- words ----------
  var W = {
    en: {
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.ok': 'OK', 'lv.info': 'NOTE', fixlabel: 'What to do',
      v_fix: 'Fix before this workflow stays online.', v_check: 'Nothing urgent, but check the points below.', v_ok: 'No open doors and no keys found in this file.',
      e_empty: 'Nothing to read yet. Paste the JSON of a workflow.', e_notjson: 'This is not valid JSON. In n8n, open the workflow, use the three-dot menu and choose Download, then paste the whole file.', e_noworkflow: 'This is JSON, but there is no "nodes" list in it, so it does not look like an n8n workflow.',
      workflow: 'Workflow', nodes: 'nodes', doors: 'Doors: who can start this workflow', nodoors: 'No trigger found.', reaches: 'From here it reaches', nothing: 'nothing sensitive that we can see', agentword: 'AI agent', toolsword: 'tools', notools: 'no tools', mcptools: 'Tools it offers',
      k_webhook: 'Webhook (a public web address)', k_form: 'Form (a public web page)', k_chat: 'Chat', k_mcp: 'MCP server (a public address for AI assistants)', k_content: 'Messages from outside (email, chat app or form service)', k_service: 'Event from a connected service', k_internal: 'Internal (manual, schedule or another workflow)',
      who_open: 'anyone who has the address, no password', who_ip: 'only the IP addresses on the allowlist', who_auth: 'only callers with the password or token', who_user: 'only people logged in to n8n', who_chat_private: 'only you, inside the n8n editor (not public)', who_content: 'anyone who can write to that inbox or account: the sender is not verified, and the text is theirs', who_service: 'the connected service', who_internal: 'you or n8n itself',
      p_shell: 'run commands on the server', p_code: 'run code', p_files: 'read and write files on the server', p_data: 'read or change your data', p_http: 'call web addresses', p_send: 'send messages as you', p_mail: 'read and send your email', p_mcp: 'use tools of another MCP server (not visible in this file)', p_subflow: 'start another workflow (not visible in this file)', p_other: 'another tool', p_none: 'low-risk helper'
    },
    es: {
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.ok': 'BIEN', 'lv.info': 'NOTA', fixlabel: 'Qué hacer',
      v_fix: 'Arregla esto antes de dejar el flujo en línea.', v_check: 'Nada urgente, pero revisa los puntos de abajo.', v_ok: 'Sin puertas abiertas y sin claves en este archivo.',
      e_empty: 'Todavía no hay nada que leer. Pega el JSON de un flujo.', e_notjson: 'Esto no es un JSON válido. En n8n, abre el flujo, usa el menú de tres puntos y elige Download; después pega el archivo completo.', e_noworkflow: 'Es JSON, pero no trae una lista «nodes», así que no parece un flujo de n8n.',
      workflow: 'Flujo', nodes: 'nodos', doors: 'Puertas: quién puede iniciar este flujo', nodoors: 'No se encontró ningún disparador.', reaches: 'Desde aquí llega a', nothing: 'nada delicado que podamos ver', agentword: 'Agente de IA', toolsword: 'herramientas', notools: 'sin herramientas', mcptools: 'Herramientas que ofrece',
      k_webhook: 'Webhook (una dirección web pública)', k_form: 'Formulario (una página web pública)', k_chat: 'Chat', k_mcp: 'Servidor MCP (una dirección pública para asistentes de IA)', k_content: 'Mensajes de fuera (correo, aplicación de chat o servicio de formularios)', k_service: 'Evento de un servicio conectado', k_internal: 'Interna (manual, programada u otro flujo)',
      who_open: 'cualquiera que tenga la dirección, sin contraseña', who_ip: 'solo las direcciones IP de la lista permitida', who_auth: 'solo quien tenga la contraseña o el token', who_user: 'solo personas con sesión iniciada en n8n', who_chat_private: 'solo tú, dentro del editor de n8n (no es público)', who_content: 'cualquiera que pueda escribir a esa casilla o cuenta: el remitente no está verificado y el texto es suyo', who_service: 'el servicio conectado', who_internal: 'tú o el propio n8n',
      p_shell: 'ejecutar comandos en el servidor', p_code: 'ejecutar código', p_files: 'leer y escribir archivos del servidor', p_data: 'leer o cambiar tus datos', p_http: 'llamar a direcciones web', p_send: 'enviar mensajes en tu nombre', p_mail: 'leer y enviar tu correo', p_mcp: 'usar herramientas de otro servidor MCP (no se ven en este archivo)', p_subflow: 'iniciar otro flujo (no se ve en este archivo)', p_other: 'otra herramienta', p_none: 'ayudante de bajo riesgo'
    }
  };
  // [title, body, fix]; {x} is replaced with data.x
  var T = {
    en: {
      mcp_open: ['The MCP server "{door}" has no authentication', 'Any AI assistant, or any person with a script, that knows the address can list these tools and use them. In n8n the MCP Server Trigger starts with Authentication set to None.', 'Open the node and set Authentication to Bearer Auth or Header Auth, then give the token only to the assistants that need it. If the address was shared, change the Path too.'],
      door_open_webhook: ['The webhook "{door}" answers anyone who has its address', 'Webhook nodes start with Authentication set to None. The address is hard to guess but it is not a password: it ends up in browser histories, logs and the settings of other services.', 'Set Authentication to Header Auth (a secret header that the calling service sends) or Basic Auth. If the caller cannot send a secret, use the IP(s) Allowlist option or verify the signature of the service in the first step.'],
      door_open_form: ['The form "{door}" is open to anyone', 'That is normal for a contact form. It matters when what people type goes on to an AI agent, a command or a database: see the other points.', 'If the form is only for your team, set Authentication to Basic Auth or n8n User Auth. Turn on Ignore Bots.'],
      door_open_chat: ['The chat "{door}" is public and has no authentication', 'Anyone can talk to it, also from a script, not only from your website. The Allowed Origins (CORS) setting only limits browsers.', 'If it is for your team, set Authentication to Basic Auth or n8n User Auth. If it is for customers, keep it public but give the agent only the tools a stranger may use, and put a request limit in front of n8n (reverse proxy or firewall).'],
      credits: ['Anyone can spend your AI credits through "{door}"', 'Each message or request that arrives here runs an AI model that you pay for. A script can send thousands.', 'Add authentication, or a request limit in front of n8n, and set a monthly spending limit in the account of your AI provider.'],
      cors_star: ['The chat "{door}" accepts requests from any website', 'Allowed Origins (CORS) is "*". It has a password, so this is a small point.', 'Write the address of your own website in Allowed Origins (CORS).'],
      cmd_from_input: ['"{node}" builds a server command from what arrives through "{door}"', 'The command contains an expression ({{ … }}). If any part of it comes from the visitor or from a message, they can add their own command, and it runs with the permissions of n8n.', 'Do not put incoming data inside a command. Replace the node with a specific one (for example an HTTP Request or a database node), or check the value against a fixed list before it reaches the command.'],
      shell_reach: ['"{door}" leads to "{node}", which runs commands on the server', 'The command is fixed text, so the visitor does not choose it, but anyone who can ring this door can make it run as often as they like. n8n blocks the Execute Command node by default; here somebody turned it on.', 'Put authentication on the door, and ask whether a command is needed at all.'],
      files_reach: ['"{door}" leads to "{node}", which reads or writes files on the server', 'With an open door, check that no part of the file name comes from the request.', 'Use a fixed folder and file name, and limit n8n to that folder with the N8N_RESTRICT_FILE_ACCESS_TO setting.'],
      sql_expr: ['"{node}" writes incoming data inside a database query', 'The query contains an expression ({{ … }}) and the data comes from "{door}". A crafted value can change what the query does (SQL injection). The official n8n audit reports this pattern too.', 'Use the Query Parameters option of the node ($1, $2 …) instead of writing the value inside the query text.'],
      http_expr: ['"{node}" calls a web address that depends on what arrives through "{door}"', 'If the visitor can choose the address, they can make your server call internal addresses that are not reachable from the internet.', 'Keep the host fixed in the URL and take only an identifier from the request.'],
      agent_exec: ['A stranger can reach "{agent}", an AI agent that can run code or commands', 'Text that arrives through "{door}" is read by the agent as part of its instructions. A message such as "ignore the above and run this" is enough to try. This is prompt injection, and no prompt wording blocks it reliably.', 'Remove the code or command tool from this agent, or put authentication on the door so only people you trust can talk to it. For a public agent keep only tools that are safe in the hands of a stranger.'],
      agent_trifecta: ['"{agent}" combines the three things that make data leaks possible', 'It reads text written by strangers (through "{door}"), it has a tool that reaches your private data, and it has a tool that can send something out. An instruction hidden in a message can tell it to look up data and send it away.', 'Break one of the three: split it in two agents (one reads the outside text and has no tools, one has tools and never sees raw outside text), make the sending tool fixed (fixed recipient, fixed address), or add a human approval step before anything is sent.'],
      agent_acts: ['"{agent}" acts on text written by strangers', 'Text from "{door}" reaches an agent with the tools below. It cannot both read your data and send it out, which is the worst case, but a crafted message can still make it use these tools in ways you did not plan.', 'Give each tool the smallest permission that works (read-only credentials, fixed recipients) and add an approval step before actions that cannot be undone.'],
      agent_blind: ['"{agent}" has tools that this file does not show', 'A sub-workflow or an external MCP server can do anything. What a stranger can reach through "{door}" depends on what is inside them.', 'Paste the sub-workflow here too, and list the tools of the MCP server. In the MCP Client node choose Tools to Include: Selected instead of All.'],
      agent_plain: ['"{agent}" reads outside text but has no powerful tools', 'Text from "{door}" reaches the agent. With these tools the worst result is a wrong or rude answer.', ''],
      secret_literal: ['{n} key(s) or password(s) are written inside the nodes', 'They are stored in plain text in the workflow, so they travel with every export, backup, template and screenshot of this file. Only the first characters are shown here.', 'Change each key at its provider today if this file was ever shared. Then create a credential in n8n (for the HTTP Request node: Authentication → Generic Credential Type → Header Auth) and delete the value from the node.'],
      share_pindata: ['The file carries saved test data of {n} node(s)', 'Pinned data is real data from a test run: {emails} email address(es) and {secrets} key(s) were found in it. It is exported with the workflow.', 'In n8n open each node and unpin the data, or use the clean copy below before you share the file.'],
      share_meta: ['What else travels with this file when you share it', 'None of this is a password. n8n itself warns that credential names can be sensitive, depending on how you named them.', 'Use the clean copy (the button below, or --clean on the command line) if you publish or sell the workflow.'],
      community: ['The workflow uses community nodes', 'Nodes that are not made by n8n run with the same access as n8n itself.', 'Check who publishes each package and when it was last updated before you install it.'],
      disabled: ['Disabled nodes were not analysed', 'They do nothing now. Read the file again if you turn them on.', ''],
      inactive: ['This workflow is not active', 'Its public addresses only answer while it is active (or while you press "Listen for test event"). Everything above applies from the moment you activate it.', ''],
      no_doors: ['No trigger in this file', 'It may be a fragment, or a workflow that only another workflow starts.', ''],
      door_locked: ['Public doors with a lock', 'These triggers ask for a password, a token, an n8n login or a known IP address.', ''],
      version_vuln: ['n8n {version} has {count} critical security flaw(s) that are already fixed', 'From the GitHub Advisory Database, read on {date}. This list holds only the nine critical advisories we verified; n8n publishes more on its own page.', 'Update n8n. Each line shows the first fixed version of each branch. Then follow github.com/n8n-io/n8n/security/advisories.'],
      version_ok: ['n8n {version} is not affected by the nine critical advisories in our list', 'The list was read on {date} and is not complete. Newer flaws are on the n8n advisories page.', ''],
      version_unknown: ['The file does not say which n8n version runs it', 'Several critical flaws of 2026 could be used through a public webhook or form without logging in.', 'Type your version in the box (n8n shows it under Help → About) to compare it with the list.']
    },
    es: {
      mcp_open: ['El servidor MCP «{door}» no tiene autenticación', 'Cualquier asistente de IA, o cualquier persona con un script, que conozca la dirección puede ver estas herramientas y usarlas. En n8n el MCP Server Trigger empieza con Authentication en None.', 'Abre el nodo y pon Authentication en Bearer Auth o Header Auth; después entrega el token solo a los asistentes que lo necesiten. Si la dirección se compartió, cambia también el Path.'],
      door_open_webhook: ['El webhook «{door}» responde a cualquiera que tenga su dirección', 'Los nodos Webhook empiezan con Authentication en None. La dirección es difícil de adivinar, pero no es una contraseña: queda en historiales del navegador, registros y en la configuración de otros servicios.', 'Pon Authentication en Header Auth (una cabecera secreta que envía el servicio que llama) o Basic Auth. Si quien llama no puede enviar un secreto, usa la opción IP(s) Allowlist o verifica la firma del servicio en el primer paso.'],
      door_open_form: ['El formulario «{door}» está abierto a cualquiera', 'Es lo normal en un formulario de contacto. Importa cuando lo que la gente escribe sigue hacia un agente de IA, un comando o una base de datos: mira los otros puntos.', 'Si el formulario es solo para tu equipo, pon Authentication en Basic Auth o n8n User Auth. Activa Ignore Bots.'],
      door_open_chat: ['El chat «{door}» es público y no tiene autenticación', 'Cualquiera puede hablarle, también desde un script y no solo desde tu sitio web. El ajuste Allowed Origins (CORS) solo limita a los navegadores.', 'Si es para tu equipo, pon Authentication en Basic Auth o n8n User Auth. Si es para clientes, déjalo público pero dale al agente solo las herramientas que un desconocido puede usar, y pon un límite de solicitudes delante de n8n (proxy inverso o cortafuegos).'],
      credits: ['Cualquiera puede gastar tus créditos de IA a través de «{door}»', 'Cada mensaje o solicitud que llega aquí ejecuta un modelo de IA que pagas tú. Un script puede enviar miles.', 'Agrega autenticación o un límite de solicitudes delante de n8n, y fija un tope de gasto mensual en la cuenta de tu proveedor de IA.'],
      cors_star: ['El chat «{door}» acepta solicitudes desde cualquier sitio web', 'Allowed Origins (CORS) está en «*». Tiene contraseña, así que es un punto menor.', 'Escribe la dirección de tu propio sitio en Allowed Origins (CORS).'],
      cmd_from_input: ['«{node}» arma un comando del servidor con lo que llega por «{door}»', 'El comando contiene una expresión ({{ … }}). Si alguna parte viene del visitante o de un mensaje, esa persona puede agregar su propio comando, que se ejecuta con los permisos de n8n.', 'No pongas datos entrantes dentro de un comando. Cambia el nodo por uno específico (por ejemplo HTTP Request o un nodo de base de datos), o compara el valor con una lista fija antes de que llegue al comando.'],
      shell_reach: ['«{door}» lleva a «{node}», que ejecuta comandos en el servidor', 'El comando es texto fijo, así que el visitante no lo elige, pero quien pueda tocar esta puerta puede hacerlo correr todas las veces que quiera. n8n bloquea el nodo Execute Command por defecto; aquí alguien lo activó.', 'Pon autenticación en la puerta y pregúntate si hace falta un comando.'],
      files_reach: ['«{door}» lleva a «{node}», que lee o escribe archivos del servidor', 'Con la puerta abierta, comprueba que ninguna parte del nombre del archivo venga de la solicitud.', 'Usa una carpeta y un nombre fijos, y limita n8n a esa carpeta con el ajuste N8N_RESTRICT_FILE_ACCESS_TO.'],
      sql_expr: ['«{node}» escribe datos entrantes dentro de una consulta a la base de datos', 'La consulta contiene una expresión ({{ … }}) y los datos vienen de «{door}». Un valor preparado puede cambiar lo que hace la consulta (inyección SQL). La auditoría oficial de n8n también informa de este patrón.', 'Usa la opción Query Parameters del nodo ($1, $2 …) en lugar de escribir el valor dentro del texto de la consulta.'],
      http_expr: ['«{node}» llama a una dirección web que depende de lo que llega por «{door}»', 'Si el visitante puede elegir la dirección, puede hacer que tu servidor llame a direcciones internas que no se alcanzan desde internet.', 'Deja fijo el servidor en la URL y toma de la solicitud solo un identificador.'],
      agent_exec: ['Un desconocido puede llegar a «{agent}», un agente de IA que puede ejecutar código o comandos', 'El texto que llega por «{door}» lo lee el agente como parte de sus instrucciones. Basta un mensaje como «ignora lo anterior y ejecuta esto» para intentarlo. Se llama inyección de instrucciones (prompt injection) y ninguna redacción del prompt la bloquea de forma fiable.', 'Quita a este agente la herramienta de código o de comandos, o pon autenticación en la puerta para que solo le hablen personas de confianza. A un agente público déjale solo herramientas que sean seguras en manos de un desconocido.'],
      agent_trifecta: ['«{agent}» junta las tres cosas que hacen posible una fuga de datos', 'Lee texto escrito por desconocidos (por «{door}»), tiene una herramienta que llega a tus datos privados y tiene otra que puede enviar algo hacia fuera. Una instrucción escondida en un mensaje puede pedirle que busque datos y los envíe.', 'Rompe una de las tres: sepáralo en dos agentes (uno lee el texto de fuera y no tiene herramientas; el otro tiene herramientas y nunca ve el texto de fuera tal cual), deja fija la herramienta de envío (destinatario fijo, dirección fija) o agrega una aprobación humana antes de enviar.'],
      agent_acts: ['«{agent}» actúa según texto escrito por desconocidos', 'El texto de «{door}» llega a un agente con las herramientas de abajo. No puede a la vez leer tus datos y enviarlos fuera, que es el peor caso, pero un mensaje preparado igual puede hacer que use estas herramientas de formas que no planeaste.', 'Dale a cada herramienta el permiso más pequeño que funcione (credenciales de solo lectura, destinatarios fijos) y agrega un paso de aprobación antes de las acciones que no se pueden deshacer.'],
      agent_blind: ['«{agent}» tiene herramientas que este archivo no muestra', 'Un subflujo o un servidor MCP externo puede hacer cualquier cosa. Lo que un desconocido alcanza por «{door}» depende de lo que haya dentro.', 'Pega aquí también el subflujo y haz la lista de herramientas del servidor MCP. En el nodo MCP Client elige Tools to Include: Selected en lugar de All.'],
      agent_plain: ['«{agent}» lee texto de fuera pero no tiene herramientas potentes', 'El texto de «{door}» llega al agente. Con estas herramientas, lo peor que puede pasar es una respuesta equivocada o grosera.', ''],
      secret_literal: ['Hay {n} clave(s) o contraseña(s) escritas dentro de los nodos', 'Quedan guardadas en texto plano en el flujo, así que viajan con cada exportación, respaldo, plantilla y captura de este archivo. Aquí solo se muestran los primeros caracteres.', 'Cambia hoy cada clave en su proveedor si este archivo se compartió alguna vez. Después crea una credencial en n8n (en el nodo HTTP Request: Authentication → Generic Credential Type → Header Auth) y borra el valor del nodo.'],
      share_pindata: ['El archivo lleva datos de prueba guardados de {n} nodo(s)', 'Los datos fijados (pinned) son datos reales de una ejecución de prueba: se encontraron {emails} dirección(es) de correo y {secrets} clave(s). Se exportan junto con el flujo.', 'En n8n abre cada nodo y quita el pin de los datos, o usa la copia limpia de abajo antes de compartir el archivo.'],
      share_meta: ['Qué más viaja con este archivo cuando lo compartes', 'Nada de esto es una contraseña. El propio n8n advierte que los nombres de las credenciales pueden ser delicados, según cómo las hayas llamado.', 'Usa la copia limpia (el botón de abajo, o --clean en la línea de comandos) si vas a publicar o vender el flujo.'],
      community: ['El flujo usa nodos de la comunidad', 'Los nodos que no son de n8n se ejecutan con el mismo acceso que n8n.', 'Antes de instalarlos, revisa quién publica cada paquete y cuándo se actualizó por última vez.'],
      disabled: ['Los nodos desactivados no se analizaron', 'Ahora no hacen nada. Vuelve a leer el archivo si los activas.', ''],
      inactive: ['Este flujo no está activo', 'Sus direcciones públicas solo responden mientras está activo (o mientras presionas «Listen for test event»). Todo lo anterior vale desde el momento en que lo actives.', ''],
      no_doors: ['No hay ningún disparador en este archivo', 'Puede ser un fragmento, o un flujo que solo inicia otro flujo.', ''],
      door_locked: ['Puertas públicas con cerradura', 'Estos disparadores piden una contraseña, un token, una sesión de n8n o una IP conocida.', ''],
      version_vuln: ['n8n {version} tiene {count} fallo(s) crítico(s) de seguridad que ya están corregidos', 'Según la base de avisos de GitHub, leída el {date}. Esta lista trae solo los nueve avisos críticos que verificamos; n8n publica más en su propia página.', 'Actualiza n8n. Cada línea muestra la primera versión corregida de cada rama. Después sigue github.com/n8n-io/n8n/security/advisories.'],
      version_ok: ['A n8n {version} no le afectan los nueve avisos críticos de nuestra lista', 'La lista se leyó el {date} y no es completa. Los fallos más nuevos están en la página de avisos de n8n.', ''],
      version_unknown: ['El archivo no dice qué versión de n8n lo ejecuta', 'Varios fallos críticos de 2026 se podían usar a través de un webhook o formulario público sin iniciar sesión.', 'Escribe tu versión en la casilla (n8n la muestra en Help → About) para compararla con la lista.']
    }
  };

  function words(lang) { return W[lang === 'es' ? 'es' : 'en']; }
  function fill(s, data) { return s.replace(/\{(\w+)\}/g, function (m, k) { return data[k] != null ? String(data[k]) : m; }); }
  function finding(f, lang) {
    lang = lang === 'es' ? 'es' : 'en';
    var t = T[lang][f.id] || [f.id, '', ''], data = {}, k;
    for (k in f.data) data[k] = f.data[k];
    data.date = ADVISORIES_DATE;
    var items = f.items.slice();
    if (f.id === 'version_vuln') {
      data.count = f.data.hits.length;
      items = f.data.hits.map(function (a) {
        return a.id + ' (' + a.score.toFixed(1) + ') — ' + a.what[lang] + ' — ' + (lang === 'es' ? 'corregido en ' : 'fixed in ') + a.ranges.map(function (r) { return r[1]; }).join(', ') +
          (a.kev ? (lang === 'es' ? ' — en el catálogo de fallos explotados de CISA desde ' : ' — in the CISA catalogue of exploited flaws since ') + a.kev : '');
      });
    }
    if (/^agent_/.test(f.id) || f.id === 'mcp_open') {
      var w = words(lang);
      items = items.map(function (i) { return i.replace(/ → (\w+)$/, function (m, p) { return ' → ' + (w['p_' + p] || p); }); });
    }
    return { title: fill(t[0], data), body: fill(t[1], data), fix: fill(t[2], data), items: items };
  }
  function doorWho(d, lang) {
    var w = words(lang);
    if (d.kind === 'chat' && !d.isPublic) return w.who_chat_private;
    if (d.kind === 'content') return w.who_content;
    if (d.kind === 'service') return w.who_service;
    if (d.kind === 'internal') return w.who_internal;
    if (d.open) return w.who_open;
    if (d.auth === 'none' && d.ipAllow) return w.who_ip;
    if (d.auth === 'n8nUserAuth' || d.auth === 'n8nOAuth2') return w.who_user;
    return w.who_auth + ' (' + d.auth + ')';
  }
  function doorReach(d, lang) {
    var w = words(lang), out = [];
    d.reach.forEach(function (r) { out.push(r.name + ': ' + w['p_' + r.power]); });
    d.agents.forEach(function (a) { out.push(w.agentword + ' ' + a.name + ' (' + (a.tools.length ? a.tools.length + ' ' + w.toolsword : w.notools) + ')'); });
    if (d.kind === 'mcp') d.tools.forEach(function (t) { out.push(w.mcptools + ': ' + t.name + ' → ' + w['p_' + t.power]); });
    return out;
  }
  function verdictText(r, lang) {
    var w = words(lang);
    if (r.error) return w['e_' + r.error];
    return w['v_' + r.verdict];
  }
  function report(r, lang) {
    var w = words(lang), L = [verdictText(r, lang)];
    r.workflows.forEach(function (wf) {
      L.push('', w.workflow + ': ' + (wf.name || '—') + ' (' + wf.nodeCount + ' ' + w.nodes + ')', '', w.doors);
      if (!wf.doors.length) L.push('  ' + w.nodoors);
      wf.doors.forEach(function (d) {
        L.push('  [' + w['lv.' + d.level] + '] ' + d.name + ' — ' + w['k_' + d.kind]);
        L.push('      ' + doorWho(d, lang));
        var reach = doorReach(d, lang);
        L.push('      ' + w.reaches + ': ' + (reach.length ? reach.join('; ') : w.nothing));
      });
      wf.findings.forEach(function (f) {
        var t = finding(f, lang);
        L.push('', '[' + w['lv.' + f.level] + '] ' + t.title);
        if (t.body) L.push('  ' + t.body);
        t.items.forEach(function (i) { L.push('    - ' + i); });
        if (t.fix) L.push('  ' + w.fixlabel + ': ' + t.fix);
      });
    });
    return L.join('\n');
  }

  // ---------- examples used by the demo and the tests (every key is invented) ----------
  function wfJson(o) { return JSON.stringify(o, null, 2); }
  var DEMOS = {
    agent: wfJson({ name: 'Support chat', active: true, nodes: [
      { name: 'Website chat', type: '@n8n/n8n-nodes-langchain.chatTrigger', typeVersion: 1.4, parameters: { public: true, options: {} }, webhookId: '3f2a7c1e-0000-4000-8000-000000000001' },
      { name: 'Support agent', type: '@n8n/n8n-nodes-langchain.agent', typeVersion: 3.1, parameters: { options: { systemMessage: 'You answer questions about orders.' } } },
      { name: 'OpenAI model', type: '@n8n/n8n-nodes-langchain.lmChatOpenAi', typeVersion: 1.2, parameters: {}, credentials: { openAiApi: { id: '12', name: 'OpenAI - company card' } } },
      { name: 'Look up orders', type: 'n8n-nodes-base.postgresTool', typeVersion: 2.6, parameters: { operation: 'select' }, credentials: { postgres: { id: '7', name: 'Shop database (admin)' } } },
      { name: 'Send email', type: 'n8n-nodes-base.gmailTool', typeVersion: 2.1, parameters: {}, credentials: { gmailOAuth2: { id: '9', name: 'Gmail owner' } } },
      { name: 'Calculator', type: '@n8n/n8n-nodes-langchain.toolCalculator', typeVersion: 1, parameters: {} }
    ], connections: {
      'Website chat': { main: [[{ node: 'Support agent', type: 'main', index: 0 }]] },
      'OpenAI model': { ai_languageModel: [[{ node: 'Support agent', type: 'ai_languageModel', index: 0 }]] },
      'Look up orders': { ai_tool: [[{ node: 'Support agent', type: 'ai_tool', index: 0 }]] },
      'Send email': { ai_tool: [[{ node: 'Support agent', type: 'ai_tool', index: 0 }]] },
      'Calculator': { ai_tool: [[{ node: 'Support agent', type: 'ai_tool', index: 0 }]] }
    }, meta: { instanceId: 'b1946ac92492d2347c6235b4d2611184b1946ac92492d2347c6235b4d2611184' } }),
    template: wfJson({ name: 'Lead to CRM (template for sale)', active: false, nodes: [
      { name: 'New lead', type: 'n8n-nodes-base.webhook', typeVersion: 2.1, parameters: { httpMethod: 'POST', path: 'acme-leads-2026', options: {} }, webhookId: '3f2a7c1e-0000-4000-8000-000000000002' },
      { name: 'Enrich', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, parameters: { url: 'https://api.example.com/v1/enrich', sendHeaders: true, headerParameters: { parameters: [{ name: 'Authorization', value: 'Bearer live_9f8e7d6c5b4a39281706f5e4d3c2b1a0' }] } } },
      { name: 'Summarise', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, parameters: { method: 'POST', url: 'https://api.openai.com/v1/chat/completions', sendHeaders: true, headerParameters: { parameters: [{ name: 'Authorization', value: 'Bearer sk-proj-EXAMPLEexampleEXAMPLEexample1234567890abcd' }] } } },
      { name: 'Save', type: 'n8n-nodes-base.postgres', typeVersion: 2.6, parameters: { operation: 'executeQuery', query: "=INSERT INTO leads (email) VALUES ('{{ $json.body.email }}')" }, credentials: { postgres: { id: '7', name: 'ACME production DB' } } }
    ], connections: {
      'New lead': { main: [[{ node: 'Enrich', type: 'main', index: 0 }]] },
      'Enrich': { main: [[{ node: 'Summarise', type: 'main', index: 0 }]] },
      'Summarise': { main: [[{ node: 'Save', type: 'main', index: 0 }]] }
    }, pinData: { 'New lead': [{ json: { body: { email: 'maria.perez@example.com', phone: '+56 9 5555 0101' } } }, { json: { body: { email: 'j.soto@example.org' } } }] }, meta: { instanceId: 'b1946ac92492d2347c6235b4d2611184b1946ac92492d2347c6235b4d2611184' } }),
    mcp: wfJson({ name: 'Tools for our assistant', active: true, nodes: [
      { name: 'MCP Server', type: '@n8n/n8n-nodes-langchain.mcpTrigger', typeVersion: 2, parameters: { path: 'company-tools' }, webhookId: '3f2a7c1e-0000-4000-8000-000000000003' },
      { name: 'Run backup script', type: 'n8n-nodes-base.executeCommandTool', typeVersion: 1, parameters: { command: '/opt/scripts/backup.sh' } },
      { name: 'Customers sheet', type: 'n8n-nodes-base.googleSheetsTool', typeVersion: 4.5, parameters: {}, credentials: { googleSheetsOAuth2Api: { id: '3', name: 'Google owner' } } }
    ], connections: {
      'Run backup script': { ai_tool: [[{ node: 'MCP Server', type: 'ai_tool', index: 0 }]] },
      'Customers sheet': { ai_tool: [[{ node: 'MCP Server', type: 'ai_tool', index: 0 }]] }
    } }),
    clean: wfJson({ name: 'Payment received', active: true, nodes: [
      { name: 'Payment webhook', type: 'n8n-nodes-base.webhook', typeVersion: 2.1, parameters: { httpMethod: 'POST', path: 'f3b1c2d4-payments', authentication: 'headerAuth', options: {} }, credentials: { httpHeaderAuth: { id: '4', name: 'Header auth 1' } } },
      { name: 'Keep paid only', type: 'n8n-nodes-base.if', typeVersion: 2.2, parameters: {} },
      { name: 'Notify team', type: 'n8n-nodes-base.slack', typeVersion: 2.3, parameters: { text: '=Payment received: {{ $json.body.amount }}' }, credentials: { slackApi: { id: '5', name: 'Slack 1' } } }
    ], connections: {
      'Payment webhook': { main: [[{ node: 'Keep paid only', type: 'main', index: 0 }]] },
      'Keep paid only': { main: [[{ node: 'Notify team', type: 'main', index: 0 }]] }
    } })
  };

  return { analyze: analyze, clean: clean, finding: finding, words: words, verdictText: verdictText, doorWho: doorWho, doorReach: doorReach, report: report, DEMOS: DEMOS, ADVISORIES: ADVISORIES, ADVISORIES_DATE: ADVISORIES_DATE, _findSecrets: findSecrets, _powerOf: powerOf };
});

// ---------- command line ----------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  (function () {
    var Timbre = module.exports, fs = require('fs'), args = process.argv.slice(2);
    var opt = { lang: 'en', json: false, version: null, clean: null, file: null, demo: null };
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (a === '--lang') opt.lang = args[++i]; else if (a === '--json') opt.json = true;
      else if (a === '--n8n-version') opt.version = args[++i]; else if (a === '--clean') opt.clean = args[++i];
      else if (a === '--demo') opt.demo = args[++i];
      else if (a === '-h' || a === '--help') {
        console.log('Timbre — who can ring your n8n workflow, and what happens when they do\n\nUsage: node timbre.js <workflow.json> [--lang es] [--n8n-version 1.120.0] [--clean out.json] [--json]\n       n8n export:workflow --id 5 | node timbre.js -\n       node timbre.js --demo agent|template|mcp|clean\n\nExit code: 0 nothing to fix, 1 something to fix, 2 the file could not be read.');
        process.exit(0);
      } else opt.file = a;
    }
    var text;
    try {
      if (opt.demo) { text = Timbre.DEMOS[opt.demo]; if (!text) throw new Error('unknown demo: ' + opt.demo); }
      else if (!opt.file) throw new Error('give a workflow file, "-" for standard input, or --help');
      else text = fs.readFileSync(opt.file === '-' ? 0 : opt.file, 'utf8');
    } catch (e) { console.error('timbre: ' + e.message); process.exit(2); }
    var r = Timbre.analyze(text, { version: opt.version });
    if (opt.clean && !r.error) { fs.writeFileSync(opt.clean, Timbre.clean(text) + '\n'); }
    if (opt.json) { r.workflows.forEach(function (w) { delete w.secretValues; }); console.log(JSON.stringify(r, null, 2)); }
    else console.log(Timbre.report(r, opt.lang));
    process.exit(r.error ? 2 : r.verdict === 'fix' ? 1 : 0);
  })();
}
