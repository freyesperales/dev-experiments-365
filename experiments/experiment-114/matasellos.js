#!/usr/bin/env node
'use strict';
// Matasellos — paste the headers of an email (or the bounce you got) and see,
// in plain words, why it failed SPF, DKIM or DMARC and what to fix.
// Offline, zero dependencies. Works as a Node CLI and in the browser.
// Daily Security Lab · Experiment 114 · MIT licence.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Matasellos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function uniq(a) { var o = []; a.forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o; }
  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v && v[k] != null ? v[k] : ''; }); }
  function domainOfAddress(s) {
    if (!s) return null;
    var m = String(s).match(/<([^<>]*)>\s*$/) || String(s).match(/<([^<>]*)>/);
    var a = m ? m[1] : String(s);
    a = a.replace(/\([^)]*\)/g, ' ').trim();
    var at = a.lastIndexOf('@');
    if (at < 0) return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(a) ? low(a) : null;
    var d = a.slice(at + 1).replace(/[>\s;,"'].*$/, '');
    return d ? low(d).replace(/\.$/, '') : null;
  }
  function localOfAddress(s) {
    if (!s) return '';
    var m = String(s).match(/<([^<>]*)>/); var a = m ? m[1] : String(s);
    var at = a.lastIndexOf('@'); return at < 0 ? '' : a.slice(0, at).trim().replace(/^["']|["']$/g, '');
  }

  // A rough organisational domain. Real DMARC uses the DNS Tree Walk of
  // RFC 9989; offline we approximate it with the common two-label suffixes
  // (example.co.uk, example.com.ar, example.gob.cl). Used only to explain
  // alignment; the receiver's own dmarc= result always wins.
  var SECOND_LEVEL = { co: 1, com: 1, net: 1, org: 1, gov: 1, gob: 1, edu: 1, ac: 1, or: 1, ne: 1, nom: 1, mil: 1 };
  function orgOf(d) {
    if (!d) return null;
    var p = low(d).split('.').filter(Boolean);
    if (p.length <= 2) return p.join('.');
    var tld = p[p.length - 1], sld = p[p.length - 2];
    var take = tld.length === 2 && SECOND_LEVEL[sld] ? 3 : 2;
    return p.slice(-take).join('.');
  }

  // Services that send mail for other people's domains. Only a friendly name.
  var SERVICES = {
    'gappssmtp.com': 'Google Workspace (default key)', 'onmicrosoft.com': 'Microsoft 365 (default domain)',
    'google.com': 'Google', 'outlook.com': 'Microsoft (Outlook.com)', 'protection.outlook.com': 'Microsoft 365',
    'sendgrid.net': 'SendGrid', 'sendgrid.info': 'SendGrid', 'amazonses.com': 'Amazon SES',
    'mcsv.net': 'Mailchimp', 'mcdlv.net': 'Mailchimp', 'mandrillapp.com': 'Mailchimp Transactional',
    'mailgun.org': 'Mailgun', 'sparkpostmail.com': 'SparkPost', 'sendinblue.com': 'Brevo', 'brevo.com': 'Brevo',
    'mailjet.com': 'Mailjet', 'hubspotemail.net': 'HubSpot', 'klaviyomail.com': 'Klaviyo', 'shopifyemail.com': 'Shopify Email',
    'zendesk.com': 'Zendesk', 'freshdesk.com': 'Freshdesk', 'salesforce.com': 'Salesforce', 'exacttarget.com': 'Salesforce Marketing Cloud',
    'constantcontact.com': 'Constant Contact', 'ccsend.com': 'Constant Contact', 'postmarkapp.com': 'Postmark', 'mtasv.net': 'Postmark',
    'zoho.com': 'Zoho', 'zohomail.com': 'Zoho', 'googlegroups.com': 'Google Groups', 'groups.io': 'Groups.io',
    'gmail.com': 'Gmail', 'googlemail.com': 'Gmail', 'hotmail.com': 'Outlook.com', 'live.com': 'Outlook.com',
    'yahoo.com': 'Yahoo', 'icloud.com': 'iCloud', 'me.com': 'iCloud', 'fastmail.com': 'Fastmail', 'pobox.com': 'Pobox'
  };
  var FORWARDERS = { 'googlegroups.com': 1, 'groups.io': 1, 'gmail.com': 1, 'googlemail.com': 1, 'outlook.com': 1, 'hotmail.com': 1, 'live.com': 1, 'yahoo.com': 1, 'icloud.com': 1, 'me.com': 1, 'fastmail.com': 1, 'pobox.com': 1 };
  function serviceOf(d) {
    if (!d) return null;
    var parts = low(d).split('.');
    for (var i = 0; i < parts.length - 1; i++) { var k = parts.slice(i).join('.'); if (SERVICES[k]) return { key: k, name: SERVICES[k], forwarder: !!FORWARDERS[k] }; }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Header parsing
  // ---------------------------------------------------------------------------
  var HEADER_LINE = /^([A-Za-z0-9][A-Za-z0-9-]{0,76}):[ \t]?(.*)$/;
  var INTERESTING = /^(from|received|return-path|authentication-results|dkim-signature|received-spf|arc-seal|arc-message-signature|arc-authentication-results|x-forefront-antispam-report|reporting-mta|final-recipient|diagnostic-code|delivered-to|list-id|x-original-to)$/i;

  // Splits pasted text into header blocks. A bounce usually holds two: the
  // bounce's own headers and, further down, the original message's headers.
  function findBlocks(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/^﻿/, '').split('\n');
    var blocks = [], cur = null;
    function close() {
      if (cur && cur.headers.length >= 2 && cur.headers.some(function (h) { return INTERESTING.test(h.name); })) blocks.push(cur);
      cur = null;
    }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      // Some apps indent the original headers inside a bounce ("> " quoting or spaces).
      var stripped = line.replace(/^>\s?/, '');
      var m = stripped.match(HEADER_LINE);
      if (m && !(cur && /^[ \t]/.test(line) && cur.headers.length)) {
        if (!cur) cur = { start: i, headers: [] };
        cur.headers.push({ name: m[1], value: m[2] });
      } else if (cur && cur.headers.length && /^[ \t]+\S/.test(stripped)) {
        var h = cur.headers[cur.headers.length - 1];
        h.value += ' ' + stripped.trim();
      } else {
        close();
      }
    }
    close();
    blocks.forEach(function (b) {
      b.headers.forEach(function (h) { h.value = h.value.replace(/\s+/g, ' ').trim(); h.lname = h.name.toLowerCase(); });
    });
    return blocks;
  }
  function all(block, name) { name = name.toLowerCase(); return block ? block.headers.filter(function (h) { return h.lname === name; }) : []; }
  function first(block, name) { var a = all(block, name); return a.length ? a[0].value : null; }

  // Split on ';' outside quotes and comments.
  function splitTop(value, sep) {
    var out = [], buf = '', depth = 0, q = false;
    for (var i = 0; i < value.length; i++) {
      var c = value[i];
      if (c === '"' && depth === 0) q = !q;
      else if (!q && c === '(') depth++;
      else if (!q && c === ')' && depth > 0) depth--;
      if (c === sep && !q && depth === 0) { out.push(buf); buf = ''; } else buf += c;
    }
    out.push(buf);
    return out.map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // RFC 8601 Authentication-Results. Microsoft 365 writes it without the
  // authserv-id; that case is detected because the first part is method=result.
  function parseAR(value) {
    var parts = splitTop(value, ';');
    var res = { authservId: null, results: [], raw: value };
    if (!parts.length) return res;
    var firstPart = parts[0];
    if (/^[a-z0-9_.-]+\s*=/i.test(firstPart.replace(/\([^)]*\)/g, '').trim())) res.authservId = null;
    else { res.authservId = low(firstPart.replace(/\([^)]*\)/g, '').trim().split(/\s+/)[0]); parts.shift(); }
    parts.forEach(function (p) {
      if (/^none$/i.test(p)) return;
      var comments = [], body = p.replace(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, function (_, c) { comments.push(c.trim()); return ' '; });
      var tokens = body.match(/[^\s=]+\s*=\s*(?:"[^"]*"|[^\s]+)/g) || [];
      if (!tokens.length) return;
      var mr = tokens[0].split('='); var method = low(mr[0]); var result = low(mr.slice(1).join('=').replace(/"/g, ''));
      var r = { method: method, result: result, comment: comments.join(' '), props: {} };
      tokens.slice(1).forEach(function (t) { var i = t.indexOf('='); r.props[low(t.slice(0, i))] = t.slice(i + 1).trim().replace(/^"|"$/g, ''); });
      // Gmail puts the DMARC policy in the comment: (p=REJECT sp=REJECT dis=NONE)
      if (method === 'dmarc') {
        var cm = r.comment.match(/\bp=([a-z]+)/i); if (cm) r.policy = low(cm[1]);
        var dm = r.comment.match(/\bdis=([a-z]+)/i); if (dm) r.disposition = low(dm[1]);
        if (r.props.action) r.action = low(r.props.action);
      }
      res.results.push(r);
    });
    return res;
  }
  function tagList(value) {
    var o = {};
    splitTop(String(value || ''), ';').forEach(function (p) { var i = p.indexOf('='); if (i > 0) o[low(p.slice(0, i))] = p.slice(i + 1).replace(/\s+/g, ''); });
    return o;
  }
  function parseDkimSig(value) {
    var t = tagList(value);
    return { d: low(t.d), s: t.s || '', i: t.i || '', a: low(t.a), c: low(t.c), l: t.l, h: low(t.h).split(':').filter(Boolean), raw: value };
  }
  function parseForefront(value) {
    var o = {};
    String(value || '').split(';').forEach(function (p) { var i = p.indexOf(':'); if (i > 0) o[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim(); });
    return o;
  }

  // ---------------------------------------------------------------------------
  // Bounce codes. Texts checked against Google's "Gmail SMTP errors and codes"
  // (updated 2026-11-10) and Microsoft's 5.7.515 and anti-spam header pages.
  // ---------------------------------------------------------------------------
  var GMAIL = {
    '5.7.26': 'gmail-unauth', '4.7.26': 'gmail-unauth-temp', '5.7.32': 'gmail-align', '4.7.32': 'gmail-align',
    '5.7.27': 'gmail-spf', '4.7.27': 'gmail-spf', '5.7.30': 'gmail-dkim', '4.7.30': 'gmail-dkim',
    '5.7.40': 'gmail-nodmarc', '4.7.40': 'gmail-nodmarc', '5.7.25': 'gmail-ptr', '4.7.23': 'gmail-ptr',
    '5.7.24': 'gmail-spf-suspicious', '4.7.24': 'gmail-spf-suspicious', '5.7.29': 'gmail-tls', '4.7.29': 'gmail-tls'
  };
  function findBounces(text) {
    var out = [], seen = {};
    var re = /\b([245]\d\d)[ -]+([245]\.\d{1,3}\.\d{1,3})\b([^\n]{0,400})/g, m;
    var t = String(text || '').replace(/\r\n?/g, '\n');
    // Gmail wraps long replies as "550-5.7.26 text\n550-5.7.26 more\n550 5.7.26 end". Join them.
    var cont = /^([245]\d\d)-([245]\.\d{1,3}\.\d{1,3}) ([^\n]*)\n[ \t]*\1[ -]\2 /m, guard = 0;
    while (cont.test(t) && guard++ < 50) t = t.replace(cont, '$1-$2 $3 ');
    while ((m = re.exec(t))) {
      var smtp = m[1], code = m[2], rest = m[3];
      var key = classify(smtp, code, rest);
      var id = smtp + ' ' + code + ' ' + key;
      if (seen[id]) continue; seen[id] = 1;
      out.push({ smtp: smtp, code: code, temporary: code[0] === '4' || smtp[0] === '4', key: key, text: (smtp + ' ' + code + rest).trim().slice(0, 300) });
    }
    return out;
  }
  function classify(smtp, code, rest) {
    var r = low(rest);
    if (code === '5.7.26') {
      if (/dmarc policy/.test(r)) return 'gmail-dmarc-policy';
      if (/hard fail policy|-all/.test(r)) return 'gmail-spf-hardfail';
      return 'gmail-unauth';
    }
    if (code === '4.7.26' && /dmarc policy/.test(r)) return 'gmail-dmarc-dns';
    if (code === '5.7.40' && smtp === '504') return 'other';
    if (GMAIL[code]) return GMAIL[code];
    if (code === '5.7.515') return 'ms-515';
    if (code === '5.7.509') return 'ms-509';
    if (code === '5.7.1' && /as9031519/.test(r)) return 'ms-as9031519';
    if (code === '5.7.1' && /low reputation/.test(r)) return 'gmail-reputation';
    if (code === '5.7.1' && /unsolicited/.test(r)) return 'gmail-unsolicited';
    if (code === '5.7.1' && /ipv6/.test(r)) return 'gmail-ipv6';
    if (/^5\.1\.[0-9]$/.test(code) && /does not exist|doesn't exist|user unknown|recipient not found|no such user|resolver\.adr\.recipnotfound/.test(r)) return 'no-such-user';
    if (code === '5.2.2' || code === '4.2.2') return 'mailbox-full';
    return 'other';
  }
  function isBounce(blocks, text) {
    var b = blocks[0];
    var from = low(first(b, 'from')), subj = low(first(b, 'subject')), ct = low(first(b, 'content-type'));
    if (/mailer-daemon|postmaster|mail delivery/.test(from)) return true;
    if (/multipart\/report/.test(ct)) return true;
    if (/undeliver|delivery status notification|returned mail|failure notice|no se puede entregar|no entregado/.test(subj)) return true;
    if (!b && findBounces(text).length) return true;
    return all(b, 'reporting-mta').length > 0;
  }

  // ---------------------------------------------------------------------------
  // Analysis
  // ---------------------------------------------------------------------------
  function analyze(text) {
    var blocks = findBlocks(text);
    var bounces = findBounces(text);
    var bounce = isBounce(blocks, text) || (bounces.length > 0 && !blocks.some(function (b) { return all(b, 'authentication-results').length; }));
    // The message we explain: for a bounce, the original message's headers if
    // they were included; otherwise the first block.
    var msg = blocks[0] || null;
    if (bounce) {
      var orig = blocks.filter(function (b, i) { return (i > 0 || !isBounce([b], '')) && first(b, 'from') && !/mailer-daemon|postmaster|mail delivery/i.test(first(b, 'from')); });
      msg = orig.length ? orig[0] : null;
    }
    var r = { version: VERSION, kind: bounce ? 'bounce' : (msg ? 'headers' : 'empty'), bounces: bounces, findings: [], from: null, fromOrg: null };
    if (msg) Object.assign(r, readMessage(msg));
    diagnose(r);
    return r;
  }

  function readMessage(b) {
    var out = {};
    out.fromRaw = first(b, 'from');
    out.from = domainOfAddress(out.fromRaw);
    out.fromOrg = orgOf(out.from);
    out.subject = first(b, 'subject');
    out.returnPath = domainOfAddress(first(b, 'return-path'));
    out.returnPathLocal = localOfAddress(first(b, 'return-path'));
    out.listId = first(b, 'list-id');
    out.received = all(b, 'received').map(function (h) { return h.value; });
    out.dkimSigs = all(b, 'dkim-signature').map(function (h) { return parseDkimSig(h.value); });
    var ars = all(b, 'authentication-results').map(function (h) { return parseAR(h.value); });
    // The first Authentication-Results in the list was added by the last
    // server, the one that delivered the message to you. RFC 8601 section 5:
    // trust only the ones your own receiving system added.
    out.trusted = ars[0] || null;
    out.otherAR = ars.slice(1);
    out.receivedSpf = first(b, 'received-spf');
    out.arc = readArc(b);
    out.forefront = first(b, 'x-forefront-antispam-report') ? parseForefront(first(b, 'x-forefront-antispam-report')) : null;
    return out;
  }
  function readArc(b) {
    var sets = {};
    function slot(i) { return sets[i] || (sets[i] = { i: +i }); }
    all(b, 'arc-seal').forEach(function (h) { var t = tagList(h.value); if (t.i) { var s = slot(t.i); s.cv = low(t.cv); s.d = low(t.d); } });
    all(b, 'arc-authentication-results').forEach(function (h) {
      var m = h.value.match(/^\s*i\s*=\s*(\d+)\s*;\s*(.*)$/i);
      if (m) { var s = slot(m[1]); s.ar = parseAR(m[2]); }
    });
    return Object.keys(sets).map(function (k) { return sets[k]; }).sort(function (a, b2) { return a.i - b2.i; });
  }
  function name0(r) { return r.from || '?'; }
  function resultOf(ar, method) { if (!ar) return null; for (var i = 0; i < ar.results.length; i++) if (ar.results[i].method === method) return ar.results[i]; return null; }
  function resultsOf(ar, method) { return ar ? ar.results.filter(function (x) { return x.method === method; }) : []; }
  function dkimDomain(x) { return low(x.props['header.d'] || (x.props['header.i'] || '').replace(/^.*@/, '')); }

  function diagnose(r) {
    var F = r.findings;
    function add(level, key, vars) { F.push({ level: level, key: key, vars: vars || {} }); }

    r.bounces.forEach(function (bn) { add(bn.key === 'other' ? 'check' : (bn.temporary ? 'check' : 'fix'), 'bounce-' + bn.key, { code: bn.smtp + ' ' + bn.code, text: bn.text, temp: bn.temporary }); });

    if (!r.from && !r.trusted && !(r.dkimSigs && r.dkimSigs.length)) {
      if (!r.bounces.length) add('check', 'need-headers');
      else if (r.kind === 'bounce') add('info', 'bounce-no-original');
      r.verdict = verdictFrom(r);
      return;
    }

    var ar = r.trusted, from = r.from, fromOrg = r.fromOrg;
    var spf = resultOf(ar, 'spf'), dmarc = resultOf(ar, 'dmarc'), compauth = resultOf(ar, 'compauth'), arcRes = resultOf(ar, 'arc');
    var dkims = resultsOf(ar, 'dkim');
    var mailfrom = spf ? domainOfAddress(spf.props['smtp.mailfrom'] || '') || low(spf.props['smtp.mailfrom']) : null;
    if (!mailfrom) mailfrom = r.returnPath;
    if (!mailfrom && spf && spf.props['smtp.helo']) mailfrom = low(spf.props['smtp.helo']);
    r.mailfrom = mailfrom;
    if (!from && dmarc && dmarc.props['header.from']) { from = r.from = low(dmarc.props['header.from']); fromOrg = r.fromOrg = orgOf(from); }

    // --- our own alignment reading (relaxed and strict) ----------------------
    var spfPass = spf && spf.result === 'pass';
    var spfAligned = !!(spfPass && mailfrom && orgOf(mailfrom) === fromOrg);
    var spfStrict = !!(spfPass && mailfrom === from);
    dkims = dkims.filter(function (x) { var d = dkimDomain(x); return d && d !== 'none'; });
    var dk = dkims.map(function (x) { var d = dkimDomain(x); return { d: d, s: x.props['header.s'] || '', result: x.result, comment: x.comment, aligned: !!d && orgOf(d) === fromOrg, strict: d === from }; });
    // Signatures present but not evaluated by the receiver (only DKIM-Signature).
    if (!dkims.length && r.dkimSigs.length) dk = r.dkimSigs.map(function (s) { return { d: s.d, s: s.s, result: 'not-shown', comment: '', aligned: orgOf(s.d) === fromOrg, strict: s.d === from }; });
    var dkimAlignedPass = dk.some(function (x) { return x.result === 'pass' && x.aligned; });
    var dkimOtherPass = dk.filter(function (x) { return x.result === 'pass' && !x.aligned; });
    var bodyHash = dk.some(function (x) { return x.result === 'fail' && /body hash/i.test(x.comment || ''); }) || /body hash did not verify/i.test(ar ? ar.raw : '');
    r.alignment = { spf: spf ? spf.result : null, spfAligned: spfAligned, spfSameOrg: !!(mailfrom && orgOf(mailfrom) === fromOrg), spfStrict: spfStrict, mailfrom: mailfrom, dkim: dk, dkimAligned: dkimAlignedPass, ours: spfAligned || dkimAlignedPass };
    r.dmarc = dmarc ? { result: dmarc.result, policy: dmarc.policy || null, action: dmarc.action || dmarc.disposition || null } : null;
    r.compauth = compauth ? { result: compauth.result, reason: compauth.props.reason || null } : null;

    // --- forwarding and lists -------------------------------------------------
    var srs = /^srs[01][=+-]/i.test(r.returnPathLocal || '') || /^srs[01][=+-]/i.test((spf && spf.props['smtp.mailfrom']) || '');
    var mfSvc = serviceOf(mailfrom);
    // Gmail and Microsoft 365 seal every message they receive (ARC i=1 by
    // google.com or microsoft.com). Those seals are the receiver itself, not
    // a forwarder, so they are left out of the forwarding story.
    var receiverOrg = ar && ar.authservId ? orgOf(ar.authservId) : (compauth ? 'microsoft.com' : null);
    var arcSets = (r.arc || []).filter(function (s) { return !s.d || orgOf(s.d) !== receiverOrg; });
    r.arcExternal = arcSets.length;
    var arcFirst = arcSets[0] && arcSets[0].ar;
    var arcEarlierPass = !!arcFirst && (resultsOf(arcFirst, 'dmarc').some(function (x) { return x.result === 'pass'; }) || resultsOf(arcFirst, 'dkim').some(function (x) { return x.result === 'pass' && orgOf(dkimDomain(x)) === fromOrg; }));
    var forwarded = srs || !!r.listId || (arcSets.length > 0 && arcSets[0].d && orgOf(arcSets[0].d) !== fromOrg) || !!(mfSvc && mfSvc.forwarder && orgOf(mailfrom) !== fromOrg);
    r.forwarded = forwarded; r.mailingList = !!r.listId; r.srs = srs;

    // --- trust of Authentication-Results -------------------------------------
    if (!ar && r.kind === 'bounce') {
      // Headers of the original message inside a bounce were written by the
      // sender's side: no receiver verdict, but the signatures are visible.
      var sigs = (r.dkimSigs || []).filter(function (s) { return s.d; });
      var own = sigs.filter(function (s) { return orgOf(s.d) === fromOrg; });
      if (sigs.length && !own.length) {
        var sv = serviceOf(sigs[0].d);
        add('fix', 'sent-unaligned-dkim', { from: name0(r), signer: sigs[0].d, svc: sv ? sv.name : sigs[0].d });
      } else if (!sigs.length) add('fix', 'sent-no-dkim', { from: name0(r) });
      else add('info', 'sent-own-dkim', { from: name0(r), sel: own[0].s || '?' });
    } else if (!ar) add('check', 'no-ar');
    var forged = (r.otherAR || []).filter(function (o) { return o.authservId && ar && o.authservId !== ar.authservId; });
    if (forged.length) add('info', 'other-ar', { ids: uniq(forged.map(function (o) { return o.authservId; })).join(', '), top: ar.authservId || 'Microsoft 365' });
    if (ar && ar.authservId && fromOrg && orgOf(ar.authservId) === fromOrg && (r.received || []).length < 2) add('info', 'ar-own');

    // --- the main story -------------------------------------------------------
    var dmarcRes = dmarc ? dmarc.result : null;
    var name = from || '?';
    if (dmarcRes === 'pass' || (!dmarc && (spfAligned || dkimAlignedPass) && ar)) {
      var how = dkimAlignedPass ? 'DKIM (d=' + dk.filter(function (x) { return x.result === 'pass' && x.aligned; })[0].d + ')' : 'SPF (' + mailfrom + ')';
      add('ok', 'dmarc-pass', { from: name, how: how });
      if (dkimAlignedPass && !spfAligned && spf && spf.result === 'pass' && mailfrom) add('info', 'spf-other-domain', { mailfrom: mailfrom, svc: mfSvc ? mfSvc.name : mailfrom });
      if (!dkimAlignedPass && spfAligned) add('check', 'only-spf', { from: name });
      if (forwarded && !dkimAlignedPass && spfAligned) add('info', 'forward-survived-spf');
      add('info', 'pass-not-trust');
    } else if (dmarcRes === 'fail' || (dmarc == null && ar && !(spfAligned || dkimAlignedPass) && (spf || dk.length))) {
      var pol = dmarc && dmarc.policy ? dmarc.policy : null;
      if (forwarded && (arcEarlierPass || bodyHash || srs || r.listId)) {
        if (r.listId && bodyHash) add('fix', 'list-modified', { list: r.listId, from: name });
        else add('fix', 'forwarded', { from: name, via: (arcSets[0] && arcSets[0].d) || (mfSvc && mfSvc.name) || mailfrom || '?' });
        if (arcEarlierPass) add('info', 'arc-earlier-pass', { sealer: arcSets[0].d || '?' });
      } else if (dkimOtherPass.length || (spfPass && mailfrom && orgOf(mailfrom) !== fromOrg)) {
        var signer = dkimOtherPass.length ? dkimOtherPass[0].d : mailfrom;
        var svc = serviceOf(signer) || serviceOf(mailfrom);
        if (svc && /default/.test(svc.name)) add('fix', 'default-key', { from: name, svc: svc.name, signer: signer });
        else add('fix', 'service-unaligned', { from: name, svc: svc ? svc.name : signer, signer: signer });
      } else if (bodyHash) {
        add('fix', 'body-changed', { from: name });
      } else if (dk.some(function (x) { return x.result === 'fail' && x.aligned; })) {
        add('fix', 'own-dkim-broken', { from: name, sel: dk.filter(function (x) { return x.result === 'fail' && x.aligned; })[0].s || '?' });
      } else {
        add('fix', 'no-proof', { from: name, spf: spf ? spf.result : 'none', mailfrom: mailfrom || '?' });
      }
      if (pol) add('info', 'policy-' + (pol === 'reject' || pol === 'quarantine' ? pol : 'none'), { from: name });
    } else if (dmarcRes === 'none' || dmarcRes === 'bestguesspass') {
      if (dmarcRes === 'none' && !(spfAligned || dkimAlignedPass)) add('fix', 'no-proof', { from: name, spf: spf ? spf.result : 'none', mailfrom: mailfrom || '?' });
      add('fix', dmarcRes === 'bestguesspass' ? 'no-dmarc-would-pass' : 'no-dmarc', { from: name });
    } else if (dmarcRes === 'temperror' || dmarcRes === 'permerror') {
      add('check', 'dmarc-error', { from: name, res: dmarcRes });
    }

    // --- SPF details --------------------------------------------------------
    if (spf && spf.result === 'permerror') add('fix', 'spf-permerror', { mailfrom: mailfrom || '?' });
    if (spf && spf.result === 'temperror') add('check', 'spf-temperror');
    if (spf && spf.result === 'softfail' && !dkimAlignedPass) add('check', 'spf-softfail', { mailfrom: mailfrom || '?' });

    // --- DKIM signature hygiene ---------------------------------------------
    (r.dkimSigs || []).forEach(function (s) {
      if (s.l != null && s.l !== '') add('check', 'dkim-l', { d: s.d, l: s.l });
      if (s.a === 'rsa-sha1') add('fix', 'dkim-sha1', { d: s.d });
      if (s.h.length && s.h.indexOf('from') < 0) add('fix', 'dkim-no-from', { d: s.d });
    });
    if (r.dkimSigs && !r.dkimSigs.length && ar && !dkims.some(function (x) { return x.result === 'pass'; })) add('check', 'no-dkim', { from: name });

    // --- Microsoft composite authentication ----------------------------------
    if (r.compauth && r.compauth.reason) add(r.compauth.result === 'fail' ? 'check' : 'info', 'compauth', { result: r.compauth.result, reason: r.compauth.reason, text: compauthText(r.compauth.reason) });
    if (r.forefront) {
      var sfv = r.forefront.SFV, cat = r.forefront.CAT;
      if (sfv && SFV[sfv]) add(/^(SPM|SKS|SKB|BLK)$/.test(sfv) ? 'check' : 'info', 'sfv', { sfv: sfv, text: SFV[sfv] });
      if (cat && CAT[cat]) add(/^(SPOOF|PHSH|HPHSH|HPHISH|MALW|DIMP|UIMP|BIMP|GIMP)$/.test(cat) ? 'check' : 'info', 'cat', { cat: cat, text: CAT[cat] });
    }
    if (arcSets.length && !forwarded) add('info', 'arc-seen', { n: arcSets.length });
    if (arcSets.length || (arcRes && arcRes.result === 'pass' && forwarded)) add('info', 'arc-historic');
    if (r.compauth && r.compauth.reason === '130') add('info', 'arc-override');

    r.verdict = verdictFrom(r);
  }

  // Microsoft composite authentication reason codes, from
  // learn.microsoft.com/defender-office-365/message-headers-eop-mdo (2026-07-27).
  var COMPAUTH = {
    '000': 'ca000', '001': 'ca001', '002': 'ca002', '010': 'ca010', '100': 'ca100', '101': 'ca101', '102': 'ca102', '103': 'ca103', '104': 'ca104',
    '108': 'ca108', '109': 'ca109', '111': 'ca111', '112': 'ca112', '115': 'ca115', '116': 'ca116', '130': 'ca130', '201': 'ca201', '202': 'ca202',
    '501': 'ca501', '502': 'ca502', '601': 'ca601', '905': 'ca905'
  };
  function compauthText(code) {
    code = String(code);
    if (COMPAUTH[code]) return COMPAUTH[code];
    if (/^70[1-4]$/.test(code)) return 'ca70x';
    var c = code[0];
    return { '1': 'ca1xx', '2': 'ca2xx', '3': 'ca3xx', '4': 'ca4xx', '6': 'ca6xx', '7': 'ca7xx', '9': 'ca9xx' }[c] || 'caunknown';
  }
  var SFV = { NSPM: 'sfvNSPM', SPM: 'sfvSPM', SKS: 'sfvSKS', SKA: 'sfvSKA', SKB: 'sfvSKB', SKI: 'sfvSKI', SKN: 'sfvSKN', SKQ: 'sfvSKQ', SFE: 'sfvSFE', BLK: 'sfvBLK' };
  var CAT = { BULK: 'catBULK', SPM: 'catSPM', HSPM: 'catHSPM', PHSH: 'catPHSH', HPHSH: 'catHPHSH', HPHISH: 'catHPHSH', SPOOF: 'catSPOOF', MALW: 'catMALW', AMP: 'catMALW', DIMP: 'catIMP', UIMP: 'catIMP', BIMP: 'catIMP', GIMP: 'catIMP', INTOS: 'catINTOS', OSPM: 'catOSPM' };

  function verdictFrom(r) {
    var order = { fix: 0, check: 1, ok: 2, info: 3 };
    var main = r.findings.slice().sort(function (a, b) { return order[a.level] - order[b.level]; })[0];
    if (!main) return { level: 'info', key: 'nothing' };
    if (main.level === 'ok') return { level: 'ok', key: 'v-pass' };
    if (main.level === 'info') return { level: 'info', key: 'nothing' };
    return { level: main.level, key: 'v-' + main.key, vars: main.vars };
  }

  // ---------------------------------------------------------------------------
  // Words (English / Spanish)
  // ---------------------------------------------------------------------------
  var T = { en: {}, es: {} };
  function W(key, en, es) { T.en[key] = en; T.es[key] = es; }

  W('title', 'Matasellos', 'Matasellos');
  W('lv.fix', 'FIX', 'ARREGLAR'); W('lv.check', 'CHECK', 'REVISAR'); W('lv.ok', 'OK', 'BIEN'); W('lv.info', 'INFO', 'INFO');

  // Headline verdicts
  W('v-pass', 'This message is proven to come from its domain.', 'Este correo está demostrado como enviado por su dominio.');
  W('nothing', 'Nothing to explain yet.', 'Todavía no hay nada que explicar.');
  W('v-need-headers', 'Paste the full headers: the visible text of an email is not enough.', 'Pega las cabeceras completas: el texto visible del correo no basta.');

  // Findings: [title, body, fix]
  function F3(key, en, es) { W(key, en, es); }
  F3('need-headers',
    ['No email headers found', 'Paste the full headers of the message (or the whole bounce you received).', 'Gmail: open the message, ⋮ menu, "Show original", copy everything. Outlook on the web: ... menu, View, "View message details". Outlook for Windows: File, Properties, "Internet headers". Apple Mail: View, Message, "All Headers".'],
    ['No encontré cabeceras de correo', 'Pega las cabeceras completas del mensaje (o el rebote entero que recibiste).', 'Gmail: abre el mensaje, menú ⋮, «Mostrar original» y copia todo. Outlook en la web: menú ..., Ver, «Ver detalles del mensaje». Outlook para Windows: Archivo, Propiedades, «Encabezados de Internet». Apple Mail: Visualización, Mensaje, «Todas las cabeceras».']);
  F3('bounce-no-original',
    ['The bounce does not include the original headers', 'The explanation below comes only from the error code.', 'If you need more detail, send yourself a copy of the same message to a Gmail address and paste its headers here.'],
    ['El rebote no trae las cabeceras originales', 'La explicación de abajo sale solo del código de error.', 'Si necesitas más detalle, envíate una copia del mismo mensaje a una dirección de Gmail y pega aquí sus cabeceras.']);
  F3('no-ar',
    ['The receiving server did not add an Authentication-Results line', 'Without it we cannot see what the receiver decided. These may be the headers of a message you sent (copied from Sent) instead of one you received.', 'Paste the headers as seen by the person who received the message, or send a test to a Gmail or Outlook.com address and paste those.'],
    ['El servidor que lo recibió no agregó una línea Authentication-Results', 'Sin ella no se ve qué decidió quien recibió el correo. Puede que sean las cabeceras de un mensaje enviado (copiado de Enviados) y no de uno recibido.', 'Pega las cabeceras tal como las ve quien recibió el mensaje, o envía una prueba a una dirección de Gmail u Outlook.com y pega esas.']);
  F3('other-ar',
    ['There are older Authentication-Results lines from {ids}', 'They were added before the message reached the final server, or written by the sender. They prove nothing: only the top one, from {top}, counts (RFC 8601).', ''],
    ['Hay líneas Authentication-Results anteriores, de {ids}', 'Se agregaron antes de que el mensaje llegara al servidor final, o las escribió quien lo envió. No demuestran nada: solo cuenta la de arriba, de {top} (RFC 8601).', '']);
  F3('ar-own',
    ['The verdict was written by the sender\'s own domain', 'The top Authentication-Results line comes from a server of the same domain as the sender. That is normal inside a company, but it is not an outside receiver\'s opinion.', ''],
    ['El veredicto lo escribió el mismo dominio que envía', 'La línea Authentication-Results de arriba viene de un servidor del mismo dominio que el remitente. Es normal dentro de una empresa, pero no es la opinión de un receptor externo.', '']);
  F3('sent-unaligned-dkim',
    ['The original message was signed as {signer}, not as {from}', 'The copy inside the bounce shows a DKIM signature from {svc} only. For DMARC, the signature has to be from {from}; this one does not count, and SPF alone was not enough.', 'In the email service that sent it, turn on DKIM for {from} ("custom domain", "domain authentication" or "DKIM" in its settings) and publish the record it gives you.'],
    ['El mensaje original se firmó como {signer}, no como {from}', 'La copia dentro del rebote muestra solo una firma DKIM de {svc}. Para DMARC la firma debe ser de {from}; esta no cuenta, y SPF solo no bastó.', 'En el servicio de correo que lo envió, activa DKIM para {from} («dominio propio», «autenticación de dominio» o «DKIM» en su configuración) y publica el registro que te entrega.']);
  F3('sent-no-dkim',
    ['The original message was not signed with DKIM', 'The copy inside the bounce has no DKIM-Signature. Only SPF could prove it was yours, and it was not enough.', 'Turn on DKIM for {from} in your email provider.'],
    ['El mensaje original no iba firmado con DKIM', 'La copia dentro del rebote no tiene DKIM-Signature. Solo SPF podía demostrar que era tuyo, y no bastó.', 'Activa DKIM para {from} en tu proveedor de correo.']);
  F3('sent-own-dkim',
    ['The original message was signed as {from} (selector {sel})', 'The signature is from the right domain. If the receiver still failed it, the key in DNS may be wrong or the message changed on the way.', 'Check {sel}._domainkey.{from} in DNS against what your provider shows.'],
    ['El mensaje original se firmó como {from} (selector {sel})', 'La firma es del dominio correcto. Si el receptor igual la rechazó, la clave en el DNS puede estar mal o el mensaje cambió en el camino.', 'Compara {sel}._domainkey.{from} en el DNS con lo que muestra tu proveedor.']);
  F3('dmarc-pass',
    ['DMARC passed for {from}', 'The receiver checked that this message really comes from {from}, through {how}.', ''],
    ['DMARC aprobado para {from}', 'El receptor comprobó que este mensaje viene de verdad de {from}, mediante {how}.', '']);
  F3('spf-other-domain',
    ['SPF passed, but for {mailfrom}, not your domain', 'The return address (envelope) belongs to {svc}. That is fine because DKIM is aligned, and it is the usual setup of sending services.', 'Optional: many services let you set a "custom return path" or "bounce domain" under your own domain, so SPF also aligns.'],
    ['SPF aprobó, pero para {mailfrom}, no para tu dominio', 'La dirección de retorno (el sobre) es de {svc}. No es un problema porque DKIM está alineado; es lo normal en los servicios de envío.', 'Opcional: muchos servicios permiten un «return path» o «dominio de rebote» propio, bajo tu dominio, para que SPF también quede alineado.']);
  F3('only-spf',
    ['It passed only thanks to SPF', 'There is no valid DKIM signature from {from}. SPF breaks as soon as the message is forwarded, so forwarded copies of this mail will fail DMARC.', 'Turn on DKIM signing for {from} in your email provider or sending service (Google Workspace: Admin console, Gmail, Authenticate email; Microsoft 365: Defender portal, Email authentication settings, DKIM).'],
    ['Aprobó solo gracias a SPF', 'No hay una firma DKIM válida de {from}. SPF se rompe apenas el mensaje se reenvía, así que las copias reenviadas de este correo fallarán DMARC.', 'Activa la firma DKIM de {from} en tu proveedor de correo o servicio de envío (Google Workspace: consola de administración, Gmail, Autenticar correo electrónico; Microsoft 365: portal de Defender, configuración de autenticación de correo, DKIM).']);
  F3('forward-survived-spf',
    ['Forwarded, and it still passed', 'The forwarder rewrote the return address (SRS) and SPF passed for it.', ''],
    ['Reenviado, y aun así aprobó', 'Quien lo reenvió reescribió la dirección de retorno (SRS) y SPF aprobó para ella.', '']);
  F3('pass-not-trust',
    ['Passing proves who sent it, not that it is honest', 'Attackers also send from real platforms (order and invoice systems, forms) whose mail passes SPF, DKIM and DMARC. Cisco Talos documented such a campaign in October 2026.', 'If the message asks you to call a phone number, pay, or sign in, check it through a channel you already know.'],
    ['Aprobar demuestra quién lo envió, no que sea honesto', 'Los atacantes también envían desde plataformas reales (sistemas de pedidos y facturas, formularios) cuyo correo aprueba SPF, DKIM y DMARC. Cisco Talos documentó una campaña así en octubre de 2026.', 'Si el mensaje te pide llamar a un teléfono, pagar o iniciar sesión, compruébalo por un canal que ya conoces.']);
  F3('forwarded',
    ['Forwarded: the proof of {from} broke on the way', 'The message passed through {via} before reaching this mailbox. Forwarding changes the sending server, so SPF fails; if the forwarder also changed the message, DKIM fails too.', 'If the forwarding is yours (an address that forwards to Gmail or Outlook): read the original mailbox with IMAP in your mail app instead of forwarding. If you are the sender: sign with DKIM under your own domain; it survives forwarding as long as nobody edits the message.'],
    ['Reenviado: la prueba de {from} se rompió en el camino', 'El mensaje pasó por {via} antes de llegar a este buzón. Al reenviar cambia el servidor que entrega, así que SPF falla; si además se modificó el mensaje, también falla DKIM.', 'Si el reenvío es tuyo (una dirección que reenvía a Gmail u Outlook): lee el buzón original por IMAP en tu programa de correo en vez de reenviar. Si eres quien envía: firma con DKIM bajo tu propio dominio; sobrevive al reenvío mientras nadie edite el mensaje.']);
  F3('list-modified',
    ['A mailing list changed the message and broke the signature of {from}', 'The list {list} added a footer or changed the subject, so the DKIM signature no longer matches the body ("body hash did not verify").', 'This is the list\'s job to fix: it should rewrite the From address for domains with a strict DMARC policy (most list software has a "DMARC mitigation" option), or stop changing the message.'],
    ['Una lista de correo modificó el mensaje y rompió la firma de {from}', 'La lista {list} agregó un pie o cambió el asunto, así que la firma DKIM ya no coincide con el cuerpo («body hash did not verify»).', 'Lo tiene que arreglar la lista: debe reescribir el remitente para los dominios con DMARC estricto (casi todos los programas de listas tienen una opción de «mitigación DMARC») o dejar de modificar el mensaje.']);
  F3('arc-earlier-pass',
    ['When it reached {sealer}, it still passed', 'The ARC record left by {sealer} shows the message was authentic before forwarding. Some receivers (Gmail, Microsoft 365) can use it to accept the message; it is not guaranteed.', ''],
    ['Cuando llegó a {sealer}, todavía aprobaba', 'El registro ARC que dejó {sealer} muestra que el mensaje era auténtico antes del reenvío. Algunos receptores (Gmail, Microsoft 365) pueden usarlo para aceptarlo; no está garantizado.', '']);
  F3('service-unaligned',
    ['{svc} sends as {from} without proving it', 'The message passed SPF or DKIM, but for {signer}, the sending service\'s own domain. Receivers cannot tell it from a forgery of {from}.', 'In {svc}, look for "domain authentication", "sender authentication" or "custom DKIM", and publish the DNS records it gives you for {from}. If nobody in the company uses {svc}, this is not your mail.'],
    ['{svc} envía como {from} sin demostrarlo', 'El mensaje aprobó SPF o DKIM, pero para {signer}, el dominio propio del servicio de envío. Los receptores no pueden distinguirlo de una falsificación de {from}.', 'En {svc}, busca «autenticación de dominio», «sender authentication» o «DKIM personalizado» y publica en tu DNS los registros que te da para {from}. Si nadie en la empresa usa {svc}, este correo no es tuyo.']);
  F3('default-key',
    ['{svc} signs with its default key, not with {from}', 'The signature says {signer}. Your provider is signing, but not as your domain, so DMARC cannot use it.', 'Turn on DKIM for {from} in the admin console (Google Workspace: Apps, Google Workspace, Gmail, Authenticate email; Microsoft 365: Defender portal, Email authentication settings, DKIM) and publish the record it gives you.'],
    ['{svc} firma con su clave por defecto, no con {from}', 'La firma dice {signer}. Tu proveedor firma, pero no como tu dominio, así que DMARC no puede usarla.', 'Activa DKIM para {from} en la consola de administración (Google Workspace: Aplicaciones, Google Workspace, Gmail, Autenticar correo electrónico; Microsoft 365: portal de Defender, configuración de autenticación de correo, DKIM) y publica el registro que te entrega.']);
  F3('body-changed',
    ['The message was changed after it was signed', 'The DKIM signature of {from} no longer matches the body ("body hash did not verify"). Something between the sender and the receiver edited it: a disclaimer or signature added by a gateway, an antivirus, a footer tool, or a line-ending conversion.', 'Find the system that adds text to outgoing mail and make it act before the message is signed, or switch it off for external mail.'],
    ['El mensaje se modificó después de firmarlo', 'La firma DKIM de {from} ya no coincide con el cuerpo («body hash did not verify»). Algo entre quien envía y quien recibe lo editó: un aviso legal o firma que agrega una pasarela, un antivirus, una herramienta de pies de correo o un cambio de saltos de línea.', 'Busca el sistema que agrega texto al correo saliente y haz que actúe antes de la firma, o desactívalo para el correo externo.']);
  F3('own-dkim-broken',
    ['Your own DKIM signature failed (selector {sel})', 'The message is signed as {from}, but the receiver could not verify it: the public key in DNS is missing, wrong, cut in two, or was rotated while mail was still being signed with the old one.', 'Look up {sel}._domainkey.{from} in DNS and compare it with the record your provider shows. Paste the whole TXT value as one string (long keys are split in parts of 255 characters; the parts must join without spaces).'],
    ['Falló tu propia firma DKIM (selector {sel})', 'El mensaje está firmado como {from}, pero el receptor no pudo verificarla: la clave pública en el DNS falta, está mal, quedó cortada o se rotó mientras se seguía firmando con la antigua.', 'Consulta {sel}._domainkey.{from} en el DNS y compáralo con el registro que muestra tu proveedor. Pega el valor TXT completo como una sola cadena (las claves largas se dividen en partes de 255 caracteres; deben unirse sin espacios).']);
  F3('no-proof',
    ['Nothing proves this message comes from {from}', 'No DKIM signature of {from} passed and SPF gave "{spf}" for {mailfrom}. Usually a forgery of {from}; sometimes a system of yours nobody set up (website form, printer or scanner, invoicing program, old server).', 'If you sent it: add that server or service to the SPF record of {from} and make it sign with DKIM. If you did not, this is what DMARC quarantine and reject are for.'],
    ['Nada demuestra que este correo venga de {from}', 'Ninguna firma DKIM de {from} aprobó y SPF dio «{spf}» para {mailfrom}. Suele ser una falsificación de {from}; a veces es un sistema tuyo que nadie configuró (formulario web, impresora o escáner, programa de facturación, servidor antiguo).', 'Si lo enviaste tú: agrega ese servidor o servicio al SPF de {from} y haz que firme con DKIM. Si no lo enviaste, para eso existen las políticas DMARC quarantine y reject.']);
  F3('policy-reject', ['{from} asks receivers to reject failing mail (p=reject)', 'That is why the message bounced or never arrived.', ''], ['{from} pide a los receptores rechazar el correo que falla (p=reject)', 'Por eso el mensaje rebotó o nunca llegó.', '']);
  F3('policy-quarantine', ['{from} asks receivers to send failing mail to spam (p=quarantine)', 'That is why the message went to the spam folder.', ''], ['{from} pide a los receptores mandar a spam el correo que falla (p=quarantine)', 'Por eso el mensaje fue a la carpeta de spam.', '']);
  F3('policy-none', ['{from} only monitors (p=none)', 'Its DMARC policy asks receivers to block nothing; the receiver decided on its own.', ''], ['{from} solo monitorea (p=none)', 'Su política DMARC no pide bloquear nada; el receptor decidió por su cuenta.', '']);
  F3('no-dmarc',
    ['{from} has no DMARC record', 'Gmail and Yahoo require DMARC from bulk senders, and Outlook.com requires it from domains that send 5,000 or more messages a day to its users. Without it, receivers treat your mail with more suspicion and anyone can forge your address.', 'Publish a TXT record at _dmarc.{from} with: v=DMARC1; p=none; rua=mailto:YOUR-ADDRESS (an address that can receive the daily reports). Move to quarantine or reject once the reports show all your senders pass.'],
    ['{from} no tiene registro DMARC', 'Gmail y Yahoo exigen DMARC a quienes envían en volumen, y Outlook.com a los dominios que envían 5.000 o más mensajes al día a sus usuarios. Sin él, los receptores desconfían más de tu correo y cualquiera puede falsificar tu dirección.', 'Publica un registro TXT en _dmarc.{from} con: v=DMARC1; p=none; rua=mailto:TU-DIRECCION (una dirección que pueda recibir los informes diarios). Pasa a quarantine o reject cuando los informes muestren que todos tus remitentes aprueban.']);
  F3('no-dmarc-would-pass',
    ['{from} has no DMARC record (it would pass)', 'Microsoft says "bestguesspass": with a DMARC record this message would pass. Gmail, Yahoo and Outlook.com require one from bulk senders.', 'Publish a TXT record at _dmarc.{from} with: v=DMARC1; p=none; rua=mailto:YOUR-ADDRESS.'],
    ['{from} no tiene registro DMARC (aprobaría)', 'Microsoft dice «bestguesspass»: con un registro DMARC este mensaje aprobaría. Gmail, Yahoo y Outlook.com lo exigen a quienes envían en volumen.', 'Publica un registro TXT en _dmarc.{from} con: v=DMARC1; p=none; rua=mailto:TU-DIRECCION.']);
  F3('dmarc-error',
    ['The DMARC check of {from} could not finish ({res})', 'temperror is a DNS problem at that moment; permerror usually means a broken DMARC record (two records, a typo in v=DMARC1).', 'Check that _dmarc.{from} has exactly one TXT record starting with v=DMARC1.'],
    ['La comprobación DMARC de {from} no pudo terminar ({res})', 'temperror es un problema de DNS en ese momento; permerror suele indicar un registro DMARC roto (dos registros, un error en v=DMARC1).', 'Comprueba que _dmarc.{from} tenga exactamente un registro TXT que empiece con v=DMARC1.']);
  F3('spf-permerror',
    ['The SPF record of {mailfrom} is broken (permerror)', 'Receivers treat it as if there were no SPF. Common causes: more than 10 DNS lookups, two SPF records, a typo.', 'Count lookups and fix the record. Remitente (experiment 100 of this lab) shows the include tree and the count.'],
    ['El registro SPF de {mailfrom} está roto (permerror)', 'Los receptores lo tratan como si no hubiera SPF. Causas habituales: más de 10 consultas DNS, dos registros SPF, un error de escritura.', 'Cuenta las consultas y corrige el registro. Remitente (experimento 100 de este laboratorio) muestra el árbol de include y la cuenta.']);
  F3('spf-temperror', ['SPF could not be checked (temperror)', 'A temporary DNS problem. If it repeats, the DNS of the sending domain is slow or failing.', ''], ['SPF no se pudo comprobar (temperror)', 'Un problema temporal de DNS. Si se repite, el DNS del dominio que envía está lento o fallando.', '']);
  F3('spf-softfail', ['The server that sent this is not in the SPF record of {mailfrom} (softfail)', 'If the server is yours, it is missing from SPF.', 'Add the sending service with the include: line it documents.'], ['El servidor que envió esto no está en el SPF de {mailfrom} (softfail)', 'Si el servidor es tuyo, falta en el SPF.', 'Agrega el servicio de envío con la línea include: que indica su documentación.']);
  F3('dkim-l', ['The DKIM signature of {d} covers only part of the body (l={l})', 'Anyone who forwards the message can add text after that point and the signature still passes.', 'Turn off the body length limit in the signing software.'], ['La firma DKIM de {d} cubre solo parte del cuerpo (l={l})', 'Cualquiera que reenvíe el mensaje puede agregar texto después de ese punto y la firma sigue aprobando.', 'Desactiva el límite de longitud del cuerpo en el programa que firma.']);
  F3('dkim-sha1', ['{d} signs with rsa-sha1', 'RFC 8301 says verifiers must not accept rsa-sha1 any more; this signature counts as none.', 'Switch the signing to rsa-sha256 (any current provider does it by default).'], ['{d} firma con rsa-sha1', 'El RFC 8301 dice que no se debe aceptar rsa-sha1; esta firma cuenta como inexistente.', 'Cambia la firma a rsa-sha256 (cualquier proveedor actual lo hace por defecto).']);
  F3('dkim-no-from', ['The DKIM signature of {d} does not cover the From line', 'RFC 6376 requires the From header to be signed. Verifiers reject this signature.', 'Fix the signing configuration so it includes From.'], ['La firma DKIM de {d} no cubre la línea From', 'El RFC 6376 exige firmar la cabecera From. Los verificadores rechazan esta firma.', 'Corrige la configuración de firma para que incluya From.']);
  F3('no-dkim', ['The message has no DKIM signature', 'Without DKIM, DMARC depends only on SPF, which breaks with any forwarding. Gmail, Yahoo and Outlook.com ask bulk senders for both.', 'Turn on DKIM for {from} in your email provider and in every service that sends for you.'], ['El mensaje no tiene firma DKIM', 'Sin DKIM, DMARC depende solo de SPF, que se rompe con cualquier reenvío. Gmail, Yahoo y Outlook.com piden ambos a quienes envían en volumen.', 'Activa DKIM para {from} en tu proveedor de correo y en cada servicio que envía por ti.']);
  F3('compauth', ['Microsoft composite authentication: {result}, reason {reason}', '{text}', ''], ['Autenticación compuesta de Microsoft: {result}, motivo {reason}', '{text}', '']);
  F3('sfv', ['Microsoft spam verdict: SFV:{sfv}', '{text}', ''], ['Veredicto de spam de Microsoft: SFV:{sfv}', '{text}', '']);
  F3('cat', ['Microsoft policy applied: CAT:{cat}', '{text}', ''], ['Política de Microsoft aplicada: CAT:{cat}', '{text}', '']);
  F3('arc-seen', ['{n} ARC set(s) in the headers', 'Servers that handled the message recorded what authentication looked like when it passed through them.', ''], ['{n} conjunto(s) ARC en las cabeceras', 'Servidores que manejaron el mensaje dejaron constancia de cómo estaba la autenticación cuando pasó por ellos.', '']);
  F3('arc-historic', ['About ARC', 'ARC (RFC 8617) is an experiment. In October 2026 an IETF draft proposed ending it as "Historic" in favour of DKIM2, and recommends not relying on it between unrelated senders and receivers. Treat ARC results as a hint, never as proof.', ''], ['Sobre ARC', 'ARC (RFC 8617) es un experimento. En octubre de 2026 un borrador del IETF propuso darlo por terminado («Historic») en favor de DKIM2, y recomienda no depender de él entre remitentes y receptores sin relación. Trata los resultados ARC como una pista, nunca como prueba.', '']);
  F3('arc-override', ['Microsoft accepted it because of ARC', 'Reason 130: a trusted ARC sealer overrode the DMARC failure.', ''], ['Microsoft lo aceptó por ARC', 'Motivo 130: un sellador ARC de confianza anuló el fallo de DMARC.', '']);

  // Bounce codes
  F3('bounce-gmail-dmarc-policy', ['Gmail rejected it because of the sender\'s DMARC policy ({code})', 'The message failed DMARC and the From domain publishes a policy that asks receivers to reject such mail.', 'Make the sender pass DMARC: sign with DKIM as the From domain, or send from a server listed in its SPF with the return address under that domain. If a service sends for you, set up domain authentication in it. If the message was forwarded, see the forwarding advice.'], ['Gmail lo rechazó por la política DMARC del remitente ({code})', 'El mensaje falló DMARC y el dominio del remitente publica una política que pide rechazar ese correo.', 'Haz que el remitente apruebe DMARC: firma con DKIM como el dominio del From, o envía desde un servidor incluido en su SPF con la dirección de retorno bajo ese dominio. Si un servicio envía por ti, configura en él la autenticación de dominio. Si el mensaje fue reenviado, mira el consejo de reenvío.']);
  F3('bounce-gmail-spf-hardfail', ['Gmail rejected it: SPF hard fail ({code})', 'The return-address domain has an SPF record ending in -all and the sending server is not in it.', 'Add that server or service to the SPF record, or have it use its own return address. If it is forwarding, the forwarder must rewrite the return address (SRS).'], ['Gmail lo rechazó: fallo SPF estricto ({code})', 'El dominio de la dirección de retorno tiene un SPF que termina en -all y el servidor que envía no está en él.', 'Agrega ese servidor o servicio al SPF, o haz que use su propia dirección de retorno. Si es un reenvío, quien reenvía debe reescribir la dirección de retorno (SRS).']);
  F3('bounce-gmail-unauth', ['Gmail rejected it: no SPF or DKIM passed ({code})', 'Gmail requires every sender to pass at least SPF or DKIM.', 'Set up SPF and DKIM for the sending domain. Remitente (experiment 100) checks both.'], ['Gmail lo rechazó: no aprobó ni SPF ni DKIM ({code})', 'Gmail exige que todo remitente apruebe al menos SPF o DKIM.', 'Configura SPF y DKIM del dominio que envía. Remitente (experimento 100) revisa ambos.']);
  F3('bounce-gmail-unauth-temp', ['Gmail is slowing you down: no SPF or DKIM passed ({code})', 'Temporary: your server will retry, but it will keep happening until authentication passes.', 'Set up SPF and DKIM for the sending domain.'], ['Gmail te está frenando: no aprobó ni SPF ni DKIM ({code})', 'Es temporal: tu servidor reintentará, pero seguirá pasando hasta que la autenticación apruebe.', 'Configura SPF y DKIM del dominio que envía.']);
  F3('bounce-gmail-dmarc-dns', ['Gmail could not finish the DMARC check: DNS failed ({code})', 'Temporary DNS failures prevented authentication.', 'Check that the DNS of the sending domain answers reliably; the message will be retried.'], ['Gmail no pudo terminar la comprobación DMARC: falló el DNS ({code})', 'Fallos temporales de DNS impidieron la autenticación.', 'Comprueba que el DNS del dominio que envía responda bien; el mensaje se reintentará.']);
  F3('bounce-gmail-align', ['Gmail: the From domain is not aligned with SPF or DKIM ({code})', 'SPF or DKIM passed, but for another domain (typically the sending service\'s).', 'In the service that sends this mail, set up domain authentication (custom DKIM) for your From domain.'], ['Gmail: el dominio del From no está alineado con SPF ni con DKIM ({code})', 'SPF o DKIM aprobaron, pero para otro dominio (normalmente el del servicio de envío).', 'En el servicio que envía este correo, configura la autenticación de dominio (DKIM personalizado) para tu dominio del From.']);
  F3('bounce-gmail-spf', ['Gmail (bulk senders): SPF did not pass ({code})', 'Gmail requires bulk senders to authenticate with SPF.', 'Add the sending server or service to the SPF record of the return-address domain.'], ['Gmail (envío en volumen): SPF no aprobó ({code})', 'Gmail exige a quienes envían en volumen autenticar con SPF.', 'Agrega el servidor o servicio que envía al SPF del dominio de la dirección de retorno.']);
  F3('bounce-gmail-dkim', ['Gmail (bulk senders): DKIM did not pass ({code})', 'Gmail requires bulk senders to sign with DKIM.', 'Turn on DKIM signing for the From domain.'], ['Gmail (envío en volumen): DKIM no aprobó ({code})', 'Gmail exige a quienes envían en volumen firmar con DKIM.', 'Activa la firma DKIM del dominio del From.']);
  F3('bounce-gmail-nodmarc', ['Gmail (bulk senders): the sending domain has no DMARC policy ({code})', 'Gmail requires bulk senders to publish DMARC.', 'Publish a TXT record at _dmarc.<your domain>: v=DMARC1; p=none; rua=mailto:YOUR-ADDRESS'], ['Gmail (envío en volumen): el dominio que envía no tiene política DMARC ({code})', 'Gmail exige a quienes envían en volumen publicar DMARC.', 'Publica un registro TXT en _dmarc.<tu dominio>: v=DMARC1; p=none; rua=mailto:TU-DIRECCION']);
  F3('bounce-gmail-ptr', ['Gmail: the sending IP has no valid reverse DNS (PTR) ({code})', 'The IP address that sent the message has no PTR record, or the PTR name does not point back to the IP.', 'Ask whoever runs the sending server (hosting provider) to set a PTR record that matches the server name.'], ['Gmail: la IP que envía no tiene DNS inverso válido (PTR) ({code})', 'La IP que envió el mensaje no tiene registro PTR, o el nombre del PTR no apunta de vuelta a la IP.', 'Pide a quien administra el servidor que envía (el hosting) un registro PTR que coincida con el nombre del servidor.']);
  F3('bounce-gmail-spf-suspicious', ['Gmail: the SPF record has suspicious entries ({code})', 'Gmail found entries in the sender\'s SPF record it considers suspicious (for example, too broad).', 'Remove broad entries like +all or whole large IP ranges, and keep only the services you really use.'], ['Gmail: el registro SPF tiene entradas sospechosas ({code})', 'Gmail encontró entradas del SPF del remitente que considera sospechosas (por ejemplo, demasiado amplias).', 'Quita entradas amplias como +all o rangos de IP enormes, y deja solo los servicios que de verdad usas.']);
  F3('bounce-gmail-tls', ['Gmail (bulk senders): the message was not sent over TLS ({code})', 'Gmail requires bulk senders to use an encrypted SMTP connection.', 'Turn on TLS (STARTTLS) in the sending server or ask your provider.'], ['Gmail (envío en volumen): el mensaje no se envió por TLS ({code})', 'Gmail exige a quienes envían en volumen una conexión SMTP cifrada.', 'Activa TLS (STARTTLS) en el servidor que envía o pídeselo a tu proveedor.']);
  F3('bounce-gmail-reputation', ['Gmail: the sending IP has a very low reputation ({code})', 'Not an authentication error: the IP address is known for spam.', 'If you use shared hosting, ask the provider; otherwise send through a reputable service and check Google Postmaster Tools.'], ['Gmail: la IP que envía tiene muy mala reputación ({code})', 'No es un error de autenticación: esa IP es conocida por enviar spam.', 'Si usas hosting compartido, consulta al proveedor; si no, envía por un servicio con buena reputación y revisa Google Postmaster Tools.']);
  F3('bounce-gmail-unsolicited', ['Gmail: the message looks like unsolicited mail ({code})', 'A content or reputation decision, not an authentication error.', 'Check that people asked for this mail, include a one-click unsubscribe, and keep spam complaints under 0.3% (Google sender guidelines).'], ['Gmail: el mensaje parece correo no solicitado ({code})', 'Es una decisión por contenido o reputación, no un error de autenticación.', 'Comprueba que los destinatarios pidieron este correo, incluye la baja con un clic y mantén las quejas de spam bajo 0,3 % (guía de remitentes de Google).']);
  F3('bounce-gmail-ipv6', ['Gmail: IPv6 sending rules not met ({code})', 'Over IPv6, Gmail requires a PTR record and authentication.', 'Set a PTR record for the IPv6 address and make SPF/DKIM pass, or send over IPv4.'], ['Gmail: no se cumplen las reglas de envío por IPv6 ({code})', 'Por IPv6, Gmail exige registro PTR y autenticación.', 'Configura un PTR para la dirección IPv6 y haz que SPF/DKIM aprueben, o envía por IPv4.']);
  F3('bounce-ms-515', ['Outlook.com rejected it: the domain does not meet the authentication level ({code})', 'Outlook.com (Hotmail, Live, MSN) requires domains that send 5,000 or more messages to its users to pass SPF and DKIM, publish DMARC (p=none is enough) and align at least one of them with the From domain.', 'Publish DMARC (v=DMARC1; p=none), make DKIM sign as your From domain and keep SPF passing.'], ['Outlook.com lo rechazó: el dominio no cumple el nivel de autenticación ({code})', 'Outlook.com (Hotmail, Live, MSN) exige a los dominios que le envían 5.000 o más mensajes aprobar SPF y DKIM, publicar DMARC (basta p=none) y alinear al menos uno con el dominio del From.', 'Publica DMARC (v=DMARC1; p=none), haz que DKIM firme como tu dominio del From y mantén SPF aprobando.']);
  F3('bounce-ms-509', ['Microsoft rejected it: DMARC failed and the domain asks to reject ({code})', 'Reported by users with this wording; Microsoft does not document this code on its own page.', 'Make the message pass DMARC (DKIM aligned with the From domain is the sturdiest way).'], ['Microsoft lo rechazó: DMARC falló y el dominio pide rechazar ({code})', 'Lo reportan usuarios con este texto; Microsoft no documenta este código en una página propia.', 'Haz que el mensaje apruebe DMARC (DKIM alineado con el dominio del From es lo más sólido).']);
  F3('bounce-ms-as9031519', ['Outlook.com: "lacks SPF/DKIM/DMARC Auth Records" ({code})', 'Between 6 and 9 November 2026 Microsoft rejected legitimate mail with this text by mistake (incident EX1545193, rolled back). Outside those days, it means the domain lacks SPF, DKIM or DMARC.', 'If the date is outside 6–9 November 2026: publish DMARC and make SPF and DKIM pass, then send again.'], ['Outlook.com: «lacks SPF/DKIM/DMARC Auth Records» ({code})', 'Entre el 6 y el 9 de noviembre de 2026 Microsoft rechazó correo legítimo con este texto por error (incidente EX1545193, ya revertido). Fuera de esos días, significa que al dominio le falta SPF, DKIM o DMARC.', 'Si la fecha no es del 6 al 9 de noviembre de 2026: publica DMARC y haz que SPF y DKIM aprueben, y vuelve a enviar.']);
  F3('bounce-no-such-user', ['The address does not exist ({code})', 'Not an authentication problem: the mailbox is unknown at the receiver.', 'Check the address for typos.'], ['La dirección no existe ({code})', 'No es un problema de autenticación: el buzón no existe en el receptor.', 'Revisa que la dirección esté bien escrita.']);
  F3('bounce-mailbox-full', ['The recipient\'s mailbox is full ({code})', 'Not an authentication problem.', 'Try later or contact the person another way.'], ['El buzón del destinatario está lleno ({code})', 'No es un problema de autenticación.', 'Prueba más tarde o contacta a la persona por otra vía.']);
  F3('bounce-other', ['Delivery error {code}', 'This code is not about SPF, DKIM or DMARC, or it is not in our list. Read its text: {text}', ''], ['Error de entrega {code}', 'Este código no trata de SPF, DKIM ni DMARC, o no está en nuestra lista. Lee su texto: {text}', '']);

  // Microsoft reason and verdict texts
  W('ca000', 'Explicit failure: DMARC failed and the domain\'s policy is quarantine or reject.', 'Fallo explícito: DMARC falló y la política del dominio es quarantine o reject.');
  W('ca001', 'Implicit failure: the sending domain publishes no authentication, or only weak policies (SPF ~all or ?all, DMARC p=none).', 'Fallo implícito: el dominio que envía no publica autenticación, o solo políticas débiles (SPF ~all o ?all, DMARC p=none).');
  W('ca002', 'An administrator of the receiving organisation explicitly blocks spoofed mail for this sender and domain.', 'Un administrador de la organización que recibe bloquea expresamente el correo suplantado de este remitente y dominio.');
  W('ca010', 'DMARC failed with quarantine or reject, and the From domain is one of the receiving organisation\'s own domains (spoofing of itself).', 'DMARC falló con quarantine o reject, y el dominio del From es uno de los propios de la organización que recibe (se suplanta a sí misma).');
  W('ca100', 'SPF or DKIM passed and the domains are aligned.', 'SPF o DKIM aprobaron y los dominios están alineados.');
  W('ca101', 'DKIM-signed by the From domain.', 'Firmado con DKIM por el dominio del From.');
  W('ca102', 'SPF passed and the return-address domain is aligned with From.', 'SPF aprobó y el dominio de la dirección de retorno está alineado con el From.');
  W('ca103', 'The From domain aligns with the reverse DNS (PTR) of the sending IP.', 'El dominio del From coincide con el DNS inverso (PTR) de la IP que envía.');
  W('ca104', 'The reverse DNS (PTR) of the sending IP aligns with the From domain.', 'El DNS inverso (PTR) de la IP que envía coincide con el dominio del From.');
  W('ca108', 'DKIM failed because earlier legitimate hops changed the body (for example the organisation\'s own on-premises server).', 'DKIM falló porque saltos legítimos anteriores cambiaron el cuerpo (por ejemplo, el servidor local de la propia organización).');
  W('ca109', 'The sending domain has no DMARC record, but the message would pass.', 'El dominio que envía no tiene DMARC, pero el mensaje aprobaría.');
  W('ca111', 'DMARC had a temporary or permanent error, but SPF or DKIM aligns with From.', 'DMARC tuvo un error temporal o permanente, pero SPF o DKIM están alineados con el From.');
  W('ca112', 'A DNS timeout prevented reading the DMARC record.', 'Un tiempo de espera de DNS impidió leer el registro DMARC.');
  W('ca115', 'Sent from a Microsoft 365 organisation where the From domain is an accepted domain.', 'Enviado desde una organización de Microsoft 365 donde el dominio del From es un dominio aceptado.');
  W('ca116', 'The MX of the From domain aligns with the PTR of the connecting IP.', 'El MX del dominio del From coincide con el PTR de la IP que se conecta.');
  W('ca130', 'A trusted ARC sealer overrode the DMARC failure.', 'Un sellador ARC de confianza anuló el fallo de DMARC.');
  W('ca201', 'Soft pass: the PTR of the From domain aligns with the subnet of the connecting IP\'s PTR.', 'Aprobado débil: el PTR del dominio del From coincide con la subred del PTR de la IP que se conecta.');
  W('ca202', 'Soft pass: the From domain aligns with the domain of the connecting IP\'s PTR.', 'Aprobado débil: el dominio del From coincide con el dominio del PTR de la IP que se conecta.');
  W('ca501', 'DMARC not enforced: a valid bounce (NDR), and the two parties had already exchanged mail.', 'DMARC no aplicado: un rebote (NDR) válido, y las partes ya se habían escrito antes.');
  W('ca502', 'DMARC not enforced: a valid bounce (NDR) for a message sent from this organisation.', 'DMARC no aplicado: un rebote (NDR) válido de un mensaje enviado desde esta organización.');
  W('ca601', 'Implicit failure: the sending domain is one of the receiving organisation\'s own domains (spoofing of itself).', 'Fallo implícito: el dominio que envía es uno de los propios de la organización que recibe (se suplanta a sí misma).');
  W('ca70x', 'DMARC not enforced because this organisation has a history of legitimate mail from that sending infrastructure.', 'DMARC no aplicado porque esta organización recibe históricamente correo legítimo desde esa infraestructura.');
  W('ca905', 'DMARC not enforced because of complex routing (mail passes through an on-premises Exchange or a non-Microsoft service before Microsoft 365).', 'DMARC no aplicado por enrutamiento complejo (el correo pasa por un Exchange local o un servicio que no es de Microsoft antes de Microsoft 365).');
  W('ca1xx', 'Passed explicit or implicit authentication.', 'Aprobó la autenticación explícita o implícita.');
  W('ca2xx', 'Soft-passed implicit authentication.', 'Aprobó débilmente la autenticación implícita.');
  W('ca3xx', 'Not checked for composite authentication.', 'No se revisó con autenticación compuesta.');
  W('ca4xx', 'Composite authentication was bypassed.', 'Se omitió la autenticación compuesta.');
  W('ca6xx', 'Failed implicit authentication.', 'Falló la autenticación implícita.');
  W('ca7xx', 'Passed implicit authentication.', 'Aprobó la autenticación implícita.');
  W('ca9xx', 'Composite authentication was bypassed.', 'Se omitió la autenticación compuesta.');
  W('caunknown', 'Code not in Microsoft\'s published table.', 'Código que no está en la tabla publicada por Microsoft.');
  W('sfvNSPM', 'Spam filtering marked it as not spam.', 'El filtro de spam lo marcó como no spam.');
  W('sfvSPM', 'Spam filtering marked it as spam.', 'El filtro de spam lo marcó como spam.');
  W('sfvSKS', 'Marked as spam before filtering, by a mail flow rule or a hybrid on-premises decision.', 'Marcado como spam antes del filtro, por una regla de flujo de correo o una decisión del servidor local en modo híbrido.');
  W('sfvSKA', 'Skipped filtering: the sender is in an allowed senders or domains list of an anti-spam policy.', 'Se saltó el filtro: el remitente está en una lista de remitentes o dominios permitidos de una política antispam.');
  W('sfvSKB', 'Marked as spam: the sender is in a blocked senders or domains list of an anti-spam policy.', 'Marcado como spam: el remitente está en una lista de remitentes o dominios bloqueados de una política antispam.');
  W('sfvSKI', 'Skipped filtering: the source IP is in the IP Allow List.', 'Se saltó el filtro: la IP de origen está en la lista de IP permitidas.');
  W('sfvSKN', 'Skipped filtering because of a mail flow rule.', 'Se saltó el filtro por una regla de flujo de correo.');
  W('sfvSKQ', 'Released from quarantine.', 'Liberado de la cuarentena.');
  W('sfvSFE', 'Allowed: the sender is in the user\'s Safe Senders list.', 'Permitido: el remitente está en la lista de remitentes seguros del usuario.');
  W('sfvBLK', 'Blocked: the sender is in the user\'s Blocked Senders list.', 'Bloqueado: el remitente está en la lista de remitentes bloqueados del usuario.');
  W('catBULK', 'Bulk mail.', 'Correo masivo.'); W('catSPM', 'Spam.', 'Spam.'); W('catHSPM', 'High confidence spam.', 'Spam de alta confianza.');
  W('catPHSH', 'Phishing.', 'Phishing.'); W('catHPHSH', 'High confidence phishing.', 'Phishing de alta confianza.');
  W('catSPOOF', 'Spoofing: the From domain could not be authenticated.', 'Suplantación: no se pudo autenticar el dominio del From.');
  W('catMALW', 'Malware.', 'Malware.'); W('catIMP', 'Impersonation protection (Defender for Office 365).', 'Protección contra suplantación de identidad (Defender para Office 365).');
  W('catINTOS', 'Phishing inside the organisation.', 'Phishing dentro de la organización.'); W('catOSPM', 'Outbound spam.', 'Spam saliente.');

  W('h.verdict', 'Verdict', 'Veredicto'); W('h.who', 'Who is who', 'Quién es quién'); W('h.findings', 'What we found', 'Qué encontramos');
  W('who.from', 'From (what people see)', 'From (lo que ve la gente)');
  W('who.mailfrom', 'Return address (envelope, checked by SPF)', 'Dirección de retorno (sobre, la revisa SPF)');
  W('who.dkim', 'DKIM signatures (d=)', 'Firmas DKIM (d=)');
  W('who.receiver', 'Verdict written by', 'Veredicto escrito por');
  W('who.arc', 'ARC chain', 'Cadena ARC');
  W('aligned', 'same domain as From', 'mismo dominio que el From'); W('notaligned', 'other domain', 'otro dominio');
  W('kind.bounce', 'Bounce', 'Rebote'); W('kind.headers', 'Message headers', 'Cabeceras de un mensaje'); W('kind.empty', 'Nothing recognised', 'Nada reconocido');
  W('temp', 'temporary', 'temporal');
  W('fixlabel', 'Fix', 'Qué hacer');

  function words(lang) { return T[lang] || T.en; }
  function finding(f, lang) {
    var w = words(lang), v = w[f.key];
    if (!v) return { title: f.key, body: '', fix: '' };
    var vars = Object.assign({}, f.vars);
    if (vars.text && w[vars.text]) vars.text = w[vars.text];
    return { title: fmt(v[0], vars), body: fmt(v[1], vars), fix: fmt(v[2] || '', vars) };
  }
  function verdictText(r, lang) {
    var w = words(lang), v = r.verdict || { key: 'nothing' };
    if (v.key === 'v-pass' || v.key === 'nothing') return w[v.key];
    var k = v.key.replace(/^v-/, '');
    var t = w[k]; return t ? fmt(t[0], Object.assign({}, v.vars, { text: '' })) : '';
  }

  // ---------------------------------------------------------------------------
  // Text report (CLI)
  // ---------------------------------------------------------------------------
  function toText(r, lang) {
    var w = words(lang), out = [];
    out.push('Matasellos ' + VERSION + '  ·  ' + w['kind.' + r.kind] + (r.from ? '  ·  ' + r.from : ''));
    out.push('');
    out.push('>> ' + (r.verdict.level === 'ok' ? w['lv.ok'] : r.verdict.level === 'fix' ? w['lv.fix'] : w['lv.check']) + ': ' + verdictText(r, lang));
    if (r.from || r.mailfrom || (r.alignment && r.alignment.dkim.length)) {
      out.push(''); out.push(w['h.who']);
      if (r.from) out.push('  ' + w['who.from'] + ': ' + r.from);
      if (r.alignment) {
        var a = r.alignment;
        if (a.mailfrom) out.push('  ' + w['who.mailfrom'] + ': ' + a.mailfrom + '  SPF=' + (a.spf || '-') + '  ' + (a.spfSameOrg ? w.aligned : w.notaligned));
        a.dkim.forEach(function (d) { out.push('  ' + w['who.dkim'] + ': ' + (d.d || '?') + (d.s ? ' (s=' + d.s + ')' : '') + '  DKIM=' + (d.result === 'not-shown' ? '-' : d.result) + '  ' + (d.aligned ? w.aligned : w.notaligned)); });
      }
      if (r.dmarc) out.push('  DMARC=' + r.dmarc.result + (r.dmarc.policy ? '  p=' + r.dmarc.policy : '') + (r.dmarc.action ? '  action=' + r.dmarc.action : ''));
      if (r.trusted) out.push('  ' + w['who.receiver'] + ': ' + (r.trusted.authservId || 'Microsoft 365'));
      if (r.arc && r.arc.length) out.push('  ' + w['who.arc'] + ': ' + r.arc.map(function (s) { return 'i=' + s.i + ' ' + (s.d || '?') + ' cv=' + (s.cv || '?'); }).join(' → '));
    }
    out.push(''); out.push(w['h.findings']);
    var tag = { fix: '[' + w['lv.fix'] + ']', check: '[' + w['lv.check'] + ']', ok: '[' + w['lv.ok'] + ']', info: '[' + w['lv.info'] + ']' };
    r.findings.forEach(function (f) {
      var t = finding(f, lang);
      out.push(pad(tag[f.level], 11) + t.title);
      if (t.body) out.push('           ' + t.body);
      if (t.fix) out.push('           ' + w.fixlabel + ': ' + t.fix);
    });
    return out.join('\n');
  }
  function pad(s, n) { while (s.length < n) s += ' '; return s; }

  // ---------------------------------------------------------------------------
  // Demo inputs (invented: example.com / example.net / example.org and the
  // documentation IP ranges).
  // ---------------------------------------------------------------------------
  var DEMOS = {
    newsletter: [
      'Delivered-To: client@example.net',
      'Authentication-Results: mx.google.com;',
      '       dkim=pass header.i=@sendgrid.net header.s=smtpapi header.b=Q2xpZW50;',
      '       spf=pass (google.com: domain of bounces+1234@em.sendgrid.net designates 198.51.100.24 as permitted sender) smtp.mailfrom="bounces+1234@em.sendgrid.net";',
      '       dmarc=fail (p=QUARANTINE sp=QUARANTINE dis=QUARANTINE) header.from=example.com',
      'Return-Path: <bounces+1234@em.sendgrid.net>',
      'Received: from o1.em.sendgrid.net (o1.em.sendgrid.net. [198.51.100.24]) by mx.google.com with ESMTPS id x1si; Mon, 30 Nov 2026 09:12:03 -0800 (PST)',
      'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=sendgrid.net; h=from:subject:to:content-type; s=smtpapi; bh=AAAA; b=BBBB',
      'From: Example Shop <news@example.com>',
      'To: client@example.net',
      'Subject: Black week: 30% off',
      'Date: Mon, 30 Nov 2026 17:12:01 +0000'
    ].join('\n'),
    mailinglist: [
      'Delivered-To: member@example.net',
      'ARC-Seal: i=1; a=rsa-sha256; t=1795950000; cv=none; d=googlegroups.com; s=arc-20240605; b=AAAA',
      'ARC-Message-Signature: i=1; a=rsa-sha256; c=relaxed/relaxed; d=googlegroups.com; s=arc-20240605; h=from:subject; bh=BBBB; b=CCCC',
      'ARC-Authentication-Results: i=1; gmr-mx.google.com;',
      '       dkim=pass header.i=@example.org header.s=mail header.b=Zm9v;',
      '       spf=pass (google.com: domain of ana@example.org designates 192.0.2.10 as permitted sender) smtp.mailfrom=ana@example.org;',
      '       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=example.org',
      'Authentication-Results: mx.google.com;',
      '       dkim=fail (body hash did not verify) header.i=@example.org header.s=mail header.b=Zm9v;',
      '       spf=pass (google.com: domain of club+bncBAAA@googlegroups.com designates 203.0.113.5 as permitted sender) smtp.mailfrom=club+bncBAAA@googlegroups.com;',
      '       dmarc=fail (p=REJECT sp=REJECT dis=QUARANTINE) header.from=example.org',
      'Return-Path: <club+bncBAAA@googlegroups.com>',
      'Received: from mail-sor-f69.google.com (mail-sor-f69.google.com. [203.0.113.5]) by mx.google.com; Mon, 30 Nov 2026 08:01:10 -0800 (PST)',
      'Received: from mail.example.org (mail.example.org [192.0.2.10]) by gmr-mx.google.com; Mon, 30 Nov 2026 08:01:08 -0800 (PST)',
      'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=example.org; s=mail; h=from:to:subject:date; bh=DDDD; b=EEEE',
      'From: Ana <ana@example.org>',
      'To: club@googlegroups.com',
      'Subject: [club] Saturday meeting',
      'List-Id: <club.googlegroups.com>',
      'Mailing-list: list club@googlegroups.com; contact club+owners@googlegroups.com'
    ].join('\n'),
    microsoft: [
      'Authentication-Results: spf=softfail (sender IP is 203.0.113.80) smtp.mailfrom=example.com; dkim=none (message not signed) header.d=none;dmarc=none action=none header.from=example.com;compauth=fail reason=001',
      'Received-SPF: SoftFail (protection.outlook.com: domain of transitioning example.com discourages use of 203.0.113.80 as permitted sender)',
      'Received: from web01.hosting.example (203.0.113.80) by AM0PR01MB0001.outlook.com; Mon, 30 Nov 2026 10:00:02 +0000',
      'X-Forefront-Antispam-Report: CIP:203.0.113.80;CTRY:;LANG:es;SCL:5;SRV:;IPV:NLI;SFV:SPM;H:web01.hosting.example;PTR:web01.hosting.example;CAT:SPOOF;SFS:;DIR:INB;',
      'From: Formulario web <contacto@example.com>',
      'To: ventas@example.net',
      'Subject: Nueva consulta desde el sitio'
    ].join('\n'),
    bounce: [
      'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>',
      'To: ventas@example.com',
      'Subject: Delivery Status Notification (Failure)',
      'Content-Type: multipart/report; report-type=delivery-status; boundary="b1"',
      '',
      '** Message blocked **',
      '',
      "Your message to client@example.net has been blocked. See technical details below for more information.",
      '',
      'The response from the remote server was:',
      "550 5.7.26 Unauthenticated email from example.com is not accepted due to domain's DMARC policy. Contact the administrator of example.com domain if this was legitimate email. To learn about the DMARC initiative, go to https://support.google.com/mail/?p=DmarcRejection x1si gsmtp",
      '',
      '----- Original message -----',
      '',
      'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=example-mail.net; s=default; h=from:subject:to; bh=AAAA; b=BBBB',
      'Return-Path: <ventas@example.com>',
      'Received: from pc-oficina ([192.0.2.33]) by smtp.example-mail.net with ESMTPSA; Mon, 30 Nov 2026 09:00:00 +0000',
      'From: Ventas <ventas@example.com>',
      'To: client@example.net',
      'Subject: Cotización 2026-118'
    ].join('\n'),
    pass: [
      'Authentication-Results: mx.google.com;',
      '       dkim=pass header.i=@example.com header.s=google header.b=Zm9v;',
      '       spf=pass (google.com: domain of hola@example.com designates 192.0.2.20 as permitted sender) smtp.mailfrom=hola@example.com;',
      '       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=example.com',
      'Return-Path: <hola@example.com>',
      'Received: from mail-sor-f41.google.com (mail-sor-f41.google.com. [192.0.2.20]) by mx.google.com; Mon, 30 Nov 2026 11:00:00 -0800 (PST)',
      'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=example.com; s=google; h=from:to:subject:date:message-id; bh=AAAA; b=BBBB',
      'From: Hola <hola@example.com>',
      'To: client@example.net',
      'Subject: Your invoice'
    ].join('\n')
  };

  return {
    VERSION: VERSION, analyze: analyze, toText: toText, finding: finding, verdictText: verdictText, words: words, DEMOS: DEMOS,
    _: { findBlocks: findBlocks, parseAR: parseAR, findBounces: findBounces, orgOf: orgOf, domainOfAddress: domainOfAddress, compauthText: compauthText, parseDkimSig: parseDkimSig }
  };
});

// -----------------------------------------------------------------------------
// CLI
// -----------------------------------------------------------------------------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var M = module.exports, fs = require('fs');
  var args = process.argv.slice(2), lang = 'en', json = false, demo = null, file = null;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') lang = args[++i] === 'es' ? 'es' : 'en';
    else if (a === '--es') lang = 'es';
    else if (a === '--json') json = true;
    else if (a === '--demo') demo = args[++i] || 'newsletter';
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node matasellos.js [file.eml | headers.txt | bounce.txt | -] [--lang es] [--json] [--demo newsletter|mailinglist|microsoft|bounce|pass]\nReads headers from the file or from standard input. Exit code 1 when there is something to fix.');
      process.exit(0);
    } else file = a;
  }
  var text;
  if (demo) {
    if (!M.DEMOS[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(M.DEMOS).join(', ')); process.exit(2); }
    text = M.DEMOS[demo];
  } else if (file && file !== '-') {
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { console.error('Cannot read ' + file + ': ' + e.message); process.exit(2); }
  } else {
    if (process.stdin.isTTY) { console.error('Paste or pipe the headers, or pass a file. --help for options.'); process.exit(2); }
    text = fs.readFileSync(0, 'utf8');
  }
  var r = M.analyze(text);
  console.log(json ? JSON.stringify(r, null, 2) : M.toText(r, lang));
  process.exit(r.findings.some(function (f) { return f.level === 'fix'; }) ? 1 : 0);
}
