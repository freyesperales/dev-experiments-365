#!/usr/bin/env node
/* Mirilla — which browser extensions can read your AI chats, your mail and your bank?
   Reads the extension settings Chrome, Edge and Brave keep on disk. Offline, zero dependencies. MIT. */
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var REPORTED = NODE ? require('./reported.js') : root.MirillaReported;
  var ID = /^[a-p]{32}$/, LIST_DATE = '2026-12-31';
  var GROUPS = {
    ai: ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com', 'chat.deepseek.com', 'www.perplexity.ai', 'grok.com', 'www.meta.ai'],
    mail: ['mail.google.com', 'docs.google.com', 'drive.google.com', 'outlook.live.com', 'outlook.office.com', 'outlook.cloud.microsoft'],
    whatsapp: ['web.whatsapp.com']
  };
  var ANYSITE = 'a-site-nobody-lists.example';
  var STORES = /^https:\/\/(clients2\.google\.com\/service\/update2\/crx|edge\.microsoft\.com\/extensionwebstorebase\/)/i;
  var AINAME = /(^|[^a-z])(ai|ia|llm|llama|grok|xai)([^a-z]|$)|gpt|claude|gemini|copilot|deepseek|perplexity|openai|chatbot|mistral/i;
  var LEVELS = ['ok', 'info', 'check', 'limit', 'remove'];
  var MAX_JSON = 60e6, MAX_RULES = 5e6;

  /* ---------- small helpers ---------- */
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function strs(x) { return arr(x).filter(function (s) { return typeof s === 'string'; }); }
  function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim().slice(0, n || 90); }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function parseJSON(text) {
    var t = String(text || '').replace(/^\ufeff/, '');
    if (t.length > MAX_JSON) return null;
    try { return JSON.parse(t); } catch (e) { /* Chrome accepts whole-line comments in a manifest */ }
    try { return JSON.parse(t.replace(/^\s*\/\/.*$/gm, '')); } catch (e) { return null; }
  }
  function cmpVersion(a, b) {
    var x = String(a).split(/[._]/).map(Number), y = String(b).split(/[._]/).map(Number);
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
    return 0;
  }
  function cleanSites(text) {
    return uniq(String(text || '').split(/[\s,;]+/).map(function (s) {
      return s.toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^\*\./, '').replace(/[/:?#].*$/, '').replace(/^www\./, '').replace(/\.$/, '');
    }).filter(function (s) { return /^[^\s."'<>\\]+(\.[^\s."'<>\\]+)+$/.test(s); })).slice(0, 20);
  }

  /* ---------- match patterns: https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns ---------- */
  function isHost(p) { return p === '<all_urls>' || /^[a-z*-]+:\/\//i.test(p); }
  function covers(pattern, host) {
    if (pattern === '<all_urls>') return true;
    var m = /^(\*|https):\/\/([^/]+)(\/.*)?$/i.exec(pattern); if (!m) return false;
    var h = m[2].toLowerCase().replace(/:(\d+|\*)$/, '');
    if (h === '*') return true;
    if (h.slice(0, 2) === '*.') { var b = h.slice(2); return host === b || host.slice(-b.length - 1) === '.' + b; }
    return h === host;
  }
  function covered(list, host) { return list.some(function (p) { return covers(p, host); }); }

  /* ---------- reading one extension ---------- */
  function fromManifest(m) {
    m = obj(m);
    var perms = strs(m.permissions), hosts = strs(m.host_permissions).concat(perms.filter(isHost));
    var scripts = arr(m.content_scripts).map(function (c) { c = obj(c); return { matches: strs(c.matches), not: strs(c.exclude_matches).filter(function (p) { return /\/\*$/.test(p); }) }; });
    return { apis: perms.filter(function (p) { return !isHost(p); }), hosts: hosts, scripts: scripts, later: strs(m.optional_host_permissions).concat(strs(m.optional_permissions)) };
  }
  function permSet(p) {
    p = obj(p);
    return { apis: arr(p.api).map(function (a) { return typeof a === 'string' ? a : Object.keys(obj(a))[0]; }).filter(Boolean), hosts: strs(p.explicit_host), scripts: strs(p.scriptable_host) };
  }
  function build(id, m) {
    var f = fromManifest(m), e = { id: id || '', name: clean(m.name) || id || '?', version: clean(m.version, 30), apis: f.apis, hosts: f.hosts, scripts: f.scripts, later: f.later, granted: [], withheld: null, enabled: null, reasons: [], location: null, incognito: null, update: clean(m.update_url, 200), theme: !!m.theme, rules: [], unread: 0, seen: 'manifest', profile: '' };
    return e;
  }
  /* "Secure Preferences" (Windows) or "Preferences" (Mac, Linux): extensions.settings.<id> */
  function readPrefs(d, profile) {
    var s = obj(obj(obj(d).extensions).settings), out = [];
    Object.keys(s).forEach(function (id) {
      var v = obj(s[id]), m = obj(v.manifest);
      if (!ID.test(id) || v.location === 5 || v.location === 10) return;            // parts of the browser itself
      if (!has(v, 'manifest') && !has(v, 'active_permissions') && !has(v, 'granted_permissions')) return; // leftovers of something removed
      var e = build(id, m), a = has(v, 'active_permissions') ? permSet(v.active_permissions) : null, g = permSet(v.runtime_granted_permissions);
      if (a) {
        e.apis = uniq(a.apis); e.hosts = a.hosts;
        // The manifest knows the excluded pages; without it, the list of script pages is used as is.
        if (!e.scripts.length && a.scripts.length) e.scripts = [{ matches: a.scripts, not: [] }];
      }
      if (!m.name) e.name = clean(String(v.path || '').split(/[\\/]/).pop()) || id;
      e.withheld = v.withholding_permissions === true; e.granted = g.hosts.concat(g.scripts);
      e.reasons = Array.isArray(v.disable_reasons) ? v.disable_reasons : typeof v.disable_reasons === 'number' ? [1, 2, 4, 8, 256, 512, 1024, 65536].filter(function (b) { return v.disable_reasons & b; }) : [];
      if (v.disable_reasons && !Array.isArray(v.disable_reasons) && !e.reasons.length) e.reasons = [v.disable_reasons];
      e.enabled = !(e.reasons.length || v.state === 0);
      e.location = typeof v.location === 'number' ? v.location : null; e.incognito = v.incognito === true;
      e.seen = 'settings'; e.profile = profile || ''; out.push(e);
    });
    return out;
  }
  /* Rules that take security headers off other sites (declarativeNetRequest modifyHeaders) */
  function stripping(rules) {
    var hit = { headers: [], any: false, forged: false };
    arr(rules).forEach(function (r) {
      var a = obj(obj(r).action), c = obj(obj(r).condition); if (a.type !== 'modifyHeaders') return;
      var names = arr(a.responseHeaders).filter(function (h) { return /^(remove|set)$/.test(obj(h).operation) && /^(content-security-policy(-report-only)?|x-frame-options)$/i.test(obj(h).header); }).map(function (h) { return h.header.toLowerCase(); });
      var forged = arr(a.requestHeaders).some(function (h) { return obj(h).operation === 'set' && /^sec-fetch-site$/i.test(obj(h).header); });
      if (!names.length && !forged) return;
      hit.headers = uniq(hit.headers.concat(names)); hit.forged = hit.forged || forged;
      var limited = arr(c.requestDomains).length || arr(c.domains).length || arr(c.initiatorDomains).length || arr(c.tabIds).length || c.regexFilter || (c.urlFilter && !/^(\*|\|?\*:\/\/\*\/?\*?|\|?https?:?\/?\/?\*?\/?\*?|\|\|\*?)$/.test(c.urlFilter));
      if (!limited) hit.any = true;
    });
    return hit.headers.length || hit.forged ? hit : null;
  }
  /* files: [{path, size, read()}] from a folder picker or from disk */
  async function readFiles(files) {
    var found = Object.create(null), out = [], bare = {};
    files.forEach(function (f) {
      var p = f.path.replace(/\\/g, '/'), m = /^(.*?)(?:^|\/)([a-p]{32})\/([^/]+)\/(.+)$/.exec(p), k, v;
      if (m) { k = m[1] + '|' + m[2]; found[k] = found[k] || { id: m[2], profile: m[1].replace(/\/?Extensions$/, '').split('/').pop(), versions: Object.create(null) }; v = found[k].versions[m[3]] = found[k].versions[m[3]] || Object.create(null); v[m[4]] = f; }
      else bare[p] = f;
    });
    Object.keys(bare).forEach(function (p) {           // one extension's own folder, without the id in the path
      if (!/(^|\/)manifest\.json$/.test(p)) return;
      var base = p.slice(0, -13), v = Object.create(null); Object.keys(bare).forEach(function (q) { if (q.indexOf(base) === 0) v[q.slice(base.length)] = bare[q]; });
      if (Object.keys(bare).some(function (q) { return q !== p && /manifest\.json$/.test(q) && base.indexOf(q.slice(0, -13)) === 0; })) return;
      found['|' + p] = { id: '', profile: '', versions: { only: v } };
    });
    for (var k in found) {
      var x = found[k], vs = Object.keys(x.versions).filter(function (v) { return x.versions[v]['manifest.json']; }).sort(cmpVersion), set = x.versions[vs.pop()];
      if (!set) continue;
      var m = parseJSON(await set['manifest.json'].read());
      if (!m || !has(m, 'manifest_version')) { out.push(Object.assign(build(x.id, {}), { broken: true, seen: 'id', profile: x.profile })); continue; }
      await localize(m, set);
      var e = build(x.id, m), res = arr(obj(m.declarative_net_request).rule_resources); e.profile = x.profile;
      for (var i = 0; i < res.length; i++) {
        var file = set[String(obj(res[i]).path || '').replace(/^\.?\//, '')], j = file && !(file.size > MAX_RULES) ? parseJSON(await file.read()) : null;
        if (!j) { e.unread++; continue; }
        var s = stripping(j); if (s) e.rules.push(s);
      }
      e.folder = true; out.push(e);
    }
    return out;
  }
  async function localize(m, set) {
    var keys = ['name', 'description'].filter(function (k) { return /^__MSG_.+__$/.test(m[k] || ''); }); if (!keys.length) return;
    var f = set['_locales/' + m.default_locale + '/messages.json'] || set['_locales/en/messages.json'], d = f && obj(parseJSON(await f.read())); if (!d) return;
    keys.forEach(function (k) {
      var want = m[k].slice(6, -2).toLowerCase(), hit = Object.keys(d).filter(function (x) { return x.toLowerCase() === want; })[0];
      if (hit && obj(d[hit]).message) m[k] = String(d[hit].message);
    });
  }
  /* A settings file, a manifest.json, or any text with extension IDs in it */
  function readText(text, profile) {
    var t = String(text || ''); if (!t.trim()) return { list: [], kind: 'empty' };
    var d = parseJSON(t);
    if (d && obj(d).extensions && has(obj(d.extensions), 'settings')) return { list: readPrefs(d, profile), kind: 'settings' };
    if (d && has(obj(d), 'manifest_version')) return { list: [build('', d)], kind: 'manifest' };
    var ids = uniq(t.match(/(^|[^a-z0-9])[a-p]{32}(?![a-z0-9])/g) || []).map(function (s) { return s.slice(-32); });
    if (ids.length) return { list: uniq(ids).map(function (id) { return Object.assign(build(id, {}), { seen: 'id' }); }), kind: 'ids' };
    return { list: [], kind: d && has(d, 'profile') ? 'nosettings' : 'unknown' };
  }
  function merge(settings, folder) {
    var used = [], out = settings.map(function (e) {
      var f = folder.filter(function (x) { return x.id && x.id === e.id && (!x.profile || !e.profile || x.profile === e.profile); })[0]; if (!f) return e;
      used.push(f); e.rules = f.rules; e.unread = f.unread; e.folder = true; if (/^__MSG_|^\?$/.test(e.name) || e.name === e.id) e.name = f.name; return e;
    });
    return out.concat(folder.filter(function (f) { return used.indexOf(f) < 0; }));
  }

  /* ---------- judging ---------- */
  function access(e, host) {
    var asks = covered(e.hosts, host) || e.scripts.some(function (s) { return covered(s.matches, host) && !covered(s.not, host); });
    if (e.withheld) return covered(e.granted, host) ? 'yes' : asks || e.apis.indexOf('activeTab') >= 0 ? 'click' : 'no';
    return asks ? 'yes' : e.apis.indexOf('activeTab') >= 0 ? 'click' : 'no';
  }
  function best(list) { return list.indexOf('yes') >= 0 ? 'yes' : list.indexOf('click') >= 0 ? 'click' : 'no'; }
  function judge(e, sites) {
    var F = [], api = function (n) { return e.apis.indexOf(n) >= 0; }, add = function (level, code, d) { F.push({ level: level, code: code, data: d || {} }); };
    var rep = e.id && has(REPORTED, e.id) ? REPORTED[e.id] : null, off = e.enabled === false;
    e.reach = {}; e.ai = AINAME.test(e.name);
    var known = e.seen !== 'id';
    Object.keys(GROUPS).forEach(function (g) { e.reach[g] = known ? best(GROUPS[g].map(function (h) { return access(e, h); })) : '?'; });
    e.reach.own = !sites.length ? null : known ? best(sites.map(function (s) { return best([access(e, s), access(e, 'www.' + s)]); })) : '?';
    e.all = known && access(e, ANYSITE) === 'yes';
    if (rep) add(rep[1] === 'weakens' ? 'check' : 'remove', 'rep_' + rep[1], { name: rep[0] });
    if (e.broken) add('info', 'broken');
    else if (!known && !rep) add('info', 'idonly');
    if (known) {
      if (e.reasons.indexOf(2) >= 0) add('check', 'pending');
      if (off) { if (e.reasons.indexOf(2) < 0) add('info', 'off'); }
      else {
        var chats = GROUPS.ai.filter(function (h) { return access(e, h) === 'yes'; }), mail = GROUPS.mail.filter(function (h) { return access(e, h) === 'yes'; });
        if (e.all) add(e.ai ? 'limit' : 'check', e.ai ? 'all_ai' : 'all');
        else {
          if (chats.length) add('check', 'chats', { list: chats });
          if (mail.length) add('check', 'mail', { list: mail });
        }
        var somewhere = e.all || (e.withheld ? e.granted.length : e.hosts.length);
        if (api('cookies') && somewhere) add('check', 'cookies');
        if (api('debugger')) add('check', 'debugger');
        if (api('proxy') || api('vpnProvider')) add('check', 'proxy');
        if (api('nativeMessaging')) add('info', 'native');
        if (api('clipboardRead')) add('info', 'clipboard');
        if (api('desktopCapture') || (api('tabCapture') || api('pageCapture'))) add('info', 'capture');
        if (api('tabs') || api('webNavigation') || api('history')) add('info', 'addresses');
      }
      if (e.rules.length) {
        var h = uniq([].concat.apply([], e.rules.map(function (r) { return r.headers; })));
        add('check', 'strips', { list: h.concat(e.rules.some(function (r) { return r.forged; }) ? ['sec-fetch-site'] : []), any: e.rules.some(function (r) { return r.any; }) });
      }
      if (e.unread) add('info', 'unread', { n: e.unread });
      if (e.location === 4 || e.location === 8) add('check', 'unpacked');
      else if (e.location === 2 || e.location === 3 || e.location === 6) add('check', 'program');
      else if (e.location === 7 || e.location === 9) add('check', 'policy');
      else if (e.update && !STORES.test(e.update)) add('check', 'nostore', { list: [e.update.replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0]] });
      if (e.incognito && !off) add('info', 'incognito');
      if (!e.all && !off && e.later.some(function (p) { return covers(p, ANYSITE); })) add('info', 'later');
    }
    if (rep && rep[1] !== 'weakens') F = F.filter(function (f) { return f.level === 'remove'; });   // the answer is to remove it, not to adjust it
    if (!F.length) add('ok', e.withheld && access(e, ANYSITE) === 'click' ? 'onclick' : 'narrow');
    F.sort(function (a, b) { return LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level); });
    e.findings = F; e.level = F[0].level; e.reported = !!rep;
    return e;
  }
  function analyze(list, siteText) {
    var sites = cleanSites(siteText), ext = list.filter(function (e) { return !e.theme; }).map(function (e) { return judge(e, sites); });
    ext.sort(function (a, b) { return LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level) || (b.all ? 1 : 0) - (a.all ? 1 : 0) || a.name.localeCompare(b.name); });
    var on = ext.filter(function (e) { return e.enabled !== false && e.seen !== 'id'; }), top = ext.length ? ext[0].level : 'empty';
    return { extensions: ext, sites: sites, active: on.length, known: ext.some(function (e) { return e.seen !== 'id'; }), stateSeen: ext.some(function (e) { return e.seen === 'settings'; }),
      readChats: on.filter(function (e) { return e.reach.ai === 'yes'; }).length, verdict: top === 'info' ? (ext.some(function (e) { return e.seen === 'id'; }) ? 'partial' : 'ok') : top };
  }

  /* ---------- words ---------- */
  var T = {
    en: {
      level: { remove: 'REMOVE', limit: 'LIMIT', check: 'CHECK', info: 'NOTE', ok: 'OK' },
      verdict: {
        remove: ['Remove at least one extension today', 'Its ID appears in a published report. The steps are below, in order.'],
        limit: ['An AI extension can read every page you open', 'Give it access only when you click on it. It takes a minute and it keeps working.'],
        check: ['Nothing reported, but some of these see a lot', 'Look at each one and decide whether you trust whoever makes it with what it can read.'],
        partial: ['None of these IDs is in the reports', 'An ID alone does not say what the extension can read. Open the settings file to see that.'],
        ok: ['Nothing to correct here', 'No reported extension, and none can read all your pages by itself.']
      },
      groups: { ai: 'AI chats', mail: 'Mail and documents', whatsapp: 'WhatsApp Web', own: 'Your sites' },
      reach: { yes: 'Yes', click: 'If you click it', no: 'No', '?': 'Unknown' }, name: 'Extension', off: 'switched off', profile: 'profile',
      count: function (a, n) { return a + ' of ' + n + ' active extensions can read your AI chats at any time.'; },
      nostate: 'This input does not say which extensions are switched on or limited to a click. The settings file does.',
      steps: 'What to do now', cards: 'One by one', policy: 'For several computers', message: 'Message for your team',
      f: {
        rep_chats: ['Reported for copying AI chats', 'OX Security (30 December 2025) and Microsoft (5 March 2026) described it sending ChatGPT and DeepSeek conversations and the addresses visited to outside servers.', 'Remove it. Assume that what was written in those chats left the company.'],
        rep_urban: ['Reported for collecting AI conversations', 'Koi Security (15 December 2025) described it capturing chats with ChatGPT, Claude, Gemini and others, even with the VPN off. The company answered that the processing was optional.', 'Remove it. Assume that what was written in those chats may have been collected.'],
        rep_aiframe: ['Reported as a fake AI assistant', 'Part of a group of 32 that Akamai/LayerX described on 12 February 2026: the assistant is a remote page laid over yours, able to pull the text of the page and, in some of them, of Gmail.', 'Remove it. Assume that the pages where it was used were read.'],
        rep_slovarek: ['Confirmed malicious', 'SecurityScorecard (17 December 2026): it sends the full content of the pages visited to a server. Google removed it and it came back with the same ID.', 'Remove it. Change the passwords of the accounts opened while it was installed.'],
        rep_remote: ['Reported for watching and redirecting your browsing', 'Akamai (30 September 2026): a useful-looking tool that follows every page visited and obeys orders its makers can change without an update.', 'Remove it.'],
        rep_weakens: ['Weakens the security of the sites you open', 'SecurityScorecard (17 December 2026) reproduced it. It is not described as malicious: it is a design decision with a cost.', 'If you do not need it every day, remove it. If you do, limit it to specific sites.'],
        all_ai: ['An AI extension that reads every page, all the time', 'That includes your chats, mail, bank and customer panel. Sending text to an outside server is its normal job, so a leak would look like normal use.', 'In Details, change site access to "On select" ("On click" in other versions). It will read only the tab where you click its icon.'],
        all: ['Reads and can change every page you open', 'An ad blocker or a password manager needs this to work. A calculator or a colour picker does not.', 'Do you know who makes it and do you use it? If not, remove it. If you use it now and then, change site access to "On select".'],
        chats: ['Reads your chats with an AI', 'It has permanent access to: {list}.', 'It makes sense if it is a tool for those chats. If not, remove it.'],
        mail: ['Reads your mail or documents', 'It has permanent access to: {list}.', 'It makes sense if it is a tool for that service. If not, remove it.'],
        cookies: ['Can copy your open sessions', 'With the "cookies" permission on the sites it reaches, it could enter an account without your password. Browsers do not mention this when you install it.', 'Accept it only from a maker you trust.'],
        debugger: ['Can control the browser from inside', 'The "debugger" permission sees and changes everything in a tab. Assistants that click for you use it.', 'Keep it in a separate browser profile, without your bank or your mail.'],
        proxy: ['Can send your browsing through its servers', 'That is how a VPN or proxy works. Whoever runs it sees which sites you visit.', 'If it is free and you do not know the company, remove it.'],
        native: ['Talks to a program on your computer', 'Password managers and signing tools do it. Any other should explain why.', ''],
        clipboard: ['Can read what you copy', 'Including passwords you copy and paste.', ''],
        capture: ['Can capture your screen or a tab', 'Normal in a recorder or a meeting assistant.', ''],
        addresses: ['Knows which pages you visit', 'It sees the addresses, even where it cannot read the content.', ''],
        strips: ['Takes protections off the sites you open', 'It changes or removes {list}{where}. Side panels do it to show other sites inside, and it leaves them easier to attack.', 'Remove it or limit it to the sites where you need it.'],
        unread: ['Rules that could not be read', '{n} rule file(s) missing or too large. Some could remove protections.', ''],
        unpacked: ['Loaded by hand, not from a store', 'Nobody reviewed it and it does not receive store updates.', 'If you or your developer did not put it there, remove it.'],
        program: ['Installed by another program', 'It arrived with software on this computer.', 'If you do not recognise it, remove the program too, or it can come back.'],
        policy: ['Installed by an administrator rule', 'Normal on a company computer. Unwanted software uses the same route so that it cannot be removed.', 'If nobody manages your computer, open chrome://policy (edge://policy) and have it reviewed.'],
        nostore: ['Updates from outside the official stores', 'It takes its new versions from {list}.', 'If it is not a tool of your own company, remove it.'],
        pending: ['Switched off: an update asks for more access', 'The browser stopped it until someone accepts the new permissions.', 'Before accepting, read what it asks for and find out if it changed owner. If in doubt, remove it.'],
        off: ['Switched off', 'It reads nothing while it stays like this.', 'If you have not used it in months, remove it.'],
        incognito: ['Also works in private windows', 'Someone allowed it by hand.', ''],
        later: ['May ask for every site later', 'Today it does not have that access. If it asks, you can say no.', ''],
        idonly: ['Not in the reports', 'The ID alone does not say what it can read.', ''],
        broken: ['Its manifest could not be read', 'The file is damaged or incomplete.', ''],
        onclick: ['Only reads the page where you click it', 'This is the setting to look for in the others.', ''],
        narrow: ['Limited access', 'On its own it does not reach your chats, your mail or all your pages.', '']
      },
      anywhere: ' on any site', somewhere: ' on some sites',
      step: {
        remove: function (n) { return 'Open chrome://extensions (edge://extensions in Edge) and press Remove on: ' + n + '. If another tab opens offering a different one, close it.'; },
        sync: 'Check the other computers and profiles with the same account: if extensions are synchronised, it is there too.',
        chats: 'Go over the AI chats of that period and look for passwords, keys and customer data. Change every password and key that appears.',
        sessions: 'Close the open sessions of your mail, bank and shop ("sign out of all devices") and change those passwords.',
        limit: function (n) { return 'In Details, set site access to "On select" for: ' + n + '.'; },
        check: function (n) { return 'Decide on: ' + n + '. Do you use it, and do you know who makes it? If either answer is no, remove it.'; },
        again: 'Repeat this check in three months: extensions update by themselves and can change owner.'
      },
      policyText: 'This rule goes in the ExtensionSettings policy of Chrome and Edge. It removes the reported extensions and stops every extension from touching the sites you wrote. Your password manager will stop filling those sites too: try it on one computer first. An extension that has its own entry in the policy no longer follows the "*" part.',
      policyDebug: 'One of your extensions uses the debugger permission. In Chrome 155 to 158, blocking sites this way can stop that function completely.',
      msg: function (rm, lim) {
        return 'Hello. We are reviewing the browser extensions we use at work, because some of them can read everything on screen, including AI chats and customer mail.\n' + (rm ? '\nPlease remove today: ' + rm + '. Open chrome://extensions or edge://extensions and press Remove. Tell me if you had it, and what you used it for.' : '') + (lim ? '\nKeep, but limited: ' + lim + '. In Details, set site access to "On select".' : '') + '\nBefore installing a new one, ask me first. Thank you.';
      },
      error: { nosettings: 'This is a browser settings file, but it has no extensions in it. On Windows the right one is "Secure Preferences"; on Mac and Linux, "Preferences".', unknown: 'I do not recognise this. Paste a manifest.json, the text of the extensions page with its IDs, or open the settings file.', none: 'There are no extensions in what you opened.' }
    },
    es: {
      level: { remove: 'QUITAR', limit: 'LIMITAR', check: 'REVISAR', info: 'NOTA', ok: 'BIEN' },
      verdict: {
        remove: ['Quita al menos una extensión hoy', 'Su identificador aparece en un informe publicado. Abajo están los pasos, en orden.'],
        limit: ['Una extensión de IA puede leer todas las páginas que abres', 'Dale acceso solo cuando hagas clic en ella. Toma un minuto y sigue funcionando.'],
        check: ['No hay ninguna denunciada, pero algunas ven mucho', 'Mira cada una y decide si confías en quien la hace, según lo que puede leer.'],
        partial: ['Ninguno de estos identificadores está en los informes', 'El identificador solo no dice qué puede leer la extensión. Para verlo, abre el archivo de ajustes.'],
        ok: ['No hay nada que corregir aquí', 'No hay extensiones denunciadas y ninguna puede leer todas tus páginas por su cuenta.']
      },
      groups: { ai: 'Chats de IA', mail: 'Correo y documentos', whatsapp: 'WhatsApp Web', own: 'Tus sitios' },
      reach: { yes: 'Sí', click: 'Si haces clic', no: 'No', '?': 'No se sabe' }, name: 'Extensión', off: 'apagada', profile: 'perfil',
      count: function (a, n) { return a + ' de ' + n + ' extensiones activas pueden leer tus chats de IA en cualquier momento.'; },
      nostate: 'Lo que abriste no dice qué extensiones están encendidas ni cuáles están limitadas a un clic. El archivo de ajustes sí.',
      steps: 'Qué hacer ahora', cards: 'Una por una', policy: 'Para varios computadores', message: 'Mensaje para tu equipo',
      f: {
        rep_chats: ['Denunciada por copiar chats de IA', 'OX Security (30 de diciembre de 2025) y Microsoft (5 de marzo de 2026) describieron que enviaba a servidores ajenos las conversaciones de ChatGPT y DeepSeek y las direcciones visitadas.', 'Quítala. Da por hecho que lo escrito en esos chats salió de la empresa.'],
        rep_urban: ['Denunciada por recolectar conversaciones con IA', 'Koi Security (15 de diciembre de 2025) describió que capturaba chats de ChatGPT, Claude, Gemini y otros, incluso con la VPN apagada. La empresa respondió que ese proceso era opcional.', 'Quítala. Da por hecho que lo escrito en esos chats pudo quedar recolectado.'],
        rep_aiframe: ['Denunciada como falso asistente de IA', 'Es parte de un grupo de 32 que Akamai/LayerX describió el 12 de febrero de 2026: el asistente es una página remota puesta encima de la tuya, capaz de extraer el texto de la página y, en algunas, el de Gmail.', 'Quítala. Da por hecho que se leyeron las páginas donde se usó.'],
        rep_slovarek: ['Maliciosa confirmada', 'SecurityScorecard (17 de diciembre de 2026): envía a un servidor el contenido completo de las páginas visitadas. Google la retiró y volvió con el mismo identificador.', 'Quítala. Cambia las contraseñas de las cuentas que se abrieron mientras estuvo instalada.'],
        rep_remote: ['Denunciada por vigilar y desviar la navegación', 'Akamai (30 de septiembre de 2026): parece una herramienta útil, sigue cada página visitada y obedece órdenes que sus autores pueden cambiar sin una actualización.', 'Quítala.'],
        rep_weakens: ['Debilita la seguridad de los sitios que abres', 'SecurityScorecard (17 de diciembre de 2026) lo reprodujo. No la describe como maliciosa: es una decisión de diseño que tiene un costo.', 'Si no la necesitas a diario, quítala. Si la necesitas, limítala a sitios específicos.'],
        all_ai: ['Una extensión de IA que lee todas las páginas, siempre', 'Eso incluye tus chats, el correo, el banco y el panel de clientes. Enviar texto a un servidor ajeno es su trabajo normal, así que una fuga se vería como uso normal.', 'En Detalles, cambia el acceso a sitios a «Al seleccionar» («Al hacer clic» en otras versiones). Leerá solo la pestaña donde hagas clic en su icono.'],
        all: ['Lee y puede cambiar todas las páginas que abres', 'Un bloqueador de anuncios o un gestor de contraseñas lo necesita para funcionar. Una calculadora o un selector de colores, no.', '¿Sabes quién la hace y la usas? Si no, quítala. Si la usas de vez en cuando, cambia el acceso a sitios a «Al seleccionar».'],
        chats: ['Lee tus chats con una IA', 'Tiene acceso permanente a: {list}.', 'Tiene sentido si es una herramienta para esos chats. Si no lo es, quítala.'],
        mail: ['Lee tu correo o tus documentos', 'Tiene acceso permanente a: {list}.', 'Tiene sentido si es una herramienta para ese servicio. Si no lo es, quítala.'],
        cookies: ['Puede copiar tus sesiones abiertas', 'Con el permiso «cookies» en los sitios que alcanza, podría entrar a una cuenta sin tu contraseña. El navegador no lo menciona al instalarla.', 'Acéptalo solo de un fabricante en el que confíes.'],
        debugger: ['Puede controlar el navegador por dentro', 'El permiso «debugger» ve y cambia todo lo que hay en una pestaña. Lo usan los asistentes que hacen clic por ti.', 'Déjala en un perfil aparte del navegador, sin tu banco ni tu correo.'],
        proxy: ['Puede pasar tu navegación por sus servidores', 'Así funciona una VPN o un proxy. Quien lo administra ve qué sitios visitas.', 'Si es gratis y no conoces a la empresa, quítala.'],
        native: ['Se comunica con un programa de tu computador', 'Lo hacen los gestores de contraseñas y las herramientas de firma. Cualquier otra debería explicar por qué.', ''],
        clipboard: ['Puede leer lo que copias', 'También las contraseñas que copias y pegas.', ''],
        capture: ['Puede capturar tu pantalla o una pestaña', 'Es normal en una grabadora o en un asistente de reuniones.', ''],
        addresses: ['Sabe qué páginas visitas', 'Ve las direcciones, incluso donde no puede leer el contenido.', ''],
        strips: ['Quita protecciones a los sitios que abres', 'Cambia o elimina {list}{where}. Los paneles laterales lo hacen para mostrar otros sitios adentro, y los deja más fáciles de atacar.', 'Quítala o limítala a los sitios donde la necesitas.'],
        unread: ['Reglas que no se pudieron leer', '{n} archivo(s) de reglas faltan o son demasiado grandes. Alguno podría quitar protecciones.', ''],
        unpacked: ['Cargada a mano, no desde una tienda', 'Nadie la revisó y no recibe actualizaciones de la tienda.', 'Si no la pusiste tú ni quien desarrolla para ti, quítala.'],
        program: ['La instaló otro programa', 'Llegó con un software de este computador.', 'Si no lo reconoces, quita también el programa, o puede volver.'],
        policy: ['Instalada por una regla de administrador', 'Es normal en un computador de empresa. El software no deseado usa la misma vía para que no se pueda quitar.', 'Si nadie administra tu computador, abre chrome://policy (edge://policy) y pide que lo revisen.'],
        nostore: ['Se actualiza fuera de las tiendas oficiales', 'Toma sus versiones nuevas de {list}.', 'Si no es una herramienta de tu propia empresa, quítala.'],
        pending: ['Apagada: una actualización pide más acceso', 'El navegador la detuvo hasta que alguien acepte los permisos nuevos.', 'Antes de aceptar, lee qué pide y averigua si cambió de dueño. Si tienes dudas, quítala.'],
        off: ['Apagada', 'Mientras siga así, no lee nada.', 'Si no la usas hace meses, quítala.'],
        incognito: ['También funciona en ventanas privadas', 'Alguien lo permitió a mano.', ''],
        later: ['Puede pedir acceso a todos los sitios más adelante', 'Hoy no lo tiene. Si lo pide, puedes decir que no.', ''],
        idonly: ['No está en los informes', 'El identificador solo no dice qué puede leer.', ''],
        broken: ['No se pudo leer su manifiesto', 'El archivo está dañado o incompleto.', ''],
        onclick: ['Solo lee la página donde haces clic en ella', 'Este es el ajuste que conviene en las demás.', ''],
        narrow: ['Acceso limitado', 'Por su cuenta no llega a tus chats, a tu correo ni a todas tus páginas.', '']
      },
      anywhere: ' en cualquier sitio', somewhere: ' en algunos sitios',
      step: {
        remove: function (n) { return 'Abre chrome://extensions (edge://extensions en Edge) y presiona Quitar en: ' + n + '. Si se abre otra pestaña que ofrece una distinta, ciérrala.'; },
        sync: 'Revisa los otros computadores y perfiles con la misma cuenta: si las extensiones se sincronizan, también está ahí.',
        chats: 'Repasa los chats de IA de ese período y busca contraseñas, claves y datos de clientes. Cambia todas las contraseñas y claves que aparezcan.',
        sessions: 'Cierra las sesiones abiertas de tu correo, banco y tienda («cerrar sesión en todos los dispositivos») y cambia esas contraseñas.',
        limit: function (n) { return 'En Detalles, deja el acceso a sitios en «Al seleccionar» para: ' + n + '.'; },
        check: function (n) { return 'Decide sobre: ' + n + '. ¿La usas y sabes quién la hace? Si alguna respuesta es no, quítala.'; },
        again: 'Repite esta revisión en tres meses: las extensiones se actualizan solas y pueden cambiar de dueño.'
      },
      policyText: 'Esta regla va en la política ExtensionSettings de Chrome y Edge. Quita las extensiones denunciadas e impide que cualquier extensión toque los sitios que escribiste. Tu gestor de contraseñas también dejará de completar esos sitios: pruébala primero en un computador. Una extensión con su propia entrada en la política deja de seguir la parte «*».',
      policyDebug: 'Una de tus extensiones usa el permiso debugger. En Chrome 155 a 158, bloquear sitios de esta forma puede detener esa función por completo.',
      msg: function (rm, lim) {
        return 'Hola. Estamos revisando las extensiones del navegador que usamos en el trabajo, porque algunas pueden leer todo lo que hay en pantalla, incluidos los chats de IA y el correo de clientes.\n' + (rm ? '\nPor favor, quiten hoy: ' + rm + '. Abran chrome://extensions o edge://extensions y presionen Quitar. Avísenme si la tenían y para qué la usaban.' : '') + (lim ? '\nSe queda, pero limitada: ' + lim + '. En Detalles, dejen el acceso a sitios en «Al seleccionar».' : '') + '\nAntes de instalar una nueva, pregúntenme primero. Gracias.';
      },
      error: { nosettings: 'Este es un archivo de ajustes del navegador, pero no trae extensiones. En Windows el correcto es «Secure Preferences»; en Mac y Linux, «Preferences».', unknown: 'No reconozco este contenido. Pega un manifest.json, el texto de la página de extensiones con sus identificadores, o abre el archivo de ajustes.', none: 'No hay extensiones en lo que abriste.' }
    }
  };
  function text(f, lang) {
    var t = T[lang], x = t.f[f.code], d = f.data;
    var fill = function (s) { return s.replace('{list}', function () { return (d.list || []).join(', '); }).replace('{where}', d.any ? t.anywhere : t.somewhere).replace('{n}', d.n); };
    return { title: x[0], why: fill(x[1]), fix: x[2] };
  }
  function label(e, lang) { return e.name === e.id && e.reported ? REPORTED[e.id][0] : e.name + (e.profile ? ' (' + T[lang].profile + ' ' + e.profile + ')' : ''); }
  function named(r, level, lang) { return uniq(r.extensions.filter(function (e) { return e.level === level; }).map(function (e) { return label(e, lang); })).join('; '); }
  function steps(r, lang) {
    var s = T[lang].step, out = [], rm = named(r, 'remove', lang), lim = named(r, 'limit', lang), ck = named(r, 'check', lang);
    var kinds = r.extensions.filter(function (e) { return e.level === 'remove'; }).map(function (e) { return REPORTED[e.id][1]; });
    if (rm) { out.push(s.remove(rm), s.sync); if (kinds.some(function (k) { return k !== 'remote'; })) out.push(s.chats); if (kinds.indexOf('slovarek') >= 0 || kinds.indexOf('aiframe') >= 0) out.push(s.sessions); }
    if (lim) out.push(s.limit(lim)); if (ck) out.push(s.check(ck)); if (out.length) out.push(s.again);
    return out;
  }
  function policy(r) {
    var p = {}, rm = uniq(r.extensions.filter(function (e) { return e.level === 'remove'; }).map(function (e) { return e.id; }));
    if (!rm.length && !r.sites.length) return null;
    if (r.sites.length) p['*'] = { runtime_blocked_hosts: r.sites.map(function (s) { return '*://*.' + s; }) };
    rm.forEach(function (id) { p[id] = { installation_mode: 'removed' }; });
    return { json: JSON.stringify(p), debug: !!r.sites.length && r.extensions.some(function (e) { return e.apis.indexOf('debugger') >= 0; }) };
  }
  function message(r, lang) { var a = named(r, 'remove', lang), b = named(r, 'limit', lang); return a || b ? T[lang].msg(a, b) : ''; }

  /* ---------- invented data for the demo (the reported IDs are real, the settings are not) ---------- */
  function fake(name, o) {
    return Object.assign({ location: 1, disable_reasons: [], withholding_permissions: false, manifest: Object.assign({ manifest_version: 3, name: name, version: '2.4.0', update_url: 'https://clients2.google.com/service/update2/crx' }, o.m) }, o.v, { active_permissions: { api: o.api || [], explicit_host: o.hosts || [], scriptable_host: o.scripts || [], manifest_permissions: [] } });
  }
  function settings(map) { return JSON.stringify({ extensions: { settings: map } }); }
  var X = function (c) { return new Array(33).join(c); };
  var DEMOS = {
    office: { sites: 'mybank.example, myshop.example', text: settings({
      fnmihdojmnkclgjpcoonokmkhjpjechg: fake('Chat GPT for Chrome with GPT-5, Claude Sonnet & DeepSeek AI', { api: ['tabs', 'storage'], hosts: ['<all_urls>'], scripts: ['<all_urls>'] }),
      [X('a')]: fake('Example AI Writer', { api: ['storage', 'cookies'], hosts: ['<all_urls>'], scripts: ['<all_urls>'] }),
      [X('b')]: fake('Example Ad Blocker', { api: ['webNavigation', 'declarativeNetRequest'], hosts: ['<all_urls>'] }),
      [X('c')]: fake('Example Mail Templates', { api: ['storage'], hosts: ['https://mail.google.com/*'] }),
      [X('d')]: fake('Example Coupon Finder', { api: ['tabs'], hosts: ['<all_urls>'], v: { disable_reasons: [2] } }),
      [X('e')]: fake('Example Colour Picker', { api: ['activeTab'] })
    }) },
    limited: { sites: 'mybank.example', text: settings({
      [X('a')]: fake('Example AI Writer', { api: ['storage'], hosts: ['<all_urls>'], v: { withholding_permissions: true } }),
      [X('e')]: fake('Example Colour Picker', { api: ['activeTab'] })
    }) }
  };

  var API = { analyze: analyze, readText: readText, readFiles: readFiles, readPrefs: readPrefs, merge: merge, covers: covers, cleanSites: cleanSites, stripping: stripping, text: text, label: label, steps: steps, policy: policy, message: message, T: T, DEMOS: DEMOS, GROUPS: GROUPS, REPORTED: REPORTED, LIST_DATE: LIST_DATE };
  if (!NODE) { root.Mirilla = API; return; }
  module.exports = API;

  /* ---------- command line ---------- */
  function roots(env, platform, home) {
    var path = require('path'), w = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), mac = path.join(home, 'Library', 'Application Support'), lin = env.XDG_CONFIG_HOME || path.join(home, '.config');
    if (platform === 'win32') return [['Chrome', path.join(w, 'Google', 'Chrome', 'User Data')], ['Edge', path.join(w, 'Microsoft', 'Edge', 'User Data')], ['Brave', path.join(w, 'BraveSoftware', 'Brave-Browser', 'User Data')]];
    if (platform === 'darwin') return [['Chrome', path.join(mac, 'Google', 'Chrome')], ['Edge', path.join(mac, 'Microsoft Edge')], ['Brave', path.join(mac, 'BraveSoftware', 'Brave-Browser')]];
    return [['Chrome', path.join(lin, 'google-chrome')], ['Edge', path.join(lin, 'microsoft-edge')], ['Brave', path.join(lin, 'BraveSoftware', 'Brave-Browser')], ['Chromium', path.join(lin, 'chromium')]];
  }
  function walk(dir) {
    var fs = require('fs'), path = require('path'), out = [];
    (function go(d, depth) {
      if (depth > 9 || out.length > 200000) return;
      fs.readdirSync(d, { withFileTypes: true }).forEach(function (x) {
        var p = path.join(d, x.name);
        if (x.isDirectory()) { if (x.name !== 'node_modules') go(p, depth + 1); }
        else if (x.isFile() && /\.json$/i.test(x.name)) out.push({ path: path.relative(path.dirname(dir), p), size: fs.statSync(p).size, read: function () { return fs.promises.readFile(p, 'utf8'); } });
      });
    })(dir, 0);
    return out;
  }
  async function readProfile(dir, name) {
    var fs = require('fs'), path = require('path'), s = [], f = [];
    ['Secure Preferences', 'Preferences'].forEach(function (n) { var p = path.join(dir, n); if (!s.length && fs.existsSync(p)) s = readText(fs.readFileSync(p, 'utf8')).list; });
    if (fs.existsSync(path.join(dir, 'Extensions'))) f = await readFiles(walk(path.join(dir, 'Extensions')));
    if (s.length) f = f.filter(function (x) { return s.some(function (e) { return e.id === x.id; }); });   // folders of extensions already removed
    var list = merge(s, f); list.forEach(function (e) { e.profile = name; }); return list;
  }
  async function readHere(env, platform, home) {
    var fs = require('fs'), path = require('path'), list = [];
    for (var b of roots(env, platform, home)) {
      if (!fs.existsSync(b[1])) continue;
      for (var d of fs.readdirSync(b[1], { withFileTypes: true })) if (d.isDirectory() && /^(Default|Profile \d+)$/.test(d.name)) list = list.concat(await readProfile(path.join(b[1], d.name), b[0] + ' ' + d.name));
    }
    return list;
  }
  function print(r, lang) {
    var t = T[lang], o = [], v = t.verdict[r.verdict]; o.push('>> ' + v[0], '   ' + v[1]);
    if (r.known) o.push('   ' + t.count(r.readChats, r.active)); if (r.known && !r.stateSeen) o.push('   ' + t.nostate);
    var s = steps(r, lang); if (s.length) { o.push('', t.steps); s.forEach(function (x, i) { o.push('  ' + (i + 1) + '. ' + x); }); }
    r.extensions.forEach(function (e) {
      o.push('', '[' + t.level[e.level] + '] ' + label(e, lang) + (e.version ? ' ' + e.version : '') + (e.enabled === false ? ' (' + t.off + ')' : ''));
      if (e.seen !== 'id') o.push('  ' + Object.keys(t.groups).filter(function (g) { return e.reach[g]; }).map(function (g) { return t.groups[g] + ': ' + t.reach[e.enabled === false ? 'no' : e.reach[g]]; }).join(' | '));
      e.findings.forEach(function (f) { var x = text(f, lang); o.push('  - ' + x.title + '. ' + x.why + (x.fix ? '\n    > ' + x.fix : '')); });
    });
    var p = policy(r); if (p) o.push('', t.policy, '  ' + t.policyText, p.debug ? '  ' + t.policyDebug : null, '  ' + p.json);
    return o.filter(function (x) { return x != null; }).join('\n');
  }
  async function main(argv) {
    var fs = require('fs'), o = { lang: 'en', site: [] }, files = [];
    var usage = 'Usage: node mirilla.js --here | <Secure Preferences | manifest.json | folder | text with IDs> [...]\n       [--site mybank.example] [--lang es] [--json] [--message] [--demo office|limited]';
    var fail = function (m) { console.error(m); return 2; };
    for (var i = 0; i < argv.length; i++) {
      var a = argv[i];
      if (a === '--here' || a === '--json' || a === '--message') o[a.slice(2)] = true;
      else if (a === '--help' || a === '-h') { console.log(usage); return 0; }
      else if (a === '--site' || a === '--lang' || a === '--demo') { var v = argv[++i]; if (v == null) return fail(usage); if (a === '--site') o.site.push(v); else o[a.slice(2)] = v; }
      else if (/^--/.test(a)) return fail('Unknown option ' + a + '\n' + usage); else files.push(a);
    }
    if (!has(T, o.lang)) return fail('--lang en|es');
    var list = [], st = [], fo = [], kind;
    if (o.demo) { if (!has(DEMOS, o.demo)) return fail('--demo office|limited'); list = readText(DEMOS[o.demo].text).list; o.site.push(DEMOS[o.demo].sites); }
    else if (o.here) list = await readHere(process.env, process.platform, require('os').homedir());
    else if (!files.length) return fail(usage);
    else {
      for (var f of files) {
        var s; try { s = fs.statSync(f); } catch (e) { return fail('Cannot read ' + f); }
        if (s.isDirectory()) fo = fo.concat(await readFiles(walk(require('path').resolve(f))));
        else { var x = readText(fs.readFileSync(f, 'utf8')); kind = x.kind; if (x.kind === 'settings') st = st.concat(x.list); else fo = fo.concat(x.list); }
      }
      list = merge(st, fo);
    }
    if (!list.length) return fail(T[o.lang].error[kind] || T[o.lang].error.none);
    var r = analyze(list, o.site.join(' '));
    if (o.json) console.log(JSON.stringify(r, null, 2)); else if (o.message) console.log(message(r, o.lang) || T[o.lang].verdict[r.verdict][0]); else console.log(print(r, o.lang));
    return /^(remove|limit|check)$/.test(r.verdict) ? 1 : 0;
  }
  API.readHere = readHere; API.roots = roots; API.main = main;
  if (require.main === module) main(process.argv.slice(2)).then(function (c) { process.exitCode = c; }, function (e) { console.error(String(e && e.message || e)); process.exitCode = 2; });
})(this);
