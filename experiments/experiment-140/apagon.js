#!/usr/bin/env node
/*
 * Apagón — Microsoft 365 starts switching off email sent with a user name and
 * password (SMTP AUTH Basic authentication) at the end of January 2027. Paste
 * the "SMTP AUTH clients" report and/or the mail settings of your website,
 * scanner or billing program: see what stops, and which way out fits each one.
 *
 * One file, no dependencies, no network. Works as a Node CLI and in a browser.
 * Passwords found in pasted settings are never kept nor printed.
 *
 * Daily Security Lab · Experiment 140 of dev-experiments-365 — MIT License.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Apagon = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = '1.0.0';
  // Facts from Microsoft, read on 2026-12-28 (links in RESEARCH.md).
  var FACTS = { checked: '2026-12-28', exemptionEnd: '2027-03-31', perRun: 10, maxExempt: 50 };
  var KINDS = ['device', 'app', 'website', 'service', 'person', 'unknown'];
  var YN = ['yes', 'no', 'unknown'];
  var LIMIT = 2000000;

  /* ---------- reading the report ---------- */

  function decode(data) {
    if (typeof data === 'string') return data.replace(/^\uFEFF/, '');
    var b = data, enc = 'utf-8';
    if (b[0] === 0xFF && b[1] === 0xFE) enc = 'utf-16le';
    else if (b[0] === 0xFE && b[1] === 0xFF) enc = 'utf-16be';
    return new TextDecoder(enc).decode(b).replace(/^\uFEFF/, '');
  }

  function parseCsv(text) {
    var first = text.split(/\r?\n/).filter(function (l) { return l.trim() && !/^sep=/i.test(l); })[0] || '';
    var delim = ['\t', ';', ','].map(function (d) { return [d, first.split(d).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === delim) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    row.push(cell.trim()); rows.push(row);
    return rows.filter(function (r) { return r.some(Boolean) && !/^sep=/i.test(r[0]); });
  }

  function number(s) {
    s = String(s == null ? '' : s).replace(/[%\s\u00a0]/g, '');
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    var n = parseFloat(s.replace(',', '.'));
    return isFinite(n) ? n : 0;
  }
  function percent(s) { var n = parseFloat(String(s == null ? '' : s).replace(',', '.')); return isFinite(n) ? n : 0; }

  var EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,8}/;
  var plain = function (s) { return String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); };

  // Returns { senders, error }. Accepts the exported CSV, the table copied from the screen, or a list of addresses.
  function readReport(text) {
    var out = { senders: [], error: null, list: false };
    if (!text || !text.trim()) return out;
    if (text.length > LIMIT) { out.error = 'too-big'; return out; }
    var rows = parseCsv(text), at = -1, col = {};
    for (var r = 0; r < Math.min(rows.length, 15); r++) {
      var h = rows[r].map(plain), f = function (re) { return h.findIndex(function (x) { return re.test(x); }); };
      var s = f(/^(sender(address)?|user|mailbox|direcciondel?remitente|remitente|direcciondelremitente)$/), p = f(/^(authentication|auth|protocolode(la)?autenticacion|protocolodeautenticacion|autenticacion)(protocol)?$/);
      if (s >= 0 && !EMAIL.test(rows[r][s])) {
        at = r; col = { s: s, p: p, t10: f(/tls10/), t11: f(/tls11/), t12: f(/tls12/), t13: f(/tls13/), m: f(/^(messagessent|messagecount|messages|mensajesenviados|mensajes)$/) }; break;
      }
    }
    var by = Object.create(null), order = [];
    var get = function (addr) { addr = addr.toLowerCase(); if (!by[addr]) { by[addr] = { sender: addr, basic: false, oauth: false, messages: null, oldTls: 0, odd: null }; order.push(addr); } return by[addr]; };
    if (at < 0) {
      // No header row: a list of addresses, one or more per line.
      var all = text.match(new RegExp(EMAIL.source, 'g')) || [];
      if (!all.length) { out.error = 'no-sender-column'; return out; }
      all.forEach(get); out.list = true;
    } else {
      rows.slice(at + 1).forEach(function (row) {
        var m = EMAIL.exec(row[col.s] || ''); if (!m) return;
        var e = get(m[0]), a = plain(col.p >= 0 ? row[col.p] || '' : '');
        if (/xoauth|oauth|modern|moderna/.test(a)) e.oauth = true;
        else if (/tlsauthlogin|basic|authlogin|basica/.test(a)) e.basic = true;
        else if (a) e.odd = row[col.p];
        if (col.m >= 0) e.messages = (e.messages || 0) + number(row[col.m]);
        e.oldTls = Math.max(e.oldTls, percent(row[col.t10]) + percent(row[col.t11]));
      });
      if (!order.length) out.error = 'no-rows';
    }
    out.senders = order.map(function (k) { return by[k]; });
    return out;
  }

  /* ---------- reading pasted settings ---------- */

  var HOSTS = [
    [/smtp(?:-legacy)?\.office365\.com/i, 'm365'],
    [/smtp\.hve\.mx\.microsoft|smtp-hve\.office365\.com/i, 'hve'],
    [/[a-z0-9-]{1,63}\.mail\.protection\.outlook\.com|[a-z0-9-]{1,63}\.[a-z0-9-]{1,63}\.mx\.microsoft/i, 'mx'],
    [/smtp\.azurecomm\.net/i, 'acs'],
    [/smtp-mail\.outlook\.com|smtp\.live\.com/i, 'personal'],
    [/(?:smtp|mail|email-smtp|relay|in-v3|send)[a-z0-9.-]{0,60}\.[a-z0-9-]{1,63}\.[a-z]{2,20}/i, 'other']
  ];
  function hostIn(line) {
    for (var i = 0; i < HOSTS.length; i++) { var m = HOSTS[i][0].exec(line); if (m && line[m.index - 1] !== '@') return { host: m[0].toLowerCase(), type: HOSTS[i][1] }; }
    return null;
  }
  var SEP = '["\'\\]]*\\s*(?:=>|[:=;,(>]|\\s)\\s*(?:s:\\d+:)?\\s*["\']?';
  var USER = new RegExp('(?:user(?:[ _-]?name)?|login|usuario|cuenta|account)' + SEP + '(' + EMAIL.source + ')', 'i');
  var FROM = new RegExp('(?:from(?:[ _-]?(?:e?mail|address))?|remitente)' + SEP + '(' + EMAIL.source + ')', 'i');
  var PASS = new RegExp('(?:pass(?:word|wd|phrase)?|pwd|contrase(?:ñ|n)a|clave)' + SEP + '(?!null\\b|false\\b|["\'])\\S', 'i');
  var SASL = new RegExp('office365\\.com\\]?(?::\\d+)?\\s+' + EMAIL.source + ':\\S', 'i');
  var OAUTH = /xoauth2|oauth_?2|oauthbearer|refresh_?token|access_?token|client_?secret/i;
  var PORT = new RegExp('(?:port|puerto)["\'\\]]*\\s*(?:=>|[:=;,(]|\\s)\\s*(?:[is]:(?:\\d+:)?)?\\s*["\']?(\\d{2,5})\\b', 'i');
  var isComment = function (l) { return /^\s*(#|\/\/|;|\*|<!--|rem\s)/i.test(l); };

  // Returns [{ type, host, port, user, auth, website, line }]. Never returns a password or a piece of one.
  function readSettings(text) {
    if (!text || !text.trim() || text.length > LIMIT) return [];
    if (/^\s*[{[]/.test(text)) { try { text = JSON.stringify(JSON.parse(text), null, 1); } catch (e) { /* not JSON: read it as lines */ } }
    var lines = text.split(/\r?\n/), hits = [];
    lines.forEach(function (l, i) { if (!isComment(l)) { var h = hostIn(l); if (h) hits.push({ i: i, h: h }); } });
    var wp = /wp-config|wpms_|wp_mail_smtp|fluentmail|phpmailer_init|wordpress|"mailer"/i.test(text), out = [];
    var CRED = function (i) { return !isComment(lines[i]) && (USER.test(lines[i]) || PASS.test(lines[i])); };
    var range = function (a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; };
    // Where one connection ends and the next starts: a blank line, a [section], or the line that opens a block.
    // With none of those, credentials follow their server, unless the file clearly writes them before it.
    var last = hits.length - 1;
    var before = last > 0 && range(Math.max(0, hits[0].i - 6), hits[0].i - 1).some(CRED) && !range(hits[last].i + 1, Math.min(lines.length - 1, hits[last].i + 6)).some(CRED);
    var cuts = hits.slice(1).map(function (h, n) {
      for (var i = h.i - 1; i > hits[n].i; i--) if (!lines[i].trim() || /^\s*\[[^\]]+\]\s*$|[{[(]\s*$|^\s*account\s/i.test(lines[i])) return i;
      return before ? hits[n].i + 1 : h.i;
    });
    hits.forEach(function (hit, n) {
      var lo = n ? cuts[n - 1] : 0, hi = n < last ? cuts[n] - 1 : lines.length - 1, a = Math.max(lo, hit.i - 15), b = Math.min(hi, hit.i + 15);
      if (last > 0) {   // several connections: stay inside this one's paragraph
        for (var i = hit.i; i > a; i--) if (!lines[i - 1].trim()) { a = i; break; }
        for (i = hit.i; i < b; i++) if (!lines[i + 1].trim()) { b = i; break; }
      }
      var body = function () { return lines.slice(a, b + 1).filter(function (l) { return !isComment(l); }); };
      var has = function (re) { return body().some(function (l) { return re.test(l); }); };
      var bl = body(), user = null, port = null;
      bl.forEach(function (l) { var u = USER.exec(l), p = PORT.exec(l); if (u && !user) user = u[1].toLowerCase(); if (p && !port) port = +p[1]; });
      var hostLine = lines[hit.i], hp = new RegExp(hit.h.host.replace(/\./g, '\\.') + '\\]?:(\\d{2,5})', 'i').exec(hostLine);
      if (hp) port = +hp[1];
      if (!user && SASL.test(hostLine)) user = EMAIL.exec(hostLine.slice(hostLine.search(/\s/)))[0].toLowerCase();
      if (!user) bl.some(function (l) { var u = FROM.exec(l); if (u) user = u[1].toLowerCase(); return !!u; });
      var auth = has(/xoauth2|oauthbearer|type["']?\s*[:=]\s*["']?oauth2/i) ? 'oauth' : has(PASS) || has(SASL) ? 'basic' : has(OAUTH) ? 'oauth' : 'unknown';
      var found = { type: hit.h.type, host: hit.h.host, port: port, user: user, auth: auth, website: wp, line: hit.i + 1 };
      var twin = out.filter(function (o) { return o.host === found.host && (o.user === found.user || !o.user || !found.user) && hit.i - o.line < 15; })[0];
      if (twin) { twin.user = twin.user || found.user; twin.port = twin.port || found.port; if (twin.auth === 'unknown') twin.auth = found.auth; }
      else out.push(found);
    });
    return out;
  }

  /* ---------- deciding ---------- */

  function guessKind(addr) {
    var n = plain(addr.split('@')[0]);
    if (/scan|escan|copi|print|impres|mfp|fax|ups|alarm|nas|cctv|camara/.test(n)) return 'device';
    if (/fact|bill|invoice|erp|crm|contab|account|nomina|payroll|backup|report|informe|alert|sql/.test(n)) return 'app';
    if (/web|wordpress|shop|tienda|form|contact|pedido|order|reserva|booking/.test(n)) return 'website';
    return 'unknown';
  }

  // The ways out, in the order they are tried. Each returns { fit: yes | no | maybe, why }.
  function options(s) {
    var o = {}, hosted = s.kind === 'website' || s.kind === 'service';
    o.oauth = s.kind === 'person' || s.oauth === 'yes' ? ['yes', null] : s.oauth === 'no' ? ['no', 'no-oauth'] : ['maybe', 'ask-oauth'];
    o.hve = s.outside === 'yes' ? ['no', 'hve-internal'] : s.outside === 'no' ? ['yes', null] : ['maybe', 'ask-outside'];
    o.relay = hosted ? ['no', 'relay-hosted'] : s.ip === 'no' ? ['no', 'relay-ip'] : s.ip === 'yes' && s.kind !== 'unknown' ? ['yes', null] : ['maybe', s.ip === 'yes' ? 'ask-kind' : 'ask-ip'];
    if (s.kind === 'person') { o.hve = ['no', 'person']; o.relay = ['no', 'person']; o.provider = ['no', 'person']; }
    else o.provider = ['yes', null];
    o.direct = s.outside === 'yes' ? ['no', 'direct-internal'] : ['no', 'direct-blocked'];
    return o;
  }

  function decide(s) {
    var o = options(s), route;
    if (o.oauth[0] === 'yes') route = 'oauth';
    else if (s.kind === 'website' && o.oauth[0] === 'maybe') route = 'oauth';           // a plugin with OAuth exists for WordPress
    else if (o.hve[0] === 'yes') route = 'hve';
    else if (o.relay[0] === 'yes' && s.outside === 'yes') route = 'relay';
    else if (s.outside === 'yes' && o.relay[0] === 'no') route = 'provider';
    else route = 'answer';
    // OAuth not ruled out: ask first, and keep the other route as plan B.
    s.askFirst = o.oauth[0] === 'maybe' && route !== 'oauth';
    s.route = route; s.options = o;
    s.missing = [];
    if (route === 'answer') {
      if (s.outside === 'unknown') s.missing.push('outside');
      if (s.kind === 'unknown') s.missing.push('kind');
      if (o.relay[0] === 'maybe' && s.ip === 'unknown' && s.outside !== 'no') s.missing.push('ip');
    }
    if (s.oauth === 'unknown' && s.kind !== 'person') s.missing.push('oauth');
    return s;
  }

  function analyze(input) {
    input = input || {};
    var today = input.today || new Date().toISOString().slice(0, 10), answers = input.answers || {};
    var rep = readReport(input.report || ''), set = readSettings(input.settings || '');
    var by = Object.create(null), list = [], places = [];
    var add = function (id) { if (!by[id]) { by[id] = { id: id, basic: false, oauth: false, messages: null, oldTls: 0, odd: null, from: [], ports: [], website: false }; list.push(by[id]); } return by[id]; };
    rep.senders.forEach(function (r) {
      var s = add(r.sender); s.basic = r.basic; s.oauthSeen = r.oauth; s.messages = r.messages; s.oldTls = r.oldTls; s.odd = r.odd; s.from.push(rep.list ? 'list' : 'report');
    });
    set.forEach(function (c) {
      if (c.type !== 'm365') { places.push(c); return; }
      var s = add(c.user || c.host + ' (' + c.line + ')');
      s.from.push('settings'); s.noUser = !c.user; s.line = c.line; s.website = s.website || c.website;
      if (c.auth === 'basic') s.basic = true; else if (c.auth === 'oauth') s.oauthSeen = true;
      if (c.port) s.ports.push(c.port);
    });
    list.forEach(function (s) {
      var a = answers[s.id] || {}, guess = s.website ? 'website' : guessKind(s.id);
      s.state = s.basic ? 'stops' : s.oauthSeen ? 'keeps' : 'check';
      s.mixed = !!(s.basic && s.oauthSeen);
      s.kind = KINDS.indexOf(a.kind) >= 0 ? a.kind : guess; s.guessed = !(KINDS.indexOf(a.kind) >= 0) && guess !== 'unknown';
      ['outside', 'oauth', 'ip'].forEach(function (k) { s[k] = YN.indexOf(a[k]) >= 0 ? a[k] : 'unknown'; });
      if (s.state === 'keeps') { s.route = 'none'; s.missing = []; s.options = {}; } else decide(s);
      s.notes = [];
      if (s.oldTls > 0) s.notes.push('old-tls');
      if (s.ports.indexOf(465) >= 0) s.notes.push('port-465');
      if (s.mixed) s.notes.push('mixed');
      if (s.odd) s.notes.push('odd');
    });
    var rank = { stops: 0, check: 1, keeps: 2 };
    list.sort(function (a, b) { return rank[a.state] - rank[b.state] || (b.messages || 0) - (a.messages || 0) || (a.id < b.id ? -1 : 1); });
    var need = list.filter(function (s) { return s.state !== 'keeps' && !s.noUser; }).map(function (s) { return s.id; });
    var batches = [], ok = need.slice(0, FACTS.maxExempt);
    for (var i = 0; i < ok.length; i += FACTS.perRun) batches.push(ok.slice(i, i + FACTS.perRun));
    var count = function (st) { return list.filter(function (s) { return s.state === st; }).length; };
    var daysLeft = Math.round((Date.parse(FACTS.exemptionEnd) - Date.parse(today)) / 86400000);
    return {
      version: VERSION, today: today, daysLeft: daysLeft, error: rep.error, isList: rep.list,
      senders: list, places: places, stops: count('stops'), check: count('check'), keeps: count('keeps'),
      batches: daysLeft >= 0 ? batches : [], overflow: need.slice(FACTS.maxExempt),
      verdict: count('stops') ? 'stops' : count('check') ? 'check' : list.length ? 'keeps' : places.length ? 'elsewhere' : rep.error ? 'error' : 'empty'
    };
  }

  /* ---------- words ---------- */

  var T = {
    en: {
      verdict: {
        stops: ['{n} will stop sending email', 'Microsoft starts switching off user-name-and-password sending at the end of January 2027, organisation by organisation. Yours has no announced day. Below, the way out for each one.'],
        check: ['{c} to check', 'No password sign-in was confirmed, but these use (or may use) the server that is changing. Confirm how they sign in.'],
        keeps: ['Nothing here stops', 'Everything read signs in with OAuth (Modern authentication), which is not affected.'],
        elsewhere: ['No Microsoft 365 password sending found', 'The settings point to other servers. This change does not affect them; see the notes.'],
        error: ['Could not read the report', ''],
        empty: ['Nothing to read yet', 'No report rows and no known mail server were found in what you pasted.']
      },
      error: {
        'no-sender-column': 'There is no "Sender address" column and no email address. Export the report again (Reports > Mail flow > SMTP AUTH clients), or paste one address per line.',
        'no-rows': 'The report has headers but no senders. Its default range is 7 days: change it to 90 and export again.', 'too-big': 'More than 2 MB of text: paste only the report.'
      },
      state: { stops: 'STOPS', check: 'CHECK', keeps: 'KEEPS WORKING' },
      kind: { device: 'Scanner, printer or other device', app: 'Program on your own computer or server', website: 'Website or online shop', service: 'Online service run by someone else', person: 'A person\'s mail program', unknown: 'I don\'t know' },
      yn: { yes: 'Yes', no: 'No', unknown: 'I don\'t know' },
      q: { kind: 'What is it?', outside: 'Does it write to people outside your company?', oauth: 'Can it sign in to Microsoft with OAuth?', ip: 'Is your internet address (IP) fixed and only yours?' },
      route: {
        oauth: ['Sign in with OAuth, same mailbox', 'The program asks Microsoft for a permission instead of keeping the password. It is what Microsoft recommends, and it works for any recipient.'],
        hve: ['Microsoft High Volume Email (inside your company only)', 'A special sending account that still accepts a password until September 2028.'],
        relay: ['SMTP relay: Microsoft recognises your internet address', 'No password. You create a connector in Exchange that accepts mail from your fixed address or a certificate.'],
        provider: ['A sending service with its own password', 'A separate email-sending service, or your web host\'s mail server. Only the server, user and password change in the device.'],
        answer: ['Answer the questions to get a way out', 'Without them, any recommendation would be a guess.'],
        none: ['Nothing to do', 'It already signs in with OAuth.']
      },
      steps: {
        oauth: {
          website: ['In WordPress, a plugin with a Microsoft 365 connection does this. FluentSMTP includes it for free; in WP Mail SMTP it needs the Pro licence.', 'It needs an app registration in Microsoft Entra: give the plugin only permission to send mail.', 'Send a test and delete the old password from the settings.'],
          person: ['Update the mail program and add the account again, choosing the Microsoft sign-in window. Outlook already works this way.', 'If the program has no such window, that person should move to Outlook or to webmail.'],
          other: ['Update the firmware or the program, then choose OAuth 2.0 or "Microsoft 365" in its mail settings. Server smtp.office365.com, port 587, TLS on.', 'Send a test. If it fails with no message, clear the settings and enter them again: that fixed it for one HP owner.']
        },
        hve: ['Set up pay-as-you-go billing with an Azure subscription: without it the account cannot send. Listed price: USD 42 per million recipients.', 'Exchange admin center > Mail flow > High Volume Email > Add an HVE account.', 'In the device: server smtp.hve.mx.microsoft, port 587, TLS on, the new account and its password. It cannot receive replies.', 'If "security defaults" are on in your organisation, passwords are blocked here too: do not turn them off for a scanner, choose another way out.'],
        relay: ['Exchange admin center > Mail flow > Connectors > Add: from "Your organization\'s email server", identified by your public IP address (or by a certificate, which Microsoft recommends).', 'In the device: your MX address (it looks like yourcompany-com.mail.protection.outlook.com), port 25, TLS on, no user or password.', 'Add that IP address to your SPF record. Check that your internet provider does not block port 25.'],
        provider: ['Create the domain in the service and publish the SPF and DKIM records it gives you, or your mail will look forged.', 'Use one password per device, so you can cancel one without stopping the rest.', 'Do not start on Azure Communication Services Email: Microsoft retires it on 30 September 2028.'],
        answer: []
      },
      why: {
        'no-oauth': 'it cannot sign in with OAuth', 'ask-oauth': 'ask the maker whether it supports it', 'hve-internal': 'it only delivers inside your company',
        'ask-outside': 'only if it never writes outside your company', 'relay-hosted': 'Microsoft does not allow it from hosting run by a third party', 'relay-ip': 'it needs a fixed address used only by you',
        'ask-ip': 'only with a fixed address used only by you', 'ask-kind': 'only from your own office or server', 'direct-internal': 'it does not deliver outside your company',
        'direct-blocked': 'Microsoft blocks it in new organisations and advises against it for most', person: 'not meant for a person\'s mailbox'
      },
      opt: { oauth: 'OAuth', hve: 'High Volume Email', relay: 'SMTP relay', provider: 'Sending service', direct: 'Direct Send' },
      planB: 'First ask the maker if it supports OAuth (message below). If it does not, this is the way out:',
      note: {
        'old-tls': 'It connected with TLS 1.0 or 1.1 ({v}% in the report). Microsoft requires TLS 1.2 or later for this sending: the device is old, and may not manage with OAuth or High Volume Email either.',
        'port-465': 'Port 465 does not work with smtp.office365.com. Microsoft asks for 587.', mixed: 'It appears with password and with OAuth: something is still using the old password.', odd: 'Sign-in type not recognised: "{v}".'
      },
      place: {
        hve: 'High Volume Email. Not affected now; it accepts passwords until September 2028 and only delivers inside your company.', 'hve-old': 'High Volume Email, old address. Change it to smtp.hve.mx.microsoft: Microsoft will retire this one.',
        mx: 'Relay or Direct Send, without a password. Not affected by this change. If there is no connector, check it: "Reject Direct Send" blocks it (error 550 5.7.68).', acs: 'Azure Communication Services Email. Not affected now, but Microsoft retires it on 30 September 2028.',
        personal: 'A personal Outlook.com account, not Microsoft 365 for business. It has its own rules, not covered here.', other: 'Not a Microsoft 365 server. Not affected by this change.'
      },
      rejected: 'Ruled out', maybe: 'Possible', guess: 'guessed from the name', msgs: 'messages', line: 'line', plan: 'Way out', from: { report: 'in the report', list: 'in your list', settings: 'in the settings' },
      exTitle: 'If you need more time: the exemption', ex: 'It lasts until 31 March 2027 ({d} days left) and covers up to 50 mailboxes. An Exchange or global administrator asks for it at aka.ms/SMTPBasicAuthDiag, 10 addresses at a time. It buys time; it does not solve it.',
      exOver: 'The exemption period ended on 31 March 2027. The dates in this tool were checked on 28 December 2026: read Microsoft\'s latest notice.',
      exTrap: 'Setting SmtpClientAuthenticationDisabled to $false is not an exemption. Microsoft says so.', batch: 'Batch', overflow: '{n} do not fit in the 50: migrate these first',
      askTitle: 'Message for the maker or supplier', ask: 'Hello. We use your product to send email through Microsoft 365 (smtp.office365.com) with a user name and password. Microsoft starts switching that off at the end of January 2027.\n\n1. Does our model or version support OAuth 2.0 for sending with Exchange Online? From which firmware or version?\n2. If not, is an update planned, and when?\n3. Can it send through an SMTP relay with no user name, on port 25 with TLS?\n\nModel / version: ________',
      silent: 'Not everything shows up: the report covers 90 days at most and lists mailboxes, not devices. An alarm that only writes when something fails, or two scanners sharing a mailbox, will not be seen. Walk around the office and ask.',
      error550: 'The error to look for once it is off: 550 5.7.30 Basic authentication is not supported for Client Submission.'
    },
    es: {
      verdict: {
        stops: ['{n} dejarán de enviar correo', 'Microsoft empieza a apagar el envío con usuario y contraseña a finales de enero de 2027, organización por organización. La tuya no tiene un día anunciado. Abajo está la salida para cada caso.'],
        check: ['{c} por revisar', 'No se confirmó que entren con contraseña, pero usan (o pueden usar) el servidor que cambia. Confirma cómo inician sesión.'],
        keeps: ['Nada de esto se apaga', 'Todo lo leído entra con OAuth (autenticación moderna), que no se ve afectada.'],
        elsewhere: ['No hay envío con contraseña por Microsoft 365', 'La configuración apunta a otros servidores. Este cambio no los afecta; mira las notas.'],
        error: ['No se pudo leer el informe', ''],
        empty: ['Todavía no hay nada que leer', 'No se encontraron filas del informe ni un servidor de correo conocido en lo que pegaste.']
      },
      error: {
        'no-sender-column': 'No hay una columna «Sender address» ni ninguna dirección de correo. Exporta otra vez el informe (Informes > Flujo de correo > Clientes SMTP AUTH) o pega una dirección por línea.',
        'no-rows': 'El informe trae encabezados, pero ningún remitente. Por defecto cubre 7 días: cámbialo a 90 y expórtalo de nuevo.', 'too-big': 'Son más de 2 MB de texto: pega solo el informe.'
      },
      state: { stops: 'SE APAGA', check: 'REVISAR', keeps: 'SIGUE IGUAL' },
      kind: { device: 'Escáner, impresora u otro equipo', app: 'Programa en tu computador o servidor', website: 'Sitio web o tienda en línea', service: 'Servicio en línea de otra empresa', person: 'Programa de correo de una persona', unknown: 'No lo sé' },
      yn: { yes: 'Sí', no: 'No', unknown: 'No lo sé' },
      q: { kind: '¿Qué es?', outside: '¿Escribe a personas de fuera de tu empresa?', oauth: '¿Puede entrar a Microsoft con OAuth?', ip: '¿Tu dirección de internet (IP) es fija y solo tuya?' },
      route: {
        oauth: ['Entrar con OAuth, con el mismo buzón', 'El programa le pide un permiso a Microsoft en vez de guardar la contraseña. Es lo que Microsoft recomienda y sirve para cualquier destinatario.'],
        hve: ['High Volume Email de Microsoft (solo dentro de tu empresa)', 'Una cuenta especial de envío que todavía acepta contraseña hasta septiembre de 2028.'],
        relay: ['Relay SMTP: Microsoft reconoce tu dirección de internet', 'Sin contraseña. Creas un conector en Exchange que acepta el correo desde tu dirección fija o con un certificado.'],
        provider: ['Un servicio de envío con su propia contraseña', 'Un servicio de envío de correo aparte, o el servidor de correo de tu hosting. En el equipo solo cambian el servidor, el usuario y la contraseña.'],
        answer: ['Responde las preguntas para ver la salida', 'Sin esas respuestas, cualquier recomendación sería adivinar.'],
        none: ['Nada que hacer', 'Ya entra con OAuth.']
      },
      steps: {
        oauth: {
          website: ['En WordPress lo hace un plugin con conexión a Microsoft 365. FluentSMTP la incluye gratis; en WP Mail SMTP hace falta la licencia Pro.', 'Necesita registrar una aplicación en Microsoft Entra: dale al plugin solo el permiso de enviar correo.', 'Envía una prueba y borra la contraseña antigua de la configuración.'],
          person: ['Actualiza el programa de correo y vuelve a agregar la cuenta con la ventana de inicio de sesión de Microsoft. Outlook ya funciona así.', 'Si el programa no tiene esa ventana, esa persona debe pasar a Outlook o al correo web.'],
          other: ['Actualiza el firmware o el programa y elige OAuth 2.0 o «Microsoft 365» en su configuración de correo. Servidor smtp.office365.com, puerto 587, TLS activado.', 'Envía una prueba. Si falla sin decir por qué, borra los datos y escríbelos de nuevo: a un usuario de HP eso se lo arregló.']
        },
        hve: ['Activa el pago por uso con una suscripción de Azure: sin eso la cuenta no puede enviar. Precio publicado: 42 dólares por millón de destinatarios.', 'Centro de administración de Exchange > Flujo de correo > High Volume Email > Agregar una cuenta HVE.', 'En el equipo: servidor smtp.hve.mx.microsoft, puerto 587, TLS activado, la cuenta nueva y su contraseña. No puede recibir respuestas.', 'Si tu organización tiene activados los «valores predeterminados de seguridad», aquí también se bloquean las contraseñas: no los desactives por un escáner, elige otra salida.'],
        relay: ['Centro de administración de Exchange > Flujo de correo > Conectores > Agregar: desde «El servidor de correo de su organización», identificado por tu dirección IP pública (o por un certificado, que es lo que recomienda Microsoft).', 'En el equipo: tu dirección MX (se parece a tuempresa-com.mail.protection.outlook.com), puerto 25, TLS activado, sin usuario ni contraseña.', 'Agrega esa dirección IP a tu registro SPF. Comprueba que tu proveedor de internet no bloquee el puerto 25.'],
        provider: ['Da de alta tu dominio en el servicio y publica los registros SPF y DKIM que te entregue, o tu correo parecerá falsificado.', 'Usa una contraseña por equipo: así puedes anular una sin parar el resto.', 'No empieces con Azure Communication Services Email: Microsoft lo retira el 30 de septiembre de 2028.'],
        answer: []
      },
      why: {
        'no-oauth': 'no puede entrar con OAuth', 'ask-oauth': 'pregunta al fabricante si lo admite', 'hve-internal': 'solo entrega dentro de tu empresa',
        'ask-outside': 'solo si nunca escribe fuera de tu empresa', 'relay-hosted': 'Microsoft no lo permite desde un alojamiento de terceros', 'relay-ip': 'necesita una dirección fija que uses solo tú',
        'ask-ip': 'solo con una dirección fija que uses solo tú', 'ask-kind': 'solo desde tu oficina o tu servidor', 'direct-internal': 'no entrega fuera de tu empresa',
        'direct-blocked': 'Microsoft lo bloquea en organizaciones nuevas y lo desaconseja para la mayoría', person: 'no está pensado para el buzón de una persona'
      },
      opt: { oauth: 'OAuth', hve: 'High Volume Email', relay: 'Relay SMTP', provider: 'Servicio de envío', direct: 'Direct Send' },
      planB: 'Primero pregunta al fabricante si admite OAuth (mensaje más abajo). Si no lo admite, esta es la salida:',
      note: {
        'old-tls': 'Se conectó con TLS 1.0 o 1.1 ({v} % en el informe). Microsoft exige TLS 1.2 o posterior para este envío: el equipo es antiguo y quizá tampoco pueda con OAuth ni con High Volume Email.',
        'port-465': 'El puerto 465 no funciona con smtp.office365.com. Microsoft pide el 587.', mixed: 'Aparece con contraseña y con OAuth: algo sigue usando la contraseña antigua.', odd: 'Tipo de inicio de sesión no reconocido: «{v}».'
      },
      place: {
        hve: 'High Volume Email. Por ahora no le afecta; acepta contraseñas hasta septiembre de 2028 y solo entrega dentro de tu empresa.', 'hve-old': 'High Volume Email, dirección antigua. Cámbiala por smtp.hve.mx.microsoft: Microsoft retirará esta.',
        mx: 'Relay o Direct Send, sin contraseña. Este cambio no le afecta. Si no hay un conector, revísalo: «Reject Direct Send» lo bloquea (error 550 5.7.68).', acs: 'Azure Communication Services Email. Por ahora no le afecta, pero Microsoft lo retira el 30 de septiembre de 2028.',
        personal: 'Una cuenta personal de Outlook.com, no de Microsoft 365 para empresas. Tiene sus propias reglas, que aquí no se revisan.', other: 'No es un servidor de Microsoft 365. Este cambio no le afecta.'
      },
      rejected: 'Descartado', maybe: 'Posible', guess: 'deducido por el nombre', msgs: 'mensajes', line: 'línea', plan: 'Salida', from: { report: 'en el informe', list: 'en tu lista', settings: 'en la configuración' },
      exTitle: 'Si necesitas más tiempo: la exención', ex: 'Dura hasta el 31 de marzo de 2027 (quedan {d} días) y cubre hasta 50 buzones. La pide un administrador global o de Exchange en aka.ms/SMTPBasicAuthDiag, de 10 en 10 direcciones. Da tiempo; no resuelve el problema.',
      exOver: 'El plazo de la exención terminó el 31 de marzo de 2027. Las fechas de esta herramienta se revisaron el 28 de diciembre de 2026: lee el último aviso de Microsoft.',
      exTrap: 'Poner SmtpClientAuthenticationDisabled en $false no es una exención. Lo dice Microsoft.', batch: 'Grupo', overflow: '{n} no caben en los 50: migra estos primero',
      askTitle: 'Mensaje para el fabricante o proveedor', ask: 'Hola. Usamos su producto para enviar correo por Microsoft 365 (smtp.office365.com) con usuario y contraseña. Microsoft empieza a apagar esa forma de envío a finales de enero de 2027.\n\n1. ¿Nuestro modelo o versión admite OAuth 2.0 para enviar con Exchange Online? ¿Desde qué firmware o versión?\n2. Si no lo admite, ¿hay una actualización prevista y para cuándo?\n3. ¿Puede enviar por un relay SMTP sin usuario, por el puerto 25 y con TLS?\n\nModelo / versión: ________',
      silent: 'No todo aparece: el informe cubre 90 días como máximo y muestra buzones, no equipos. No verás una alarma que solo escribe cuando algo falla ni dos escáneres que comparten buzón. Recorre la oficina y pregunta.',
      error550: 'El error que verás cuando se apague: 550 5.7.30 Basic authentication is not supported for Client Submission.'
    }
  };

  function fill(s, p) { return s.replace(/\{(\w+)\}/g, function (m, k) { return p[k] != null ? p[k] : m; }); }
  function stepsFor(s, lang) {
    var t = T[lang].steps[s.route]; if (!t) return [];
    return Array.isArray(t) ? t : t[s.kind === 'website' ? 'website' : s.kind === 'person' ? 'person' : 'other'];
  }
  function noteText(s, n, lang) { return fill(T[lang].note[n], { v: n === 'odd' ? s.odd : Math.round(s.oldTls) }); }
  function placeText(p, lang) { return T[lang].place[p.host === 'smtp-hve.office365.com' ? 'hve-old' : p.type]; }
  function verdictText(r, lang) {
    var v = T[lang].verdict[r.verdict], one = r.stops === 1 && lang === 'es' && r.verdict === 'stops';
    return { title: one ? '1 dejará de enviar correo' : fill(v[0], { n: r.stops, c: r.check }), text: r.verdict === 'error' ? T[lang].error[r.error] : v[1] };
  }

  function render(r, lang) {
    var t = T[lang], v = verdictText(r, lang), L = ['Apagón ' + VERSION, '', '>> ' + v.title, '   ' + v.text];
    if (r.error && r.verdict !== 'error') L.push('   ' + t.error[r.error]);
    r.senders.forEach(function (s) {
      L.push('', '[' + t.state[s.state] + '] ' + s.id + (s.messages != null ? ' · ' + s.messages + ' ' + t.msgs : '') + ' · ' + t.kind[s.kind] + (s.guessed ? ' (' + t.guess + ')' : ''));
      s.notes.forEach(function (n) { L.push('   ! ' + noteText(s, n, lang)); });
      if (s.state === 'keeps') return;
      if (s.askFirst && s.route !== 'answer') L.push('   ' + t.planB);
      L.push('   ' + t.plan + ': ' + t.route[s.route][0], '   ' + t.route[s.route][1]);
      stepsFor(s, lang).forEach(function (x, i) { L.push('   ' + (i + 1) + '. ' + x); });
      s.missing.forEach(function (m) { L.push('   ? ' + t.q[m]); });
      ['no', 'maybe'].forEach(function (fit) {
        var list = Object.keys(s.options).filter(function (k) { return k !== s.route && s.options[k][0] === fit && s.options[k][1]; });
        if (list.length) L.push('   ' + (fit === 'no' ? t.rejected : t.maybe) + ': ' + list.map(function (k) { return t.opt[k] + ' (' + t.why[s.options[k][1]] + ')'; }).join('; '));
      });
    });
    r.places.forEach(function (p) { L.push('', '· ' + p.host + ' (' + t.line + ' ' + p.line + '): ' + placeText(p, lang)); });
    if (r.stops + r.check) {
      L.push('', t.exTitle, '   ' + (r.daysLeft < 0 ? t.exOver : fill(t.ex, { d: r.daysLeft })), '   ' + t.exTrap);
      r.batches.forEach(function (b, i) { L.push('   ' + t.batch + ' ' + (i + 1) + ': ' + b.join(', ')); });
      if (r.overflow.length) L.push('   ' + fill(t.overflow, { n: r.overflow.length }) + ': ' + r.overflow.join(', '));
      L.push('', t.error550);
    }
    if (r.senders.length) L.push(t.silent);
    return L.join('\n');
  }

  function samples() {
    return {
      office: {
        report: '"Sender address","Domain","Authentication Protocol","TLS 1.0","TLS 1.1","TLS 1.2","Messages sent"\n"billing@example.com","example.com","TlsAuthLogin","0","0","100","1,240"\n"scanner@example.com","example.com","TlsAuthLogin","100","0","0","318"\n"alerts@example.com","example.com","TlsAuthLogin","0","0","100","96"\n"crm@example.com","example.com","XOAUTH2","0","0","100","2,051"\n',
        settings: '', answers: { 'billing@example.com': { kind: 'app', outside: 'yes', oauth: 'no', ip: 'yes' }, 'scanner@example.com': { kind: 'device', outside: 'yes', oauth: 'no', ip: 'no' }, 'alerts@example.com': { kind: 'app', outside: 'no', oauth: 'no', ip: 'unknown' } }
      },
      website: {
        report: '', answers: {},
        settings: "// wp-config.php\ndefine( 'WPMS_ON', true );\ndefine( 'WPMS_SMTP_HOST', 'smtp.office365.com' );\ndefine( 'WPMS_SMTP_PORT', 465 );\ndefine( 'WPMS_SSL', 'ssl' );\ndefine( 'WPMS_SMTP_USER', 'web@example.com' );\ndefine( 'WPMS_SMTP_PASS', 'not-a-real-password' );\n"
      },
      ready: { report: 'Sender address,Domain,Authentication Protocol,TLS 1.0,TLS 1.1,TLS 1.2,Messages sent\nscanner@example.com,example.com,XOAUTH2,0,0,100,210\nweb@example.com,example.com,XOAUTH2,0,0,100,88\n', settings: '', answers: {} }
    };
  }

  // answers file: sender,kind,outside,oauth,ip
  function readAnswers(text) {
    var rows = parseCsv(text), h = rows.shift().map(plain), out = {};
    var c = { sender: h.indexOf('sender'), kind: h.indexOf('kind'), outside: h.indexOf('outside'), oauth: h.indexOf('oauth'), ip: h.indexOf('ip') };
    if (c.sender < 0) throw new Error('the answers file needs a header: sender,kind,outside,oauth,ip');
    rows.forEach(function (r) {
      var a = {}; Object.keys(c).forEach(function (k) { if (k !== 'sender' && c[k] >= 0 && r[c[k]]) a[k] = r[c[k]].toLowerCase(); });
      if (a.kind && KINDS.indexOf(a.kind) < 0) throw new Error('kind must be one of: ' + KINDS.join(', ') + ' (got "' + a.kind + '")');
      ['outside', 'oauth', 'ip'].forEach(function (k) { if (a[k] && YN.indexOf(a[k]) < 0) throw new Error(k + ' must be yes, no or unknown (got "' + a[k] + '")'); });
      out[r[c.sender].toLowerCase()] = a;
    });
    return out;
  }

  var api = { VERSION: VERSION, FACTS: FACTS, KINDS: KINDS, YN: YN, T: T, analyze: analyze, readReport: readReport, readSettings: readSettings, readAnswers: readAnswers, render: render, samples: samples, fill: fill, stepsFor: stepsFor, noteText: noteText, placeText: placeText, verdictText: verdictText, decode: decode };

  if (typeof require === 'function' && typeof module === 'object' && require.main === module) {
    var fs = require('fs'), argv = process.argv.slice(2), o = { lang: 'en' }, inp = {};
    var die = function (m) { console.error(m); process.exit(2); };
    var file = function (p) { try { return decode(new Uint8Array(fs.readFileSync(p === '-' ? 0 : p))); } catch (e) { return die('Cannot read ' + p + ': ' + e.message); } };
    for (var i = 0; i < argv.length; i++) {
      var a = argv[i], need = function () { if (argv[i + 1] == null) die(a + ' needs a value'); return argv[++i]; };
      if (a === '--help' || a === '-h') {
        console.log('Apagón ' + VERSION + ' — what stops sending email when Microsoft 365 switches off passwords, and the way out for each one\n\n' +
          'Usage: node apagon.js [report.csv] [--settings file] [--answers answers.csv] [--lang en|es] [--json]\n       node apagon.js --demo office|website|ready\n\n' +
          'report.csv     Exchange admin center > Reports > Mail flow > SMTP AUTH clients > Export (90 days), or a list of addresses\n' +
          '--settings     wp-config.php, .env, PHP, JSON, Postfix... Passwords are never kept nor printed\n' +
          '--answers      CSV with header sender,kind,outside,oauth,ip (kind: ' + KINDS.join(', ') + '; the rest: yes, no, unknown)\n' +
          'Offline: no network call. Exit codes: 0 nothing stops, 1 something stops or needs checking, 2 usage or input error.');
        process.exit(0);
      } else if (a === '--version') { console.log(VERSION); process.exit(0); }
      else if (a === '--json') o.json = true;
      else if (a === '--lang') o.lang = need();
      else if (a === '--demo') { o.demo = need(); if (!Object.prototype.hasOwnProperty.call(samples(), o.demo)) die('--demo must be one of: office, website, ready'); inp = samples()[o.demo]; }
      else if (a === '--settings') inp.settings = (inp.settings ? inp.settings + '\n\n' : '') + file(need());
      else if (a === '--answers') { try { inp.answers = readAnswers(file(need())); } catch (e) { die('--answers: ' + e.message); } }
      else if (a === '--today') { o.today = need(); if (isNaN(Date.parse(o.today))) die('--today must be YYYY-MM-DD'); }
      else if (a[0] === '-' && a !== '-') die('Unknown option: ' + a + ' (try --help)');
      else if (inp.report) die('Give one report file only');
      else inp.report = file(a);
    }
    if (!T[o.lang]) die('--lang must be en or es');
    if (!inp.report && !inp.settings) die('Give the report, --settings or --demo office (try --help)');
    inp.today = o.today;
    var res = analyze(inp);
    console.log(o.json ? JSON.stringify(res, null, 2) : render(res, o.lang));
    process.exit(res.verdict === 'error' || res.verdict === 'empty' ? 2 : res.stops + res.check ? 1 : 0);
  }
  return api;
});
