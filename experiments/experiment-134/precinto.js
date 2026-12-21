#!/usr/bin/env node
/*
 * Precinto — read the TLS reports (TLS-RPT, RFC 8460) that mail providers send
 * you as .json or .json.gz, and say in plain words whether mail to your domain
 * arrives encrypted, what breaks it, and whether you can switch MTA-STS from
 * "testing" to "enforce" without losing mail.
 *
 * Paste your mta-sts.txt and your MX list too: the reports are checked against
 * them (RFC 8461 sections 3.2 and 4.1).
 *
 * One file, no dependencies, no network. Works as a Node CLI and in a browser.
 * The decompressor (gzip, zip, .eml) comes from Recuento (experiment 107).
 *
 * Daily Security Lab · Experiment 134 of dev-experiments-365 — MIT License.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Precinto = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  // A hostile report could try to exhaust memory in the decompressor.
  var LIMITS = { fileOut: 64 * 1024 * 1024, totalOut: 256 * 1024 * 1024, docs: 5000, depth: 5, failureRows: 20000 };
  var DAY = 86400000;
  var MTA_STS_MAX_AGE = 31557600; // RFC 8461 section 3.2

  function fail(code, detail) { var e = new Error(code + (detail ? ': ' + detail : '')); e.code = code; e.detail = detail || ''; return e; }

  // ---------------------------------------------------------------------------
  // Inflate (RFC 1951), written here so the same code runs in Node and in the
  // browser, stops at the end of the stream (junk after it is common in real
  // reports) and enforces an output limit.
  // ---------------------------------------------------------------------------
  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function huffman(lengths, offset, n) {
    var count = new Uint16Array(16), symbol = new Uint16Array(n), offs = new Uint16Array(16), i;
    for (i = 0; i < n; i++) count[lengths[offset + i]]++;
    count[0] = 0;
    for (i = 1; i < 15; i++) offs[i + 1] = offs[i] + count[i];
    for (i = 0; i < n; i++) if (lengths[offset + i] !== 0) symbol[offs[lengths[offset + i]]++] = i;
    return { count: count, symbol: symbol };
  }
  var FIXED = (function () {
    var l = new Uint8Array(288 + 30), i;
    for (i = 0; i < 144; i++) l[i] = 8;
    for (; i < 256; i++) l[i] = 9;
    for (; i < 280; i++) l[i] = 7;
    for (; i < 288; i++) l[i] = 8;
    for (i = 0; i < 30; i++) l[288 + i] = 5;
    return { len: huffman(l, 0, 288), dist: huffman(l, 288, 30) };
  })();

  function inflateRaw(src, start, maxOut) {
    var pos = start || 0, end = src.length, bitbuf = 0, bitcnt = 0;
    var limit = maxOut || LIMITS.fileOut;
    var out = new Uint8Array(Math.min(limit, Math.max(1024, (end - pos) * 4))), op = 0;

    function bits(n) {
      while (bitcnt < n) {
        if (pos >= end) throw fail('deflate-truncated');
        bitbuf |= src[pos++] << bitcnt; bitcnt += 8;
      }
      var v = bitbuf & ((1 << n) - 1);
      bitbuf >>>= n; bitcnt -= n;
      return v;
    }
    function decode(h) {
      var code = 0, first = 0, index = 0, len, count;
      for (len = 1; len <= 15; len++) {
        code |= bits(1);
        count = h.count[len];
        if (code - count < first) return h.symbol[index + (code - first)];
        index += count; first += count; first <<= 1; code <<= 1;
      }
      throw fail('deflate-bad-code');
    }
    function room(n) {
      if (op + n > limit) throw fail('too-big');
      if (op + n > out.length) {
        var bigger = new Uint8Array(Math.min(limit, Math.max(out.length * 2, op + n)));
        bigger.set(out.subarray(0, op)); out = bigger;
      }
    }
    function codes(lenH, distH) {
      for (;;) {
        var sym = decode(lenH);
        if (sym < 256) { room(1); out[op++] = sym; }
        else if (sym === 256) return;
        else {
          sym -= 257;
          if (sym >= 29) throw fail('deflate-bad-length');
          var len = LBASE[sym] + bits(LEXT[sym]);
          var ds = decode(distH);
          if (ds >= 30) throw fail('deflate-bad-distance');
          var dist = DBASE[ds] + bits(DEXT[ds]);
          if (dist > op) throw fail('deflate-bad-distance');
          room(len);
          for (var k = 0; k < len; k++) { out[op] = out[op - dist]; op++; }
        }
      }
    }

    var last;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitbuf = 0; bitcnt = 0;
        if (pos + 4 > end) throw fail('deflate-truncated');
        var len = src[pos] | (src[pos + 1] << 8), nlen = src[pos + 2] | (src[pos + 3] << 8);
        pos += 4;
        if ((len ^ 0xffff) !== nlen) throw fail('deflate-bad-stored');
        if (pos + len > end) throw fail('deflate-truncated');
        room(len); out.set(src.subarray(pos, pos + len), op); op += len; pos += len;
      } else if (type === 1) {
        codes(FIXED.len, FIXED.dist);
      } else if (type === 2) {
        var nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, i;
        if (nl > 286 || nd > 30) throw fail('deflate-bad-counts');
        var lengths = new Uint8Array(320), cl = new Uint8Array(19);
        for (i = 0; i < nc; i++) cl[CLORDER[i]] = bits(3);
        var clH = huffman(cl, 0, 19);
        i = 0;
        while (i < nl + nd) {
          var s = decode(clH), prev = 0, rep = 0;
          if (s < 16) { lengths[i++] = s; continue; }
          if (s === 16) { if (i === 0) throw fail('deflate-bad-repeat'); prev = lengths[i - 1]; rep = 3 + bits(2); }
          else if (s === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          if (i + rep > nl + nd) throw fail('deflate-bad-repeat');
          while (rep--) lengths[i++] = prev;
        }
        if (lengths[256] === 0) throw fail('deflate-no-end-code');
        codes(huffman(lengths, 0, nl), huffman(lengths, nl, nd));
      } else throw fail('deflate-bad-block');
    } while (!last);
    return { out: out.subarray(0, op), end: pos };
  }

  // gzip (RFC 1952). Returns the data of every member in the file, the stored
  // file name of the first one, and whether there was junk after the last one.
  function isGzip(b, p) { p = p || 0; return b.length - p >= 18 && b[p] === 0x1f && b[p + 1] === 0x8b && b[p + 2] === 8; }
  function gunzip(bytes, maxOut) {
    var pos = 0, parts = [], total = 0, name = null, sizeMismatch = false;
    while (isGzip(bytes, pos)) {
      var flg = bytes[pos + 3], p = pos + 10;
      if (flg & 4) p += 2 + (bytes[p] | (bytes[p + 1] << 8));
      if (flg & 8) { var s = p; while (p < bytes.length && bytes[p] !== 0) p++; if (name === null) name = latin1(bytes, s, p); p++; }
      if (flg & 16) { while (p < bytes.length && bytes[p] !== 0) p++; p++; }
      if (flg & 2) p += 2;
      if (p >= bytes.length) throw fail('gzip-truncated');
      var r = inflateRaw(bytes, p, (maxOut || LIMITS.fileOut) - total);
      parts.push(r.out); total += r.out.length;
      pos = r.end;
      if (pos + 8 <= bytes.length) {
        var isize = (bytes[pos + 4] | (bytes[pos + 5] << 8) | (bytes[pos + 6] << 16) | (bytes[pos + 7] << 24)) >>> 0;
        if (isize !== (r.out.length >>> 0)) sizeMismatch = true;
        pos += 8;
      } else { sizeMismatch = true; pos = bytes.length; }
    }
    if (!parts.length) throw fail('gzip-bad-header');
    var junk = 0;
    for (var j = pos; j < bytes.length; j++) junk++;
    return { out: concat(parts, total), name: name, trailing: junk, sizeMismatch: sizeMismatch, members: parts.length };
  }

  // zip: read the central directory, inflate each entry.
  function isZip(b) { return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6)); }
  function u16(b, p) { return b[p] | (b[p + 1] << 8); }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }
  function unzip(bytes, maxOut) {
    var eocd = -1, min = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= min; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 5 && bytes[i + 3] === 6) { eocd = i; break; }
    }
    if (eocd < 0) throw fail('zip-no-directory');
    var n = u16(bytes, eocd + 10), p = u32(bytes, eocd + 16), entries = [], skipped = [], budget = maxOut || LIMITS.fileOut;
    for (var k = 0; k < n; k++) {
      if (p + 46 > bytes.length || u32(bytes, p) !== 0x02014b50) throw fail('zip-bad-directory');
      var flags = u16(bytes, p + 8), method = u16(bytes, p + 10), csize = u32(bytes, p + 20), usize = u32(bytes, p + 24);
      var nlen = u16(bytes, p + 28), xlen = u16(bytes, p + 30), clen = u16(bytes, p + 32), lho = u32(bytes, p + 42);
      var name = utf8(bytes.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (/\/$/.test(name)) continue;
      if (flags & 1) { skipped.push({ name: name, reason: 'zip-encrypted' }); continue; }
      if (csize === 0xffffffff || usize === 0xffffffff || lho === 0xffffffff) { skipped.push({ name: name, reason: 'zip64' }); continue; }
      if (lho + 30 > bytes.length || u32(bytes, lho) !== 0x04034b50) { skipped.push({ name: name, reason: 'zip-bad-entry' }); continue; }
      var dp = lho + 30 + u16(bytes, lho + 26) + u16(bytes, lho + 28);
      if (method === 0) {
        if (dp + csize > bytes.length) { skipped.push({ name: name, reason: 'zip-bad-entry' }); continue; }
        if (csize > budget) throw fail('too-big');
        entries.push({ name: name, data: bytes.subarray(dp, dp + csize) }); budget -= csize;
      } else if (method === 8) {
        var r = inflateRaw(bytes, dp, budget);
        entries.push({ name: name, data: r.out }); budget -= r.out.length;
      } else skipped.push({ name: name, reason: 'zip-method' });
    }
    return { entries: entries, skipped: skipped };
  }

  // ---------------------------------------------------------------------------
  // Bytes and text
  // ---------------------------------------------------------------------------
  function concat(parts, total) {
    if (parts.length === 1) return parts[0];
    var out = new Uint8Array(total), o = 0;
    for (var i = 0; i < parts.length; i++) { out.set(parts[i], o); o += parts[i].length; }
    return out;
  }
  function latin1(b, s, e) { var t = ''; for (var i = s; i < e; i++) t += String.fromCharCode(b[i]); return t; }
  function utf8(b) {
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
    return new TextDecoder('utf-8').decode(b).replace(/^﻿/, '');
  }
  function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof input === 'string') return new TextEncoder().encode(input);
    throw fail('bad-input');
  }
  function base64(text) {
    var clean = text.replace(/[^A-Za-z0-9+/]/g, '');
    var n = Math.floor(clean.length * 3 / 4), out = new Uint8Array(n), o = 0, acc = 0, nb = 0;
    for (var i = 0; i < clean.length; i++) {
      var c = clean.charCodeAt(i);
      var v = c >= 65 && c <= 90 ? c - 65 : c >= 97 && c <= 122 ? c - 71 : c >= 48 && c <= 57 ? c + 4 : c === 43 ? 62 : 63;
      acc = (acc << 6) | v; nb += 6;
      if (nb >= 8) { nb -= 8; out[o++] = (acc >> nb) & 0xff; }
    }
    return out.subarray(0, o);
  }
  function quotedPrintable(text) {
    var t = text.replace(/=\r?\n/g, ''), out = [];
    for (var i = 0; i < t.length; i++) {
      if (t[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(t.substr(i + 1, 2))) { out.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; }
      else out.push(t.charCodeAt(i) & 0xff);
    }
    return new Uint8Array(out);
  }

  // ---------------------------------------------------------------------------
  // Email (.eml) — only what is needed to pull the attachment out.
  // ---------------------------------------------------------------------------
  function looksLikeEmail(text) {
    var head = text.slice(0, 4000);
    if (/^\s*</.test(head)) return false;
    var hits = (head.match(/^(Received|Return-Path|Delivered-To|From|To|Subject|Date|Message-ID|MIME-Version|Content-Type|X-[\w-]+):/gim) || []).length;
    return hits >= 3;
  }
  function splitHeaders(text) {
    var m = /\r?\n\r?\n/.exec(text);
    var head = m ? text.slice(0, m.index) : text, body = m ? text.slice(m.index + m[0].length) : '';
    var h = {}, lines = head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var c = lines[i].indexOf(':');
      if (c > 0) { var k = lines[i].slice(0, c).trim().toLowerCase(); if (!(k in h)) h[k] = lines[i].slice(c + 1).trim(); }
    }
    return { headers: h, body: body };
  }
  function param(value, name) {
    var m = new RegExp('(?:^|[;\\s])' + name + '\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))', 'i').exec(value || '');
    return m ? (m[1] != null ? m[1] : m[2]) : null;
  }
  function emailParts(text, depth, out) {
    if (depth > 6) return;
    var part = splitHeaders(text), ct = part.headers['content-type'] || '', boundary = param(ct, 'boundary');
    if (/^multipart\//i.test(ct) && boundary) {
      var pieces = part.body.split('--' + boundary);
      for (var i = 1; i < pieces.length; i++) {
        if (/^--/.test(pieces[i])) break;
        emailParts(pieces[i].replace(/^\r?\n/, ''), depth + 1, out);
      }
      return;
    }
    var name = param(part.headers['content-disposition'], 'filename') || param(ct, 'name');
    var enc = (part.headers['content-transfer-encoding'] || '').toLowerCase();
    var isAttachment = !!name || /application\/|text\/xml/i.test(ct);
    if (!isAttachment) return;
    var bytes = enc === 'base64' ? base64(part.body) : enc === 'quoted-printable' ? quotedPrintable(part.body) : new TextEncoder().encode(part.body);
    out.push({ name: name || 'attachment', data: bytes, subject: null });
  }

  // ---------------------------------------------------------------------------
  // Unpack: whatever the user has (xml, .gz, .zip, .eml, gzip twice, zip named
  // .gz) becomes a list of XML texts. The format is decided by the first bytes,
  // never by the extension or the declared media type.
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Unpack: whatever the user has (.json, .json.gz, .zip, the saved .eml, gzip
  // twice) becomes a list of JSON texts. The format is decided by the first
  // bytes, never by the extension.
  // ---------------------------------------------------------------------------
  function newContext() { return { docs: [], skipped: [], notes: [], total: 0 }; }
  function unpack(input, name, ctx, depth) {
    ctx = ctx || newContext(); depth = depth || 0; name = name || 'input';
    var bytes;
    try { bytes = toBytes(input); } catch (e) { ctx.skipped.push({ name: name, reason: 'bad-input' }); return ctx; }
    if (depth > LIMITS.depth) { ctx.skipped.push({ name: name, reason: 'nested-too-deep' }); return ctx; }
    if (ctx.docs.length >= LIMITS.docs) { ctx.skipped.push({ name: name, reason: 'too-many' }); return ctx; }
    try {
      if (isGzip(bytes)) {
        var g = gunzip(bytes, Math.min(LIMITS.fileOut, LIMITS.totalOut - ctx.total));
        if (g.trailing) ctx.notes.push({ name: name, note: 'gzip-trailing', n: g.trailing });
        return unpack(g.out, g.name || name.replace(/\.(gz|gzip)$/i, ''), ctx, depth + 1);
      }
      if (isZip(bytes)) {
        var z = unzip(bytes, Math.min(LIMITS.fileOut, LIMITS.totalOut - ctx.total));
        z.skipped.forEach(function (s) { ctx.skipped.push({ name: name + ' › ' + s.name, reason: s.reason }); });
        if (!z.entries.length && !z.skipped.length) ctx.skipped.push({ name: name, reason: 'empty' });
        z.entries.forEach(function (en) { unpack(en.data, en.name, ctx, depth + 1); });
        return ctx;
      }
    } catch (e) {
      ctx.skipped.push({ name: name, reason: e.code || 'unreadable' });
      return ctx;
    }
    ctx.total += bytes.length;
    if (ctx.total > LIMITS.totalOut) { ctx.skipped.push({ name: name, reason: 'too-big' }); return ctx; }
    var text = utf8(bytes), trimmed = text.replace(/^\s+/, '');
    if (!trimmed) { ctx.skipped.push({ name: name, reason: 'empty' }); return ctx; }
    if (trimmed[0] === '{') { ctx.docs.push({ name: name, text: text }); return ctx; }
    if (trimmed[0] === '<') {
      ctx.skipped.push({ name: name, reason: /<feedback[\s>]/i.test(trimmed.slice(0, 4000)) ? 'dmarc-report' : 'not-json' });
      return ctx;
    }
    if (looksLikeEmail(text)) {
      var parts = [];
      emailParts(text, 0, parts);
      if (!parts.length) { ctx.skipped.push({ name: name, reason: 'email-no-attachment' }); return ctx; }
      parts.forEach(function (p) { unpack(p.data, p.name, ctx, depth + 1); });
      return ctx;
    }
    ctx.skipped.push({ name: name, reason: 'not-json' });
    return ctx;
  }

  // ---------------------------------------------------------------------------
  // One report (RFC 8460 section 4.4). Real reports differ from the RFC: Google
  // leaves "sending-mta-ip" empty, some send "mx-host" as a list, numbers come
  // as strings. Read what is there; never crash on a missing field.
  // ---------------------------------------------------------------------------
  function str(v) { return typeof v === 'string' ? v.trim() : typeof v === 'number' && isFinite(v) ? String(v) : ''; }
  function int(v) {
    var n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? parseInt(v, 10) : NaN;
    return isFinite(n) && n >= 0 ? Math.floor(n) : null;
  }
  function host(v) { return str(v).toLowerCase().replace(/\.$/, ''); }
  function modeOf(lines) {
    for (var i = 0; i < lines.length; i++) { var m = /^\s*mode\s*:\s*([A-Za-z]+)/i.exec(lines[i]); if (m) return m[1].toLowerCase(); }
    return null;
  }
  function parseReport(text, name) {
    var j;
    try { j = JSON.parse(text); } catch (e) { return { error: 'bad-json', name: name }; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { error: 'not-report', name: name };
    if (!Array.isArray(j.policies)) return { error: /"feedback"|"record"/.test(text.slice(0, 2000)) ? 'not-report' : 'no-policies', name: name };
    var dr = j['date-range'] && typeof j['date-range'] === 'object' ? j['date-range'] : {};
    var start = Date.parse(str(dr['start-datetime'])), end = Date.parse(str(dr['end-datetime']));
    var rep = {
      name: name, org: str(j['organization-name']), contact: str(j['contact-info']), id: str(j['report-id']),
      start: isNaN(start) ? null : start, end: isNaN(end) ? null : end, policies: [], quirks: []
    };
    function quirk(q) { if (rep.quirks.indexOf(q) === -1) rep.quirks.push(q); }
    if (!rep.org) quirk('no-org');
    if (rep.start === null || rep.end === null) quirk('no-dates');
    j.policies.forEach(function (p) {
      if (!p || typeof p !== 'object') { quirk('bad-policy'); return; }
      var pol = p.policy && typeof p.policy === 'object' ? p.policy : {}, sum = p.summary && typeof p.summary === 'object' ? p.summary : {};
      var ps = pol['policy-string'];
      ps = Array.isArray(ps) ? ps.map(str).filter(Boolean) : typeof ps === 'string' ? ps.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
      var mx = pol['mx-host'];
      if (Array.isArray(mx)) { quirk('mx-host-list'); mx = mx.map(host).filter(Boolean); }
      else mx = str(mx) ? str(mx).toLowerCase().split(/[\s,]+/).map(function (h) { return h.replace(/\.$/, ''); }).filter(Boolean) : [];
      var ok = int(sum['total-successful-session-count']), bad = int(sum['total-failure-session-count']);
      if (ok === null || bad === null) quirk('no-summary');
      var failures = [];
      (Array.isArray(p['failure-details']) ? p['failure-details'] : []).slice(0, LIMITS.failureRows).forEach(function (f) {
        if (!f || typeof f !== 'object') return;
        var ip = str(f['sending-mta-ip']);
        if (!ip) quirk('blank-sending-ip');
        var n = int(f['failed-session-count']);
        if (n === null) { quirk('no-failure-count'); n = 0; }
        failures.push({
          type: str(f['result-type']).toLowerCase() || 'unknown', sendingIp: ip, mx: host(f['receiving-mx-hostname']),
          helo: str(f['receiving-mx-helo']), receivingIp: str(f['receiving-ip']), count: n,
          reason: str(f['failure-reason-code']), info: str(f['additional-information'])
        });
      });
      var listed = failures.reduce(function (a, f) { return a + f.count; }, 0);
      if (bad === null) bad = listed;
      rep.policies.push({
        type: str(pol['policy-type']).toLowerCase() || 'unknown', domain: host(pol['policy-domain']),
        strings: ps, mode: modeOf(ps), mx: mx, ok: ok || 0, bad: bad, failures: failures, unlisted: Math.max(0, bad - listed)
      });
    });
    if (!rep.policies.length) quirk('empty-policies');
    return rep;
  }

  // ---------------------------------------------------------------------------
  // The policy file (mta-sts.txt, RFC 8461 section 3.2) and the MX list.
  // ---------------------------------------------------------------------------
  function parsePolicy(text) {
    var p = { version: null, mode: null, max_age: null, mx: [], unknown: [], dup: [], bad: [], html: false, empty: false };
    text = String(text || '').replace(/^\uFEFF/, '');
    if (!text.trim()) { p.empty = true; return p; }
    if (/^\s*<(!doctype|html|head|body|\?xml)/i.test(text) || /<\/(html|body|script)>/i.test(text)) { p.html = true; return p; }
    var seen = {};
    text.split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim();
      if (!t) return;
      var m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(t);
      if (!m) { p.bad.push({ line: i + 1, text: t.slice(0, 80) }); return; }
      var k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'mx') { p.mx.push(v.toLowerCase().replace(/\.$/, '')); return; }
      if (k === 'version' || k === 'mode' || k === 'max_age') {
        if (seen[k]) { p.dup.push(k); return; }
        seen[k] = true;
        p[k] = k === 'max_age' ? (/^\d{1,10}$/.test(v) ? parseInt(v, 10) : NaN) : k === 'mode' ? v.toLowerCase() : v;
        return;
      }
      p.unknown.push(k);
    });
    return p;
  }
  var HOST_RE = /^(\*\.)?([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z][a-z0-9-]{0,62}$/i;
  function parseMx(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var t = line.replace(/[;#].*$/, '').trim();
      if (!t) return;
      var toks = t.split(/[\s,=]+/).map(function (x) { return x.replace(/\.$/, '').toLowerCase(); }).filter(function (x) { return HOST_RE.test(x) && x.indexOf('*') === -1; });
      if (toks.length) { var h = toks[toks.length - 1]; if (out.indexOf(h) === -1) out.push(h); }
    });
    return out;
  }
  // RFC 8461 section 4.1: "*" matches only the whole left-most label.
  function mxMatches(pattern, h) {
    pattern = String(pattern).toLowerCase().replace(/\.$/, ''); h = String(h).toLowerCase().replace(/\.$/, '');
    if (pattern.indexOf('*.') === 0) { var i = h.indexOf('.'); return i > 0 && h.slice(i + 1) === pattern.slice(2); }
    return pattern === h;
  }
  function covered(patterns, h) { return patterns.some(function (p) { return mxMatches(p, h); }); }

  // ---------------------------------------------------------------------------
  // What each failure type means (RFC 8460 section 4.3) and what to do.
  // ---------------------------------------------------------------------------
  var KINDS = {
    'sts-policy-fetch-error': { level: 'fix', group: 'policy',
      en: ['The sender could not download your MTA-STS policy file', 'A sender looked up https://mta-sts.{d}/.well-known/mta-sts.txt and did not get a valid answer. While you are in testing mode the mail still arrives; with enforce, a sender that never got the policy cannot protect you, and one that has an old copy keeps using it.', 'Open https://mta-sts.{d}/.well-known/mta-sts.txt in a private window: it must answer 200 directly (senders do not follow redirects), with a certificate valid for mta-sts.{d} and as text/plain. Turn off bot protection or "under attack" challenges for that subdomain: a sender is not a browser and cannot pass them. If only Microsoft reports this, users report that an MX pointing to a CNAME causes it: point the MX to a name with its own A/AAAA record.'],
      es: ['El remitente no pudo descargar tu archivo de política MTA-STS', 'Un remitente buscó https://mta-sts.{d}/.well-known/mta-sts.txt y no recibió una respuesta válida. En modo prueba el correo igual llega; con enforce, un remitente que nunca obtuvo la política no puede protegerte, y uno que tiene una copia vieja sigue usándola.', 'Abre https://mta-sts.{d}/.well-known/mta-sts.txt en una ventana privada: debe responder 200 directamente (los remitentes no siguen redirecciones), con un certificado válido para mta-sts.{d} y como text/plain. Quita la protección contra bots o los desafíos de «modo ataque» de ese subdominio: un remitente no es un navegador y no puede resolverlos. Si solo Microsoft informa esto, hay usuarios que cuentan que lo causa un MX que apunta a un CNAME: haz que el MX apunte a un nombre con su propio registro A/AAAA.'] },
    'sts-policy-invalid': { level: 'fix', group: 'policy',
      en: ['The sender downloaded your policy but it is not valid', 'The file was found but something in it is wrong: a missing version, a mode that does not exist, max_age out of range or no mx lines.', 'Paste the content of mta-sts.txt in the policy box: every line is checked. Then change the id in the _mta-sts.{d} TXT record so senders fetch it again.'],
      es: ['El remitente descargó tu política, pero no es válida', 'Encontró el archivo, pero algo en él está mal: falta la versión, el modo no existe, max_age está fuera de rango o no hay líneas mx.', 'Pega el contenido de mta-sts.txt en la caja de política: se revisa línea por línea. Después cambia el id del registro TXT _mta-sts.{d} para que los remitentes la vuelvan a descargar.'] },
    'sts-webpki-invalid': { level: 'fix', group: 'policy',
      en: ['The certificate of mta-sts.{d} was not accepted', 'The policy is served over HTTPS and the sender could not validate that certificate: expired, issued for another name, self-signed or with the chain incomplete.', 'Get a certificate that covers exactly mta-sts.{d} (a free one renews by itself) and serve the full chain. A certificate for {d} or www.{d} alone does not cover it.'],
      es: ['El certificado de mta-sts.{d} no fue aceptado', 'La política se entrega por HTTPS y el remitente no pudo validar ese certificado: vencido, emitido para otro nombre, autofirmado o con la cadena incompleta.', 'Usa un certificado que cubra exactamente mta-sts.{d} (uno gratuito se renueva solo) y entrega la cadena completa. Un certificado solo para {d} o www.{d} no lo cubre.'] },
    'starttls-not-supported': { level: 'fix', group: 'mx',
      en: ['Your mail server did not offer encryption', 'The server that receives your mail ({mx}) did not offer STARTTLS, so the message could only travel unencrypted. With enforce, senders will refuse to deliver to it.', 'Turn on TLS on {mx} (your mail provider or hosting panel). If the server does offer it, something in between (a firewall or antivirus that inspects mail) may be removing it: check from outside your network.'],
      es: ['Tu servidor de correo no ofreció cifrado', 'El servidor que recibe tu correo ({mx}) no ofreció STARTTLS, así que el mensaje solo podía viajar sin cifrar. Con enforce, los remitentes se negarán a entregarle correo.', 'Activa TLS en {mx} (en tu proveedor de correo o el panel del hosting). Si el servidor sí lo ofrece, algo en el medio (un firewall o antivirus que revisa el correo) puede estar quitándolo: compruébalo desde fuera de tu red.'] },
    'certificate-host-mismatch': { level: 'fix', group: 'mx',
      en: ['The mail server certificate is for another name', 'The certificate on {mx} does not list that name, or the name does not match your policy.', 'Install on {mx} a certificate that includes the name {mx}, and check that the mx: lines of your policy match the names your MX records really use.'],
      es: ['El certificado del servidor de correo es para otro nombre', 'El certificado de {mx} no incluye ese nombre, o el nombre no coincide con tu política.', 'Instala en {mx} un certificado que incluya el nombre {mx}, y revisa que las líneas mx: de tu política coincidan con los nombres que de verdad usan tus registros MX.'] },
    'certificate-expired': { level: 'fix', group: 'mx',
      en: ['The mail server certificate has expired', 'The certificate on {mx} is out of date. With enforce, senders stop delivering to it until it is renewed.', 'Renew the certificate of {mx} and set it to renew by itself. If your provider runs that server, ask them.'],
      es: ['El certificado del servidor de correo venció', 'El certificado de {mx} está vencido. Con enforce, los remitentes dejan de entregarle correo hasta que se renueve.', 'Renueva el certificado de {mx} y déjalo con renovación automática. Si ese servidor lo administra tu proveedor, pídeselo.'] },
    'certificate-not-trusted': { level: 'fix', group: 'mx',
      en: ['The mail server certificate is not trusted', 'The certificate on {mx} is self-signed, from an unknown authority, or the chain is incomplete.', 'Use a certificate from a public authority on {mx} and serve the intermediate certificates too.'],
      es: ['El certificado del servidor de correo no es de confianza', 'El certificado de {mx} es autofirmado, de una autoridad desconocida, o la cadena está incompleta.', 'Usa en {mx} un certificado de una autoridad pública y entrega también los certificados intermedios.'] },
    'validation-failure': { level: 'check', group: 'mx',
      en: ['A generic TLS failure', 'The sender reports a failure that fits no other type{reason}.', 'Look at the reason code if there is one. If the same failure repeats from several senders, it is on your side; a few sessions from one sender can be a problem on theirs.'],
      es: ['Un fallo de TLS genérico', 'El remitente informa un fallo que no encaja en otro tipo{reason}.', 'Mira el código de motivo si viene. Si el mismo fallo se repite en varios remitentes, está de tu lado; unas pocas sesiones de un solo remitente pueden ser un problema suyo.'] },
    'tlsa-invalid': { level: 'fix', group: 'dane',
      en: ['Your DANE (TLSA) records do not match the certificate', 'None of the TLSA records published for {mx} matched the certificate it presented. This usually happens after a certificate renewal with a new key.', 'Publish the TLSA record for the new certificate before switching it, keep the old one until the change is done.'],
      es: ['Tus registros DANE (TLSA) no coinciden con el certificado', 'Ninguno de los registros TLSA publicados para {mx} coincidió con el certificado que presentó. Suele pasar tras renovar el certificado con una clave nueva.', 'Publica el registro TLSA del certificado nuevo antes de cambiarlo, y deja el antiguo hasta terminar el cambio.'] },
    'dnssec-invalid': { level: 'fix', group: 'dane',
      en: ['DNSSEC validation of your records failed', 'The sender could not get validated DNS answers for {mx}.', 'Check the DNSSEC signatures and the DS record at your registrar; an expired signature or a stale DS breaks it.'],
      es: ['Falló la validación DNSSEC de tus registros', 'El remitente no pudo obtener respuestas DNS validadas para {mx}.', 'Revisa las firmas DNSSEC y el registro DS en tu registrador; una firma vencida o un DS antiguo lo rompen.'] },
    'dane-required': { level: 'check', group: 'dane',
      en: ['A sender requires DANE and you have none', 'This sender only delivers to servers with DNSSEC-validated TLSA records, and {mx} has none.', 'Nothing breaks for most senders. Publish DANE only if your DNS has DNSSEC and your provider supports it.'],
      es: ['Un remitente exige DANE y no lo tienes', 'Este remitente solo entrega a servidores con registros TLSA validados con DNSSEC, y {mx} no tiene.', 'Para la mayoría de los remitentes no se rompe nada. Publica DANE solo si tu DNS tiene DNSSEC y tu proveedor lo admite.'] }
  };
  function kindOf(type) {
    return KINDS[type] || { level: 'check', group: 'other',
      en: ['A failure type this tool does not know: ' + type, 'The sender used a result type outside RFC 8460.', 'Search the exact text "' + type + '" in the sender\'s documentation.'],
      es: ['Un tipo de fallo que esta herramienta no conoce: ' + type, 'El remitente usó un tipo de resultado fuera de la RFC 8460.', 'Busca el texto exacto «' + type + '» en la documentación del remitente.'] };
  }
  function fill(s, p) { return s.replace(/\{(\w+)\}/g, function (m, k) { return p[k] != null ? p[k] : m; }); }

  // ---------------------------------------------------------------------------
  // Analyze: one entry per policy domain.
  // ---------------------------------------------------------------------------
  function read(inputs, opts) {
    opts = opts || {};
    var ctx = newContext();
    (inputs || []).forEach(function (f) { unpack(f.data, f.name, ctx, 0); });
    var reports = [], seenIds = {}, dupes = 0;
    ctx.docs.forEach(function (d) {
      var r = parseReport(d.text, d.name);
      if (r.error) { ctx.skipped.push({ name: d.name, reason: r.error }); return; }
      var key = r.id ? r.org + '|' + r.id : null;
      if (key && seenIds[key]) { dupes++; return; }
      if (key) seenIds[key] = true;
      reports.push(r);
    });
    var res = analyze(reports, opts);
    res.skipped = ctx.skipped; res.notes = ctx.notes; res.duplicates = dupes; res.reportCount = reports.length;
    return res;
  }

  function analyze(reports, opts) {
    opts = opts || {};
    var minDays = opts.minDays != null ? opts.minDays : 14;
    var policy = opts.policy != null && String(opts.policy).trim() ? parsePolicy(opts.policy) : null;
    var mxList = opts.mx ? (Array.isArray(opts.mx) ? opts.mx.map(host) : parseMx(opts.mx)) : [];
    var map = {}, quirks = {};
    reports.forEach(function (r) {
      r.quirks.forEach(function (q) { (quirks[q] = quirks[q] || []).push(r.org || r.name); });
      r.policies.forEach(function (p) {
        var name = p.domain || (opts.domain ? host(opts.domain) : '(unknown domain)');
        var d = map[name] || (map[name] = { domain: name, reporters: {}, ok: 0, bad: 0, byType: {}, modes: {}, latest: null, mxPatterns: [], failures: {}, start: null, end: null, days: {}, unlisted: 0 });
        var org = r.org || '(unnamed reporter)';
        var rr = d.reporters[org] || (d.reporters[org] = { ok: 0, bad: 0, reports: 0 });
        rr.ok += p.ok; rr.bad += p.bad; rr.reports++;
        d.ok += p.ok; d.bad += p.bad; d.unlisted += p.unlisted;
        var bt = d.byType[p.type] || (d.byType[p.type] = { ok: 0, bad: 0 });
        bt.ok += p.ok; bt.bad += p.bad;
        if (p.type === 'sts' && p.mode) {
          d.modes[p.mode] = (d.modes[p.mode] || 0) + 1;
          if (r.end !== null && (!d.latest || r.end >= d.latest.end)) d.latest = { end: r.end, mode: p.mode, org: org };
        }
        p.mx.forEach(function (m) { if (d.mxPatterns.indexOf(m) === -1) d.mxPatterns.push(m); });
        if (r.start !== null) { d.start = d.start === null ? r.start : Math.min(d.start, r.start); d.days[new Date(r.start).toISOString().slice(0, 10)] = true; }
        if (r.end !== null) d.end = d.end === null ? r.end : Math.max(d.end, r.end);
        p.failures.forEach(function (f) {
          var k = f.type + '|' + f.mx;
          var g = d.failures[k] || (d.failures[k] = { type: f.type, mx: f.mx, count: 0, reporters: {}, ips: {}, reasons: {}, policyType: p.type });
          g.count += f.count; g.reporters[org] = (g.reporters[org] || 0) + f.count;
          if (f.sendingIp) g.ips[f.sendingIp] = true;
          if (f.reason) g.reasons[f.reason] = true;
        });
      });
    });
    var domains = Object.keys(map).sort().map(function (k) { return judge(map[k], policy, mxList, minDays); });
    if (!domains.length && (policy || mxList.length)) domains.push(judge({ domain: opts.domain ? host(opts.domain) : '(no reports)', reporters: {}, ok: 0, bad: 0, byType: {}, modes: {}, latest: null, mxPatterns: [], failures: {}, start: null, end: null, days: {}, unlisted: 0 }, policy, mxList, minDays));
    return { version: VERSION, minDays: minDays, domains: domains, quirks: quirks, policyGiven: !!policy, mxGiven: mxList.length };
  }

  function keys(o) { return Object.keys(o); }
  function patternsFor(policy, d) { return policy && !policy.html && policy.mx.length ? policy.mx : d.mxPatterns; }

  function judge(d, policy, mxList, minDays) {
    var F = [], total = d.ok + d.bad, sts = d.byType.sts || { ok: 0, bad: 0 }, tlsa = d.byType.tlsa || { ok: 0, bad: 0 }, none = d.byType['no-policy-found'] || { ok: 0, bad: 0 };
    var reporters = keys(d.reporters), dayCount = keys(d.days).length;
    var span = d.start !== null && d.end !== null ? Math.max(1, Math.round((d.end - d.start) / DAY)) : 0;
    function add(level, key, p) { F.push({ level: level, key: key, p: p || {} }); }

    // Failures from the reports, worst first.
    var groups = keys(d.failures).map(function (k) { return d.failures[k]; }).sort(function (a, b) { return b.count - a.count; });
    groups.forEach(function (g) {
      var kind = kindOf(g.type), level = kind.level;
      var oneSender = keys(g.reporters).length === 1 && reporters.length > 1;
      var share = total ? g.count / total : 0;
      if (level === 'fix' && kind.group === 'mx' && oneSender && share < 0.01) level = 'check';
      var notInPolicy = !!(g.mx && patternsFor(policy, d).length && !covered(patternsFor(policy, d), g.mx));
      if (notInPolicy) level = 'fix';
      F.push({ level: level, key: 'failure', p: { notInPolicy: notInPolicy, type: g.type, mx: g.mx || '?', count: g.count, share: share, reporters: g.reporters, ips: keys(g.ips).slice(0, 5), ipCount: keys(g.ips).length, reasons: keys(g.reasons), oneSender: oneSender, demoted: level === 'check' && kind.level === 'fix', group: kind.group } });
    });
    if (d.unlisted > 0) add('info', 'unlisted', { n: d.unlisted });

    // The policy file pasted by the user.
    var policyMx = [];
    if (policy) {
      if (policy.html) add('fix', 'policy-html');
      else {
        if (policy.version !== 'STSv1') add('fix', 'policy-version', { v: policy.version });
        if (policy.mode === null) add('fix', 'policy-no-mode');
        else if (['enforce', 'testing', 'none'].indexOf(policy.mode) === -1) add('fix', 'policy-bad-mode', { v: policy.mode });
        if (policy.max_age === null || isNaN(policy.max_age) || policy.max_age > MTA_STS_MAX_AGE) add('fix', 'policy-max-age', { v: policy.max_age });
        else if (policy.max_age < 86400) add('check', 'policy-short-age', { v: policy.max_age });
        if (!policy.mx.length && policy.mode !== 'none') add('fix', 'policy-no-mx');
        policy.mx.forEach(function (m) { if (!HOST_RE.test(m)) add('fix', 'policy-bad-mx', { v: m }); else if (/\*/.test(m.slice(1))) add('fix', 'policy-bad-mx', { v: m }); });
        policy.dup.forEach(function (k) { add('fix', 'policy-dup', { v: k }); });
        policy.bad.forEach(function (b) { add('fix', 'policy-bad-line', { line: b.line, v: b.text }); });
        policy.unknown.forEach(function (k) { add('info', 'policy-unknown', { v: k }); });
        policyMx = policy.mx;
      }
    }
    var patterns = policyMx.length ? policyMx : d.mxPatterns;

    // MX names: the pasted list, and the servers the reports name.
    var reportedMx = [];
    groups.forEach(function (g) { if (g.mx && reportedMx.indexOf(g.mx) === -1) reportedMx.push(g.mx); });
    if (patterns.length) {
      var uncoveredMx = mxList.filter(function (m) { return !covered(patterns, m); });
      if (uncoveredMx.length) add('fix', 'mx-uncovered', { list: uncoveredMx.join(', '), from: policyMx.length ? 'pasted' : 'reports' });
      var uncoveredRep = reportedMx.filter(function (m) { return !covered(patterns, m) && mxList.indexOf(m) === -1; });
      if (uncoveredRep.length) add('fix', 'mx-uncovered-reported', { list: uncoveredRep.join(', ') });
      if (mxList.length) {
        var unused = patterns.filter(function (p) { return !mxList.some(function (m) { return mxMatches(p, m); }); });
        if (unused.length) add('info', 'mx-unused', { list: unused.join(', ') });
      }
    }

    // Mode: what senders saw, and what the file says now.
    var seenModes = keys(d.modes), current = policy && !policy.html && policy.mode ? policy.mode : d.latest ? d.latest.mode : null;
    if (policy && policy.mode && d.latest && d.latest.mode && policy.mode !== d.latest.mode) add('check', 'mode-stale', { file: policy.mode, seen: d.latest.mode, by: d.latest.org });
    if (seenModes.length > 1) add('info', 'mode-mixed', { modes: seenModes.join(', ') });
    if (policy && d.mxPatterns.length && policyMx.length) {
      var diff = policyMx.filter(function (m) { return d.mxPatterns.indexOf(m) === -1; }).concat(d.mxPatterns.filter(function (m) { return policyMx.indexOf(m) === -1; }));
      if (diff.length) add('check', 'mx-stale', { list: diff.join(', ') });
    }
    if (none.ok + none.bad > 0) add(sts.ok + sts.bad > 0 ? 'check' : 'info', 'no-policy-found', { n: none.ok + none.bad, any: sts.ok + sts.bad > 0 });
    if (reporters.length === 1) add('info', 'one-reporter', { org: reporters[0] });

    // Verdict.
    var fixes = F.filter(function (f) { return f.level === 'fix'; }).length;
    var stsFailures = groups.filter(function (g) { return g.policyType === 'sts' || kindOf(g.type).group === 'policy'; }).reduce(function (a, g) { return a + g.count; }, 0);
    var verdict;
    if (!total && !reporters.length) verdict = fixes ? 'fix-first' : 'no-reports';
    else if (sts.ok + sts.bad === 0 && tlsa.ok + tlsa.bad === 0) verdict = 'not-seen';
    else if (current === 'enforce') verdict = stsFailures > 0 ? 'refusing' : fixes ? 'fix-first' : 'enforced';
    else if (current === 'none') verdict = 'off';
    else if (sts.ok + sts.bad === 0 && tlsa.ok + tlsa.bad > 0) verdict = fixes ? 'fix-first' : 'dane-only';
    else if (fixes) verdict = 'fix-first';
    else if (F.some(function (f) { return f.level === 'check'; })) verdict = 'check-first';
    else if (dayCount < minDays || reporters.length < 2) verdict = 'wait';
    else verdict = 'ready';

    var rank = { fix: 0, check: 1, info: 2, ok: 3 };
    F.sort(function (a, b) { return rank[a.level] - rank[b.level]; });
    return {
      domain: d.domain, verdict: verdict, mode: current, reporters: d.reporters, ok: d.ok, bad: d.bad, total: total,
      byType: d.byType, start: d.start, end: d.end, days: dayCount, span: span, minDays: minDays, mxPatterns: d.mxPatterns,
      findings: F, policyMx: policyMx, mxList: mxList
    };
  }

  // ---------------------------------------------------------------------------
  // Words.
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      verdict: {
        'ready': ['Ready for enforce', 'Every sender that reports reached your mail servers encrypted and validated during the whole period. Change mode: testing to mode: enforce in mta-sts.txt, then change the id in the _mta-sts TXT record (file first, record second).'],
        'wait': ['Clean so far — keep watching', 'No failures yet, but there are only {days} day(s) of reports from {n} sender(s). This tool waits for {min} days and at least two senders before saying "ready" (a choice of this tool; no standard fixes a number).'],
        'check-first': ['Almost: look at this first', 'Nothing clearly broken, but the items marked CHECK below could turn into undelivered mail with mode: enforce. Look at them before switching.'],
        'fix-first': ['Fix first, then switch', 'With mode: enforce, the failures below would become mail that is not delivered. Fix them and wait for clean reports.'],
        'refusing': ['Mail is being refused now', 'Your policy is in enforce and senders report failures: they refused to hand those messages to the failing server. They reached you only if another of your MX worked; otherwise they are waiting in the sender\'s queue or bounced. Fix the first item now, or go back to mode: testing (and change the id) while you fix it.'],
        'enforced': ['Enforced and clean', 'Your policy is in enforce and no sender reports failures. Nothing to do; keep reading the reports for surprises after certificate or provider changes.'],
        'not-seen': ['Senders do not see an MTA-STS policy', 'Every report says no-policy-found: the reports work (TLS-RPT is set up) but senders found no MTA-STS policy for this domain. If you published one, check the _mta-sts TXT record and the policy file.'],
        'off': ['MTA-STS is switched off (mode: none)', 'Senders forget the policy. Use mode: testing to collect reports, then enforce.'],
        'dane-only': ['DANE only', 'Reports cover DANE (TLSA), not MTA-STS. The verdict about enforce does not apply.'],
        'no-reports': ['No reports read', 'Drop the .json or .json.gz files (or the emails they came in).']
      },
      level: { fix: 'FIX', check: 'CHECK', info: 'INFO', ok: 'OK' },
      head: 'Precinto {v} · TLS reports (RFC 8460)', domain: 'Domain', period: 'Period', days: 'day(s) with reports', sessions: 'Connections', okw: 'encrypted and valid', badw: 'failed',
      mode: 'Mode senders see', reporters: 'Senders that report', what: 'What we found', fix: 'Fix', why: 'Why', nothing: 'Nothing to fix in these reports.', skipped: 'Skipped files',
      dup: '{n} duplicate report(s) ignored (same sender and report-id).', quirkHead: 'Quirks in the reports (handled)',
      quirk: { 'blank-sending-ip': 'sending-mta-ip left empty', 'mx-host-list': 'mx-host sent as a list, not a string', 'no-org': 'no organization-name', 'no-dates': 'missing date-range', 'no-summary': 'missing summary counts', 'no-failure-count': 'failure without failed-session-count', 'bad-policy': 'malformed policy entry', 'empty-policies': 'empty policies list' },
      skip: { 'dmarc-report': 'this is a DMARC aggregate report (XML), not a TLS report: read it with Recuento (experiment 107)', 'not-json': 'not a TLS report', 'bad-json': 'broken JSON', 'not-report': 'JSON, but not a TLS report', 'no-policies': 'JSON without a "policies" list', 'email-no-attachment': 'email without an attached report', 'empty': 'empty file', 'too-big': 'too big', 'too-many': 'too many files', 'zip-encrypted': 'zip with password', 'zip64': 'zip64 not supported', 'nested-too-deep': 'nested too deep', 'bad-input': 'unreadable input' },
      by: 'reported by', from: 'from', ips: 'sending IPs', more: 'more', reasonCode: ' (reason code: {r})', notInPolicy: 'Most likely cause: {mx} is not listed in the mx: lines of your policy, so senders that apply MTA-STS cannot accept it.', demoted: 'Only one sender sees it and it is under 1% of connections: it may be on their side.',
      f: {
        'unlisted': ['{n} failed connection(s) without details', 'The summary counts failures that the failure-details list does not describe.', 'Nothing to do; other days usually show the detail.'],
        'policy-html': ['Your "policy file" is a web page', 'What you pasted is HTML. That is what a sender gets when the address shows a home page, an error page or a bot check instead of the file.', 'Serve a plain text file at /.well-known/mta-sts.txt on mta-sts.{d}, answered with 200 and text/plain, with no redirect and no bot challenge.'],
        'policy-version': ['Policy file: "version: STSv1" missing or wrong', 'Found: {v}. RFC 8461 requires exactly version: STSv1.', 'Make the first line version: STSv1'],
        'policy-no-mode': ['Policy file: no mode line', 'Without mode the policy is invalid.', 'Add mode: testing (or enforce when the reports are clean).'],
        'policy-bad-mode': ['Policy file: mode "{v}" does not exist', 'Only enforce, testing and none are valid.', 'Use mode: testing or mode: enforce.'],
        'policy-max-age': ['Policy file: max_age missing or out of range', 'Found: {v}. It must be a number of seconds between 0 and 31557600 (one year).', 'Use max_age: 604800 (a week) while testing, and longer (for example 1209600) once enforced.'],
        'policy-short-age': ['Policy file: max_age is only {v} seconds', 'Senders forget the policy in less than a day, so an attacker who blocks the policy download gets a chance every day.', 'Raise it to at least 604800 (one week) once it works.'],
        'policy-no-mx': ['Policy file: no mx lines', 'Every mail server must be listed with mx:.', 'Add one mx: line per MX host (a wildcard like *.example.net covers one label).'],
        'policy-bad-mx': ['Policy file: "{v}" is not a valid mx pattern', 'An mx line holds a host name, or *. followed by a host name.', 'Write it like mx: mail.example.net or mx: *.example.net'],
        'policy-dup': ['Policy file: "{v}" appears more than once', 'Senders may read either value.', 'Keep one {v} line.'],
        'policy-bad-line': ['Policy file: line {line} is not "key: value"', '"{v}"', 'Remove it or write it as key: value.'],
        'policy-unknown': ['Policy file: unknown key "{v}"', 'Senders ignore it.', 'Check it is not a typo of version, mode, mx or max_age.'],
        'mx-uncovered': ['MX not covered by the policy: {list}', 'Your MX list names servers that no mx: line of the policy matches. With enforce, senders refuse to deliver to them. Typical after moving to a new mail provider.', 'Add an mx: line for each of them (and remove the old provider), then change the id in the _mta-sts TXT record.'],
        'mx-uncovered-reported': ['Senders tried servers your policy does not list: {list}', 'The reports name mail servers that no mx: line matches. With enforce, that mail would not be delivered.', 'If these are your servers, add them as mx: lines. If not, check your MX records: they may point to an old provider.'],
        'mx-unused': ['Policy lines that match none of your MX: {list}', 'Leftovers from an old provider, usually. They do no harm but can allow a server you no longer use.', 'Remove them on the next policy change.'],
        'mode-stale': ['Senders still apply mode "{seen}", your file says "{file}"', 'Seen in the latest report from {by}. Senders keep the policy cached for max_age seconds, and only fetch it again when the id in the _mta-sts TXT record changes.', 'Change the id in the TXT record (for example to today\'s date plus a number). Update the file first, the record second (RFC 8461 section 8.1).'],
        'mode-mixed': ['Different senders apply different modes ({modes})', 'Normal for a while after a change: each sender refreshes on its own schedule.', 'Nothing to do if the latest reports agree with your file.'],
        'mx-stale': ['The mx lines senders see differ from your file: {list}', 'Senders still use an older copy of the policy.', 'Change the id in the _mta-sts TXT record so they fetch the new one.'],
        'no-policy-found': ['{n} connection(s) where the sender found no MTA-STS policy', 'Senders that look up MTA-STS for each message, or that have never seen the policy, report this.', 'Nothing to fix if other senders see your policy; if none does, check the _mta-sts TXT record.'],
        'one-reporter': ['Only one sender reports ({org})', 'One sender\'s view is not the whole picture: other providers may fail where this one succeeds.', 'Wait for reports from at least one more provider before switching to enforce.']
      }
    },
    es: {
      verdict: {
        'ready': ['Listo para enforce', 'Todos los remitentes que informan llegaron a tus servidores de correo con cifrado válido durante todo el período. Cambia mode: testing por mode: enforce en mta-sts.txt y después cambia el id del registro TXT _mta-sts (primero el archivo, después el registro).'],
        'wait': ['Limpio por ahora: sigue mirando', 'Aún no hay fallos, pero solo hay {days} día(s) de informes de {n} remitente(s). Esta herramienta espera {min} días y al menos dos remitentes antes de decir «listo» (una decisión de esta herramienta; ninguna norma fija un número).'],
        'check-first': ['Casi: revisa esto primero', 'No hay nada claramente roto, pero los puntos marcados REVISAR podrían convertirse en correo no entregado con mode: enforce. Revísalos antes de cambiar.'],
        'fix-first': ['Corrige primero y después cambia', 'Con mode: enforce, los fallos de abajo se convertirían en correo que no se entrega. Corrígelos y espera informes limpios.'],
        'refusing': ['Se está rechazando correo ahora', 'Tu política está en enforce y los remitentes informan fallos: se negaron a entregar esos mensajes al servidor que falla. Te llegaron solo si otro de tus MX funcionó; si no, están en espera en la cola del remitente o rebotaron. Corrige el primer punto ya, o vuelve a mode: testing (y cambia el id) mientras lo arreglas.'],
        'enforced': ['En enforce y limpio', 'Tu política está en enforce y ningún remitente informa fallos. No hay nada que hacer; sigue leyendo los informes por si algo cambia tras renovar certificados o cambiar de proveedor.'],
        'not-seen': ['Los remitentes no ven una política MTA-STS', 'Todos los informes dicen no-policy-found: los informes funcionan (TLS-RPT está configurado), pero los remitentes no encontraron política MTA-STS para este dominio. Si publicaste una, revisa el registro TXT _mta-sts y el archivo de política.'],
        'off': ['MTA-STS está apagado (mode: none)', 'Los remitentes olvidan la política. Usa mode: testing para reunir informes y después enforce.'],
        'dane-only': ['Solo DANE', 'Los informes cubren DANE (TLSA), no MTA-STS. El veredicto sobre enforce no aplica.'],
        'no-reports': ['No se leyó ningún informe', 'Arrastra los archivos .json o .json.gz (o los correos en que llegaron).']
      },
      level: { fix: 'CORREGIR', check: 'REVISAR', info: 'INFO', ok: 'OK' },
      head: 'Precinto {v} · Informes TLS (RFC 8460)', domain: 'Dominio', period: 'Período', days: 'día(s) con informes', sessions: 'Conexiones', okw: 'cifradas y válidas', badw: 'fallidas',
      mode: 'Modo que ven los remitentes', reporters: 'Remitentes que informan', what: 'Lo que encontramos', fix: 'Arreglo', why: 'Por qué', nothing: 'Nada que corregir en estos informes.', skipped: 'Archivos omitidos',
      dup: '{n} informe(s) duplicado(s) ignorado(s) (mismo remitente y report-id).', quirkHead: 'Rarezas de los informes (ya resueltas)',
      quirk: { 'blank-sending-ip': 'sending-mta-ip vacío', 'mx-host-list': 'mx-host enviado como lista y no como texto', 'no-org': 'sin organization-name', 'no-dates': 'falta date-range', 'no-summary': 'faltan los totales del resumen', 'no-failure-count': 'fallo sin failed-session-count', 'bad-policy': 'entrada de política mal formada', 'empty-policies': 'lista de políticas vacía' },
      skip: { 'dmarc-report': 'es un informe agregado de DMARC (XML), no un informe TLS: léelo con Recuento (experimento 107)', 'not-json': 'no es un informe TLS', 'bad-json': 'JSON roto', 'not-report': 'JSON, pero no es un informe TLS', 'no-policies': 'JSON sin lista "policies"', 'email-no-attachment': 'correo sin informe adjunto', 'empty': 'archivo vacío', 'too-big': 'demasiado grande', 'too-many': 'demasiados archivos', 'zip-encrypted': 'zip con contraseña', 'zip64': 'zip64 no admitido', 'nested-too-deep': 'demasiados niveles anidados', 'bad-input': 'entrada ilegible' },
      by: 'informado por', from: 'desde', ips: 'IP de envío', more: 'más', reasonCode: ' (código de motivo: {r})', notInPolicy: 'Causa más probable: {mx} no figura en las líneas mx: de tu política, así que los remitentes que aplican MTA-STS no pueden aceptarlo.', demoted: 'Solo lo ve un remitente y es menos del 1 % de las conexiones: puede ser un problema suyo.',
      f: {
        'unlisted': ['{n} conexión(es) fallida(s) sin detalle', 'El resumen cuenta fallos que la lista failure-details no describe.', 'Nada que hacer; otros días suelen traer el detalle.'],
        'policy-html': ['Tu «archivo de política» es una página web', 'Lo que pegaste es HTML. Eso es lo que recibe un remitente cuando la dirección muestra una portada, una página de error o una comprobación antibots en vez del archivo.', 'Entrega un archivo de texto plano en /.well-known/mta-sts.txt de mta-sts.{d}, con respuesta 200 y text/plain, sin redirección y sin desafío antibots.'],
        'policy-version': ['Archivo de política: falta «version: STSv1» o está mal', 'Encontrado: {v}. La RFC 8461 exige exactamente version: STSv1.', 'Pon como primera línea version: STSv1'],
        'policy-no-mode': ['Archivo de política: no hay línea mode', 'Sin mode la política no es válida.', 'Agrega mode: testing (o enforce cuando los informes estén limpios).'],
        'policy-bad-mode': ['Archivo de política: el modo «{v}» no existe', 'Solo valen enforce, testing y none.', 'Usa mode: testing o mode: enforce.'],
        'policy-max-age': ['Archivo de política: max_age falta o está fuera de rango', 'Encontrado: {v}. Debe ser un número de segundos entre 0 y 31557600 (un año).', 'Usa max_age: 604800 (una semana) mientras pruebas y más (por ejemplo 1209600) cuando pases a enforce.'],
        'policy-short-age': ['Archivo de política: max_age es de solo {v} segundos', 'Los remitentes olvidan la política en menos de un día, así que un atacante que bloquee la descarga de la política tiene una oportunidad cada día.', 'Súbelo a 604800 (una semana) o más cuando funcione.'],
        'policy-no-mx': ['Archivo de política: no hay líneas mx', 'Cada servidor de correo tiene que figurar con mx:.', 'Agrega una línea mx: por cada MX (un comodín como *.example.net cubre un nivel).'],
        'policy-bad-mx': ['Archivo de política: «{v}» no es un patrón mx válido', 'Una línea mx lleva un nombre de servidor, o *. seguido de un nombre.', 'Escríbela como mx: mail.example.net o mx: *.example.net'],
        'policy-dup': ['Archivo de política: «{v}» aparece más de una vez', 'Los remitentes pueden leer cualquiera de los dos valores.', 'Deja una sola línea {v}.'],
        'policy-bad-line': ['Archivo de política: la línea {line} no es «clave: valor»', '«{v}»', 'Bórrala o escríbela como clave: valor.'],
        'policy-unknown': ['Archivo de política: clave desconocida «{v}»', 'Los remitentes la ignoran.', 'Revisa que no sea un error al escribir version, mode, mx o max_age.'],
        'mx-uncovered': ['MX no cubiertos por la política: {list}', 'Tu lista de MX nombra servidores que ninguna línea mx: de la política cubre. Con enforce, los remitentes se niegan a entregarles correo. Pasa mucho tras cambiar de proveedor de correo.', 'Agrega una línea mx: para cada uno (y quita el proveedor anterior); después cambia el id del registro TXT _mta-sts.'],
        'mx-uncovered-reported': ['Los remitentes probaron servidores que tu política no incluye: {list}', 'Los informes nombran servidores de correo que ninguna línea mx: cubre. Con enforce, ese correo no se entregaría.', 'Si son tus servidores, agrégalos como líneas mx:. Si no, revisa tus registros MX: pueden apuntar a un proveedor antiguo.'],
        'mx-unused': ['Líneas de la política que no corresponden a ninguno de tus MX: {list}', 'Suelen ser restos de un proveedor anterior. No hacen daño, pero pueden dar por bueno un servidor que ya no usas.', 'Quítalas en el próximo cambio de la política.'],
        'mode-stale': ['Los remitentes aún aplican el modo «{seen}» y tu archivo dice «{file}»', 'Visto en el informe más reciente de {by}. Los remitentes guardan la política durante max_age segundos y solo la vuelven a descargar cuando cambia el id del registro TXT _mta-sts.', 'Cambia el id del registro TXT (por ejemplo, la fecha de hoy y un número). Primero el archivo y después el registro (RFC 8461, sección 8.1).'],
        'mode-mixed': ['Distintos remitentes aplican distintos modos ({modes})', 'Es normal durante un tiempo tras un cambio: cada remitente se actualiza a su ritmo.', 'Nada que hacer si los informes más recientes coinciden con tu archivo.'],
        'mx-stale': ['Las líneas mx que ven los remitentes no coinciden con tu archivo: {list}', 'Los remitentes aún usan una copia antigua de la política.', 'Cambia el id del registro TXT _mta-sts para que descarguen la nueva.'],
        'no-policy-found': ['{n} conexión(es) en que el remitente no encontró política MTA-STS', 'Lo informan los remitentes que no han visto nunca la política, o que la buscan en cada mensaje.', 'Nada que corregir si otros remitentes sí ven tu política; si ninguno la ve, revisa el registro TXT _mta-sts.'],
        'one-reporter': ['Solo informa un remitente ({org})', 'La vista de un solo remitente no es todo: otros proveedores pueden fallar donde este no falla.', 'Espera informes de al menos otro proveedor antes de pasar a enforce.']
      }
    }
  };

  function words(f, lang, domain) {
    var t = T[lang] || T.en, p = Object.assign({ d: domain }, f.p);
    if (f.key === 'failure') {
      var k = kindOf(p.type), w = k[lang] || k.en;
      p.reason = p.reasons && p.reasons.length ? fill(t.reasonCode, { r: p.reasons.join(', ') }) : '';
      var why = fill(w[1], p) + (p.notInPolicy ? ' ' + fill(t.notInPolicy, p) : '');
      return { title: fill(w[0], p), why: why, fix: p.notInPolicy ? fill(t.f['mx-uncovered-reported'][2], p) : fill(w[2], p) };
    }
    var m = t.f[f.key];
    return m ? { title: fill(m[0], p), why: fill(m[1], p), fix: fill(m[2], p) } : { title: f.key, why: '', fix: '' };
  }
  function verdictWords(d, lang) {
    var v = (T[lang] || T.en).verdict[d.verdict];
    var p = { days: d.days, n: Object.keys(d.reporters).length, min: d.minDays };
    return { title: v[0], text: fill(v[1], p) };
  }
  function num(n, lang) { return Number(n).toLocaleString(lang === 'es' ? 'es-ES' : 'en-US'); }
  function day(ms) { return ms === null ? '?' : new Date(ms).toISOString().slice(0, 10); }
  function pct(a, b) { if (!b || !a) return '0%'; var v = a / b * 100; return (v > 0 && v < 0.1 ? '<0.1' : v.toFixed(v < 10 ? 1 : 0)) + '%'; }

  function render(res, lang) {
    lang = T[lang] ? lang : 'en';
    var t = T[lang], out = [fill(t.head, { v: VERSION }), ''];
    if (!res.domains.length) {
      var v = t.verdict['no-reports'];
      out.push('>> ' + v[0], '   ' + v[1]);
    }
    res.domains.forEach(function (d) {
      var vw = verdictWords(d, lang), level = d.verdict === 'ready' || d.verdict === 'enforced' ? 'OK' : d.verdict === 'fix-first' || d.verdict === 'refusing' ? t.level.fix : t.level.check;
      out.push(t.domain + ': ' + d.domain);
      out.push('>> ' + level + ': ' + vw.title);
      out.push('   ' + vw.text);
      out.push('');
      if (d.total || Object.keys(d.reporters).length) {
        out.push(t.period + ': ' + day(d.start) + ' → ' + day(d.end) + '  (' + d.days + ' ' + t.days + ')');
        out.push(t.sessions + ': ' + num(d.ok, lang) + ' ' + t.okw + ', ' + num(d.bad, lang) + ' ' + t.badw + ' (' + pct(d.bad, d.total) + ')');
        out.push(t.mode + ': ' + (d.mode || '?'));
        out.push(t.reporters + ': ' + Object.keys(d.reporters).map(function (o) { var r = d.reporters[o]; return o + ' (' + num(r.ok + r.bad, lang) + (r.bad ? ', ' + num(r.bad, lang) + ' ' + t.badw : '') + ')'; }).join('; '));
        out.push('');
      }
      out.push(t.what);
      if (!d.findings.some(function (f) { return f.level === 'fix' || f.level === 'check'; })) out.push('[OK]       ' + t.nothing);
      d.findings.forEach(function (f) {
        var w = words(f, lang, d.domain), tag = '[' + t.level[f.level] + ']';
        var title = w.title;
        if (f.key === 'failure') title += ' — ' + f.p.mx + ': ' + num(f.p.count, lang) + ' (' + pct(f.p.count, d.total) + ')';
        out.push((tag + '          ').slice(0, 11) + title);
        if (w.why) out.push('           ' + w.why);
        if (f.key === 'failure') {
          out.push('           ' + t.by + ' ' + Object.keys(f.p.reporters).map(function (o) { return o + ' (' + num(f.p.reporters[o], lang) + ')'; }).join(', ') +
            (f.p.ipCount ? '; ' + t.ips + ' ' + f.p.ips.join(', ') + (f.p.ipCount > f.p.ips.length ? ' +' + (f.p.ipCount - f.p.ips.length) + ' ' + t.more : '') : ''));
          if (f.p.demoted) out.push('           ' + t.demoted);
        }
        if (w.fix) out.push('           ' + t.fix + ': ' + w.fix);
      });
      out.push('');
    });
    if (res.duplicates) out.push(fill(t.dup, { n: res.duplicates }));
    var q = Object.keys(res.quirks || {});
    if (q.length) {
      out.push(t.quirkHead + ':');
      q.forEach(function (k) { out.push('  - ' + (t.quirk[k] || k) + ': ' + uniq(res.quirks[k]).join(', ')); });
    }
    if (res.skipped && res.skipped.length) {
      out.push(t.skipped + ':');
      res.skipped.forEach(function (s) { out.push('  - ' + s.name + ': ' + (t.skip[s.reason] || s.reason)); });
    }
    return out.join('\n').replace(/\n+$/, '');
  }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  // ---------------------------------------------------------------------------
  // Invented sample data (example.com names, documentation IPs). Used by the
  // demo buttons and the tests.
  // ---------------------------------------------------------------------------
  function makeReport(o) {
    var start = Date.UTC(2026, 11, o.day, 0, 0, 0), end = start + DAY - 1000;
    return {
      'organization-name': o.org, 'date-range': { 'start-datetime': new Date(start).toISOString().replace('.000', ''), 'end-datetime': new Date(end).toISOString().replace('.000', '') },
      'contact-info': o.contact || 'tls-reports@' + o.org.toLowerCase().replace(/[^a-z]/g, '') + '.example', 'report-id': o.org.replace(/\W/g, '') + '-' + o.day,
      policies: (o.policies || []).map(function (p) {
        var pol = { 'policy-type': p.type || 'sts', 'policy-domain': p.domain };
        if ((p.type || 'sts') === 'sts') { pol['policy-string'] = ['version: STSv1', 'mode: ' + (p.mode || 'testing')].concat((p.mx || []).map(function (m) { return 'mx: ' + m; })).concat(['max_age: 604800']); pol['mx-host'] = o.mxAsList ? (p.mx || []) : (p.mx || []).join(' '); }
        var bad = (p.failures || []).reduce(function (a, f) { return a + f.n; }, 0);
        return {
          policy: pol, summary: { 'total-successful-session-count': p.ok, 'total-failure-session-count': bad },
          'failure-details': (p.failures || []).map(function (f) {
            var x = { 'result-type': f.type, 'sending-mta-ip': f.ip == null ? '192.0.2.10' : f.ip, 'receiving-mx-hostname': f.mx, 'receiving-ip': f.rip || '198.51.100.25', 'failed-session-count': f.n };
            if (f.reason) x['failure-reason-code'] = f.reason;
            return x;
          })
        };
      })
    };
  }
  function sampleSet(name) {
    var D = 'example.com', MX = ['mx1.mailhost.example', 'mx2.mailhost.example'], files = [], policy = '', mx = '';
    var push = function (r) { files.push({ name: r['organization-name'].replace(/\W+/g, '-').toLowerCase() + '!' + D + '!' + r['report-id'] + '.json', data: JSON.stringify(r, null, 1) }); };
    var policyText = function (mode, lines) { return 'version: STSv1\nmode: ' + mode + '\n' + lines.map(function (m) { return 'mx: ' + m; }).join('\n') + '\nmax_age: 604800\n'; };
    var d;
    if (name === 'ready') {
      for (d = 1; d <= 21; d++) {
        push(makeReport({ org: 'Mailbox Provider A', day: d, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 40 + d }] }));
        push(makeReport({ org: 'Mailbox Provider B', day: d, mxAsList: true, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 12 }] }));
        if (d % 3 === 0) push(makeReport({ org: 'Regional ISP C', day: d, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 3 }] }));
      }
      policy = policyText('testing', ['*.mailhost.example']); mx = D + '. 3600 IN MX 10 mx1.mailhost.example.\n' + D + '. 3600 IN MX 20 mx2.mailhost.example.';
    } else if (name === 'fetch') {
      for (d = 1; d <= 14; d++) {
        push(makeReport({ org: 'Mailbox Provider A', day: d, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: 35 }] }));
        push(makeReport({ org: 'Office Suite Provider B', day: d, policies: [{ domain: D, mx: [], ok: 0, failures: [{ type: 'sts-policy-fetch-error', mx: 'mx1.mailhost.example', ip: '', n: 6 }] }] }));
      }
      policy = policyText('testing', ['*.mailhost.example']); mx = '10 mx1.mailhost.example\n20 mx2.mailhost.example';
    } else if (name === 'moved') {
      var NEW = 'mx.newmail.example';
      for (d = 8; d <= 21; d++) {
        push(makeReport({ org: 'Mailbox Provider A', day: d, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: d < 12 ? 30 : 2, failures: d < 12 ? [] : [{ type: 'validation-failure', mx: NEW, n: 28 }] }] }));
        push(makeReport({ org: 'Mailbox Provider B', day: d, policies: [{ domain: D, mx: ['*.mailhost.example'], ok: d < 12 ? 10 : 0, failures: d < 12 ? [] : [{ type: 'validation-failure', mx: NEW, n: 10 }] }] }));
      }
      policy = policyText('testing', ['*.mailhost.example']); mx = '10 ' + NEW;
    } else if (name === 'enforce') {
      for (d = 10; d <= 21; d++) {
        push(makeReport({ org: 'Mailbox Provider A', day: d, policies: [{ domain: D, mode: 'enforce', mx: MX, ok: 50, failures: d >= 18 ? [{ type: 'certificate-expired', mx: 'mx2.mailhost.example', rip: '198.51.100.26', n: 9 }] : [] }] }));
        push(makeReport({ org: 'Mailbox Provider B', day: d, policies: [{ domain: D, mode: 'enforce', mx: MX, ok: 20, failures: d >= 18 ? [{ type: 'certificate-expired', mx: 'mx2.mailhost.example', rip: '198.51.100.26', n: 4 }] : [] }] }));
      }
      policy = policyText('enforce', MX); mx = MX.join('\n');
    } else return null;
    return { files: files, policy: policy, mx: mx };
  }
  function samples() { var o = {}; ['ready', 'fetch', 'moved', 'enforce'].forEach(function (n) { o[n] = sampleSet(n); }); return o; }

  var api = {
    VERSION: VERSION, LIMITS: LIMITS, KINDS: KINDS, T: T, read: read, analyze: analyze, unpack: unpack, parseReport: parseReport, parsePolicy: parsePolicy,
    parseMx: parseMx, mxMatches: mxMatches, render: render, words: words, verdictWords: verdictWords, samples: samples, makeReport: makeReport, pct: pct, day: day, num: num,
    _gunzip: gunzip, _unzip: unzip
  };

  // ---------------------------------------------------------------------------
  // CLI
  // ---------------------------------------------------------------------------
  if (typeof require === 'function' && typeof module === 'object' && require.main === module) {
    var fs = require('fs'), path = require('path');
    var argv = process.argv.slice(2), o = { lang: 'en', json: false, demo: null, policy: null, mx: null, domain: null, minDays: 14, files: [] };
    var need = function (a) { if (a + 1 >= argv.length) { console.error(argv[a] + ' needs a value (try --help)'); process.exit(2); } return argv[a + 1]; };
    for (var a = 0; a < argv.length; a++) {
      var arg = argv[a];
      if (arg === '--help' || arg === '-h') {
        console.log('Precinto ' + VERSION + ' — read TLS reports (TLS-RPT) and see whether MTA-STS can go to enforce.\n' +
          'Usage: node precinto.js <file-or-folder>... [--policy mta-sts.txt] [--mx mx.txt] [--lang en|es] [--json] [--min-days 14]\n' +
          '       node precinto.js --demo ready|fetch|moved|enforce     run on invented reports\n' +
          'Accepts .json, .json.gz, .zip, .eml (the email the report came in) and folders of them.\n' +
          '--mx takes a file with your MX hosts (dig output, nslookup output or one host per line).\n' +
          'Offline: no network call. Exit codes: 0 ready/enforced and clean, 1 something to fix or wait for, 2 usage/input error.');
        process.exit(0);
      } else if (arg === '--json') o.json = true;
      else if (arg === '--lang') o.lang = need(a++);
      else if (arg === '--demo') o.demo = need(a++);
      else if (arg === '--policy') o.policy = need(a++);
      else if (arg === '--mx') o.mx = need(a++);
      else if (arg === '--domain') o.domain = need(a++);
      else if (arg === '--min-days') o.minDays = parseInt(need(a++), 10);
      else if (arg === '--version') { console.log(VERSION); process.exit(0); }
      else if (arg === '-') o.files.push('-');
      else if (arg[0] === '-') { console.error('Unknown option: ' + arg + ' (try --help)'); process.exit(2); }
      else o.files.push(arg);
    }
    if (!T[o.lang]) { console.error('--lang must be en or es'); process.exit(2); }
    if (!(o.minDays >= 0)) { console.error('--min-days must be a number'); process.exit(2); }
    var readText = function (p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { console.error('Cannot read ' + p + ': ' + e.message); process.exit(2); } };
    var inputs = [], policyText = o.policy ? readText(o.policy) : null, mxText = o.mx ? readText(o.mx) : null;
    if (o.demo) {
      var s = sampleSet(o.demo);
      if (!s) { console.error('--demo must be one of: ready, fetch, moved, enforce'); process.exit(2); }
      inputs = s.files; if (policyText === null) policyText = s.policy; if (mxText === null) mxText = s.mx;
    } else {
      if (!o.files.length) { console.error('Give report files or a folder, or --demo fetch (try --help)'); process.exit(2); }
      var add = function (p, deep) {
        if (p === '-') { inputs.push({ name: 'stdin', data: new Uint8Array(fs.readFileSync(0)) }); return; }
        var st;
        try { st = fs.statSync(p); } catch (e) { console.error('Cannot read ' + p + ': ' + e.message); process.exit(2); }
        if (st.isDirectory()) { if (deep < 3) fs.readdirSync(p).sort().forEach(function (f) { if (f[0] !== '.') add(path.join(p, f), deep + 1); }); }
        else inputs.push({ name: path.basename(p), data: new Uint8Array(fs.readFileSync(p)) });
      };
      o.files.forEach(function (f) { add(f, 0); });
    }
    var res = read(inputs, { policy: policyText, mx: mxText, domain: o.domain, minDays: o.minDays });
    console.log(o.json ? JSON.stringify(res, null, 2) : render(res, o.lang));
    if (!res.domains.length) process.exit(2);
    process.exit(res.domains.every(function (d) { return d.verdict === 'ready' || d.verdict === 'enforced'; }) ? 0 : 1);
  }

  return api;
});
