#!/usr/bin/env node
'use strict';
// Rebanada — your DNS panel says the DKIM key is "too long (maximum 255
// characters)"? Paste the key your email provider gave you: Rebanada checks it,
// slices it the way DNS expects, and then compares it with what DNS really
// publishes (cut at 255, strings out of order, quotes inside, name doubled).
// Zero dependencies. Works as a Node CLI and in the browser.
// Daily Security Lab · Experiment 121 · MIT licence.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rebanada = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';
  var MAX = 255; // RFC 1035 §3.3: one <character-string> holds at most 255 characters.

  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v && v[k] != null ? v[k] : ''; }); }
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }

  // ---------------------------------------------------------------------------
  // 1. Reading what the user pasted
  // ---------------------------------------------------------------------------
  // Quoted DNS strings, with the escapes zone files and dig use (\" \\ \DDD).
  function readQuoted(text) {
    var out = [], i = 0, s = String(text);
    while (i < s.length) {
      if (s[i] !== '"') { i++; continue; }
      var buf = '', j = i + 1, closed = false;
      while (j < s.length) {
        var ch = s[j];
        if (ch === '\\' && j + 1 < s.length) {
          var m = s.slice(j + 1, j + 4).match(/^\d{3}$/);
          if (m) { buf += String.fromCharCode(parseInt(m[0], 10)); j += 4; continue; }
          buf += s[j + 1]; j += 2; continue;
        }
        if (ch === '"') { closed = true; break; }
        buf += ch; j++;
      }
      out.push(buf);
      i = closed ? j + 1 : s.length;
    }
    return out;
  }

  // Accepts: the bare value from Google Admin / cPanel / Zoho, the same value
  // wrapped in quotes, already split strings, a BIND zone line with ( ... ),
  // or dig output. Returns the strings as typed, the joined value and, when
  // present, the host name written next to it.
  function parseInput(text) {
    var raw = String(text == null ? '' : text).replace(/\r/g, '').replace(/^﻿/, '');
    var host = null;
    var hm = raw.match(/([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\._domainkey(?:\.[A-Za-z0-9.-]+)?)\.?/);
    if (hm) host = low(hm[1]).replace(/\.+$/, '');
    // Quoted input: it starts with a quote, or a zone/dig line puts TXT before the first quote.
    var quoted = /^\s*"/.test(raw) || /\bTXT\s*\(?\s*"/i.test(raw) || /^\s*\(\s*"/.test(raw), body = raw;
    if (quoted) {
      // Zone files and dig output: a ";" outside quotes starts a comment.
      body = raw.split('\n').map(function (l) {
        var inq = false, o = '';
        for (var i = 0; i < l.length; i++) {
          var c = l[i];
          if (c === '\\' && inq) { o += c + (l[i + 1] || ''); i++; continue; }
          if (c === '"') inq = !inq;
          if (c === ';' && !inq) break;
          o += c;
        }
        return o;
      }).join('\n');
    }
    var strings;
    if (quoted) {
      strings = readQuoted(body);
    } else {
      // Unquoted: keep from the first DKIM tag, glue the lines back together.
      var t = body.replace(/^[\s\S]*?(?=(?:^|[\s(])(?:v\s*=|k\s*=|p\s*=))/i, '').replace(/[()]/g, ' ');
      t = t.replace(/^\s*[A-Za-z0-9_.-]*\._domainkey[^\s]*\s+(?:\d+\s+)?(?:IN\s+)?TXT\s+/i, '');
      strings = [t.replace(/\s*\n\s*/g, '').trim()];
    }
    strings = strings.filter(function (x, i) { return x.length || strings.length === 1; });
    return { raw: raw, host: host, quoted: quoted, strings: strings, value: strings.join('') };
  }

  // DKIM key record tags (RFC 6376 §3.6.1). Whitespace around tags is allowed.
  function parseTags(value) {
    var tags = [], seen = {};
    String(value).split(';').forEach(function (part) {
      var p = part.trim(); if (!p) return;
      var eq = p.indexOf('=');
      if (eq < 0) { tags.push({ name: null, value: p, bad: true }); return; }
      var name = low(p.slice(0, eq)), val = p.slice(eq + 1).trim();
      tags.push({ name: name, value: val, dup: !!seen[name] });
      seen[name] = true;
    });
    return tags;
  }
  function tagMap(tags) { var m = {}; tags.forEach(function (t) { if (t.name && !(t.name in m)) m[t.name] = t.value; }); return m; }

  // ---------------------------------------------------------------------------
  // 2. Reading the key itself (base64 → DER) to find its type and size
  // ---------------------------------------------------------------------------
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64decode(s) {
    var clean = s.replace(/=+$/, ''), out = [], buf = 0, bits = 0;
    for (var i = 0; i < clean.length; i++) {
      var v = B64.indexOf(clean[i]); if (v < 0) return null;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return out;
  }
  // Minimal DER reader: enough for SubjectPublicKeyInfo and RSAPublicKey.
  function derAt(b, pos) {
    if (pos + 2 > b.length) return { short: true };
    var tag = b[pos], len = b[pos + 1], hdr = 2;
    if (len & 0x80) {
      var n = len & 0x7f; if (n < 1 || n > 3) return { bad: true };
      if (pos + 2 + n > b.length) return { short: true };
      len = 0; for (var i = 0; i < n; i++) len = len * 256 + b[pos + 2 + i];
      hdr += n;
    }
    return { tag: tag, start: pos + hdr, len: len, end: pos + hdr + len, short: pos + hdr + len > b.length };
  }
  function intBits(b, el) {
    var i = el.start, end = el.end;
    while (i < end && b[i] === 0) i++;
    if (i >= end) return 0;
    var bits = (end - i) * 8, top = b[i];
    while (!(top & 0x80)) { bits--; top <<= 1; }
    return bits;
  }
  var RSA_OID = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01];
  function rsaFromRSAPublicKey(b, pos) {
    var seq = derAt(b, pos); if (seq.bad || seq.tag !== 0x30) return { error: 'notkey' };
    if (seq.short) return { error: 'truncated', need: seq.end, have: b.length };
    var n = derAt(b, seq.start); if (n.tag !== 0x02 || n.short) return { error: 'notkey' };
    var e = derAt(b, n.end); if (e.tag !== 0x02 || e.short) return { error: 'notkey' };
    return { bits: intBits(b, n) };
  }
  function keyInfo(p, k) {
    var type = low(k || 'rsa');
    var pClean = String(p == null ? '' : p).replace(/\s+/g, '');
    if (!pClean) return { type: type, revoked: true };
    var badChar = pClean.match(/[^A-Za-z0-9+/=]/);
    if (badChar) return { type: type, error: 'badchars', char: badChar[0] };
    var padOk = /^[A-Za-z0-9+/]*={0,2}$/.test(pClean);
    var bytes = b64decode(pClean);
    if (!bytes || !padOk) return { type: type, error: 'badchars', char: '=' };
    var lengthOff = pClean.length % 4 !== 0;
    if (type === 'ed25519') {
      // RFC 8463 §4.2: the raw 32-byte Ed25519 key, 44 base64 characters.
      if (bytes.length === 32) return { type: type, bits: 256, b64len: pClean.length };
      if (bytes.length > 32 && bytes[0] === 0x30) return { type: type, error: 'ed25519spki' };
      return { type: type, error: bytes.length < 32 ? 'truncated' : 'notkey', b64len: pClean.length };
    }
    if (type !== 'rsa') return { type: type, error: 'unknowntype' };
    var top = derAt(bytes, 0);
    if (top.bad || top.tag !== 0x30) return { type: type, error: 'notkey' };
    if (top.short) return { type: type, error: 'truncated', b64len: pClean.length, expectLen: Math.ceil((top.end) / 3) * 4, lengthOff: lengthOff };
    var first = derAt(bytes, top.start);
    var form, r;
    if (first.tag === 0x30) {
      // SubjectPublicKeyInfo (what openssl -pubout and every provider produce; RFC 6376 erratum 7001).
      var oid = derAt(bytes, first.start);
      var isRsa = oid.tag === 0x06 && oid.len === RSA_OID.length && RSA_OID.every(function (x, i) { return bytes[oid.start + i] === x; });
      if (!isRsa) return { type: type, error: 'notrsa' };
      var bit = derAt(bytes, first.end);
      if (bit.tag !== 0x03) return { type: type, error: 'notkey' };
      r = rsaFromRSAPublicKey(bytes, bit.start + 1); form = 'spki';
    } else if (first.tag === 0x02) {
      r = rsaFromRSAPublicKey(bytes, 0); form = 'pkcs1';
    } else return { type: type, error: 'notkey' };
    if (r.error) return { type: type, error: r.error, b64len: pClean.length };
    if (top.end !== bytes.length) return { type: type, error: 'trailing', bits: r.bits, form: form };
    return { type: type, bits: r.bits, form: form, b64len: pClean.length };
  }

  // ---------------------------------------------------------------------------
  // 3. Slicing: the formats DNS panels accept
  // ---------------------------------------------------------------------------
  function chunk(value, width) {
    var w = Math.max(16, Math.min(MAX, width || MAX)), out = [];
    for (var i = 0; i < value.length; i += w) out.push(value.slice(i, i + w));
    return out.length ? out : [''];
  }
  function q(s) { return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }
  function formats(value, host, width) {
    var parts = chunk(value, width), name = host || 'selector._domainkey';
    return {
      parts: parts,
      split: parts.map(q).join(' '),
      lines: parts.join('\n'),
      bind: name + '. 3600 IN TXT (\n' + parts.map(function (p) { return '    ' + q(p); }).join('\n') + ' )',
      single: value,
      shortest: 'v=DKIM1; k=rsa; p=' // used for the "regenerate 1024" advice length maths
    };
  }

  // Canonical form for comparisons: tag order and spaces do not matter, p= has
  // no whitespace (RFC 6376 lets FWS appear inside base64).
  function canon(value) {
    var m = tagMap(parseTags(value));
    if (m.p != null) m.p = m.p.replace(/\s+/g, '');
    return m;
  }

  // ---------------------------------------------------------------------------
  // 4. Checking the key the provider gave
  // ---------------------------------------------------------------------------
  function analyze(text, opts) {
    opts = opts || {};
    var input = parseInput(text);
    var r = { version: VERSION, input: input, findings: [], key: null, tags: [] };
    var F = function (level, key, vars) { r.findings.push({ level: level, key: key, vars: vars || {} }); };
    var value = input.value.trim();
    if (!value) { F('fix', 'input.empty'); return finish(r, opts); }
    var tags = parseTags(value); r.tags = tags;
    var m = tagMap(tags);
    if (/^v\s*=\s*spf1/i.test(value)) { F('fix', 'input.spf'); return finish(r, opts); }
    if (/^v\s*=\s*DMARC1/i.test(value)) { F('fix', 'input.dmarc'); return finish(r, opts); }
    if (!('p' in m)) { F('fix', 'input.nop'); return finish(r, opts); }
    if (/"/.test(value) || /\\"/.test(input.raw) && !input.quoted) F('fix', 'value.quotes');
    if (tags[0] && tags[0].name === 'v' && tags[0].value !== 'DKIM1') F('fix', 'v.wrong', { v: tags[0].value });
    else if (tags.some(function (t, i) { return t.name === 'v' && i > 0; })) F('fix', 'v.notfirst');
    tags.filter(function (t) { return t.dup; }).forEach(function (t) { F('fix', 'tag.dup', { tag: t.name }); });
    tags.filter(function (t) { return t.bad; }).forEach(function (t) { F('check', 'tag.bad', { text: t.value.slice(0, 40) }); });

    var key = keyInfo(m.p, m.k); r.key = key;
    if (key.revoked) F('info', 'p.revoked');
    else if (key.error === 'badchars') F('fix', 'p.badchars', { ch: key.char });
    else if (key.error === 'truncated') F('fix', 'p.truncated', { have: key.b64len, need: key.expectLen || 44 });
    else if (key.error === 'trailing') F('fix', 'p.trailing', { bits: key.bits });
    else if (key.error === 'unknowntype') F('fix', 'k.unknown', { k: m.k });
    else if (key.error === 'ed25519spki') F('fix', 'ed.spki');
    else if (key.error === 'notrsa') F('fix', 'p.notrsa');
    else if (key.error) F('fix', 'p.notkey');
    else if (key.type === 'ed25519') F('ok', 'ed.ok');
    else if (key.bits < 1024) F('fix', 'rsa.weak', { bits: key.bits });
    else if (key.bits < 2048) F('check', 'rsa.1024', { bits: key.bits });
    else if (key.bits > 4096) F('check', 'rsa.huge', { bits: key.bits });
    else F('ok', 'rsa.ok', { bits: key.bits });
    if (key.type === 'ed25519' && !key.error) F('info', 'ed.pair');

    if (m.h && m.h.split(':').map(low).every(function (h) { return h === 'sha1'; })) F('fix', 'h.sha1');
    if (m.t) {
      var flags = m.t.split(':').map(low);
      if (flags.indexOf('y') >= 0) F('check', 't.y');
    }
    if (m.s && m.s.split(':').map(low).every(function (s) { return s !== '*' && s !== 'email'; })) F('fix', 's.notemail', { s: m.s });

    // Length and slicing.
    var len = value.length;
    r.length = len;
    r.formats = formats(value, opts.host || input.host, opts.width);
    if (len > MAX) F('info', 'len.split', { len: len, n: r.formats.parts.length });
    else if (!key.error) F('ok', 'len.fits', { len: len });
    if (input.strings.length > 1) {
      var long = input.strings.filter(function (s) { return s.length > MAX; });
      if (long.length) F('fix', 'str.toolong', { n: long.length });
      else F('ok', 'str.already', { n: input.strings.length });
    }
    if (len > MAX && !key.error && key.type === 'rsa' && key.bits >= 2048) F('info', 'len.1024', { len1024: 'v=DKIM1; k=rsa; p='.length + 216 });
    return finish(r, opts);
  }

  // ---------------------------------------------------------------------------
  // 5. Comparing with what DNS publishes
  // ---------------------------------------------------------------------------
  // published: { name, status: 'ok'|'nxdomain'|'nodata'|'error', cname: [..],
  //              records: [{ strings: [..] | null, value }], resolver }
  function compare(expectedValue, published, opts) {
    opts = opts || {};
    var out = [], F = function (level, key, vars) { out.push({ level: level, key: key, vars: vars || {} }); };
    if (!published) return out;
    var name = published.name || '';
    if (published.status === 'error') { F('check', 'dns.error', { name: name, msg: published.error || '' }); return out; }
    if (published.cname && published.cname.length) F('info', 'dns.cname', { name: name, target: published.cname[published.cname.length - 1] });
    var recs = (published.records || []).filter(function (x) { return /(^|;)\s*(v\s*=\s*DKIM1|k\s*=|p\s*=)/i.test(x.value); });
    if (published.status === 'nxdomain' || !recs.length) {
      if (published.doubled) F('fix', 'dns.doubled', { name: name, doubled: published.doubled });
      else F('fix', 'dns.missing', { name: name });
      return out;
    }
    if (recs.length > 1) F('fix', 'dns.many', { name: name, n: recs.length });
    var pub = recs[0];
    if (pub.strings) {
      var longS = pub.strings.filter(function (s) { return s.length > MAX; });
      if (longS.length) F('check', 'dns.longstring');
    }
    if (/"/.test(pub.value)) F('fix', 'dns.quotes');
    if (!expectedValue) { F('info', 'dns.found', { name: name, n: pub.strings ? pub.strings.length : 1 }); return out; }
    var e = canon(expectedValue), p = canon(pub.value);
    var eP = e.p || '', pP = (p.p || '').replace(/"/g, '');
    if (eP === pP) {
      var otherDiff = ['k', 'v', 'h', 't', 's'].filter(function (t) { return low(e[t] || '') !== low(p[t] || ''); });
      if (otherDiff.length) F('check', 'dns.tagdiff', { tags: otherDiff.join(', ') });
      F('ok', 'dns.match', { name: name, n: pub.strings ? pub.strings.length : 1 });
      return out;
    }
    if (pub.strings && pub.strings.length > 1) {
      var expJoined = parseInput(expectedValue).value.replace(/\s+/g, '');
      var pubParts = pub.strings.map(function (s) { return s.replace(/\s+/g, ''); });
      if (permutationOf(pubParts, expJoined)) { F('fix', 'dns.reordered', { n: pubParts.length }); return out; }
    }
    if (pP && eP.indexOf(pP) === 0) {
      F('fix', 'dns.truncated', { have: pub.value.length, missing: eP.length - pP.length, cut255: pub.value.length === MAX || (pub.strings && pub.strings.some(function (s) { return s.length === MAX; }) && pub.strings.length === 1) });
      return out;
    }
    if (pP && sameModulusPrefix(eP, pP)) { F('fix', 'dns.corrupt'); return out; }
    F('fix', 'dns.otherkey', { name: name });
    return out;
  }
  // Are the published strings the expected value cut into pieces in another order?
  function permutationOf(parts, joined) {
    var total = parts.join('');
    if (total.length !== joined.length || total === joined) return false;
    var used = parts.map(function () { return false; });
    function walk(pos) {
      if (pos === joined.length) return true;
      for (var i = 0; i < parts.length; i++) {
        if (!used[i] && parts[i] && joined.substr(pos, parts[i].length) === parts[i]) {
          used[i] = true; if (walk(pos + parts[i].length)) return true; used[i] = false;
        }
      }
      return false;
    }
    return parts.length <= 12 && walk(0);
  }
  function sameModulusPrefix(a, b) { var n = Math.min(a.length, b.length, 60); return n >= 40 && a.slice(0, n) === b.slice(0, n); }

  // Nothing pasted, only a lookup: check the published key itself. This is how
  // a key that a panel cut silently at 255 characters is found.
  function fromPublished(published, opts) {
    var recs = (published && published.records || []).filter(function (x) { return /(^|;)\s*(v\s*=\s*DKIM1|k\s*=|p\s*=)/i.test(x.value); });
    var dns = compare('', published).filter(function (f) { return f.key !== 'dns.found'; });
    if (!recs.length) return { analysis: null, dns: dns };
    var rec = recs[0];
    var text = rec.strings ? rec.strings.map(function (s) { return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }).join(' ') : rec.value;
    var a = analyze(text, { host: published.name, width: opts && opts.width });
    a.source = 'dns';
    a.findings = a.findings.filter(function (f) { return ['str.already', 'len.split', 'len.1024', 'len.fits'].indexOf(f.key) < 0; });
    dns.unshift({ level: 'info', key: 'dns.reading', vars: { name: published.name, n: rec.strings ? rec.strings.length : 1, resolver: published.resolver || '' } });
    return { analysis: a, dns: dns };
  }

  // DNS-over-HTTPS JSON (Cloudflare keeps the string boundaries, Google joins them).
  function parseDohJson(json, name) {
    var res = { name: name, status: 'ok', records: [], cname: [], resolver: null };
    if (!json || typeof json !== 'object') return { name: name, status: 'error', error: 'bad answer' };
    if (json.Status === 3) res.status = 'nxdomain';
    else if (json.Status !== 0) return { name: name, status: 'error', error: 'DNS status ' + json.Status };
    (json.Answer || []).forEach(function (a) {
      if (a.type === 5) res.cname.push(String(a.data).replace(/\.$/, ''));
      if (a.type === 16) {
        var d = String(a.data);
        if (/^\s*"/.test(d)) { var s = readQuoted(d); res.records.push({ strings: s, value: s.join('') }); }
        else res.records.push({ strings: null, value: d });
      }
    });
    if (res.status === 'ok' && !res.records.length) res.status = 'nodata';
    return res;
  }
  var RESOLVERS = [
    { id: 'cloudflare', url: function (n) { return 'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(n) + '&type=TXT'; }, headers: { accept: 'application/dns-json' } },
    { id: 'google', url: function (n) { return 'https://dns.google/resolve?name=' + encodeURIComponent(n) + '&type=TXT'; }, headers: {} }
  ];
  function lookupOne(name, fetchFn) {
    var i = 0;
    function next(lastErr) {
      if (i >= RESOLVERS.length) return Promise.resolve({ name: name, status: 'error', error: String(lastErr || 'no resolver answered') });
      var r = RESOLVERS[i++];
      return fetchFn(r.url(name), { headers: r.headers }).then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      }).then(function (j) { var p = parseDohJson(j, name); p.resolver = r.id; return p; }, function (e) { return next(e && e.message); });
    }
    return next();
  }
  function cleanDomain(d) { return low(d).replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, ''); }
  function validLabel(s) { return /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/i.test(s); }
  // Looks up selector._domainkey.domain; if missing, also the doubled name
  // (selector._domainkey.domain.domain) that panels create when the full name
  // is typed in a "Host" box that already appends the domain.
  function lookup(selector, domain, fetchFn) {
    var sel = low(selector), dom = cleanDomain(domain);
    if (!sel || !dom || !sel.split('.').every(validLabel) || !dom.split('.').every(validLabel) || dom.indexOf('.') < 0) {
      return Promise.resolve({ name: sel + '._domainkey.' + dom, status: 'error', error: 'invalid selector or domain' });
    }
    var name = sel + '._domainkey.' + dom;
    return lookupOne(name, fetchFn).then(function (p) {
      if (p.status === 'nxdomain' || p.status === 'nodata') {
        return lookupOne(name + '.' + dom, fetchFn).then(function (d) {
          if (d.records && d.records.length) p.doubled = name + '.' + dom;
          return p;
        });
      }
      return p;
    });
  }

  // ---------------------------------------------------------------------------
  // 6. Words (English and Spanish)
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.ok': 'OK', 'lv.info': 'INFO', fixlabel: 'Fix',
      'verdict.fix': 'Something must be fixed before this key works', 'verdict.check': 'It works, with something to review', 'verdict.ok': 'The key is fine and ready to publish', 'verdict.okdns': 'The published key is complete and fine',
      'input.empty': ['Nothing to read', 'Paste the DKIM value your email provider gave you (it starts with v=DKIM1 or k=rsa).'],
      'input.spf': ['This is an SPF record, not a DKIM key', 'It starts with v=spf1. The DKIM value starts with v=DKIM1 and has a long p= part.', 'In Google Admin: Apps, Google Workspace, Gmail, Authenticate email. In cPanel: Email Deliverability.'],
      'input.dmarc': ['This is a DMARC record, not a DKIM key', 'It starts with v=DMARC1 and goes at _dmarc. The DKIM value has a long p= part.'],
      'input.nop': ['No p= part found', 'A DKIM key record must have p= followed by the key (RFC 6376). Copy the whole value again from your provider.'],
      'value.quotes': ['Quote marks are part of the value', 'After joining the strings the value still contains a " character. That happens when a panel takes the quotes literally. Receivers then read a broken key.', 'Paste it without the quotes, or use the split format only if your panel accepts several quoted strings.'],
      'v.wrong': ['v={v} is not valid', 'If v= is present it must be exactly DKIM1, and receivers discard records with another value (RFC 6376).', 'Write v=DKIM1.'],
      'v.notfirst': ['v=DKIM1 is not the first tag', 'RFC 6376 requires v= to be the first tag when present.', 'Move v=DKIM1; to the beginning.'],
      'tag.dup': ['The tag {tag}= appears twice', 'A repeated tag makes the record invalid for strict receivers.', 'Keep one.'],
      'tag.bad': ['A piece without "=": {text}', 'Probably a word added by the panel or a broken copy.', 'Copy the value again from your provider.'],
      'p.revoked': ['Empty key (p=): this selector is switched off', 'An empty p= means the key was revoked on purpose (RFC 6376). Mail signed with this selector fails DKIM.', 'If you did not revoke it, publish the key from your provider again.'],
      'p.badchars': ['The key contains a character that is not base64: {ch}', 'Keys only use A–Z, a–z, 0–9, + and /, with = at the end. Quotes, backslashes or letters from another alphabet break it.', 'Copy the key again from your provider, without quotes or spaces added by the editor.'],
      'p.truncated': ['The key is cut: it has {have} characters and should have about {need}', 'The key announces its own length, and the text ends before it. This is what a DNS panel with a 255-character limit does to a 2048-bit key.', 'Copy the whole key again from your provider (an RSA key from Google or cPanel usually ends in IDAQAB). Then publish it with one of the split formats, or ask for a 1024-bit key if your panel accepts nothing longer than 255 characters.'],
      'p.trailing': ['There is extra text after the key ({bits} bits)', 'Something was glued to the end of the key, usually a second copy or text from the panel.', 'Copy the key again from your provider.'],
      'p.notkey': ['p= is not a public key', 'The text decodes, but it is not an RSA public key. Maybe a private key, a certificate or another record was pasted.', 'Never paste a private key into DNS. Copy the "TXT record value" your provider shows.'],
      'p.notrsa': ['The key is not RSA but k=rsa says so', 'The key inside p= is of another type.', 'Use the k= value your provider gives.'],
      'k.unknown': ['Unknown key type k={k}', 'Receivers know k=rsa and k=ed25519 (RFC 8463) and ignore other types.', 'Use the k= value your provider gives.'],
      'ed.spki': ['The Ed25519 key is in the wrong format', 'RFC 8463 wants the raw 32-byte key (44 base64 characters), not the longer SubjectPublicKeyInfo form.', 'Strip the 12-byte prefix or generate the record with a DKIM tool that supports Ed25519.'],
      'ed.ok': ['Ed25519 key, 256 bits', 'It fits in one string of DNS, no slicing needed (RFC 8463).'],
      'ed.pair': ['Sign with RSA too', 'Not every receiver verifies Ed25519. RFC 8463 expects senders to add an RSA signature alongside it.'],
      'rsa.weak': ['RSA key of {bits} bits: too weak', 'RFC 8301 requires at least 1024 bits and tells receivers to fail shorter keys.', 'Generate a new 2048-bit key with your provider.'],
      'rsa.1024': ['RSA key of {bits} bits: allowed, not recommended', 'RFC 8301 allows 1024 bits and recommends 2048. Google suggests 1024 only when the DNS panel cannot take 2048.', 'If your panel accepts split strings, generate a 2048-bit key and publish it split.'],
      'rsa.huge': ['RSA key of {bits} bits', 'RFC 8301 only requires receivers to verify keys up to 4096 bits. Some may fail it.', 'Use 2048 bits.'],
      'rsa.ok': ['RSA key of {bits} bits', 'Meets the RFC 8301 recommendation (2048 bits or more).'],
      'h.sha1': ['h=sha1 only', 'rsa-sha1 must not be used for signing (RFC 8301). With h=sha1 only, modern signatures are refused.', 'Remove h= (the default allows all) or write h=sha256.'],
      't.y': ['Test mode is on (t=y)', 'Receivers treat your signed mail as if it were unsigned (RFC 6376).', 'Remove t=y once you have checked that signing works.'],
      's.notemail': ['s={s} excludes email', 'Receivers ignore a key whose service type does not include email.', 'Remove s= or write s=email.'],
      'len.split': ['{len} characters: too long for one DNS string', 'A single DNS string holds at most 255 characters (RFC 1035). This value needs {n} strings. Receivers join them with nothing in between (RFC 6376 §3.6.2.2), so slicing does not change the key.', 'Use one of the formats below, depending on what your DNS panel accepts.'],
      'len.fits': ['{len} characters: fits in one DNS string', 'No slicing needed.'],
      'str.toolong': ['{n} of the strings you pasted are longer than 255 characters', 'DNS will reject them or cut them.', 'Use the split format below.'],
      'str.already': ['Already split into {n} strings', 'Each one is 255 characters or less.'],
      'len.1024': ['If your panel refuses even split strings', 'Some panels limit the whole field to 255 characters. A 1024-bit key record is about {len1024} characters and fits. Google offers this as the fallback; RFC 8301 still allows 1024 bits.', 'In Google Admin: Generate new record, DKIM key bit length 1024. Or move DNS to a provider that accepts long TXT records.'],
      'dns.error': ['Could not ask DNS for {name}', '{msg}', 'Try again, or check the name.'],
      'dns.cname': ['{name} is a CNAME to {target}', 'Your provider publishes and rotates this key (Microsoft 365, SendGrid and others do this). There is nothing to slice: keep the CNAME as they give it.'],
      'dns.missing': ['Nothing published at {name}', 'DNS returns no DKIM key at this name. The record is not there yet, or it is under another selector.', 'Check the Host / Name box: it must be the selector plus ._domainkey (for example google._domainkey). Changes can take up to an hour to appear.'],
      'dns.doubled': ['The record is at {doubled} instead of {name}', 'Your panel adds the domain automatically and the full name was typed in the Host box, so the domain appears twice.', 'Edit the record and leave only the selector part (for example google._domainkey) in the Host box.'],
      'dns.many': ['{n} DKIM records at {name}', 'With more than one record at a selector, the result is undefined (RFC 6376): some receivers pick the wrong one.', 'Delete the old record and keep one.'],
      'dns.longstring': ['DNS returned a string longer than 255 characters', 'That should not happen; the resolver may be joining strings itself.'],
      'dns.quotes': ['The published value contains quote marks', 'The panel stored the quotes as text. Receivers read a broken key.', 'Edit the record: paste the value without quotes, or in separate boxes if your panel offers them.'],
      'dns.reading': ['Checking the key DNS publishes at {name} ({n} string(s))', 'Nothing was pasted, so the published key itself is checked: its size, its tags, and whether it was cut.'],
      'dns.found': ['Found a DKIM key at {name} in {n} string(s)', 'Paste the key from your provider above to compare.'],
      'dns.tagdiff': ['Same key, different tags: {tags}', 'The key matches but other tags differ from what your provider gave.', 'Copy the record again if this was not on purpose.'],
      'dns.match': ['DNS publishes exactly this key at {name} ({n} string(s))', 'The joined value is identical to the key from your provider.'],
      'dns.truncated': ['DNS publishes the key cut short: {missing} characters are missing', 'What is published is the beginning of your key and stops early. Receivers will fail every DKIM check.', 'Delete the record and create it again with the split format below.'],
      'dns.reordered': ['DNS has the {n} pieces in the wrong order', 'All the pieces are there, but receivers join them in the order DNS gives, and the key comes out scrambled. Google names this exact problem.', 'Delete the record and enter the pieces again in order, in one TXT record.'],
      'dns.corrupt': ['DNS publishes a damaged copy of this key', 'It starts like your key, but changes further on: a missing piece, an added space inside a string or a typo.', 'Delete the record and paste it again.'],
      'dns.otherkey': ['DNS publishes a different key at {name}', 'It may be an old key, or the key of another provider using the same selector.', 'If your provider gave you this new key, replace the old record. Do not leave two records.']
    },
    es: {
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.ok': 'BIEN', 'lv.info': 'DATO', fixlabel: 'Qué hacer',
      'verdict.fix': 'Hay que arreglar algo antes de que esta clave funcione', 'verdict.check': 'Funciona, pero hay algo que revisar', 'verdict.ok': 'La clave está bien y lista para publicar', 'verdict.okdns': 'La clave publicada está completa y bien',
      'input.empty': ['No hay nada que leer', 'Pega el valor DKIM que te dio tu proveedor de correo (empieza con v=DKIM1 o k=rsa).'],
      'input.spf': ['Esto es un registro SPF, no una clave DKIM', 'Empieza con v=spf1. El valor DKIM empieza con v=DKIM1 y tiene una parte p= larga.', 'En Google Admin: Aplicaciones, Google Workspace, Gmail, Autenticar correo. En cPanel: Email Deliverability.'],
      'input.dmarc': ['Esto es un registro DMARC, no una clave DKIM', 'Empieza con v=DMARC1 y va en _dmarc. El valor DKIM tiene una parte p= larga.'],
      'input.nop': ['No aparece la parte p=', 'Un registro de clave DKIM debe tener p= seguido de la clave (RFC 6376). Vuelve a copiar el valor completo desde tu proveedor.'],
      'value.quotes': ['Las comillas quedaron dentro del valor', 'Al unir las cadenas, el valor todavía tiene el carácter ". Eso pasa cuando un panel toma las comillas como texto. Los receptores leen entonces una clave rota.', 'Pégalo sin comillas, o usa el formato partido solo si tu panel acepta varias cadenas entre comillas.'],
      'v.wrong': ['v={v} no es válido', 'Si aparece v=, debe ser exactamente DKIM1; los receptores descartan registros con otro valor (RFC 6376).', 'Escribe v=DKIM1.'],
      'v.notfirst': ['v=DKIM1 no es la primera etiqueta', 'El RFC 6376 exige que v= vaya primero cuando aparece.', 'Mueve v=DKIM1; al principio.'],
      'tag.dup': ['La etiqueta {tag}= aparece dos veces', 'Una etiqueta repetida invalida el registro para los receptores estrictos.', 'Deja una sola.'],
      'tag.bad': ['Un trozo sin «=»: {text}', 'Probablemente una palabra que agregó el panel o una copia rota.', 'Vuelve a copiar el valor desde tu proveedor.'],
      'p.revoked': ['Clave vacía (p=): este selector está apagado', 'Un p= vacío significa que la clave se revocó a propósito (RFC 6376). El correo firmado con este selector falla DKIM.', 'Si no la revocaste tú, vuelve a publicar la clave de tu proveedor.'],
      'p.badchars': ['La clave tiene un carácter que no es base64: {ch}', 'Las claves solo usan A–Z, a–z, 0–9, + y /, con = al final. Las comillas, las barras invertidas o letras de otro alfabeto la rompen.', 'Vuelve a copiar la clave desde tu proveedor, sin comillas ni espacios agregados por el editor.'],
      'p.truncated': ['La clave está cortada: tiene {have} caracteres y debería tener unos {need}', 'La clave indica su propio largo y el texto termina antes. Es lo que hace un panel DNS con límite de 255 caracteres con una clave de 2048 bits.', 'Vuelve a copiar la clave completa desde tu proveedor (una clave RSA de Google o cPanel suele terminar en IDAQAB). Luego publícala con uno de los formatos partidos, o pide una clave de 1024 bits si tu panel no acepta más de 255 caracteres.'],
      'p.trailing': ['Hay texto de más después de la clave ({bits} bits)', 'Algo quedó pegado al final de la clave, casi siempre una segunda copia o texto del panel.', 'Vuelve a copiar la clave desde tu proveedor.'],
      'p.notkey': ['p= no es una clave pública', 'El texto se decodifica, pero no es una clave pública RSA. Quizá se pegó una clave privada, un certificado u otro registro.', 'Nunca pegues una clave privada en el DNS. Copia el «valor del registro TXT» que muestra tu proveedor.'],
      'p.notrsa': ['La clave no es RSA, aunque k=rsa lo diga', 'La clave dentro de p= es de otro tipo.', 'Usa el valor k= que te da tu proveedor.'],
      'k.unknown': ['Tipo de clave desconocido k={k}', 'Los receptores conocen k=rsa y k=ed25519 (RFC 8463) e ignoran los demás.', 'Usa el valor k= que te da tu proveedor.'],
      'ed.spki': ['La clave Ed25519 está en un formato equivocado', 'El RFC 8463 pide la clave de 32 bytes tal cual (44 caracteres base64), no la forma SubjectPublicKeyInfo, más larga.', 'Quita el prefijo de 12 bytes o genera el registro con una herramienta DKIM que admita Ed25519.'],
      'ed.ok': ['Clave Ed25519 de 256 bits', 'Cabe en una sola cadena del DNS; no hace falta partirla (RFC 8463).'],
      'ed.pair': ['Firma también con RSA', 'No todos los receptores verifican Ed25519. El RFC 8463 espera que los remitentes agreguen además una firma RSA.'],
      'rsa.weak': ['Clave RSA de {bits} bits: demasiado débil', 'El RFC 8301 exige al menos 1024 bits y pide a los receptores que fallen las claves más cortas.', 'Genera una clave nueva de 2048 bits con tu proveedor.'],
      'rsa.1024': ['Clave RSA de {bits} bits: permitida, no recomendada', 'El RFC 8301 permite 1024 bits y recomienda 2048. Google sugiere 1024 solo cuando el panel DNS no acepta 2048.', 'Si tu panel acepta cadenas partidas, genera una clave de 2048 bits y publícala partida.'],
      'rsa.huge': ['Clave RSA de {bits} bits', 'El RFC 8301 solo obliga a los receptores a verificar claves de hasta 4096 bits. Algunos podrían fallar.', 'Usa 2048 bits.'],
      'rsa.ok': ['Clave RSA de {bits} bits', 'Cumple la recomendación del RFC 8301 (2048 bits o más).'],
      'h.sha1': ['Solo h=sha1', 'rsa-sha1 no debe usarse para firmar (RFC 8301). Con h=sha1 solamente, se rechazan las firmas modernas.', 'Quita h= (por defecto se aceptan todos) o escribe h=sha256.'],
      't.y': ['El modo de prueba está activado (t=y)', 'Los receptores tratan tu correo firmado como si no tuviera firma (RFC 6376).', 'Quita t=y cuando hayas comprobado que la firma funciona.'],
      's.notemail': ['s={s} excluye el correo', 'Los receptores ignoran una clave cuyo tipo de servicio no incluye el correo.', 'Quita s= o escribe s=email.'],
      'len.split': ['{len} caracteres: demasiado largo para una sola cadena DNS', 'Una cadena DNS admite como máximo 255 caracteres (RFC 1035). Este valor necesita {n} cadenas. Los receptores las unen sin nada entre ellas (RFC 6376 §3.6.2.2), así que partirla no cambia la clave.', 'Usa uno de los formatos de abajo, según lo que acepte tu panel DNS.'],
      'len.fits': ['{len} caracteres: cabe en una sola cadena DNS', 'No hace falta partirla.'],
      'str.toolong': ['{n} de las cadenas que pegaste pasan de 255 caracteres', 'El DNS las rechazará o las cortará.', 'Usa el formato partido de abajo.'],
      'str.already': ['Ya viene partida en {n} cadenas', 'Cada una tiene 255 caracteres o menos.'],
      'len.1024': ['Si tu panel rechaza incluso las cadenas partidas', 'Algunos paneles limitan todo el campo a 255 caracteres. Un registro con clave de 1024 bits tiene unos {len1024} caracteres y cabe. Google ofrece esta salida; el RFC 8301 todavía permite 1024 bits.', 'En Google Admin: Generar registro nuevo, longitud de la clave DKIM 1024. O lleva el DNS a un proveedor que acepte registros TXT largos.'],
      'dns.error': ['No se pudo consultar el DNS de {name}', '{msg}', 'Prueba otra vez o revisa el nombre.'],
      'dns.cname': ['{name} es un CNAME hacia {target}', 'Tu proveedor publica y rota esta clave (Microsoft 365, SendGrid y otros lo hacen así). No hay nada que partir: deja el CNAME tal como te lo dan.'],
      'dns.missing': ['No hay nada publicado en {name}', 'El DNS no devuelve ninguna clave DKIM con este nombre. El registro todavía no está o quedó con otro selector.', 'Revisa la casilla Host / Nombre: debe ser el selector más ._domainkey (por ejemplo google._domainkey). Los cambios pueden tardar hasta una hora en verse.'],
      'dns.doubled': ['El registro está en {doubled} y no en {name}', 'Tu panel agrega el dominio solo y se escribió el nombre completo en la casilla Host, así que el dominio aparece dos veces.', 'Edita el registro y deja solo la parte del selector (por ejemplo google._domainkey) en la casilla Host.'],
      'dns.many': ['Hay {n} registros DKIM en {name}', 'Con más de un registro en un selector, el resultado no está definido (RFC 6376): algunos receptores toman el equivocado.', 'Borra el registro antiguo y deja uno.'],
      'dns.longstring': ['El DNS devolvió una cadena de más de 255 caracteres', 'No debería pasar; puede que el resolutor esté uniendo las cadenas por su cuenta.'],
      'dns.quotes': ['El valor publicado tiene comillas dentro', 'El panel guardó las comillas como texto. Los receptores leen una clave rota.', 'Edita el registro: pega el valor sin comillas, o en casillas separadas si tu panel las ofrece.'],
      'dns.reading': ['Revisando la clave que publica el DNS en {name} ({n} cadena(s))', 'No pegaste nada, así que se revisa la clave publicada: su tamaño, sus etiquetas y si quedó cortada.'],
      'dns.found': ['Hay una clave DKIM en {name}, en {n} cadena(s)', 'Pega arriba la clave de tu proveedor para compararlas.'],
      'dns.tagdiff': ['La misma clave, con etiquetas distintas: {tags}', 'La clave coincide, pero otras etiquetas no son las que dio tu proveedor.', 'Vuelve a copiar el registro si no fue a propósito.'],
      'dns.match': ['El DNS publica exactamente esta clave en {name} ({n} cadena(s))', 'El valor unido es idéntico a la clave de tu proveedor.'],
      'dns.truncated': ['El DNS publica la clave cortada: faltan {missing} caracteres', 'Lo publicado es el comienzo de tu clave y se corta antes. Los receptores fallarán todas las comprobaciones DKIM.', 'Borra el registro y créalo otra vez con el formato partido de abajo.'],
      'dns.reordered': ['El DNS tiene los {n} trozos en otro orden', 'Están todos los trozos, pero los receptores los unen en el orden que entrega el DNS y la clave queda revuelta. Google menciona exactamente este problema.', 'Borra el registro y vuelve a ingresar los trozos en orden, en un solo registro TXT.'],
      'dns.corrupt': ['El DNS publica una copia dañada de esta clave', 'Empieza igual que tu clave, pero cambia más adelante: falta un trozo, hay un espacio dentro de una cadena o un error al copiar.', 'Borra el registro y pégalo otra vez.'],
      'dns.otherkey': ['El DNS publica otra clave en {name}', 'Puede ser una clave antigua o la de otro proveedor que usa el mismo selector.', 'Si tu proveedor te dio esta clave nueva, reemplaza el registro antiguo. No dejes dos registros.']
    }
  };
  function words(lang) { return T[lang === 'es' ? 'es' : 'en']; }
  function finding(f, lang) {
    var w = words(lang), t = w[f.key] || [f.key, '', ''];
    return { title: fmt(t[0], f.vars), body: fmt(t[1] || '', f.vars), fix: t[2] ? fmt(t[2], f.vars) : '' };
  }
  function verdictOf(findings) {
    if (findings.some(function (f) { return f.level === 'fix'; })) return 'fix';
    if (findings.some(function (f) { return f.level === 'check'; })) return 'check';
    return 'ok';
  }
  function finish(r, opts) { r.verdict = verdictOf(r.findings); return r; }

  function toText(r, lang, dnsFindings) {
    var w = words(lang), out = [];
    var all = r.findings.concat(dnsFindings || []);
    var v = verdictOf(all);
    out.push('Rebanada ' + VERSION + (r.key && r.key.bits ? '  ·  ' + r.key.type.toUpperCase() + ' ' + r.key.bits + ' bits' : '') + (r.length ? '  ·  ' + r.length + (lang === 'es' ? ' caracteres' : ' characters') : ''));
    out.push('');
    out.push('>> ' + w['verdict.' + v + (r.source === 'dns' && v === 'ok' ? 'dns' : '')]);
    out.push('');
    var order = { fix: 0, check: 1, ok: 2, info: 3 };
    all.slice().sort(function (a, b) { return order[a.level] - order[b.level]; }).forEach(function (f) {
      var t = finding(f, lang), tag = ('[' + w['lv.' + f.level] + ']' + '          ').slice(0, 11);
      out.push(tag + t.title);
      if (t.body) out.push('           ' + t.body);
      if (t.fix) out.push('           ' + w.fixlabel + ': ' + t.fix);
    });
    if (r.formats && r.length > MAX && !(r.key && r.key.error) && r.source !== 'dns') {
      out.push('');
      out.push(lang === 'es' ? 'Para pegar en un panel que acepta varias cadenas entre comillas, en una sola casilla:' : 'For a panel that accepts several quoted strings in one box:');
      out.push(r.formats.split);
      out.push('');
      out.push(lang === 'es' ? 'Archivo de zona (BIND):' : 'Zone file (BIND):');
      out.push(r.formats.bind);
    }
    return out.join('\n');
  }

  // Invented demo values (keys generated locally for this lab, never used to sign anything).
  var K2048 = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAzEO+xPUu+wMer7UKPbtqcLJDaMg1hEdu/bI+GrAC5WR5M7ChPLHmweVJCSgm4oE7/Bik1GI3Vf0N9D/LcsHlhu1ADDWU7XxNPFOmU+mLdzPKhxTeNz3X6SHvw5pl1yNtJo/CT9mO8gvHlSOJZiQjmU86R1ckkCAirPYFRa07sEuVTl0E9oeNpf7WYfITZ42CF0Lg9Z+Mhez8WkexpvvhiFM1cZI2tKAp50d9SgH+n1fYmvm160vkdC7eLtqymFK7bavf0DDMFEptkntVOfVA/oQrB/17yzRWrVDOzzQfrrvL2oJTkCwQVaCQ2AmOY/u0RGZy5uC1JClFURgoHEZILwIDAQAB';
  var K1024 = 'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDGzOgHINVzUy/TsL8dZA1tpgWEahDEboupRmLXQyhudn2jXYJOpRBXeqQwc48ITm/dyzaPz4CFgRggekj0PWI4K3xAUFomKR5nbbx1oYc6NFdF0FWP7DzNVOkytQx1n8DaP7oHdqUI1vnVvTb1SbrZVdiOYytdWjUENbHdWTuQEQIDAQAB';
  var KED = 'hXMNgrWgxMMLUYb2S+GMmthiv7EfbY/qEyGPUrYG5dA=';
  var G = 'v=DKIM1; k=rsa; p=' + K2048;
  var DEMOS = {
    google2048: { key: G, note: 'Google Workspace, 2048 bits' },
    cut255: { key: G.slice(0, 255), note: 'cut by a 255-character panel' },
    rsa1024: { key: 'v=DKIM1; k=rsa; p=' + K1024, note: '1024 bits' },
    ed25519: { key: 'v=DKIM1; k=ed25519; p=' + KED, note: 'Ed25519' },
    reordered: { key: G, note: 'published in the wrong order', published: { name: 'google._domainkey.example.com', status: 'ok', cname: [], records: [{ strings: [G.slice(255), G.slice(0, 255)], value: G.slice(255) + G.slice(0, 255) }], resolver: 'demo' } },
    quoted: { key: '"v=DKIM1; k=rsa; " "p=' + K2048.slice(0, 200) + '" "' + K2048.slice(200) + '"', note: 'already split, from a zone file' }
  };

  return {
    VERSION: VERSION, MAX: MAX, analyze: analyze, compare: compare, fromPublished: fromPublished, lookup: lookup, parseDohJson: parseDohJson,
    toText: toText, finding: finding, words: words, verdictOf: verdictOf, DEMOS: DEMOS,
    _: { parseInput: parseInput, parseTags: parseTags, keyInfo: keyInfo, chunk: chunk, readQuoted: readQuoted, permutationOf: permutationOf, canon: canon }
  };
});

// -----------------------------------------------------------------------------
// CLI
// -----------------------------------------------------------------------------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var R = module.exports, fs = require('fs');
  var args = process.argv.slice(2), lang = 'en', json = false, demo = null, file = null, selector = null, domain = null, width = null;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') lang = args[++i] === 'es' ? 'es' : 'en';
    else if (a === '--es') lang = 'es';
    else if (a === '--json') json = true;
    else if (a === '--demo') demo = args[++i] || 'google2048';
    else if (a === '--selector' || a === '-s') selector = args[++i];
    else if (a === '--domain' || a === '-d') domain = args[++i];
    else if (a === '--width') width = parseInt(args[++i], 10);
    else if (a === '-h' || a === '--help') {
      console.log([
        'Usage: node rebanada.js [key.txt | -] [--selector google --domain example.com] [--lang es] [--json] [--width 255]',
        '       node rebanada.js --demo google2048|cut255|rsa1024|ed25519|reordered|quoted',
        'Reads the DKIM value your email provider gave you, checks it, prints it split for DNS panels.',
        'With --selector and --domain it also asks DNS-over-HTTPS (Cloudflare, then Google) what is published and compares.',
        'Exit code 1 when there is something to fix, 2 for bad input.'
      ].join('\n'));
      process.exit(0);
    } else file = a;
  }
  var text = '', published = null;
  if (demo) {
    if (!R.DEMOS[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(R.DEMOS).join(', ')); process.exit(2); }
    text = R.DEMOS[demo].key; published = R.DEMOS[demo].published || null;
  } else if (file && file !== '-') {
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { console.error('Cannot read ' + file + ': ' + e.message); process.exit(2); }
  } else if (file === '-' || (!process.stdin.isTTY && !(selector && domain))) {
    text = fs.readFileSync(0, 'utf8');
  } else if (!(selector && domain)) {
    console.error('Paste or pipe the DKIM value, pass a file, or give --selector and --domain. --help for options.'); process.exit(2);
  }
  var host = selector && domain ? selector + '._domainkey.' + domain : null;
  var r = R.analyze(text, { width: width, host: host });
  if (!text.trim()) r.findings = [];
  var done = function (pub) {
    var res = r, dnsF = [];
    if (pub && !text.trim()) {
      var fp = R.fromPublished(pub, { width: width });
      dnsF = fp.dns; if (fp.analysis) res = fp.analysis;
    } else if (pub) dnsF = R.compare(r.input.value, pub);
    if (json) console.log(JSON.stringify({ analysis: res, published: pub, dns: dnsF }, null, 2));
    else console.log(R.toText(res, lang, dnsF));
    var all = res.findings.concat(dnsF);
    process.exit(all.some(function (f) { return f.level === 'fix'; }) ? 1 : 0);
  };
  if (published) done(published);
  else if (selector && domain) {
    if (typeof fetch !== 'function') { console.error('This Node has no fetch(): use Node 18 or newer for --selector/--domain.'); process.exit(2); }
    R.lookup(selector, domain, fetch).then(done);
  } else done(null);
}
