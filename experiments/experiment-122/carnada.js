#!/usr/bin/env node
'use strict';
// Carnada — got an email that says it is from Shopify (or from a Shopify app
// such as Triple Whale)? Paste it, ideally with its headers ("Show original"):
// Carnada reads who really sent it, whether the signature belongs to Shopify,
// where every link goes, and which lures it uses (store suspension, chargeback,
// verification, payouts, collaborator code, a phone number to call).
// Zero dependencies. Works as a Node CLI and in the browser. Nothing is sent
// anywhere: the analysis is plain text processing.
// Daily Security Lab · Experiment 122 · MIT licence.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Carnada = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';

  // ---------------------------------------------------------------------------
  // 0. Facts this tool relies on (see RESEARCH.md for every source)
  // ---------------------------------------------------------------------------
  // Shopify Help Center, "Phishing": Shopify "will only send emails from official
  // domains such as @shopify.com, @email.shopify.com, @em.shopify.com, and
  // @shopify-billpay.melio.com"; links "can include the domain shopifysvc.com,
  // which is safe to click"; forward phishing to phishing@shopify.com.
  var OFFICIAL_SENDERS = ['shopify.com', 'email.shopify.com', 'em.shopify.com', 'shopify-billpay.melio.com'];
  // Shopify Help Center, "Set up your email": a store that did not authenticate
  // its domain sends to customers as store+123@shopifyemail.com. Real Shopify
  // infrastructure, but the words are the store's, not Shopify's.
  var STORE_RELAY = 'shopifyemail.com';
  // Hosts whose links belong to Shopify itself.
  var SHOPIFY_LINK_ORGS = ['shopify.com', 'shopifysvc.com', 'shopifycdn.com', 'shop.app'];
  // Triple Whale (incident update, 2026): "Anything from Triple Whale will always
  // come from an @triplewhale.com address."
  var APP_BRANDS = [{ name: 'Triple Whale', re: /triple\s*whale/i, org: 'triplewhale.com' }];
  var FREE_MAIL = ['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.es', 'ymail.com', 'hotmail.com', 'hotmail.es', 'outlook.com', 'outlook.es', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'mail.com', 'yandex.com', 'yandex.ru', 'zoho.com', 'tutanota.com', 'mail.ru'];
  // Places anyone can upload a page or open a short link. The scam analysed by
  // email-clarity.com (October 2026) linked to an Amazon S3 page.
  var OPEN_HOSTING = [
    [/(^|\.)s3[.-]([a-z0-9-]+\.)?amazonaws\.com$/, 'Amazon S3'], [/(^|\.)amazonaws\.com$/, 'Amazon Web Services'],
    [/(^|\.)storage\.googleapis\.com$/, 'Google Cloud Storage'], [/(^|\.)firebaseapp\.com$/, 'Firebase'], [/(^|\.)web\.app$/, 'Firebase'],
    [/(^|\.)blob\.core\.windows\.net$/, 'Azure Storage'], [/(^|\.)azurewebsites\.net$/, 'Azure'], [/(^|\.)azurefd\.net$/, 'Azure Front Door'],
    [/(^|\.)pages\.dev$/, 'Cloudflare Pages'], [/(^|\.)workers\.dev$/, 'Cloudflare Workers'], [/(^|\.)r2\.dev$/, 'Cloudflare R2'],
    [/(^|\.)netlify\.app$/, 'Netlify'], [/(^|\.)vercel\.app$/, 'Vercel'], [/(^|\.)github\.io$/, 'GitHub Pages'], [/(^|\.)glitch\.me$/, 'Glitch'],
    [/(^|\.)blogspot\.[a-z.]+$/, 'Blogger'], [/^sites\.google\.com$/, 'Google Sites'], [/^docs\.google\.com$/, 'Google Docs / Forms'], [/^forms\.gle$/, 'Google Forms'],
    [/(^|\.)weebly\.com$/, 'Weebly'], [/(^|\.)wixsite\.com$/, 'Wix'], [/(^|\.)webflow\.io$/, 'Webflow'], [/(^|\.)ipfs\.[a-z.]+$/, 'IPFS'], [/(^|\.)dweb\.link$/, 'IPFS'],
    [/^(bit\.ly|tinyurl\.com|t\.co|is\.gd|rb\.gy|cutt\.ly|shorturl\.at|t\.ly|ow\.ly|rebrand\.ly|tiny\.cc|s\.id)$/, 'a link shortener']
  ];
  var TWO_LEVEL = ['co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'com.br', 'com.mx', 'com.ar', 'com.co', 'com.pe', 'com.es', 'co.jp', 'co.nz', 'co.za', 'com.tr', 'com.cn', 'co.in', 'com.uy', 'com.ve', 'com.ec'];

  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v && v[k] != null ? v[k] : ''; }); }
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function uniq(a) { var seen = {}, out = []; a.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } }); return out; }

  function orgDomain(host) {
    host = low(host).replace(/\.$/, '');
    if (!host || isIp(host)) return host;
    var p = host.split('.');
    if (p.length <= 2) return host;
    var last2 = p.slice(-2).join('.');
    if (TWO_LEVEL.indexOf(last2) >= 0) return p.slice(-3).join('.');
    return last2;
  }
  function under(host, dom) { host = low(host); return host === dom || host.slice(-(dom.length + 1)) === '.' + dom; }
  function isIp(host) { return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\[[0-9a-f:]+\]$/i.test(host); }

  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) d[i] = [i];
    for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // Does a host borrow the Shopify name without being Shopify?
  function borrowsShopify(host) {
    host = low(host);
    if (under(host, 'shopify.com') || under(host, 'shopifysvc.com') || under(host, 'shopifycdn.com') || under(host, 'shopifyemail.com') || under(host, 'myshopify.com') || host === 'shopify-billpay.melio.com') return null;
    if (/(^|\.)xn--/.test(host)) return 'punycode';
    var tokens = host.replace(/[0]/g, 'o').replace(/[1]/g, 'i').split(/[.\-_]/);
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (!t) continue;
      if (t.indexOf('shopify') >= 0 || t.indexOf('shopfy') >= 0 || t.indexOf('shoplfy') >= 0) return 'name';
      if (t.length >= 6 && t.length <= 9 && t !== 'spotify' && t !== 'shopper' && lev(t, 'shopify') <= 2) return 'typo';
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 1. Reading the message
  // ---------------------------------------------------------------------------
  function looksLikeHeaders(text) {
    var head = String(text).split(/\r?\n\r?\n/)[0];
    return /^(from|to|subject|received|return-path|delivered-to|date|message-id|mime-version|authentication-results|dkim-signature|arc-[a-z-]+|x-[a-z0-9-]+|de|asunto|para)\s*:/im.test(head) && /^[A-Za-z][A-Za-z0-9-]*\s*:/.test(String(text).replace(/^\s+/, ''));
  }

  function parseHeaders(block) {
    var lines = String(block).split(/\r?\n/), out = [], cur = null;
    lines.forEach(function (l) {
      if (/^[ \t]/.test(l) && cur) { cur.value += ' ' + l.trim(); return; }
      var m = /^([A-Za-z][A-Za-z0-9-]*)\s*:\s?(.*)$/.exec(l);
      if (m) { cur = { name: m[1], key: m[1].toLowerCase(), value: m[2] }; out.push(cur); } else cur = null;
    });
    return out;
  }
  function hget(hs, key) { for (var i = 0; i < hs.length; i++) if (hs[i].key === key) return hs[i].value; return null; }
  function hall(hs, key) { return hs.filter(function (h) { return h.key === key; }).map(function (h) { return h.value; }); }

  // RFC 2047 encoded words (=?utf-8?B?...?= and =?utf-8?Q?...?=).
  function decodeWords(s) {
    return String(s).replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, function (all, cs, enc, data) {
      try {
        var bytes;
        if (enc.toLowerCase() === 'b') bytes = b64bytes(data);
        else bytes = qpbytes(data.replace(/_/g, ' '));
        return utf8(bytes, cs);
      } catch (e) { return all; }
    }).replace(/\?=\s+=\?/g, '?==?');
  }
  function b64bytes(s) {
    s = String(s).replace(/[^A-Za-z0-9+/]/g, '');
    var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', out = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) { buf = (buf << 6) | A.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); } }
    return out;
  }
  function qpbytes(s) {
    var out = [], str = String(s).replace(/=\r?\n/g, '');
    for (var i = 0; i < str.length; i++) {
      if (str[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(str.substr(i + 1, 2))) { out.push(parseInt(str.substr(i + 1, 2), 16)); i += 2; }
      else { var c = str.charCodeAt(i); if (c < 128) out.push(c); else utf8enc(str[i]).forEach(function (b) { out.push(b); }); }
    }
    return out;
  }
  function utf8enc(ch) { var c = ch.charCodeAt(0); if (c < 0x800) return [0xc0 | (c >> 6), 0x80 | (c & 63)]; return [0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)]; }
  function utf8(bytes, cs) {
    cs = low(cs || 'utf-8');
    if (cs !== 'utf-8' && cs !== 'utf8') return bytes.map(function (b) { return String.fromCharCode(b); }).join('');
    var out = '', i = 0;
    while (i < bytes.length) {
      var b = bytes[i++];
      if (b < 0x80) out += String.fromCharCode(b);
      else if (b >= 0xc0 && b < 0xe0) out += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
      else if (b >= 0xe0 && b < 0xf0) { out += String.fromCharCode(((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63)); }
      else if (b >= 0xf0) { var cp = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63); cp -= 0x10000; out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023)); }
      else out += '�';
    }
    return out;
  }

  // Decode a MIME body into text (all text/* parts joined). Handles nested
  // multiparts, base64 and quoted-printable. Anything else is kept as is.
  function decodeBody(headers, body, depth) {
    depth = depth || 0;
    var ct = hget(headers, 'content-type') || 'text/plain', cte = low(hget(headers, 'content-transfer-encoding'));
    var bm = /boundary\s*=\s*"?([^";]+)"?/i.exec(ct);
    if (/^multipart\//i.test(ct) && bm && depth < 6) {
      var parts = String(body).split(new RegExp('^--' + bm[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:--)?\\s*$', 'm'));
      var texts = [];
      for (var i = 1; i < parts.length; i++) {
        var p = parts[i].replace(/^\r?\n/, ''); if (!p.trim()) continue;
        var sp = p.search(/\r?\n\r?\n/);
        var ph = parseHeaders(sp >= 0 ? p.slice(0, sp) : ''), pb = sp >= 0 ? p.slice(sp).replace(/^\r?\n\r?\n/, '') : p;
        var pct = hget(ph, 'content-type') || 'text/plain';
        if (/^(text\/|multipart\/)/i.test(pct)) texts.push(decodeBody(ph, pb, depth + 1));
      }
      return texts.join('\n');
    }
    var cs = (/charset\s*=\s*"?([^";\s]+)/i.exec(ct) || [])[1];
    if (cte === 'base64') { try { return utf8(b64bytes(body), cs); } catch (e) { return body; } }
    if (cte === 'quoted-printable') return utf8(qpbytes(body), cs);
    return body;
  }

  function parseAddress(v) {
    if (v == null) return null;
    var raw = decodeWords(v).trim(), m = /<([^<>]*)>\s*$/.exec(raw), addr, name = '';
    if (m) { addr = m[1].trim(); name = raw.slice(0, m.index).trim().replace(/^"|"$/g, '').trim(); }
    else { var m2 = /([^\s<>"(),;]+@[^\s<>"(),;]+)/.exec(raw); addr = m2 ? m2[1] : raw; name = m2 ? raw.replace(m2[1], '').replace(/[()"]/g, '').trim() : ''; }
    addr = addr.replace(/^mailto:/i, '');
    var at = addr.lastIndexOf('@');
    var domain = at > 0 ? low(addr.slice(at + 1)).replace(/[>\]]+$/, '') : '';
    return { raw: raw, name: name, address: addr, domain: domain, org: orgDomain(domain) };
  }

  // Authentication-Results (RFC 8601). Only the topmost one is trusted: lower
  // ones may have been written by the sender. The receiver adds its own on top.
  function parseAuth(hs) {
    var ars = hall(hs, 'authentication-results');
    if (!ars.length) return null;
    var v = ars[0], res = { raw: v, spf: null, dkim: [], dmarc: null, count: ars.length };
    var sm = /\bspf\s*=\s*([a-z]+)([^;]*)/i.exec(v);
    if (sm) { var mf = /smtp\.mailfrom\s*=\s*"?([^\s;"]+)/i.exec(sm[2]); res.spf = { result: low(sm[1]), mailfrom: mf ? low(mf[1]).replace(/^.*@/, '') : null }; }
    var re = /\bdkim\s*=\s*([a-z]+)([^;]*)/ig, dm;
    while ((dm = re.exec(v))) { var d = /header\.(?:d|i)\s*=\s*@?([^\s;]+)/i.exec(dm[2]); res.dkim.push({ result: low(dm[1]), domain: d ? low(d[1]).replace(/^.*@/, '') : null }); }
    var mm = /\bdmarc\s*=\s*([a-z]+)([^;]*)/i.exec(v);
    if (mm) { var hf = /header\.from\s*=\s*([^\s;]+)/i.exec(mm[2]); res.dmarc = { result: low(mm[1]), from: hf ? low(hf[1]) : null }; }
    return res;
  }

  function stripHtml(s) {
    return String(s).replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); }).replace(/[ \t]+/g, ' ');
  }
  function unentity(s) { return String(s).replace(/&amp;/gi, '&').replace(/&#x2f;|&#47;/gi, '/').replace(/&quot;/gi, '"'); }

  function hostOf(url) {
    var m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@\/?#\s]*@)?(\[[^\]]+\]|[^:\/?#\s]+)/i.exec(url);
    return m ? low(m[1]).replace(/\.$/, '') : '';
  }

  // Links: href/src attributes (with the visible text of anchors) and bare URLs.
  function findLinks(body) {
    var links = [], seen = {}, s = String(body), m;
    var aRe = /<a\b[^>]*?href\s*=\s*["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = aRe.exec(s))) add(unentity(m[1]), 'link', stripHtml(m[2]).replace(/\s+/g, ' ').trim());
    var imgRe = /<img\b[^>]*?src\s*=\s*["']?([^"'\s>]+)/gi;
    while ((m = imgRe.exec(s))) add(unentity(m[1]), 'image', '');
    var text = stripHtml(s.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ').replace(/<img\b[^>]*>/gi, ' '));
    var bare = /\b(?:https?:\/\/|www\.)[^\s<>"'()\]]+/gi;
    while ((m = bare.exec(text))) add(m[0].replace(/[.,;:!?]+$/, ''), 'text', '');
    function add(url, kind, label) {
      if (/^www\./i.test(url)) url = 'http://' + url;
      if (!/^https?:\/\//i.test(url)) return;
      var key = kind + '|' + url;
      if (seen[key]) return; seen[key] = 1;
      links.push({ url: url, host: hostOf(url), kind: kind, label: label });
    }
    return links;
  }

  function classifyHost(host) {
    var org = orgDomain(host);
    if (!host) return { cls: 'bad', why: 'nohost' };
    if (isIp(host)) return { cls: 'bad', why: 'ip' };
    if (host === 'admin.shopify.com' || host === 'accounts.shopify.com' || host === 'help.shopify.com' || host === 'shopify.com' || host === 'www.shopify.com') return { cls: 'shopify', why: 'shopify' };
    if (SHOPIFY_LINK_ORGS.indexOf(org) >= 0) return { cls: 'shopify', why: org === 'shopifysvc.com' ? 'svc' : 'shopify' };
    if (host === 'cdn.shopify.com') return { cls: 'shopify', why: 'cdn' };
    if (org === 'myshopify.com') return { cls: 'store', why: 'store' };
    var b = borrowsShopify(host);
    if (b) return { cls: 'bad', why: b === 'punycode' ? 'punycode' : 'lookalike' };
    for (var i = 0; i < OPEN_HOSTING.length; i++) if (OPEN_HOSTING[i][0].test(host)) return { cls: 'bad', why: 'hosting', what: OPEN_HOSTING[i][1] };
    return { cls: 'other', why: 'other' };
  }

  // Phone numbers: 9 to 15 digits with typical separators, not dates or long IDs.
  function findPhones(text) {
    var out = [], m, re = /(?:\+|\b00)?\d[\d ().\-]{7,18}\d/g;
    while ((m = re.exec(text))) {
      var raw = m[0].trim(), digits = raw.replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 15) continue;
      if (/^\d{4}[-.\/]\d{2}[-.\/]\d{2}/.test(raw) || /^\d+$/.test(raw) && raw.length > 11) continue;
      if (!/[ ().\-+]/.test(raw) && raw[0] !== '+') continue;
      out.push(raw);
    }
    return uniq(out);
  }

  // Lures: what the message pushes you to do. English and Spanish wording.
  var LURES = [
    { key: 'suspend', re: /\b(suspend(ed|ion)?|deactivat(ed|ion)|taken offline|terminat(ed|ion) of your (store|account)|store (will be|has been) (closed|disabled|locked)|account (is |has been )?(locked|restricted|on hold)|suspendid[ao]|suspensi[oó]n|desactivad[ao]|cierre de (tu|su) tienda|bloquead[ao]|restringid[ao])\b/i },
    { key: 'chargeback', re: /\b(charge ?back|disput(e|ed)|contracargo|disputa)\b/i },
    { key: 'verify', re: /\b(verif(y|ication)|confirm your (identity|account|details)|documentation|kyc|verificar|verificaci[oó]n|confirma(r)? (tu|su) (identidad|cuenta)|documentaci[oó]n)\b/i },
    { key: 'payout', re: /\b(payouts?|bank (account|details)|banking details|iban|routing number|pagos? pendientes?|cuenta bancaria|datos bancarios|transferencias?)\b/i },
    { key: 'code', re: /\b(two[- ]step|2fa|verification code|security code|one[- ]time (code|password)|otp|authenticat(or|ion) code|c[oó]digo de (verificaci[oó]n|seguridad|acceso)|autenticaci[oó]n en dos pasos)\b/i },
    { key: 'password', re: /\b(reset your password|enter your password|confirm your password|login details|credentials|restablece(r)? (tu|su) contrase[nñ]a|introduce (tu|su) contrase[nñ]a|credenciales)\b/i },
    { key: 'collab', re: /\b(collaborator (request )?code|collaborator access|staff account|grant (us )?access|add (us|me) as (a )?(staff|collaborator)|c[oó]digo de (solicitud de )?colaborador|acceso de colaborador|cuenta de (personal|colaborador))\b/i },
    { key: 'urgent', re: /\b(within (24|48|72) hours|in (24|48) hours|final (notice|deadline|warning)|last (chance|opportunity|warning)|immediately|urgent(ly)?|act now|do not delay|en (las pr[oó]ximas )?(24|48|72) horas|[uú]ltimo aviso|inmediatamente|urgente|plazo final)\b/i },
    { key: 'generic', re: /\b(dear (store owner|account holder|merchant|customer|user)|estimad[oa] (propietari[oa]|titular|comerciante|cliente|usuari[oa]))\b/i },
    { key: 'refund', re: /\b(refund|reembolso|devoluci[oó]n|order confirmation|invoice|factura|receipt|recibo)\b/i },
    { key: 'call', re: /\b(call (us|our|the|this)|phone support|helpline|toll[- ]free|llam(a|e|ar) (al|a nuestro|a este)|l[ií]nea de (ayuda|soporte)|tel[eé]fono de (soporte|ayuda))\b/i },
    { key: 'attach', re: /\.(html?|zip|rar|iso|img|exe|scr|js|vbs|lnk|xlsm|docm|svg)\b/i },
    { key: 'appalert', re: /\b(suspicious app activity|custom app (has been |was )?paused|app (has been |was )?paused|inactive (custom )?app|actividad sospechosa de (la )?app|app (personalizada )?pausada)\b/i }
  ];

  // ---------------------------------------------------------------------------
  // 2. Analysis
  // ---------------------------------------------------------------------------
  function analyze(input) {
    var text = String(input == null ? '' : input).replace(/^﻿/, '');
    var hasHeaders = looksLikeHeaders(text), headers = [], body = text;
    if (hasHeaders) {
      var cut = text.search(/\r?\n\r?\n/);
      headers = parseHeaders(cut >= 0 ? text.slice(0, cut) : text);
      body = cut >= 0 ? text.slice(cut).replace(/^\r?\n\r?\n/, '') : '';
      body = decodeBody(headers, body);
    }
    var subject = hasHeaders ? decodeWords(hget(headers, 'subject') || hget(headers, 'asunto') || '') : '';
    var from = hasHeaders ? parseAddress(hget(headers, 'from') || hget(headers, 'de')) : null;
    if (!from) {
      // A pasted message without headers: look for a "From:" line in the text.
      var fm = /^\s*(?:from|de)\s*:\s*(.+)$/im.exec(text);
      if (fm) from = parseAddress(fm[1]);
    }
    var replyTo = hasHeaders ? parseAddress(hget(headers, 'reply-to')) : null;
    var returnPath = hasHeaders ? parseAddress(hget(headers, 'return-path')) : null;
    var auth = hasHeaders ? parseAuth(headers) : null;
    var plain = stripHtml(body);
    var all = subject + '\n' + (from ? from.name : '') + '\n' + plain;
    var links = findLinks(body).map(function (l) { var c = classifyHost(l.host); l.cls = c.cls; l.why = c.why; l.what = c.what || ''; return l; });
    var phones = findPhones(plain);
    var lures = LURES.filter(function (l) { return l.re.test(all); }).map(function (l) { return l.key; });
    var bodyEmails = uniq((plain.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map(low));

    var claimsShopify = /shopify/i.test(all) || /shopify/i.test(from ? from.address : '');
    var brand = null;
    APP_BRANDS.forEach(function (b) { if (b.re.test(all) || (from && b.re.test(from.name))) brand = b; });

    var F = [];
    function add(level, key, vars) { F.push({ level: level, key: key, vars: vars || {} }); }

    // --- Who sent it -------------------------------------------------------
    var senderKind = 'unknown';
    if (from && from.domain) {
      var d = from.domain;
      if (OFFICIAL_SENDERS.indexOf(d) >= 0 || under(d, 'shopify.com')) senderKind = 'shopify';
      else if (under(d, STORE_RELAY)) senderKind = 'relay';
      else if (brand && under(d, brand.org)) senderKind = 'brand';
      else if (FREE_MAIL.indexOf(from.org) >= 0 || FREE_MAIL.indexOf(d) >= 0) senderKind = 'free';
      else if (borrowsShopify(d)) senderKind = 'lookalike';
      else senderKind = 'other';
    }
    var shown = from ? from.address : '';
    if (!from || !from.domain) add('info', 'nofrom');
    else if (senderKind === 'shopify') add('ok', 'fromShopify', { addr: shown });
    else if (senderKind === 'relay') add('check', 'fromRelay', { addr: shown });
    else if (senderKind === 'brand') add('ok', 'fromBrand', { addr: shown, brand: brand.name });
    else if (senderKind === 'free' && (claimsShopify || brand)) add('fix', 'fromFree', { addr: shown, who: brand ? brand.name : 'Shopify' });
    else if (senderKind === 'lookalike') add('fix', 'fromLookalike', { addr: shown, dom: from.domain });
    else if (brand) add('fix', 'fromNotBrand', { addr: shown, brand: brand.name, org: brand.org });
    else if (claimsShopify) add('fix', 'fromNotShopify', { addr: shown, dom: from.domain });
    else add('info', 'noClaim', { addr: shown });

    if (from && from.address && /[^\x00-\x7f]/.test(from.address)) add('fix', 'fromUnicode', { addr: shown });
    if (from && from.name && /@/.test(from.name)) {
      var nm = /([^\s<>"]+@[^\s<>"]+)/.exec(from.name);
      if (nm && low(nm[1]) !== low(from.address)) add('fix', 'nameHasAddr', { shown: nm[1], addr: shown });
    }

    // --- Reply-To and Return-Path -------------------------------------------
    if (replyTo && replyTo.domain && from && from.domain && replyTo.org !== from.org) {
      var replyOk = OFFICIAL_SENDERS.indexOf(replyTo.domain) >= 0 || under(replyTo.domain, 'shopify.com');
      if (!replyOk) add(senderKind === 'shopify' || senderKind === 'brand' || FREE_MAIL.indexOf(replyTo.org) >= 0 ? 'fix' : 'check', 'replyTo', { reply: replyTo.address, from: from.address });
    }

    // --- Signature (Authentication-Results) ---------------------------------
    if (!hasHeaders) add('info', 'noHeaders');
    else if (!auth) add('info', 'noAuth');
    else {
      var fromDom = from ? from.domain : '', fromOrg = from ? from.org : '';
      var aligned = auth.dkim.filter(function (k) { return k.result === 'pass' && k.domain && orgDomain(k.domain) === fromOrg; });
      var dmarcRes = auth.dmarc ? auth.dmarc.result : null;
      if (senderKind === 'shopify' || senderKind === 'brand') {
        if (dmarcRes === 'pass' || aligned.length) add('ok', 'authPass', { dom: aligned.length ? aligned[0].domain : fromDom });
        else if (dmarcRes === 'fail' || auth.dkim.some(function (k) { return k.result === 'fail'; }) || (auth.spf && /fail/.test(auth.spf.result))) add('fix', 'authFailOfficial', { dom: fromDom, dmarc: dmarcRes || '-' });
        else add('check', 'authUnclear', { dom: fromDom });
      } else if (senderKind === 'relay' && (dmarcRes === 'pass' || aligned.length)) add('info', 'authRelay');
      else if (dmarcRes === 'fail') add('fix', 'dmarcFail', { dom: fromDom });
      else if (dmarcRes === 'pass') add('info', 'authPassOther', { dom: fromDom });
      var signers = uniq(auth.dkim.filter(function (k) { return k.result === 'pass' && k.domain; }).map(function (k) { return k.domain; }));
      if (senderKind !== 'shopify' && signers.some(function (s) { return under(s, 'shopify.com') || under(s, 'shopifyemail.com'); }) && senderKind !== 'relay')
        add('check', 'signedByShopifyInfra', { signers: signers.join(', ') });
      if (auth.count > 1) add('info', 'authMany', { n: auth.count });
    }

    // A From line with an official domain and a failing signature is a forgery:
    // do not show the official domain as good news.
    if (F.some(function (f) { return f.key === 'authFailOfficial'; })) F.forEach(function (f) { if (f.key === 'fromShopify' || f.key === 'fromBrand') { f.level = 'info'; f.key += 'Claim'; } });

    // --- Links ---------------------------------------------------------------
    var bad = links.filter(function (l) { return l.cls === 'bad' && l.kind !== 'image'; });
    var stores = links.filter(function (l) { return l.cls === 'store' && l.kind !== 'image'; });
    var others = links.filter(function (l) { return l.cls === 'other' && l.kind !== 'image'; });
    var okLinks = links.filter(function (l) { return l.cls === 'shopify' && l.kind !== 'image'; });
    bad.forEach(function (l) {
      if (l.why === 'hosting') add('fix', 'linkHosting', { host: l.host, what: l.what, url: shorten(l.url) });
      else if (l.why === 'ip') add('fix', 'linkIp', { host: l.host, url: shorten(l.url) });
      else if (l.why === 'punycode') add('fix', 'linkPunycode', { host: l.host, url: shorten(l.url) });
      else add('fix', 'linkLookalike', { host: l.host, url: shorten(l.url) });
    });
    links.forEach(function (l) {
      if (l.kind !== 'link' || !l.label) return;
      var lm = /\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,})(?:[\/\s]|$)/i.exec(l.label);
      if (!lm) return;
      var shownHost = hostOf(/^https?:/i.test(lm[1]) ? lm[1] : 'http://' + lm[1]);
      if (shownHost && orgDomain(shownHost) !== orgDomain(l.host)) add('fix', 'linkMismatch', { shown: l.label.slice(0, 80), host: l.host });
    });
    if (stores.length) add('check', 'linkStore', { hosts: uniq(stores.map(function (l) { return l.host; })).join(', ') });
    if (others.length) {
      var oh = uniq(others.map(function (l) { return l.host; }));
      var lvl = (senderKind === 'shopify' || senderKind === 'brand') ? 'check' : (claimsShopify || brand ? 'check' : 'info');
      add(lvl, 'linkOther', { hosts: oh.slice(0, 8).join(', ') + (oh.length > 8 ? ' …' : ''), n: oh.length });
    }
    if (okLinks.length && !bad.length) add('info', okLinks.some(function (l) { return l.why === 'svc'; }) ? 'linkSvc' : 'linkShopify', { n: okLinks.length });
    var cdnImages = links.filter(function (l) { return l.kind === 'image' && (l.host === 'cdn.shopify.com' || orgDomain(l.host) === 'shopifycdn.com'); });
    if (cdnImages.length && senderKind !== 'shopify') add('info', 'logoProvesNothing');
    if (!links.length && body.trim()) add('info', 'noLinks');

    // --- Lures ---------------------------------------------------------------
    var claim = claimsShopify || !!brand;
    function has(k) { return lures.indexOf(k) >= 0; }
    if (has('code')) add(claim ? 'fix' : 'check', 'lureCode');
    if (has('password')) add(claim ? 'fix' : 'check', 'lurePassword');
    if (has('payout')) add('check', 'lurePayout');
    if (has('collab')) add('check', 'lureCollab');
    if (has('suspend') && has('chargeback')) add('check', 'lureSuspendChargeback');
    else if (has('suspend')) add('check', 'lureSuspend');
    else if (has('chargeback')) add('check', 'lureChargeback');
    if (has('verify') && !has('code') && (has('suspend') || has('chargeback') || has('urgent'))) add('check', 'lureVerify');
    if (has('urgent')) add('check', 'lureUrgent');
    if (has('generic')) add('check', 'lureGeneric');
    if (has('attach')) add('check', 'lureAttach');
    var extEmails = bodyEmails.filter(function (e) {
      var dd = e.split('@')[1]; return !(under(dd, 'shopify.com') || under(dd, 'shopifyemail.com') || (brand && under(dd, brand.org)));
    });
    var freeContacts = extEmails.filter(function (e) { return FREE_MAIL.indexOf(orgDomain(e.split('@')[1])) >= 0; });
    if (claim && freeContacts.length) add('fix', 'contactFree', { emails: freeContacts.slice(0, 3).join(', ') });
    if (phones.length && (has('call') || has('refund') || has('payout') || has('chargeback'))) {
      add(senderKind === 'shopify' || senderKind === 'relay' ? 'fix' : (claim ? 'fix' : 'check'), senderKind === 'shopify' || senderKind === 'relay' ? 'phoneInsideReal' : 'phoneCall', { phones: phones.slice(0, 3).join(', ') });
    }
    if (brand && /triple\s*whale/i.test(brand.name) && (has('call') || phones.length)) add('info', 'tripleWhaleCalls');
    if (has('appalert')) add('info', 'appAlert');
    if (brand && senderKind !== 'brand') add('info', 'tripleWhaleContext');

    // A message whose signature proves it is Shopify (or the app it names) can
    // talk about payouts or deadlines: those topics become information, not
    // warnings. Requests for codes or passwords stay, and so do bad links.
    if (F.some(function (f) { return f.key === 'authPass'; })) {
      F.forEach(function (f) { if (f.level === 'check' && /^lure(Payout|Collab|Suspend|Chargeback|SuspendChargeback|Verify|Urgent|Generic)$/.test(f.key)) f.level = 'info'; });
    }

    // --- Verdict -------------------------------------------------------------
    var fix = F.some(function (f) { return f.level === 'fix'; }), check = F.some(function (f) { return f.level === 'check'; });
    var verdict = fix ? 'fix' : check ? 'check' : (senderKind === 'shopify' || senderKind === 'brand') ? 'ok' : 'info';
    return {
      version: VERSION, verdict: verdict, hasHeaders: hasHeaders, subject: subject, from: from, replyTo: replyTo, returnPath: returnPath,
      senderKind: senderKind, auth: auth, links: links, phones: phones, lures: lures, claimsShopify: claimsShopify, brand: brand ? brand.name : null,
      findings: order(F)
    };
  }
  function shorten(u) { return u.length > 90 ? u.slice(0, 87) + '…' : u; }
  function order(F) { var r = { fix: 0, check: 1, ok: 2, info: 3 }; return F.map(function (f, i) { f.i = i; return f; }).sort(function (a, b) { return r[a.level] - r[b.level] || a.i - b.i; }).map(function (f) { delete f.i; return f; }); }

  // ---------------------------------------------------------------------------
  // 3. Words (English and neutral Spanish)
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      v_fix: 'Treat this as phishing', v_check: 'Do not act from this email: check in your Shopify admin first', v_ok: 'The sender checks out', v_info: 'Nothing points to Shopify here',
      v_fix_d: 'Do not click, reply, call or download anything from it. Forward it to phishing@shopify.com and delete it.',
      v_check_d: 'Some signs need a human look. Open your admin by typing admin.shopify.com yourself (never through the email) and see whether the same notice is there.',
      v_ok_d: 'The address and the signature belong to the sender it claims. Even so, open your admin by typing the address yourself before you do what it asks.',
      v_info_d: 'This message does not say it comes from Shopify or a known Shopify app. The general checks below still apply.',
      sender: 'Sender', subject: 'Subject', sig: 'Signature', links: 'Links', none: 'none',
      nofrom: ['No sender found', 'Paste the whole message with its headers. In Gmail: the three dots, "Show original", copy everything. In Outlook: File, Properties, "Internet headers", plus the body.'],
      fromShopify: ['Sent from {addr}, an official Shopify domain', 'Shopify says it only sends email from @shopify.com, @email.shopify.com, @em.shopify.com and @shopify-billpay.melio.com. A From line can be faked, so the signature check below matters.'],
      fromRelay: ['Sent through Shopify by a store: {addr}', 'shopifyemail.com is the address Shopify uses for emails that stores send to their customers. It is real Shopify infrastructure, but whoever runs that store wrote the words. It is not Shopify staff talking to you.', 'Treat any request inside it (call, pay, verify) as coming from a stranger store.'],
      fromBrand: ['Sent from {addr}, the domain {brand} says it uses', '{brand} says its email always comes from its own domain. Check the signature below.'],
      fromFree: ['It says it is {who}, but it comes from a free mailbox: {addr}', 'Shopify says emails from public services such as Gmail, Yahoo, Apple Mail or Hotmail are not from Shopify and should be treated as phishing. Merchants have reported exactly this pattern on the Shopify Community.', 'Forward it to phishing@shopify.com and delete it.'],
      fromLookalike: ['The sender borrows the Shopify name: {addr}', '{dom} is not one of Shopify\'s sending domains. Look-alike names (shopify plus a word, letters swapped) are the oldest trick.', 'Forward it to phishing@shopify.com and delete it.'],
      fromNotShopify: ['It talks about Shopify but comes from {dom}', 'Shopify sends only from its own domains. A partner or app can write about Shopify, but then it must not ask for anything Shopify would.', 'If it asks for a code, a password, bank details or a payment, ignore it and check in your admin.'],
      fromNotBrand: ['It says it is {brand}, but comes from {addr}', '{brand} says anything from it always comes from an @{org} address and that anything else should be treated as suspicious.', 'Do not click or reply. Report it to {brand} through its website, typed by hand.'],
      noClaim: ['Sender: {addr}', 'The message does not claim to be Shopify or a known Shopify app.'],
      fromUnicode: ['The sender address has unusual characters: {addr}', 'Shopify\'s own guide says to be careful with unusual characters in the address. Letters from other alphabets can look identical to Latin ones.'],
      nameHasAddr: ['The display name shows another address: {shown}', 'The name shown in your inbox contains an email address that is not the real sender ({addr}). This is done to make a stranger look official.'],
      replyTo: ['Your reply would go somewhere else: {reply}', 'The message comes from {from}, but replies go to another address. Real notices do not need you to write to a different mailbox.', 'Do not reply. If you must answer, start a new email to an address you already know.'],
      noHeaders: ['No headers: the signature cannot be checked', 'With only the text, Carnada can judge links and wording but not who really sent it. In Gmail use "Show original"; in Outlook, File, Properties, "Internet headers".'],
      noAuth: ['No Authentication-Results header', 'Your mail provider normally adds it. Without it the signature cannot be read. Copy the full original message, not a forwarded copy.'],
      authPass: ['The signature belongs to {dom}', 'Your mail provider checked it (DMARC or an aligned DKIM signature passed). The message really left that domain.'],
      authFailOfficial: ['It claims to be {dom}, but the signature fails (DMARC: {dmarc})', 'The real domain did not sign this message. Someone typed an official address in the From line.', 'Forward it to phishing@shopify.com and delete it.'],
      authUnclear: ['The signature does not confirm {dom}', 'Your provider did not record a pass for that domain. Real Shopify mail is signed. Treat it with care.'],
      dmarcFail: ['DMARC fails for {dom}', 'The sender domain says how to verify its mail, and this message did not pass.'],
      authPassOther: ['The signature belongs to {dom}', 'This proves who sent it, not that they are honest: anyone can sign mail for a domain they bought.'],
      signedByShopifyInfra: ['Shopify\'s systems signed it ({signers}), but the From is not Shopify', 'Shopify sends mail for stores and apps. A real Shopify signature only means the message passed through Shopify, not that Shopify wrote it.'],
      authRelay: ['Shopify\'s store mail system signed it', 'It really went through Shopify. That says nothing about who wrote it: any store owner can.'],
      fromShopifyClaim: ['The From line says {addr}', 'That is an official Shopify domain, but anyone can type it in the From line. The signature decides, and here it fails.'],
      fromBrandClaim: ['The From line says {addr}', 'Anyone can type that in the From line. The signature decides, and here it fails.'],
      authMany: ['{n} Authentication-Results headers', 'Carnada trusts only the top one, the one your own provider added. Lower ones can be written by the sender.'],
      linkHosting: ['A link goes to {what}, not to Shopify: {host}', 'Anyone can put a page there in a minute. A recent fake "Shopify Account Security" email sent merchants to a page on Amazon S3 that opened a look-alike login.', 'Do not open it. Type admin.shopify.com yourself.'],
      linkIp: ['A link goes to a bare IP address: {host}', 'Real services use names, not numbers.'],
      linkPunycode: ['A link uses a disguised name: {host}', 'Names that start with xn-- are written with other alphabets and can imitate a real name letter by letter.'],
      linkLookalike: ['A link imitates Shopify: {host}', 'It uses the Shopify name but it is not a Shopify domain. This is where fake login pages live.', 'Do not open it. Type admin.shopify.com yourself.'],
      linkMismatch: ['The link text says one thing and goes to another: "{shown}" goes to {host}', 'What you see is not where the click takes you.'],
      linkStore: ['A link goes to a store on Shopify, not to Shopify: {hosts}', 'Addresses ending in myshopify.com are shops. Anyone can open one, including the sender of a fake.'],
      linkOther: ['{n} link host(s) outside Shopify: {hosts}', 'Not wrong by itself (apps and partners link to their own sites), but a message about your Shopify account should send you to Shopify.'],
      linkSvc: ['Links go to Shopify (including shopifysvc.com)', 'Shopify says links in its emails can use shopifysvc.com, its email sending service, and that this domain is safe.'],
      linkShopify: ['Links go to Shopify domains', 'Still, the safest habit is to open your admin by typing the address.'],
      logoProvesNothing: ['The images come from Shopify\'s CDN, which proves nothing', 'Anyone can link to a logo stored on cdn.shopify.com. A fake recently did exactly that.'],
      noLinks: ['No links in the text', 'If the message asks you to reply or call instead, that is the trap to watch.'],
      lureCode: ['It asks for a verification or two-step code', 'Shopify lists requests for two-step codes among phishing signs. A code you did not ask for means someone is trying to sign in as you.', 'Never share it. Change your password and check your sign-in methods.'],
      lurePassword: ['It asks you to enter or reset a password', 'Even a request to type your email and reset your password can be dangerous, says Shopify.'],
      lurePayout: ['It talks about payouts or bank details', 'Payout and bank changes are what attackers want most. Check Settings, Payments in your admin, and the staff list, never through a link.'],
      lureCollab: ['It talks about collaborator or staff access', 'A partner needs your 4-digit collaborator request code (Settings, Users, Security). Give it only to someone you asked to work with. Shopify does not let you transfer store ownership to a collaborator. You can generate a new code at any time; old codes stop working.'],
      lureSuspendChargeback: ['Chargeback plus suspension: the script of a known scam', 'The fake "Shopify Account Security" email of October 2026 opened with a chargeback and said the account was "suspended pending verification".'],
      lureSuspend: ['It threatens to suspend or close your store', 'Reported fakes threaten to take the store offline. Check whether your admin shows any notice.'],
      lureChargeback: ['It talks about a chargeback or dispute', 'Real disputes are listed in your admin under the order. Check there, not in the email.'],
      lureVerify: ['It asks you to verify your account or send documents', 'Combined with pressure, this is how fake verification pages collect logins and IDs.'],
      lureUrgent: ['It sets a deadline or pushes you to act now', 'Shopify lists urgent or threatening language among phishing signs.'],
      lureGeneric: ['It does not know your name: "Dear store owner"', 'Shopify lists vague greetings such as "Dear account holder" among phishing signs.'],
      lureAttach: ['It mentions an attached file of a risky type', 'Web pages (.html), archives and scripts sent as attachments are a common way to deliver fake logins.'],
      contactFree: ['It asks you to write to a free mailbox: {emails}', 'Shopify support does not work from Gmail or similar. Real reported fakes sent merchants to Gmail "specialists".'],
      phoneInsideReal: ['A phone number inside a message that went through Shopify: {phones}', 'Scammers abuse Shopify\'s real notification system: they create an order or a store and put their "support" number in it. The message is real; the words are theirs.', 'Do not call. Look up the order in your own admin.'],
      phoneCall: ['It asks you to call a number: {phones}', 'Fake refund and support scams move you to the phone, where no link checker can help.', 'Do not call. Contact Shopify Support from help.shopify.com, typed by hand.'],
      tripleWhaleCalls: ['About phone calls', 'Triple Whale says it will never call you without proper notification from your Triple Whale point of contact.'],
      appAlert: ['A notice about app activity or a paused app', 'On 3 December 2026 Shopify announced emails that alert merchants to suspicious app activity, and that custom apps unused for more than 180 days will be paused (reactivated with one click in the Dev Dashboard). Real ones come from Shopify domains; check them in your admin, never through a link.'],
      tripleWhaleContext: ['Why this matters now', 'Triple Whale reported that the attacker behind its October breach also reached its CRM (found 2 December 2026) and has started emailing merchant contacts.'],
      steps: 'What to do', s1: 'Do not click, reply, call or download anything from this message.', s2: 'Open your admin by typing admin.shopify.com in the browser.', s3: 'Forward the message to phishing@shopify.com.',
      s4: 'If you already clicked or typed anything: change your Shopify password, turn on two-step authentication, and contact Shopify Support.',
      level: { fix: 'DANGER', check: 'CHECK', ok: 'OK', info: 'INFO' }
    },
    es: {
      v_fix: 'Trátalo como phishing', v_check: 'No actúes desde este correo: revisa primero tu panel de Shopify', v_ok: 'El remitente es quien dice ser', v_info: 'Nada aquí apunta a Shopify',
      v_fix_d: 'No hagas clic, no respondas, no llames ni descargues nada. Reenvíalo a phishing@shopify.com y bórralo.',
      v_check_d: 'Hay señales que merecen una mirada humana. Abre tu panel escribiendo tú mismo admin.shopify.com (nunca desde el correo) y mira si el mismo aviso está ahí.',
      v_ok_d: 'La dirección y la firma pertenecen a quien dice ser. Aun así, abre tu panel escribiendo la dirección antes de hacer lo que pide.',
      v_info_d: 'Este mensaje no dice venir de Shopify ni de una app conocida de Shopify. Las revisiones generales siguen valiendo.',
      sender: 'Remitente', subject: 'Asunto', sig: 'Firma', links: 'Enlaces', none: 'ninguno',
      nofrom: ['No se encontró el remitente', 'Pega el mensaje completo con sus cabeceras. En Gmail: los tres puntos, «Mostrar original», copia todo. En Outlook: Archivo, Propiedades, «Encabezados de Internet», más el cuerpo.'],
      fromShopify: ['Enviado desde {addr}, un dominio oficial de Shopify', 'Shopify dice que solo envía correos desde @shopify.com, @email.shopify.com, @em.shopify.com y @shopify-billpay.melio.com. La línea «De» se puede falsificar, por eso importa la firma de abajo.'],
      fromRelay: ['Enviado a través de Shopify por una tienda: {addr}', 'shopifyemail.com es la dirección que Shopify usa para los correos que las tiendas envían a sus clientes. Es infraestructura real de Shopify, pero las palabras las escribió quien maneja esa tienda. No es el personal de Shopify hablándote.', 'Trata cualquier pedido que traiga (llamar, pagar, verificar) como si viniera de una tienda desconocida.'],
      fromBrand: ['Enviado desde {addr}, el dominio que {brand} dice usar', '{brand} dice que sus correos siempre salen de su propio dominio. Revisa la firma más abajo.'],
      fromFree: ['Dice ser {who}, pero viene de un buzón gratuito: {addr}', 'Shopify dice que los correos de servicios públicos como Gmail, Yahoo, Apple Mail o Hotmail no son de Shopify y deben tratarse como phishing. Comerciantes han denunciado exactamente este patrón en la comunidad de Shopify.', 'Reenvíalo a phishing@shopify.com y bórralo.'],
      fromLookalike: ['El remitente toma prestado el nombre de Shopify: {addr}', '{dom} no es uno de los dominios desde los que envía Shopify. Los nombres parecidos (shopify más una palabra, letras cambiadas) son el truco más antiguo.', 'Reenvíalo a phishing@shopify.com y bórralo.'],
      fromNotShopify: ['Habla de Shopify pero viene de {dom}', 'Shopify envía solo desde sus dominios. Un socio o una app puede escribir sobre Shopify, pero entonces no debe pedirte lo que pediría Shopify.', 'Si pide un código, una contraseña, datos bancarios o un pago, ignóralo y revisa tu panel.'],
      fromNotBrand: ['Dice ser {brand}, pero viene de {addr}', '{brand} dice que todo lo suyo llega siempre desde una dirección @{org} y que cualquier otra cosa debe tratarse como sospechosa.', 'No hagas clic ni respondas. Avisa a {brand} desde su web, escrita a mano.'],
      noClaim: ['Remitente: {addr}', 'El mensaje no dice ser de Shopify ni de una app conocida de Shopify.'],
      fromUnicode: ['La dirección del remitente tiene caracteres raros: {addr}', 'La guía de Shopify pide desconfiar de caracteres inusuales en la dirección. Letras de otros alfabetos pueden verse idénticas a las latinas.'],
      nameHasAddr: ['El nombre visible muestra otra dirección: {shown}', 'El nombre que ves en la bandeja contiene un correo que no es el remitente real ({addr}). Se hace para que un desconocido parezca oficial.'],
      replyTo: ['Tu respuesta iría a otro lugar: {reply}', 'El mensaje viene de {from}, pero las respuestas van a otra dirección. Los avisos reales no necesitan que escribas a otro buzón.', 'No respondas. Si tienes que contestar, escribe un correo nuevo a una dirección que ya conozcas.'],
      noHeaders: ['Sin cabeceras: no se puede revisar la firma', 'Con solo el texto, Carnada puede juzgar enlaces y palabras, pero no quién lo envió de verdad. En Gmail usa «Mostrar original»; en Outlook, Archivo, Propiedades, «Encabezados de Internet».'],
      noAuth: ['No hay cabecera Authentication-Results', 'Tu proveedor de correo suele agregarla. Sin ella no se puede leer la firma. Copia el mensaje original completo, no un reenvío.'],
      authPass: ['La firma pertenece a {dom}', 'Tu proveedor de correo la comprobó (pasó DMARC o una firma DKIM alineada). El mensaje salió de verdad de ese dominio.'],
      authFailOfficial: ['Dice ser {dom}, pero la firma falla (DMARC: {dmarc})', 'El dominio real no firmó este mensaje. Alguien escribió una dirección oficial en la línea «De».', 'Reenvíalo a phishing@shopify.com y bórralo.'],
      authUnclear: ['La firma no confirma {dom}', 'Tu proveedor no registró un resultado correcto para ese dominio. El correo real de Shopify va firmado. Trátalo con cuidado.'],
      dmarcFail: ['DMARC falla para {dom}', 'El dominio del remitente indica cómo verificar su correo, y este mensaje no lo cumplió.'],
      authPassOther: ['La firma pertenece a {dom}', 'Eso prueba quién lo envió, no que sea honesto: cualquiera puede firmar correo de un dominio que compró.'],
      signedByShopifyInfra: ['Lo firmaron los sistemas de Shopify ({signers}), pero el remitente no es Shopify', 'Shopify envía correo en nombre de tiendas y apps. Una firma real de Shopify solo significa que el mensaje pasó por Shopify, no que Shopify lo escribiera.'],
      authRelay: ['Lo firmó el sistema de correo de tiendas de Shopify', 'Pasó de verdad por Shopify. Eso no dice nada sobre quién lo escribió: puede ser cualquier dueño de tienda.'],
      fromShopifyClaim: ['La línea «De» dice {addr}', 'Es un dominio oficial de Shopify, pero cualquiera puede escribirlo en la línea «De». La firma decide, y aquí falla.'],
      fromBrandClaim: ['La línea «De» dice {addr}', 'Cualquiera puede escribir eso en la línea «De». La firma decide, y aquí falla.'],
      authMany: ['{n} cabeceras Authentication-Results', 'Carnada solo confía en la de más arriba, la que agregó tu propio proveedor. Las de abajo las puede escribir el remitente.'],
      linkHosting: ['Un enlace lleva a {what}, no a Shopify: {host}', 'Cualquiera puede subir una página ahí en un minuto. Un correo falso reciente de «Shopify Account Security» mandaba a los comerciantes a una página en Amazon S3 que abría un inicio de sesión imitado.', 'No lo abras. Escribe tú mismo admin.shopify.com.'],
      linkIp: ['Un enlace lleva a una dirección IP: {host}', 'Los servicios reales usan nombres, no números.'],
      linkPunycode: ['Un enlace usa un nombre disfrazado: {host}', 'Los nombres que empiezan por xn-- están escritos con otros alfabetos y pueden imitar un nombre real letra por letra.'],
      linkLookalike: ['Un enlace imita a Shopify: {host}', 'Usa el nombre de Shopify pero no es un dominio de Shopify. Ahí viven las páginas de inicio de sesión falsas.', 'No lo abras. Escribe tú mismo admin.shopify.com.'],
      linkMismatch: ['El texto del enlace dice una cosa y lleva a otra: «{shown}» lleva a {host}', 'Lo que ves no es adonde te lleva el clic.'],
      linkStore: ['Un enlace lleva a una tienda en Shopify, no a Shopify: {hosts}', 'Las direcciones que terminan en myshopify.com son tiendas. Cualquiera puede abrir una, también quien envía un correo falso.'],
      linkOther: ['{n} dominio(s) de enlaces fuera de Shopify: {hosts}', 'No es malo por sí solo (las apps y los socios enlazan a sus webs), pero un mensaje sobre tu cuenta de Shopify debería llevarte a Shopify.'],
      linkSvc: ['Los enlaces van a Shopify (incluido shopifysvc.com)', 'Shopify dice que los enlaces de sus correos pueden usar shopifysvc.com, su servicio de envío, y que ese dominio es seguro.'],
      linkShopify: ['Los enlaces van a dominios de Shopify', 'Aun así, la costumbre más segura es abrir el panel escribiendo la dirección.'],
      logoProvesNothing: ['Las imágenes vienen del CDN de Shopify, y eso no prueba nada', 'Cualquiera puede enlazar un logo guardado en cdn.shopify.com. Un correo falso reciente hizo exactamente eso.'],
      noLinks: ['No hay enlaces en el texto', 'Si el mensaje pide que respondas o llames, esa es la trampa que hay que vigilar.'],
      lureCode: ['Pide un código de verificación o de dos pasos', 'Shopify incluye los pedidos de códigos de dos pasos entre las señales de phishing. Un código que no pediste significa que alguien intenta entrar como tú.', 'Nunca lo compartas. Cambia tu contraseña y revisa tus métodos de inicio de sesión.'],
      lurePassword: ['Pide que escribas o restablezcas una contraseña', 'Incluso pedirte que escribas tu correo y restablezcas la contraseña puede ser peligroso, dice Shopify.'],
      lurePayout: ['Habla de pagos o datos bancarios', 'Los cambios de pagos y de cuenta bancaria son lo que más buscan los atacantes. Revisa Configuración, Pagos en tu panel y la lista de personal, nunca desde un enlace.'],
      lureCollab: ['Habla de acceso de colaborador o de personal', 'Un socio necesita tu código de solicitud de colaborador de 4 dígitos (Configuración, Usuarios, Seguridad). Dáselo solo a alguien a quien tú pediste trabajar. Shopify no permite transferir la propiedad de la tienda a un colaborador. Puedes generar un código nuevo cuando quieras; los anteriores dejan de servir.'],
      lureSuspendChargeback: ['Contracargo más suspensión: el guion de una estafa conocida', 'El correo falso de «Shopify Account Security» de octubre de 2026 empezaba con un contracargo y decía que la cuenta estaba «suspended pending verification».'],
      lureSuspend: ['Amenaza con suspender o cerrar tu tienda', 'Los correos falsos denunciados amenazan con desconectar la tienda. Revisa si tu panel muestra algún aviso.'],
      lureChargeback: ['Habla de un contracargo o una disputa', 'Las disputas reales aparecen en tu panel, dentro del pedido. Revisa ahí, no en el correo.'],
      lureVerify: ['Pide verificar tu cuenta o enviar documentos', 'Junto con la presión, así es como las páginas de verificación falsas recogen accesos y documentos de identidad.'],
      lureUrgent: ['Pone un plazo o te apura a actuar ya', 'Shopify incluye el lenguaje urgente o amenazante entre las señales de phishing.'],
      lureGeneric: ['No sabe tu nombre: «Estimado propietario»', 'Shopify incluye los saludos vagos, como «Dear account holder», entre las señales de phishing.'],
      lureAttach: ['Menciona un archivo adjunto de un tipo riesgoso', 'Las páginas web (.html), los archivos comprimidos y los scripts adjuntos son una vía habitual para entregar inicios de sesión falsos.'],
      contactFree: ['Pide que escribas a un buzón gratuito: {emails}', 'El soporte de Shopify no trabaja desde Gmail ni servicios parecidos. Correos falsos denunciados mandaban a los comerciantes a «especialistas» en Gmail.'],
      phoneInsideReal: ['Un número de teléfono dentro de un mensaje que pasó por Shopify: {phones}', 'Los estafadores abusan del sistema real de notificaciones de Shopify: crean un pedido o una tienda y ponen ahí su número de «soporte». El mensaje es real; las palabras son suyas.', 'No llames. Busca el pedido en tu propio panel.'],
      phoneCall: ['Pide que llames a un número: {phones}', 'Las estafas de reembolsos y soporte falsos te llevan al teléfono, donde ningún revisor de enlaces puede ayudarte.', 'No llames. Contacta al soporte de Shopify desde help.shopify.com, escrito a mano.'],
      tripleWhaleCalls: ['Sobre las llamadas', 'Triple Whale dice que nunca te llamará sin un aviso previo de tu contacto en Triple Whale.'],
      appAlert: ['Un aviso sobre actividad de apps o una app pausada', 'El 3 de diciembre de 2026 Shopify anunció correos que avisan a los comerciantes de actividad sospechosa de apps, y que las apps personalizadas sin uso por más de 180 días se pausarán (se reactivan con un clic en el Dev Dashboard). Los reales vienen de dominios de Shopify; revísalos en tu panel, nunca desde un enlace.'],
      tripleWhaleContext: ['Por qué importa ahora', 'Triple Whale informó que el atacante de su brecha de octubre también entró a su CRM (lo descubrió el 2 de diciembre de 2026) y ya empezó a escribir a contactos de comerciantes.'],
      steps: 'Qué hacer', s1: 'No hagas clic, no respondas, no llames ni descargues nada de este mensaje.', s2: 'Abre tu panel escribiendo admin.shopify.com en el navegador.', s3: 'Reenvía el mensaje a phishing@shopify.com.',
      s4: 'Si ya hiciste clic o escribiste algo: cambia tu contraseña de Shopify, activa la autenticación en dos pasos y contacta al soporte de Shopify.',
      level: { fix: 'PELIGRO', check: 'REVISAR', ok: 'BIEN', info: 'INFO' }
    }
  };

  function words(f, lang) {
    var L = T[lang] || T.en, w = L[f.key] || T.en[f.key] || [f.key, ''];
    return { title: fmt(w[0], f.vars), detail: fmt(w[1] || '', f.vars), fix: w[2] ? fmt(w[2], f.vars) : '' };
  }
  function verdictText(r, lang) { var L = T[lang] || T.en; return { title: L['v_' + r.verdict], detail: L['v_' + r.verdict + '_d'] }; }
  function steps(r, lang) { var L = T[lang] || T.en; return r.verdict === 'fix' || r.verdict === 'check' ? [L.s1, L.s2, L.s3, L.s4] : [L.s2]; }

  function toText(r, lang) {
    var L = T[lang] || T.en, v = verdictText(r, lang), out = [];
    out.push('Carnada ' + VERSION);
    if (r.from && r.from.address) out.push(L.sender + ': ' + (r.from.name ? r.from.name + ' <' + r.from.address + '>' : r.from.address));
    if (r.subject) out.push(L.subject + ': ' + r.subject);
    out.push('', '>> ' + v.title, '   ' + v.detail, '');
    r.findings.forEach(function (f) {
      var w = words(f, lang), tag = ('[' + L.level[f.level] + ']' + '          ').slice(0, 11);
      out.push(tag + w.title);
      if (w.detail) out.push('           ' + w.detail);
      if (w.fix) out.push('           -> ' + w.fix);
    });
    out.push('', L.steps + ':');
    steps(r, lang).forEach(function (s, i) { out.push('  ' + (i + 1) + '. ' + s); });
    return out.join('\n');
  }

  // ---------------------------------------------------------------------------
  // 4. Invented examples (every address and number is made up)
  // ---------------------------------------------------------------------------
  var DEMOS = {
    suspended: [
      'Return-Path: <bounce@mailer-87.example.net>',
      'Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=mailer-87.example.net; dkim=none; dmarc=fail (p=REJECT) header.from=shopify.com',
      'From: "Shopify Account Security" <security@shopify.com>',
      'Reply-To: shopify.merchant.review@gmail.com',
      'To: owner@example.com',
      'Subject: Action required: your store is suspended pending verification',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p><img src="https://cdn.shopify.com/s/files/1/logo.png"></p>',
      '<p>Dear store owner,</p><p>A chargeback was filed on a payment associated with your store. Your account is suspended pending verification.</p>',
      '<p>Complete verification within 24 hours or your store will be taken offline.</p>',
      '<p><a href="https://demo-bucket-1234.s3.amazonaws.com/verify.html">Continue to verification</a></p>',
      '<p>Shopify Account Security</p>'
    ].join('\n'),
    gmail: [
      'From: Shopify Legal Team <shopify.compliance.desk@gmail.com>',
      'Subject: Final Deadline Approaching',
      '',
      'Dear Store Owner,',
      'We have made multiple attempts to contact you regarding unresolved compliance issues within your Shopify store.',
      'Contact our specialist partner at priority.store.help@gmail.com now. This is your last opportunity. Do not delay.'
    ].join('\n'),
    collaborator: [
      'Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=shopify-partners-desk.example; dkim=pass header.d=shopify-partners-desk.example; dmarc=pass header.from=shopify-partners-desk.example',
      'From: Shopify Partner Support <partners@shopify-partners-desk.example>',
      'Subject: Your theme needs an urgent fix',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Hello,',
      'Our review found an error in your theme that will block checkout. To fix it, reply with your collaborator request code (Settings > Users > Security) within 48 hours.',
      'Review the issue here: https://shopify-partners-desk.example/review?store=demo'
    ].join('\n'),
    triplewhale: [
      'Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=tw-notify.example; dkim=pass header.d=tw-notify.example; dmarc=pass header.from=tw-notify.example',
      'From: Triple Whale Security <security@tw-notify.example>',
      'Subject: Re-connect your store after the security incident',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Hi,</p><p>As part of our security incident response, please re-authorize your Shopify store and confirm your two-step verification code.</p>',
      '<p><a href="https://triplewhale-secure.example/reconnect">https://app.triplewhale.com/reconnect</a></p>',
      '<p>Questions? Call our security line at +1 (555) 010-4477.</p>'
    ].join('\n'),
    refund: [
      'Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=shopifyemail.com; dkim=pass header.d=shopifyemail.com; dmarc=pass header.from=shopifyemail.com',
      'From: My Store <store+48213@shopifyemail.com>',
      'Subject: Order #1043 confirmed',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Thank you for your purchase! Premium PC protection plan, 1 year: $339.96',
      'If you did not authorize this charge, call our refund desk at +1 (555) 010-2389 within 24 hours to cancel.',
      'Ship to: CALL +1 (555) 010-2389 FOR REFUND'
    ].join('\n'),
    real: [
      'Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=email.shopify.com; dkim=pass header.d=shopify.com; dmarc=pass header.from=email.shopify.com',
      'From: Shopify <mailer@email.shopify.com>',
      'Subject: Your monthly store summary',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Hi Ana,</p><p>Here is how your store did last month.</p>',
      '<p><a href="https://click.shopifysvc.com/ls/click?upn=demo">View your report</a></p>',
      '<p><a href="https://help.shopify.com/en/manual">Help Center</a></p>'
    ].join('\n')
  };

  return { VERSION: VERSION, analyze: analyze, toText: toText, words: words, verdictText: verdictText, steps: steps, T: T, DEMOS: DEMOS,
    _: { orgDomain: orgDomain, borrowsShopify: borrowsShopify, parseAddress: parseAddress, parseAuth: parseAuth, parseHeaders: parseHeaders, findLinks: findLinks, classifyHost: classifyHost, findPhones: findPhones, decodeWords: decodeWords, decodeBody: decodeBody } };
});

if (typeof module === 'object' && module.exports && typeof require === 'function' && require.main === module) {
  var C = module.exports, fs = require('fs');
  var args = process.argv.slice(2), lang = 'en', json = false, demo = null, file = null;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') lang = args[++i] || 'en';
    else if (a === '--json') json = true;
    else if (a === '--demo') demo = args[++i];
    else if (a === '-h' || a === '--help') {
      console.log([
        'Usage: node carnada.js [message.eml | -] [--lang es] [--json]',
        '       node carnada.js --demo ' + Object.keys(C.DEMOS).join('|'),
        'Reads an email that claims to come from Shopify (or a Shopify app): sender, signature, links and lures.',
        'Exit code 1 when it looks like phishing, 0 otherwise, 2 for bad input. Nothing is sent anywhere.'
      ].join('\n'));
      process.exit(0);
    } else file = a;
  }
  var text = '';
  if (demo) {
    if (!C.DEMOS[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(C.DEMOS).join(', ')); process.exit(2); }
    text = C.DEMOS[demo];
  } else if (file && file !== '-') {
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { console.error('Cannot read ' + file + ': ' + e.message); process.exit(2); }
  } else if (file === '-' || !process.stdin.isTTY) {
    text = fs.readFileSync(0, 'utf8');
  } else { console.error('Pass a saved email (.eml), pipe it in, or try --demo suspended. --help for options.'); process.exit(2); }
  if (!text.trim()) { console.error('The message is empty.'); process.exit(2); }
  var r = C.analyze(text);
  if (json) console.log(JSON.stringify(r, null, 2)); else console.log(C.toText(r, lang));
  process.exit(r.verdict === 'fix' ? 1 : 0);
}
