#!/usr/bin/env node
'use strict';
/*
 * Timbre — who can ring your n8n workflow, and what happens when they do.
 * Reads the JSON export of an n8n workflow, offline. Zero dependencies.
 * Node names, parameter names and defaults were read from the n8n source code
 * on 2026-12-03; 1.1 (2026-12-27) checks your n8n version against every advisory
 * n8n has published (advisories.js) and lists the nodes that n8n 3 removed.
 * See RESEARCH.md. MIT licence.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./advisories.js'));
  else root.Timbre = factory(root.TimbreAdvisories);
})(typeof self !== 'undefined' ? self : this, function (ADV) {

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

  // Every advisory n8n has published: advisories.js, rebuilt with build-advisories.js.
  var ADVISORIES = ADV.list, ADVISORIES_DATE = ADV.date;
  var SEV = { critical: 4, high: 3, medium: 2, low: 1 };
  var STALE_DAYS = 14;                                   // n8n publishes a security update about every two weeks

  // Nodes that fail on n8n 3, from docs.n8n.io/changelog/v30-breaking-changes (read 2026-12-27).
  // Internal names checked in the source of n8n 2.50.20. base = n8n-nodes-base, lc = the AI package.
  var NO_SUB = '';                                       // no direct replacement
  var REMOVED_V3 = {
    base: {
      'function': 'Code', functionItem: 'Code', itemLists: 'Split Out / Aggregate / Sort / Limit / Remove Duplicates / Summarize', cron: 'Schedule Trigger', interval: 'Schedule Trigger',
      htmlExtract: 'HTML', iCal: 'Convert to File', moveBinaryData: 'Convert to File / Extract from File', readBinaryFile: 'Read/Write Files from Disk', readBinaryFiles: 'Read/Write Files from Disk', writeBinaryFile: 'Read/Write Files from Disk',
      readPDF: 'Extract from File', workflowTrigger: 'n8n Trigger', orbit: NO_SUB, openAi: 'OpenAI (AI)', aiTransform: 'Code'
    },
    lc: {
      code: NO_SUB, openAiAssistant: 'OpenAI (AI)', lmOpenAi: 'OpenAI Chat Model', toolHttpRequest: 'HTTP Request (as a tool)', toolSerpApi: NO_SUB, manualChatTrigger: 'Chat Trigger', memoryChatRetriever: 'Chat Memory Manager',
      memoryMotorhead: NO_SUB, memoryZep: NO_SUB, documentBinaryInputLoader: 'Default Data Loader', documentJsonInputLoader: 'Default Data Loader', documentGithubLoader: 'Default Data Loader',
      vectorStoreInMemoryInsert: 'Simple Vector Store', vectorStoreInMemoryLoad: 'Simple Vector Store', vectorStorePineconeInsert: 'Pinecone Vector Store', vectorStorePineconeLoad: 'Pinecone Vector Store',
      vectorStoreSupabaseInsert: 'Supabase Vector Store', vectorStoreSupabaseLoad: 'Supabase Vector Store', vectorStoreZep: NO_SUB, vectorStoreZepInsert: NO_SUB, vectorStoreZepLoad: NO_SUB
    }
  };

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
  // The version of n8n has to be complete: 2.50 or "latest" do not say which fixes are in.
  function fullVer(v) { var m = /(?:^|[^\d.])(\d+\.\d+\.\d+)(?![\d.])/.exec(String(v == null ? '' : v)); return m ? parseVer(m[1]) : null; }
  function inRange(ver, r) { return (!r[0] || cmpVer(ver, parseVer(r[0])) >= 0) && cmpVer(ver, parseVer(r[1])) < 0; }

  // Which advisories cover this version. Some say only "< 2.41.4" and list no fix for 1.x: n8n does not say
  // whether 1.x has the flaw, so those go to "unclear" instead of being counted as holes.
  function advisoriesFor(ver) {
    var hits = [], unclear = [];
    ADVISORIES.forEach(function (a) {
      var r = a.ranges.filter(function (x) { return inRange(ver, x); })[0];
      if (!r) return;
      if (!r[0] && parseVer(r[1])[0] > Math.max(ver[0], 1)) unclear.push(a); else hits.push(a);
    });
    return { hits: hits, unclear: unclear };
  }
  // The nearest version of the same major line that leaves the fewest known flaws.
  function targetFor(ver) {
    var major = Math.max(ver[0], 1), best = null, seen = {};
    ADVISORIES.forEach(function (a) {
      a.ranges.forEach(function (r) {
        var v = parseVer(r[1]);
        if (v[0] !== major || seen[r[1]] || cmpVer(v, ver) < 0) return;
        seen[r[1]] = 1;
        var n = advisoriesFor(v).hits.length;
        if (!best || n < best.left || (n === best.left && cmpVer(v, best.ver) < 0)) best = { ver: v, left: n };
      });
    });
    return best ? { version: best.ver.join('.'), left: best.left } : null;
  }
  function touches(a, used) {
    return a.nodes.filter(function (n) { return used[n] || used[n + 'Tool']; });
  }
  function bySeverity(a, b) { return SEV[b.sev] - SEV[a.sev] || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0); }

  // Findings about the n8n that runs the workflow, not about one workflow.
  // used: { shortType: 1 } of the enabled nodes, or null when no workflow was given.
  function analyzeInstance(opts, used, publicDoors) {
    var findings = [], raw = String(opts.version == null ? '' : opts.version).trim(), ver = fullVer(raw);
    function add(id, level, data, list) { findings.push({ id: id, level: level, items: [], data: data || {}, list: list || null }); }
    if (!ver) {
      if (raw) add('version_tag', 'check', { version: raw.slice(0, 60) });
      else if (publicDoors) add('version_unknown', 'info');
      return { version: null, findings: findings };
    }
    var v = ver.join('.'), got = advisoriesFor(ver), hits = got.hits.sort(bySeverity), t = targetFor(ver);
    if (hits.length) {
      var serious = hits.filter(function (a) { return SEV[a.sev] >= 3; }).length;
      var n = function (s) { return hits.filter(function (a) { return a.sev === s; }).length; };
      var stuck = !t || t.version === v;     // nothing newer in this line
      add(stuck ? 'version_end' : ver[0] >= 3 ? 'version_vuln3' : 'version_vuln', serious || hits.some(function (a) { return a.anon; }) ? 'fix' : 'check', { version: v, count: hits.length, critical: n('critical'), high: n('high'), rest: n('medium') + n('low'), target: t && t.version, major: Math.max(ver[0], 1) });
      var kev = hits.filter(function (a) { return a.kev; });
      if (kev.length) add('version_kev', 'fix', { version: v }, kev);
      // no account needed: general flaws always; flaws of a node only if this workflow uses it
      var anon = hits.filter(function (a) { return a.anon && (!used || !a.nodes.length || touches(a, used).length); });
      if (anon.length) add('version_anon', 'fix', { count: anon.length }, anon);
      var mine = used ? hits.filter(function (a) { return anon.indexOf(a) < 0 && touches(a, used).length; }) : [];
      if (mine.length) add('version_nodes', 'check', { count: mine.length }, mine);
      var rest = hits.length - anon.length - mine.length;
      if (rest) add(used ? 'version_rest' : 'version_login', 'info', { count: rest }, used ? null : hits.filter(function (a) { return anon.indexOf(a) < 0; }));
    } else add('version_ok', 'ok', { version: v, total: ADVISORIES.length });
    if (ver[0] <= 1) { var two = targetFor([2, 0, 0]); add('version_v1', 'check', { unclear: got.unclear.length, left: t ? t.left : hits.length, two: two && two.version }); }
    var today = opts.today ? new Date(opts.today) : new Date(), days = Math.floor((today - new Date(ADVISORIES_DATE + 'T00:00:00Z')) / 864e5);
    if (days > STALE_DAYS) add('version_stale', 'check', { days: days });
    return { version: v, target: t && t.version, findings: findings };
  }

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

    // nodes that n8n 3 removed
    var gone = [];
    nodes.forEach(function (n) {
      if (n.disabled) return;
      var s = shortType(n.type), sub = null, pk = pkgOf(n.type), tv = typeof n.typeVersion === 'number' ? n.typeVersion : 1, p = n.parameters;
      var table = isLangchain(n.type) ? REMOVED_V3.lc : pk === 'n8n-nodes-base' ? REMOVED_V3.base : {};
      if (Object.prototype.hasOwnProperty.call(table, s)) sub = table[s] || 'none';
      else if (s === 'agent' && isLangchain(n.type) && tv < 2) sub = 'AI Agent 2+';
      else if (s === 'editImage' && pk === 'n8n-nodes-base' && tv < 2) sub = 'Edit Image 2';
      else if (s === 'executeWorkflow' && tv < 1.2 && (p.source === 'localFile' || p.source === 'url')) sub = 'Source: Database';
      if (sub) gone.push(n.name + ' — ' + s + (typeof n.typeVersion === 'number' ? ' v' + n.typeVersion : '') + ' ⇒ ' + sub);
      walkStrings(n.parameters, [], function (str) { if (str.indexOf('$getPairedItem') !== -1) gone.push(n.name + ' — $getPairedItem ⇒ $(…).item'); });
    });
    var major = (fullVer(opts.version) || [0])[0];
    if (gone.length) add(major >= 3 ? 'v3_gone' : 'v3_soon', 'check', gone.filter(function (g, i) { return gone.indexOf(g) === i; }), { n: gone.length });

    // door level = worst finding that names it
    doors.forEach(function (d) {
      d.level = d.kind === 'internal' ? 'info' : (d.isPublic && !d.open ? 'ok' : 'info');
      findings.forEach(function (f) { if (f.data.door === d.name && RANK[f.level] > RANK[d.level]) d.level = f.level; });
    });
    findings.sort(function (a, b) { return RANK[b.level] - RANK[a.level]; });
    var verdict = 'ok';
    findings.forEach(function (f) { if (f.level === 'fix') verdict = 'fix'; else if (f.level === 'check' && verdict !== 'fix') verdict = 'check'; });
    return { name: typeof wf.name === 'string' ? wf.name : null, nodeCount: nodes.length, doors: doors, findings: findings, used: usedTypes(nodes), verdict: verdict, secretValues: secretValues };
  }

  function usedTypes(nodes) { var u = {}; nodes.forEach(function (n) { if (!n.disabled) u[shortType(n.type)] = 1; }); return u; }

  function analyze(text, opts) {
    opts = opts || {};
    var p = parseInput(text);
    // a version on its own is enough for the version check
    if (p.error === 'empty' && String(opts.version == null ? '' : opts.version).trim()) {
      var only = analyzeInstance(opts, null, false);
      return { verdict: worst(only.findings, 'ok'), error: null, workflows: [], instance: only };
    }
    if (p.error) return { verdict: 'empty', error: p.error, detail: p.detail || null, workflows: [], instance: null };
    var results = p.workflows.map(function (wf) { return analyzeOne(wf, opts); });
    var used = {}, open = false, verdict = 'ok';
    results.forEach(function (r) {
      if (RANK[r.verdict] > RANK[verdict]) verdict = r.verdict;
      Object.keys(r.used).forEach(function (k) { used[k] = 1; });
      if (r.doors.some(function (d) { return d.isPublic; })) open = true;
      delete r.used;
    });
    var inst = analyzeInstance(opts, used, open);
    return { verdict: worst(inst.findings, verdict), error: null, workflows: results, instance: inst };
  }
  function worst(findings, from) { findings.forEach(function (f) { if (RANK[f.level] > RANK[from] && f.level !== 'info') from = f.level; }); return from; }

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
      v_fix: 'Fix before this workflow stays online.', v_check: 'Nothing urgent, but check the points below.', v_ok: 'No open doors and no keys found in this file.', vv_fix: 'Update n8n before anything else.', vv_check: 'Read the points below about your n8n version.', vv_ok: 'No published flaw covers this version.', instance: 'Your n8n version', noneword: 'no direct replacement', noacct: 'no account needed', more: 'more', touchword: 'node', warnkev: 'attacked in the real world, in the CISA catalogue since',
      sev_critical: 'critical', sev_high: 'high', sev_medium: 'medium', sev_low: 'low',
      e_empty: 'Nothing to read yet. Paste the JSON of a workflow, or type your n8n version.', e_notjson: 'This is not valid JSON. In n8n, open the workflow, use the three-dot menu and choose Download, then paste the whole file.', e_noworkflow: 'This is JSON, but there is no "nodes" list in it, so it does not look like an n8n workflow.',
      workflow: 'Workflow', nodes: 'nodes', doors: 'Doors: who can start this workflow', nodoors: 'No trigger found.', reaches: 'From here it reaches', nothing: 'nothing sensitive that we can see', agentword: 'AI agent', toolsword: 'tools', notools: 'no tools', mcptools: 'Tools it offers',
      k_webhook: 'Webhook (a public web address)', k_form: 'Form (a public web page)', k_chat: 'Chat', k_mcp: 'MCP server (a public address for AI assistants)', k_content: 'Messages from outside (email, chat app or form service)', k_service: 'Event from a connected service', k_internal: 'Internal (manual, schedule or another workflow)',
      who_open: 'anyone who has the address, no password', who_ip: 'only the IP addresses on the allowlist', who_auth: 'only callers with the password or token', who_user: 'only people logged in to n8n', who_chat_private: 'only you, inside the n8n editor (not public)', who_content: 'anyone who can write to that inbox or account: the sender is not verified, and the text is theirs', who_service: 'the connected service', who_internal: 'you or n8n itself',
      p_shell: 'run commands on the server', p_code: 'run code', p_files: 'read and write files on the server', p_data: 'read or change your data', p_http: 'call web addresses', p_send: 'send messages as you', p_mail: 'read and send your email', p_mcp: 'use tools of another MCP server (not visible in this file)', p_subflow: 'start another workflow (not visible in this file)', p_other: 'another tool', p_none: 'low-risk helper'
    },
    es: {
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.ok': 'BIEN', 'lv.info': 'NOTA', fixlabel: 'Qué hacer',
      v_fix: 'Arregla esto antes de dejar el flujo en línea.', v_check: 'Nada urgente, pero revisa los puntos de abajo.', v_ok: 'Sin puertas abiertas y sin claves en este archivo.', vv_fix: 'Actualiza n8n antes que nada.', vv_check: 'Lee los puntos de abajo sobre tu versión de n8n.', vv_ok: 'Ningún fallo publicado afecta a esta versión.', instance: 'Tu versión de n8n', noneword: 'sin reemplazo directo', noacct: 'sin cuenta', more: 'más', touchword: 'nodo', warnkev: 'usado en ataques reales, en el catálogo de CISA desde',
      sev_critical: 'crítico', sev_high: 'alto', sev_medium: 'medio', sev_low: 'bajo',
      e_empty: 'Todavía no hay nada que leer. Pega el JSON de un flujo o escribe tu versión de n8n.', e_notjson: 'Esto no es un JSON válido. En n8n, abre el flujo, usa el menú de tres puntos y elige Download; después pega el archivo completo.', e_noworkflow: 'Es JSON, pero no trae una lista «nodes», así que no parece un flujo de n8n.',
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
      version_vuln: ['n8n {version} has {count} published security flaws that are already fixed', '{critical} critical, {high} high, {rest} medium or low, out of all the advisories published for n8n up to {date}.', 'Update to {target} or later, inside your own line ({major}.x). First make a backup of the database and the encryption key. With Docker, write the number in the image name, n8nio/n8n:{target}; with npm, n8n@{target}. Avoid the Docker tags "latest" and "stable": since 1 December 2026 they install n8n 3, and from there you can only go back by restoring a backup.'],
      version_vuln3: ['n8n {version} has {count} published security flaws that are already fixed', '{critical} critical, {high} high, {rest} medium or low, out of all the advisories published for n8n up to {date}.', 'Make a backup and update to {target} or later: with Docker, n8nio/n8n:{target}.'],
      version_end: ['n8n {version} has {count} published security flaws and no newer 1.x to fix them', '{critical} critical, {high} high, {rest} medium or low. n8n fixed them only in later lines.', 'The next step is 2.x: see the point about n8n 1.x below.'],
      version_kev: ['This version has a flaw that has been used in real attacks', '', 'Update today. If your n8n was reachable from the internet with this version, also change the passwords and keys stored in it.'],
      version_anon: ['{count} of them can be used without an account on your n8n', 'These come first: n8n rates them as needing no account. Titles are the ones n8n publishes.', 'Updating fixes them. Until then, keep n8n off the public internet or allow only the addresses you know.'],
      version_nodes: ['{count} more are in nodes that this workflow uses', 'They need an account with permission to edit workflows. In our reading, if you are the only person with an account the risk is lower, but a stolen password or a workflow copied from the internet can bring it in.', 'Updating fixes them. Check who has an account under Settings → Users.'],
      version_rest: ['The other {count} are not about nodes in this file', 'They need an account, or they are in nodes this file does not use. Other workflows of yours may use them.', ''],
      version_login: ['The other {count} need an account on your n8n', 'In our reading, if you are the only person with an account the risk is lower, but a stolen password is enough to use them.', 'Updating fixes them. Paste a workflow above to see which ones are in nodes you use.'],
      version_ok: ['None of the {total} advisories we have covers n8n {version}', 'The list was read on {date}. n8n publishes new ones about every two weeks.', 'Check again after each bulletin at community.n8n.io, in the Security Advisories category.'],
      version_v1: ['n8n 1.x stops receiving fixes on 31 January 2027', 'n8n says so in its version 3 announcement. Even the newest 1.x keeps {left} known flaws that were fixed only in 2.x. Another {unclear} advisories list fixes only for 2.x or 3.x, and do not say whether 1.x has the flaw. The tag "1" on Docker Hub is not a safe shortcut: on 27 December 2026 it still pointed to an image from 25 March.', 'Plan the move to 2.x now, to {two} or later, with a backup first. There is no direct path from 1.x to 3.x.'],
      version_stale: ['This list of flaws is {days} days old', 'n8n publishes a security update about every two weeks, so there are probably newer ones that Timbre does not know.', 'Look at github.com/n8n-io/n8n/security/advisories, or run "node build-advisories.js" to refresh the list.'],
      version_tag: ['"{version}" is not a full version number', 'It takes three numbers to know which fixes are in. Names such as latest, stable or 2 change what they install over time, so they do not say what is running now.', 'In n8n open Help → About, or run "n8n --version" on the server, and type the number (for example 2.50.19).'],
      version_unknown: ['The file does not say which n8n version runs it', 'Several flaws of 2026 could be used through a public webhook or form without logging in.', 'Type your version in the box (n8n shows it under Help → About) to compare it with every advisory n8n has published.'],
      v3_soon: ['Before you move to n8n 3: {n} thing(s) in this workflow stop working', 'n8n 3 removed them. An active workflow that uses a removed node does not start again after the update, so its triggers go silent. After the arrow, what n8n recommends instead.', 'Stay on 2.x (it gets security fixes until at least 1 December 2027) until Settings → Migration Report is clean. Then make a backup: there is no way back from 3 to 2.'],
      v3_gone: ['{n} thing(s) in this workflow do not work on n8n 3', 'n8n 3 removed them, and a workflow that uses a removed node does not start. After the arrow, what n8n recommends instead.', 'Replace them, then activate the workflow again and test it.']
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
      version_vuln: ['n8n {version} tiene {count} fallos de seguridad publicados que ya están corregidos', '{critical} críticos, {high} altos y {rest} medios o bajos, entre todos los avisos publicados sobre n8n hasta el {date}.', 'Actualiza a {target} o posterior, dentro de tu misma línea ({major}.x). Antes haz un respaldo de la base de datos y de la clave de cifrado. Con Docker, escribe el número en el nombre de la imagen, n8nio/n8n:{target}; con npm, n8n@{target}. Evita las etiquetas «latest» y «stable» de Docker: desde el 1 de diciembre de 2026 instalan n8n 3, y de ahí solo se vuelve restaurando un respaldo.'],
      version_vuln3: ['n8n {version} tiene {count} fallos de seguridad publicados que ya están corregidos', '{critical} críticos, {high} altos y {rest} medios o bajos, entre todos los avisos publicados sobre n8n hasta el {date}.', 'Haz un respaldo y actualiza a {target} o posterior: con Docker, n8nio/n8n:{target}.'],
      version_end: ['n8n {version} tiene {count} fallos de seguridad publicados y ninguna 1.x más nueva los corrige', '{critical} críticos, {high} altos y {rest} medios o bajos. n8n los corrigió solo en líneas posteriores.', 'El siguiente paso es 2.x: mira abajo el punto sobre n8n 1.x.'],
      version_kev: ['Esta versión tiene un fallo que ya se usó en ataques reales', '', 'Actualiza hoy. Si tu n8n se podía abrir desde internet con esta versión, cambia también las contraseñas y claves guardadas en él.'],
      version_anon: ['{count} de ellos se pueden usar sin tener cuenta en tu n8n', 'Van primero: n8n los califica como fallos que no requieren cuenta. Los títulos son los que publica n8n, en inglés.', 'Se corrigen al actualizar. Mientras tanto, no dejes n8n abierto a internet o permite solo las direcciones que conoces.'],
      version_nodes: ['Otros {count} están en nodos que usa este flujo', 'Requieren una cuenta con permiso para editar flujos. A nuestro juicio, si eres la única persona con cuenta el riesgo es menor, pero una contraseña robada o un flujo copiado de internet puede traerlo.', 'Se corrigen al actualizar. Revisa quién tiene cuenta en Settings → Users.'],
      version_rest: ['Los otros {count} no tratan de nodos de este archivo', 'Requieren una cuenta o están en nodos que este archivo no usa. Otros flujos tuyos pueden usarlos.', ''],
      version_login: ['Los otros {count} requieren una cuenta en tu n8n', 'A nuestro juicio, si eres la única persona con cuenta el riesgo es menor, pero basta una contraseña robada para usarlos.', 'Se corrigen al actualizar. Pega un flujo arriba para ver cuáles están en nodos que usas.'],
      version_ok: ['Ninguno de los {total} avisos que tenemos afecta a n8n {version}', 'La lista se leyó el {date}. n8n publica avisos nuevos cada dos semanas, más o menos.', 'Vuelve a revisar después de cada boletín en community.n8n.io, categoría Security Advisories.'],
      version_v1: ['n8n 1.x deja de recibir correcciones el 31 de enero de 2027', 'Lo dice n8n en el anuncio de la versión 3. Hasta la 1.x más nueva conserva {left} fallos conocidos que solo se corrigieron en 2.x. Hay {unclear} avisos más que solo traen corrección para 2.x o 3.x y no aclaran si 1.x tiene el fallo. La etiqueta «1» de Docker Hub no es un atajo seguro: el 27 de diciembre de 2026 seguía apuntando a una imagen del 25 de marzo.', 'Planifica ya el paso a 2.x, a la {two} o posterior, con un respaldo antes. No hay camino directo de 1.x a 3.x.'],
      version_stale: ['Esta lista de fallos tiene {days} días', 'n8n publica un boletín de seguridad cada dos semanas, más o menos, así que probablemente hay fallos nuevos que Timbre no conoce.', 'Mira github.com/n8n-io/n8n/security/advisories o ejecuta «node build-advisories.js» para renovar la lista.'],
      version_tag: ['«{version}» no es un número de versión completo', 'Hacen falta los tres números para saber qué correcciones trae. Nombres como latest, stable o 2 cambian lo que instalan con el tiempo, así que no dicen qué está funcionando ahora.', 'En n8n abre Help → About, o ejecuta «n8n --version» en el servidor, y escribe el número (por ejemplo 2.50.19).'],
      version_unknown: ['El archivo no dice qué versión de n8n lo ejecuta', 'Varios fallos de 2026 se podían usar a través de un webhook o formulario público sin iniciar sesión.', 'Escribe tu versión en la casilla (n8n la muestra en Help → About) para compararla con todos los avisos que ha publicado n8n.'],
      v3_soon: ['Antes de pasar a n8n 3: {n} cosa(s) de este flujo dejan de funcionar', 'n8n 3 las quitó. Un flujo activo que usa un nodo retirado no vuelve a arrancar después de actualizar, y sus disparadores quedan en silencio. Después de la flecha, lo que n8n recomienda en su lugar.', 'Quédate en 2.x (recibe correcciones de seguridad al menos hasta el 1 de diciembre de 2027) hasta que Settings → Migration Report salga limpio. Después haz un respaldo: de la 3 no se vuelve a la 2.'],
      v3_gone: ['{n} cosa(s) de este flujo no funcionan en n8n 3', 'n8n 3 las quitó, y un flujo que usa un nodo retirado no arranca. Después de la flecha, lo que n8n recomienda en su lugar.', 'Cámbialas, vuelve a activar el flujo y pruébalo.']
    }
  };

  var MAX_LIST = 12;   // advisories shown per group
  function words(lang) { return W[lang === 'es' ? 'es' : 'en']; }
  function fill(s, data) { return s.replace(/\{(\w+)\}/g, function (m, k) { return data[k] != null ? String(data[k]) : m; }); }
  function finding(f, lang) {
    lang = lang === 'es' ? 'es' : 'en';
    var t = T[lang][f.id] || [f.id, '', ''], data = {}, k;
    for (k in f.data) data[k] = f.data[k];
    data.date = ADVISORIES_DATE;
    var items = f.items.slice();
    if (f.list) {
      var ww = words(lang), shown = f.list.slice(0, f.full ? f.list.length : MAX_LIST);
      items = shown.map(function (a) {
        return '[' + ww['sev_' + a.sev] + '] ' + a.title + ' — ' + a.id + (a.nodes.length && a.nodes.length < 4 ? ' — ' + ww.touchword + ': ' + a.nodes.join(', ') : '') + (a.kev ? ' — ' + ww.warnkev + ' ' + a.kev : '');
      });
      if (f.list.length > shown.length) items.push('+ ' + (f.list.length - shown.length) + ' ' + ww.more);
    }
    if (/^v3_/.test(f.id)) items = items.map(function (i) { return i.replace(/ ⇒ none$/, ' ⇒ ' + words(lang).noneword); });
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
    return w[(r.workflows.length ? 'v_' : 'vv_') + r.verdict];
  }
  function report(r, lang) {
    var w = words(lang), L = [verdictText(r, lang)];
    function print(f) {
      var t = finding(f, lang);
      L.push('', '[' + w['lv.' + f.level] + '] ' + t.title);
      if (t.body) L.push('  ' + t.body);
      t.items.forEach(function (i) { L.push('    - ' + i); });
      if (t.fix) L.push('  ' + w.fixlabel + ': ' + t.fix);
    }
    if (r.instance && r.instance.findings.length) { L.push('', w.instance + (r.instance.version ? ': ' + r.instance.version : '')); r.instance.findings.forEach(print); }
    r.workflows.forEach(function (wf) {
      L.push('', w.workflow + ': ' + (wf.name || '—') + ' (' + wf.nodeCount + ' ' + w.nodes + ')', '', w.doors);
      if (!wf.doors.length) L.push('  ' + w.nodoors);
      wf.doors.forEach(function (d) {
        L.push('  [' + w['lv.' + d.level] + '] ' + d.name + ' — ' + w['k_' + d.kind]);
        L.push('      ' + doorWho(d, lang));
        var reach = doorReach(d, lang);
        L.push('      ' + w.reaches + ': ' + (reach.length ? reach.join('; ') : w.nothing));
      });
      wf.findings.forEach(print);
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

  return { analyze: analyze, clean: clean, finding: finding, words: words, verdictText: verdictText, doorWho: doorWho, doorReach: doorReach, report: report, DEMOS: DEMOS, ADVISORIES: ADVISORIES, ADVISORIES_DATE: ADVISORIES_DATE, REMOVED_V3: REMOVED_V3, _advisoriesFor: function (v) { return advisoriesFor(parseVer(v)); }, _findSecrets: findSecrets, _powerOf: powerOf };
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
        console.log('Timbre — who can ring your n8n workflow, and what happens when they do\n\nUsage: node timbre.js <workflow.json> [--lang es] [--n8n-version 1.120.0] [--clean out.json] [--json]\n       node timbre.js --n8n-version 2.49.9          (check a version on its own)\n       n8n export:workflow --id 5 | node timbre.js -\n       node timbre.js --demo agent|template|mcp|clean\n\nExit code: 0 nothing to fix, 1 something to fix, 2 the file could not be read.');
        process.exit(0);
      } else opt.file = a;
    }
    var text;
    try {
      if (opt.demo) { text = Timbre.DEMOS[opt.demo]; if (!text) throw new Error('unknown demo: ' + opt.demo); }
      else if (!opt.file && opt.version) text = '';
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
