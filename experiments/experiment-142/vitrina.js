#!/usr/bin/env node
/* Vitrina 1.0.0 — is a page meant for one customer being kept in a shared copy and shown to the next one?
   Reads response headers (curl, browser tools or a HAR file). Works offline, no dependencies, MIT. */
(function (root) {
  'use strict';
  var VERSION = '1.0.0';
  // LiteSpeed Cache for WordPress: CVE-2026-93389 affects versions up to 7.9.1; the 7.9.6 changelog (28 Dec 2026) fixes guest checkout details in the public cache.
  var LS_CVE = '7.9.2', LS_GUEST = '7.9.6';
  var TYPES = ['account', 'cart', 'checkout', 'api', 'other', 'public'];

  /* ---------- reading what people paste ---------- */
  function add(h, name, value) { name = name.toLowerCase(); if (name === '__proto__') return; if (!Object.prototype.hasOwnProperty.call(h, name)) h[name] = []; h[name].push(value.trim()); }
  function get(h, name) { return (h[name] || []).join(', '); }
  var NAME = /^[A-Za-z][A-Za-z0-9-]*$/;

  // One paste may hold several responses (redirects with curl -L). Each becomes { status, headers }.
  function parseHeaders(text) {
    var out = [], cur = null, inRequest = false;
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var open = function (status) { cur = { status: status, headers: {} }; out.push(cur); };
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], m;
      if (/^\s*[>*{}]/.test(line)) continue;              // curl -v: request lines and notes
      line = line.replace(/^\s*<\s?(?=\S)/, '').trim();   // curl -v: response lines
      if (!line) continue;
      if (/^(request headers|encabezados de (la )?solicitud|cabeceras de (la )?(solicitud|petición))/i.test(line)) { inRequest = true; continue; }
      if (/^(response headers|encabezados de (la )?respuesta|cabeceras de (la )?respuesta|general$)/i.test(line)) { inRequest = false; continue; }
      if ((m = line.match(/^HTTP\/[\d.]+\s+(\d{3})/i))) { inRequest = false; open(+m[1]); continue; }
      if (inRequest) continue;
      if (/^(GET|POST|HEAD|PUT|OPTIONS) \S+ HTTP\//i.test(line)) { inRequest = true; continue; }
      if ((m = line.match(/^:?status(?: code)?\s*:?\s*(\d{3})\b/i)) || (/^:?status(?: code)?:?$/i.test(line) && (m = (lines[i + 1] || '').trim().match(/^(\d{3})\b/)) && ++i)) {
        if (cur && !cur.status) cur.status = +m[1]; else if (!cur) open(+m[1]);
        continue;
      }
      if (line[0] === ':') continue;                      // HTTP/2 pseudo headers
      var c = line.indexOf(':'), name = null, value = null;
      if (c > 0 && NAME.test(line.slice(0, c))) {
        name = line.slice(0, c); value = line.slice(c + 1).trim();
        if (!value && /:$/.test(line) && lines[i + 1] != null && !/^[A-Za-z0-9-]+:/.test(lines[i + 1].trim())) value = lines[++i].trim();
      } else if (c < 0 && NAME.test(line) && (/-/.test(line) || /^(age|vary|expires|via|etag|date|server|location|pragma)$/i.test(line)) && lines[i + 1] != null && lines[i + 1].trim()) {
        name = line; value = lines[++i].trim();           // name on one line, value on the next
      }
      if (!name) continue;
      if (!cur) open(null);
      add(cur.headers, name, value || '');
    }
    return out.filter(function (r) { return r.status || Object.keys(r.headers).length; });
  }

  // Comma-separated directives, respecting quotes: no-cache="a, b"
  function directives(value) {
    var o = {}, re = /([A-Za-z0-9_-]+)(?:\s*=\s*("[^"]*"|[^,;\s]*))?/g, m;
    while ((m = re.exec(value || ''))) o[m[1].toLowerCase()] = m[2] == null ? true : m[2].replace(/^"|"$/g, '');
    return o;
  }
  function seconds(v) { return typeof v === 'string' && /^\d+$/.test(v) ? +v : null; }

  /* ---------- who may keep a copy ---------- */
  // protect: a shared cache must not store it. invite: it is told it may. allow: a lifetime without "private".
  // revalidate: stored, but checked with the site every time. silent: nothing said, the cache decides.
  function policyOf(d) {
    if (d['no-store'] || d.private === true) return 'protect';
    var s = seconds(d['s-maxage']), m = seconds(d['max-age']);
    if (s === 0 || (d['no-cache'] === true) || (s == null && m === 0)) return 'revalidate';
    if (d.public || s > 0) return 'invite';
    if (m > 0) return 'allow';
    return 'silent';
  }
  var TARGETED = ['cloudflare-cdn-cache-control', 'vercel-cdn-cache-control', 'netlify-cdn-cache-control', 'cdn-cache-control', 'surrogate-control', 'x-litespeed-cache-control'];
  function policy(h) {
    var raw = get(h, 'cache-control'), d = directives(raw), p = policyOf(d);
    if (p === 'silent' && h.expires) {
      var e = Date.parse(h.expires[0]), now = Date.parse(get(h, 'date')) || Date.now();
      p = !isNaN(e) && e > now ? 'allow' : 'revalidate';
    }
    var targeted = null;
    for (var i = 0; i < TARGETED.length && !targeted; i++) {
      var v = get(h, TARGETED[i]); if (!v) continue;
      var t = directives(v), tp = policyOf(t); if (tp === 'silent') continue;
      // max-age in a header written for the shared cache is an instruction to keep it
      targeted = { header: TARGETED[i], value: v, policy: tp === 'allow' ? 'invite' : tp };
    }
    var x = seconds(get(h, 'x-accel-expires'));
    if (!targeted && x != null) targeted = { header: 'x-accel-expires', value: String(x), policy: x > 0 ? 'invite' : 'protect' };
    return { value: raw, own: p, noStore: !!d['no-store'], targeted: targeted, effective: targeted ? targeted.policy : p };
  }

  /* ---------- what each cache says it did ---------- */
  // state: hit (served from a copy) | private (copy kept for one visitor) | stored (a copy was just made) | making (LiteSpeed miss) | no | unknown
  function layers(h) {
    var out = [], put = function (cache, header, state) { out.push({ cache: cache, header: header, value: get(h, header), state: state }); };
    var cf = get(h, 'cf-cache-status').toUpperCase();
    if (cf) put('Cloudflare', 'cf-cache-status',
      /^(HIT|STALE|UPDATING|REVALIDATED)$/.test(cf) ? 'hit'
        // With Set-Cookie still present, Cloudflare answers MISS every time and stores nothing
        : /^(MISS|EXPIRED)$/.test(cf) ? (h['set-cookie'] ? 'no' : 'stored') : /^(DYNAMIC|BYPASS|NONE|UNKNOWN|NONE\/UNKNOWN)$/.test(cf) ? 'no' : 'unknown');
    ['x-litespeed-cache', 'x-qc-cache'].forEach(function (n) {
      var v = get(h, n).toLowerCase(); if (!v) return;
      put(n === 'x-qc-cache' ? 'QUIC.cloud' : 'LiteSpeed', n, /^hit/.test(v) ? (/private/.test(v) ? 'private' : 'hit') : /^miss/.test(v) ? 'making' : 'unknown');
    });
    var vc = get(h, 'x-vercel-cache').toUpperCase();
    if (vc) put('Vercel', 'x-vercel-cache', /^(HIT|STALE|PRERENDER|REVALIDATED)$/.test(vc) ? 'hit' : 'no');
    (h['cache-status'] || []).join(', ').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).forEach(function (member) {
      member = member.trim(); if (!member) return;
      var parts = member.split(';').map(function (s) { return s.trim(); }), name = parts[0].replace(/^"|"$/g, '');
      var on = function (k) { return parts.slice(1).some(function (p) { return p === k || p === k + '=?1'; }); };
      out.push({ cache: name, header: 'cache-status', value: member, state: on('hit') ? 'hit' : on('stored') ? 'stored' : 'no' });
    });
    var seen = { 'cf-cache-status': 1, 'x-litespeed-cache': 1, 'x-qc-cache': 1, 'x-vercel-cache': 1, 'cache-status': 1 };
    var via = (get(h, 'via') + ' ' + get(h, 'server')).toLowerCase();
    Object.keys(h).forEach(function (n) {
      if (seen[n] || !/cache/.test(n) || /control|tag|key|hits|age|expires|date|enabled|object|ttl|vary/.test(n)) return;
      var v = get(h, n), hit = /\bhit\b|_HIT\b|\b(Refresh)?Hit from\b/i.test(v);
      if (!hit && !/\b(miss|bypass|pass|expired|dynamic)\b|_MISS\b/i.test(v)) return;
      var who = /cloudfront/i.test(v + via) ? 'CloudFront' : /^x-kinsta/.test(n) ? 'Kinsta' : /^x-sucuri/.test(n) ? 'Sucuri' : /fastcgi|nginx|proxy/.test(n) ? 'nginx' : /TCP_/.test(v) ? 'Akamai' : /varnish/.test(via) || h['x-varnish'] ? 'Varnish' : n;
      put(who, n, hit ? 'hit' : 'no');
    });
    if (/served .*cache file/i.test(get(h, 'wp-super-cache'))) put('WP Super Cache', 'wp-super-cache', 'hit');
    var age = seconds(get(h, 'age').split(',')[0].trim());
    if (age > 0 && !out.some(function (l) { return l.state === 'hit' || l.state === 'private'; })) put('?', 'age', 'hit');
    return out;
  }

  /* ---------- cookies: only the name is ever kept ---------- */
  function cookies(h) {
    return (h['set-cookie'] || []).map(function (c) { return c.split('=')[0].trim(); }).filter(function (n) { return n && n.length < 200; });
  }
  function isSession(n) { return /^(wp_woocommerce_session_|wordpress_(logged_in_|sec_)?[0-9a-f]{8,}|PHPSESSID$|JSESSIONID$|ASP\.NET_SessionId$|\.AspNet|connect\.sid$|laravel_session$|ci_session$|PrestaShop-|frontend$|OCSESSID$|_session_id$|__Host-.*sess|__Secure-.*sess|SESS?[0-9a-f]{16,}|sess(ion)?(_?id)?$|wfwaf-authcookie)/i.test(n); }
  function mask(n) { return n.replace(/^((?:wp_woocommerce_session_|wordpress_(?:logged_in_|sec_)?|S?SESS(?!ID))).+$/, '$1…'); }

  /* ---------- one response ---------- */
  function newest(a, b) { // -1 when version a is older than b
    var x = a.split('.'), y = b.split('.');
    for (var i = 0; i < 4; i++) { var d = (+x[i] || 0) - (+y[i] || 0); if (d) return d < 0 ? -1 : 1; }
    return 0;
  }
  function inspect(res, type, seen) {
    var h = res.headers, L = layers(h), P = policy(h), names = cookies(h), f = [];
    var by = function (s) { return L.filter(function (l) { return l.state === s; }); };
    var hits = by('hit'), sess = names.filter(isSession).concat(h['cart-token'] ? ['Cart-Token'] : []), personal = type !== 'public';
    var push = function (level, code, data) { f.push({ level: level, code: code, data: data || {} }); };
    var who = function (list) { return list.map(function (l) { return l.cache === '?' ? null : l.cache; }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(' + '); };
    var proof = function (list) { return list.map(function (l) { return l.header + ': ' + l.value; }).join('  ·  '); };

    // Without a normal page there is nothing to judge, unless a cache admits it served a copy
    if (res.status && (res.status >= 300) && !(hits.length && personal)) {
      push('check', res.status === 304 ? 's304' : res.status < 400 ? 'redirect' : 'error', { status: res.status, to: get(h, 'location').split(/[?#]/)[0] });
      return { type: type, status: res.status, layers: L, policy: P, cookies: names.map(mask), findings: f };
    }
    if (hits.length && sess.length) push('fix', 'cookiehit', { cache: who(hits), names: sess.map(mask).join(', '), proof: proof(hits) });
    if (personal) {
      var varies = /(^|[,\s])(cookie|\*)([,\s]|$)/i.test(get(h, 'vary')), harmless = seen === 'other';
      if (hits.length) {
        push(varies || harmless ? 'check' : 'fix', harmless ? 'hitseen' : varies ? 'hitvary' : 'hit', { cache: who(hits), proof: proof(hits) });
        if (P.own === 'protect') push('check', 'ignored', { value: P.value });
      }
      else if (by('stored').length) push('fix', 'stored', { cache: who(by('stored')), proof: proof(by('stored')) });
      else if (by('making').length && !(P.targeted && P.targeted.policy === 'protect')) push('check', 'making', { cache: who(by('making')), proof: proof(by('making')) });
      if (P.targeted && P.own === 'protect' && P.targeted.policy === 'invite') push('fix', 'contradict', { header: P.targeted.header, value: P.targeted.value, own: P.value });
      else if (P.effective === 'invite') push('fix', 'invite', { value: P.targeted ? P.targeted.header + ': ' + P.targeted.value : 'cache-control: ' + P.value });
      else if (P.effective === 'allow') push('check', 'allow', { value: P.value ? 'cache-control: ' + P.value : 'expires: ' + get(h, 'expires') });
      else if (P.effective === 'silent') push('check', 'silent', { value: P.value });
      else if (P.effective === 'revalidate') push('check', 'revalidate', { value: P.value || 'expires: ' + get(h, 'expires') });
      else if (P.own === 'protect') { if (!hits.length) push('ok', 'protect', { value: P.value }); if (!P.noStore) push('info', 'back', {}); }
      else push('ok', 'protect', { value: P.targeted.header + ': ' + P.targeted.value });
      if (by('private').length) push('ok', 'privatecopy', { cache: who(by('private')), proof: proof(by('private')) });
    } else if (!hits.length || !sess.length) {
      if (sess.length && /^(invite|allow)$/.test(P.effective)) push('check', 'publiccookie', { names: sess.map(mask).join(', '), value: P.targeted ? P.targeted.value : P.value });
      else push('ok', 'public', {});
    }
    return { type: type, status: res.status, layers: L, policy: P, cookies: names.map(mask), findings: f };
  }

  /* ---------- HAR: every page visited, in one file ---------- */
  function typeOf(url) {
    var u; try { u = new URL(url); } catch (e) { return null; }
    var p = decodeURIComponentSafe(u.pathname).toLowerCase();
    if (/\/wc\/store(\/v\d+)?\/(cart|checkout)/.test(p) || /[?&]wc-ajax=/.test(u.search) || /\/(api|graphql)\/.*(cart|account|customer|order|user|me)\b/.test(p)) return 'api';
    if (/\/(checkout|finalizar-compra|finalizar-pedido|pago|caja|kasse|commande|order-received)(\/|$|\.)/.test(p)) return 'checkout';
    if (/\/(cart|carrito|carro|cesta|basket|panier|warenkorb|carrinho)(\/|$|\.)/.test(p)) return 'cart';
    if (/\/(my-account|mi-cuenta|account|cuenta|micuenta|mon-compte|mein-konto|minha-conta|profile|perfil|orders?|pedidos?|dashboard|panel|wp-admin|customer|cliente)(\/|$|\.)/.test(p)) return 'account';
    return null;
  }
  function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function readHar(text) {
    var har; try { har = JSON.parse(text); } catch (e) { return { error: 'badhar' }; }
    var entries = har && har.log && Array.isArray(har.log.entries) ? har.log.entries : null;
    if (!entries) return { error: 'badhar' };
    var byPath = {}, order = [], total = 0, browser = 0, sawCookie = false;
    entries.forEach(function (e) {
      if (!e || !e.request || !e.response || !Array.isArray(e.response.headers)) return;
      total++;
      if ((e.request.method || 'GET').toUpperCase() !== 'GET' || !e.response.status) return;
      var t = typeOf(e.request.url); if (!t) return;
      var mime = String((e.response.content || {}).mimeType || '');
      if (mime && !/html|json/.test(mime)) return;
      if (e._fromCache || (e.response._fromDiskCache)) { browser++; return; }
      var h = {}; e.response.headers.forEach(function (x) { if (x && x.name) add(h, String(x.name), String(x.value == null ? '' : x.value)); });
      if (h['set-cookie']) sawCookie = true;
      var u = new URL(e.request.url), key = u.host + u.pathname + (/wc-ajax=([\w-]+)/.exec(u.search) ? '?wc-ajax=' + RegExp.$1 : '');
      if (!byPath[key]) { byPath[key] = []; order.push(key); }
      byPath[key].push({ status: e.response.status, headers: h, type: t });
    });
    return { pages: order.map(function (k) { return { path: k.replace(/^[^/]+/, ''), host: k.split('/')[0], responses: byPath[k] }; }), total: total, browser: browser, sawCookie: sawCookie };
  }

  /* ---------- the whole answer ---------- */
  var RANK = { fix: 3, check: 2, info: 1, ok: 0 };
  function worst(list) { return list.reduce(function (a, x) { return RANK[x.level] > RANK[a] ? x.level : a; }, 'ok'); }
  // input: { mine, other, har, type, seen: ''|'mine'|'other', lscache: '7.9.1' }
  function analyze(input) {
    input = input || {};
    var type = TYPES.indexOf(input.type) >= 0 ? input.type : 'account', seen = input.seen || '';
    var out = { version: VERSION, type: type, seen: seen, pages: [], general: [], error: null };
    var pick = function (text) { var r = parseHeaders(text); return r.length ? r[r.length - 1] : null; };
    if (input.har && String(input.har).trim()) {
      var har = readHar(input.har);
      if (har.error) { out.error = har.error; return out; }
      out.har = { total: har.total, browser: har.browser, sawCookie: har.sawCookie };
      har.pages.forEach(function (p) {
        // The worst of the repeated visits to the same address
        var best = null; p.responses.forEach(function (r) { var x = inspect(r, r.type, ''); if (!best || RANK[worst(x.findings)] > RANK[worst(best.findings)]) best = x; });
        best.path = p.path; best.role = 'har'; out.pages.push(best);
      });
      if (!out.pages.length) { out.error = 'emptyhar'; return out; }
    }
    if (input.mine && String(input.mine).trim()) {
      var a = pick(input.mine);
      if (!a) { out.error = 'nothing'; return out; }
      var A = inspect(a, type, seen); A.role = 'mine'; out.pages.push(A);
    }
    if (input.other && String(input.other).trim()) {
      var b = pick(input.other);
      if (!b) { out.error = 'nothing'; return out; }
      var B = inspect(b, type, seen); B.role = 'other';
      // A login page or a redirect is what a visitor without a session should get
      B.findings = B.findings.filter(function (x) { return x.code === 'hit' || x.code === 'hitvary' || x.code === 'hitseen' || x.code === 'cookiehit' || x.code === 'stored'; });
      B.findings.forEach(function (x) { if (x.code === 'stored') x.level = 'check'; });
      if (!B.findings.length) B.findings.push({ level: 'ok', code: b.status >= 300 && b.status < 400 ? 'othersent' : 'othernocopy', data: {} });
      out.pages.push(B);
    }
    if (seen === 'mine' && type !== 'public') out.general.push({ level: 'fix', code: 'leak', data: {} });
    var v = String(input.lscache || '').match(/\d+(\.\d+){1,3}/), litespeed = out.pages.some(function (p) { return p.layers.some(function (l) { return l.cache === 'LiteSpeed' || l.cache === 'QUIC.cloud'; }); });
    if (v) out.general.push(newest(v[0], LS_CVE) < 0 ? { level: 'fix', code: 'lscve', data: { v: v[0] } } : newest(v[0], LS_GUEST) < 0 ? { level: 'check', code: 'lsguest', data: { v: v[0] } } : { level: 'ok', code: 'lsok', data: { v: v[0] } });
    else if (litespeed) out.general.push({ level: 'info', code: 'lsask', data: {} });
    if (!out.pages.length && !out.general.length) { out.verdict = 'empty'; return out; }
    var all = out.general.concat.apply(out.general, out.pages.map(function (p) { return p.findings; }));
    var has = function (c) { return all.some(function (x) { return x.code === c; }); }, w = worst(all);
    out.verdict = has('leak') ? 'leak' : has('hit') || has('cookiehit') ? 'copy' : w === 'fix' ? 'exposed'
      : all.length && all.every(function (x) { return /^(redirect|error|s304|lsask|lsok)$/.test(x.code); }) ? 'inconclusive' : w === 'check' ? 'check' : type === 'public' && !out.har ? 'public' : 'ok';
    out.caches = out.pages.reduce(function (acc, p) { p.layers.forEach(function (l) { if (l.cache !== '?' && acc.indexOf(l.cache) < 0) acc.push(l.cache); }); return acc; }, []);
    out.act = w === 'fix' || w === 'check';
    return out;
  }

  /* ---------- words ---------- */
  var T = {
    en: {
      type: { account: 'customer account', cart: 'cart', checkout: 'checkout', api: 'cart data, API', other: 'personal page', public: 'public page' },
      role: { mine: 'Your page, signed in', other: 'Same address, private window', har: 'Visited page' },
      level: { fix: 'FIX', check: 'CHECK', ok: 'OK', info: 'NOTE' },
      verdict: {
        leak: ['It is happening: a stranger can see personal data', 'You saw your own data in a window without your session. Empty the cache now, before looking for the cause.'],
        copy: ['A personal page came out of a shared copy', 'A cache answered instead of your site. Unless it keeps one copy per visitor, the next person gets the same page.'],
        exposed: ['Your customers\' pages are exposed to being shared', 'There is something to correct before the next visit.'],
        check: ['Nothing proves a leak, but the page is not protected', 'It depends on how each cache is configured. Correct it at the source and it stops depending on that.'],
        inconclusive: ['This answer does not settle it', 'What you pasted is not the personal page itself. See below how to repeat the test.'],
        ok: ['Protected: shared caches are told not to keep it', 'Nothing in these headers shows a shared copy.'],
        public: ['It is a public page: a shared copy is normal here', 'And it does not hand out anyone\'s session.']
      },
      f: {
        leak: ['Your data showed up without your session', 'This is the only test that proves it, and it came out positive.', 'Follow "What to do now", in that order.'],
        hit: ['{cache} served a stored copy of a personal page', 'A page like this should be made for each person at the moment. It may be an empty template that fills in later, so confirm it with the private window.', 'Exclude this address from the cache and empty what is already stored.'],
        hitseen: ['{cache} served a stored copy, though the private window showed nothing personal', 'A good sign: it may be an empty template, or one copy per visitor. It was one test, from one place and at one moment.', 'Excluding the address from the cache is still the safe option.'],
        hitvary: ['{cache} served a stored copy that may be yours alone', 'The page declares "Vary: Cookie", so a cache that honours it keeps a different copy for each cookie. Not every cache does.', 'Open the same address in a private window. If your data appears, it is not honouring it.'],
        cookiehit: ['The stored copy hands out a session', '{names} arrives with a page that came out of a copy. Whoever receives it may end up sharing a cart or an account with another person.', 'Stop storing answers that carry Set-Cookie or Cart-Token, empty the cache, and find what creates a session on that page (often a plugin).'],
        ignored: ['The page says "do not keep me" and was kept anyway', 'Its own instruction is {value}. A cache rule is overriding it, or the copy is from before.', 'Look for a rule that caches everything or sets its own duration, and remove it for these addresses.'],
        stored: ['{cache} has just kept a copy of this page', 'The next visitor to this address may receive it.', 'Exclude the address and empty the cache. To confirm, load it again: it will say HIT.'],
        making: ['{cache} is preparing a copy', 'It can be a copy for you alone or one for everybody: this header does not say which.', 'Load the page again and paste the new headers. "hit,private" is fine; "hit" alone is not.'],
        contradict: ['Two instructions contradict each other, and the shared cache follows the dangerous one', 'Cache-Control says {own}, but {header} says {value}. That second header is written for the shared cache and wins there.', 'Remove {header} on personal pages.'],
        invite: ['The page invites shared caches to keep it', '{value} means any cache in between may store it and give it to someone else.', 'On personal pages send: Cache-Control: private, no-store'],
        allow: ['The page can be kept by a shared cache', '{value} gives it a lifetime and does not say it is private.', 'On personal pages send: Cache-Control: private, no-store'],
        silent: ['The page does not say who may keep it', 'Without an instruction, each cache decides. Receiving a cookie does not prevent it by itself. WooCommerce marks its own account, cart and checkout pages as private: if yours is one of them, something is removing that line.', 'On personal pages send: Cache-Control: private, no-store'],
        revalidate: ['It may be stored, though it is checked every time', '{value} asks the cache to consult your site before reusing it. It does not forbid keeping a copy.', 'On personal pages send: Cache-Control: private, no-store'],
        protect: ['It tells shared caches not to keep it', '{value}', ''],
        back: ['On a shared computer it can still be seen after signing out', 'It says "private" but not "no-store", so the browser itself may keep the page.', 'Add no-store if your customers use shared computers.'],
        privatecopy: ['{cache} keeps a copy for each visitor', 'It says "private": that copy is not given to others.', ''],
        publiccookie: ['A public page that can be stored also creates a session', '{names} travels with a page marked {value}. If a cache keeps both, several visitors share a session.', 'Do not start sessions on public pages, or do not store the ones that do.'],
        public: ['No problem in this page', 'It is the same for everyone, so a stored copy only makes it faster.', ''],
        redirect: ['The answer is a redirect ({status})', 'It usually means you were not signed in, or the address changed. It leads to {to}', 'Sign in, open the page and copy the headers of the page you end up seeing.'],
        error: ['The answer is an error ({status})', 'It does not say how the normal page behaves.', 'Repeat the test when the page loads well.'],
        s304: ['The browser reused its own copy (304)', 'This answer carries only part of the headers.', 'In the Network tab tick "Disable cache", reload and copy again.'],
        othersent: ['Without a session, it sends the visitor elsewhere', 'As it should be: normally to the login page.', ''],
        othernocopy: ['No stored copy without a session', 'Nothing in these headers shows a copy.', ''],
        lscve: ['LiteSpeed Cache {v} has a published flaw that exposes carts', 'CVE-2026-93389: with WooCommerce and "Cache REST API" on (it comes on), cart and checkout data could be served to anyone. It affects versions up to 7.9.1.', 'Update to 7.9.6 or later and then purge everything.'],
        lsguest: ['LiteSpeed Cache {v} lacks the correction of 28 December 2026', 'Version 7.9.6 stops storing the checkout details of customers without an account in the public cache.', 'Update to 7.9.6 or later and then purge everything.'],
        lsok: ['LiteSpeed Cache {v} includes the known corrections', 'Purge everything once after updating: old copies survive the update.', ''],
        lsask: ['If it is WordPress with LiteSpeed Cache, look at its version', 'Version 7.9.6 (28 December 2026) stops storing the checkout details of customers without an account. Up to 7.9.1 there is also a published flaw, CVE-2026-93389.', 'Write the version above.']
      },
      error: { badhar: 'That is not a HAR file. In the Network tab, use "Export HAR".', emptyhar: 'No account, cart or checkout page found in that file. Visit them with the Network tab open and export again.', nothing: 'No headers recognised. They look like this: "cache-control: private, no-store".' },
      now: 'What to do now', evidence: 'What the caches said', how: 'Where to correct it', message: 'Message for whoever runs the site', harNote: 'Read {n} personal page(s) out of {t} requests.', harClean: 'The file has no Set-Cookie headers: browsers remove them when exporting. Whether a copy hands out a session could not be checked.', harBrowser: '{n} came from your own browser and were skipped.',
      steps: {
        purge: 'Empty the whole cache (every one: plugin, hosting and CDN). It stops the leak in minutes, even before you know the cause.',
        exclude: 'Exclude account, cart, checkout and the cart API from every cache.',
        purge2: 'Empty it again: what was stored before the change is still there.',
        retest: 'Repeat the test: load the page twice signed in, then open the same address in a private window.',
        sessions: 'If personal data was seen, close all sessions and note since when it was happening and which pages.',
        law: 'Ask whoever advises you on data protection whether you must report it. In the European Union the limit is 72 hours after becoming aware, unless a risk to people is unlikely.'
      },
      msg: ['Hello,', 'I checked the headers of a page that should be personal ({type}) and this is what came out:', 'Please:', '1. Empty every cache (plugin, server and CDN).', '2. Exclude account, cart, checkout and the cart API from all of them, and do not store answers with Set-Cookie.', '3. Make those pages send: Cache-Control: private, no-store', '4. Empty the cache again and tell me which rule was storing them and since when.', 'Thank you.']
    },
    es: {
      type: { account: 'cuenta de cliente', cart: 'carrito', checkout: 'pago', api: 'datos del carrito, API', other: 'página personal', public: 'página pública' },
      role: { mine: 'Tu página, con sesión iniciada', other: 'La misma dirección, en ventana privada', har: 'Página visitada' },
      level: { fix: 'CORREGIR', check: 'REVISAR', ok: 'BIEN', info: 'NOTA' },
      verdict: {
        leak: ['Está pasando: un desconocido puede ver datos personales', 'Viste tus propios datos en una ventana sin tu sesión. Vacía la caché ahora, antes de buscar la causa.'],
        copy: ['Una página personal salió de una copia compartida', 'Respondió una caché en lugar de tu sitio. Si no guarda una copia por visitante, la siguiente persona recibe la misma página.'],
        exposed: ['Las páginas de tus clientes están expuestas a compartirse', 'Hay algo que corregir antes de la próxima visita.'],
        check: ['Nada prueba una fuga, pero la página no está protegida', 'Depende de cómo esté configurada cada caché. Si lo corriges en el origen, deja de depender de eso.'],
        inconclusive: ['Esta respuesta no lo aclara', 'Lo que pegaste no es la página personal. Abajo verás cómo repetir la prueba.'],
        ok: ['Protegida: a las cachés compartidas se les dice que no la guarden', 'Nada en estas cabeceras muestra una copia compartida.'],
        public: ['Es una página pública: aquí una copia compartida es normal', 'Y no reparte la sesión de nadie.']
      },
      f: {
        leak: ['Tus datos aparecieron sin tu sesión', 'Es la única prueba que lo demuestra, y salió positiva.', 'Sigue «Qué hacer ahora», en ese orden.'],
        hit: ['{cache} entregó una copia guardada de una página personal', 'Una página así debería crearse para cada persona en el momento. Puede ser una plantilla vacía que se llena después, así que confírmalo con la ventana privada.', 'Excluye esta dirección de la caché y vacía lo que ya está guardado.'],
        hitseen: ['{cache} entregó una copia guardada, aunque la ventana privada no mostró nada personal', 'Es buena señal: puede ser una plantilla vacía o una copia por visitante. Fue una prueba, desde un lugar y en un momento.', 'Excluir la dirección de la caché sigue siendo lo seguro.'],
        hitvary: ['{cache} entregó una copia guardada que quizá sea solo tuya', 'La página declara «Vary: Cookie», así que una caché que lo respete guarda una copia distinta por cookie. No todas lo respetan.', 'Abre la misma dirección en una ventana privada. Si aparecen tus datos, no lo está respetando.'],
        cookiehit: ['La copia guardada reparte una sesión', '{names} llega con una página que salió de una copia. Quien la reciba puede acabar compartiendo carrito o cuenta con otra persona.', 'Deja de guardar respuestas que lleven Set-Cookie o Cart-Token, vacía la caché y busca qué crea una sesión en esa página (suele ser un plugin).'],
        ignored: ['La página dice «no me guardes» y la guardaron igual', 'Su propia instrucción es {value}. Una regla de la caché la está anulando, o la copia es anterior.', 'Busca una regla que guarde todo o fije su propia duración, y quítala para estas direcciones.'],
        stored: ['{cache} acaba de guardar una copia de esta página', 'El próximo visitante de esta dirección puede recibirla.', 'Excluye la dirección y vacía la caché. Para confirmarlo, cárgala otra vez: dirá HIT.'],
        making: ['{cache} está preparando una copia', 'Puede ser una copia solo para ti o una para todos: esta cabecera no lo dice.', 'Carga la página otra vez y pega las cabeceras nuevas. «hit,private» está bien; «hit» a secas, no.'],
        contradict: ['Hay dos instrucciones contrarias, y la caché compartida sigue la peligrosa', 'Cache-Control dice {own}, pero {header} dice {value}. Esa segunda cabecera se escribe para la caché compartida y ahí manda.', 'Quita {header} en las páginas personales.'],
        invite: ['La página invita a las cachés compartidas a guardarla', '{value} significa que cualquier caché intermedia puede guardarla y dársela a otra persona.', 'En las páginas personales envía: Cache-Control: private, no-store'],
        allow: ['Una caché compartida puede guardar la página', '{value} le da una duración y no dice que sea privada.', 'En las páginas personales envía: Cache-Control: private, no-store'],
        silent: ['La página no dice quién puede guardarla', 'Sin una instrucción, cada caché decide. Que lleve una cookie no lo impide por sí solo. WooCommerce marca como privadas sus páginas de cuenta, carrito y pago: si la tuya es una de ellas, algo está quitando esa línea.', 'En las páginas personales envía: Cache-Control: private, no-store'],
        revalidate: ['Se puede guardar, aunque se consulta cada vez', '{value} pide a la caché que pregunte a tu sitio antes de reutilizarla. No le prohíbe guardar una copia.', 'En las páginas personales envía: Cache-Control: private, no-store'],
        protect: ['Les dice a las cachés compartidas que no la guarden', '{value}', ''],
        back: ['En un computador compartido aún puede verse después de cerrar la sesión', 'Dice «private» pero no «no-store», así que el propio navegador puede conservar la página.', 'Agrega no-store si tus clientes usan computadores compartidos.'],
        privatecopy: ['{cache} guarda una copia para cada visitante', 'Dice «private»: esa copia no se entrega a otros.', ''],
        publiccookie: ['Una página pública que se puede guardar también crea una sesión', '{names} viaja con una página marcada {value}. Si una caché guarda ambas cosas, varios visitantes comparten sesión.', 'No inicies sesiones en páginas públicas, o no guardes las que lo hacen.'],
        public: ['Ningún problema en esta página', 'Es igual para todos, así que una copia guardada solo la hace más rápida.', ''],
        redirect: ['La respuesta es una redirección ({status})', 'Suele significar que no tenías la sesión iniciada o que la dirección cambió. Lleva a {to}', 'Inicia sesión, abre la página y copia las cabeceras de la que terminas viendo.'],
        error: ['La respuesta es un error ({status})', 'No dice cómo se comporta la página normal.', 'Repite la prueba cuando la página cargue bien.'],
        s304: ['El navegador reutilizó su propia copia (304)', 'Esta respuesta trae solo una parte de las cabeceras.', 'En la pestaña Red marca «Inhabilitar caché», recarga y copia otra vez.'],
        othersent: ['Sin sesión, envía al visitante a otra parte', 'Como debe ser: normalmente a la página de acceso.', ''],
        othernocopy: ['Sin sesión no hay copia guardada', 'Nada en estas cabeceras muestra una copia.', ''],
        lscve: ['LiteSpeed Cache {v} tiene un fallo publicado que expone carritos', 'CVE-2026-93389: con WooCommerce y «Cache REST API» activado (viene así), los datos del carrito y del pago podían entregarse a cualquiera. Afecta hasta la versión 7.9.1.', 'Actualiza a 7.9.6 o posterior y después vacía toda la caché.'],
        lsguest: ['A LiteSpeed Cache {v} le falta la corrección del 28 de diciembre de 2026', 'La versión 7.9.6 deja de guardar en la caché pública los datos de pago de los clientes sin cuenta.', 'Actualiza a 7.9.6 o posterior y después vacía toda la caché.'],
        lsok: ['LiteSpeed Cache {v} incluye las correcciones conocidas', 'Vacía toda la caché una vez después de actualizar: las copias viejas sobreviven a la actualización.', ''],
        lsask: ['Si es WordPress con LiteSpeed Cache, mira su versión', 'La 7.9.6 (28 de diciembre de 2026) deja de guardar los datos de pago de los clientes sin cuenta. Hasta la 7.9.1 hay además un fallo publicado, CVE-2026-93389.', 'Escribe la versión arriba.']
      },
      error: { badhar: 'Eso no es un archivo HAR. En la pestaña Red, usa «Exportar HAR».', emptyhar: 'No hay páginas de cuenta, carrito ni pago en ese archivo. Visítalas con la pestaña Red abierta y exporta otra vez.', nothing: 'No se reconoce ninguna cabecera. Se ven así: «cache-control: private, no-store».' },
      now: 'Qué hacer ahora', evidence: 'Lo que dijeron las cachés', how: 'Dónde se corrige', message: 'Mensaje para quien administra el sitio', harNote: 'Se leyeron {n} página(s) personales de {t} peticiones.', harClean: 'El archivo no trae cabeceras Set-Cookie: los navegadores las quitan al exportar. No se pudo comprobar si una copia reparte una sesión.', harBrowser: '{n} salieron de tu propio navegador y se omitieron.',
      steps: {
        purge: 'Vacía toda la caché (todas: plugin, hosting y CDN). Detiene la fuga en minutos, incluso antes de conocer la causa.',
        exclude: 'Excluye de todas las cachés la cuenta, el carrito, el pago y la API del carrito.',
        purge2: 'Vacíala otra vez: lo guardado antes del cambio sigue ahí.',
        retest: 'Repite la prueba: carga la página dos veces con tu sesión y después abre la misma dirección en una ventana privada.',
        sessions: 'Si se vieron datos personales, cierra todas las sesiones y anota desde cuándo pasaba y en qué páginas.',
        law: 'Pregunta a quien te asesora en protección de datos si debes notificarlo. En la Unión Europea el plazo es de 72 horas desde que lo sabes, salvo que el riesgo para las personas sea improbable.'
      },
      msg: ['Hola:', 'Revisé las cabeceras de una página que debería ser personal ({type}) y salió esto:', 'Por favor:', '1. Vacía todas las cachés (plugin, servidor y CDN).', '2. Excluye de todas la cuenta, el carrito, el pago y la API del carrito, y no guardes respuestas con Set-Cookie.', '3. Haz que esas páginas envíen: Cache-Control: private, no-store', '4. Vacía la caché otra vez y dime qué regla las guardaba y desde cuándo.', 'Gracias.']
    }
  };
  // Where to correct it. The paths are the usual ones of WooCommerce in English and Spanish: adapt them to yours.
  var RECIPES = {
    Cloudflare: { en: 'Caching > Cache Rules > Create rule. Cache eligibility: Bypass cache. Expression (use your own addresses):', es: 'Caching > Cache Rules > Create rule. Cache eligibility: Bypass cache. Expresión (usa tus direcciones):',
      code: '(http.request.uri.path contains "/my-account") or (http.request.uri.path contains "/cart") or (http.request.uri.path contains "/checkout") or (http.request.uri.path contains "/wp-json/wc/store") or (http.request.uri.query contains "wc-ajax=") or (http.cookie contains "woocommerce_items_in_cart") or (http.cookie contains "wp_woocommerce_session_") or (http.cookie contains "wordpress_logged_in")' },
    LiteSpeed: { en: 'WordPress > LiteSpeed Cache > Cache > Excludes > Do Not Cache URIs, one per line (use your own addresses). Then Toolbox > Purge > Purge All.', es: 'WordPress > LiteSpeed Cache > Cache > Excludes > Do Not Cache URIs, una por línea (usa tus direcciones). Después Toolbox > Purge > Purge All.', code: '/my-account\n/cart\n/checkout\n/wp-json/wc/store' },
    nginx: { en: 'In the server block, with the proxy_cache or fastcgi_cache you already use (here fastcgi):', es: 'En el bloque server, con el proxy_cache o fastcgi_cache que ya usas (aquí fastcgi):',
      code: 'set $skip_cache 0;\nif ($request_uri ~* "/(my-account|cart|checkout|wp-json/wc/store)|wc-ajax=") { set $skip_cache 1; }\nif ($http_cookie ~* "woocommerce_items_in_cart|wp_woocommerce_session_|wordpress_logged_in") { set $skip_cache 1; }\nfastcgi_cache_bypass $skip_cache;\nfastcgi_no_cache $skip_cache;' },
    any: { en: 'In WordPress, for a personal page of your own (WooCommerce already does it on its own pages). Put it in a small plugin, not in the theme:', es: 'En WordPress, para una página personal propia (WooCommerce ya lo hace en las suyas). Ponlo en un plugin pequeño, no en el tema:',
      code: "add_action( 'template_redirect', function () {\n  if ( is_user_logged_in() || is_page( array( 'my-page' ) ) ) {\n    if ( ! defined( 'DONOTCACHEPAGE' ) ) { define( 'DONOTCACHEPAGE', true ); }\n    nocache_headers();\n  }\n} );" }
  };
  RECIPES['QUIC.cloud'] = RECIPES.LiteSpeed;

  function fill(s, d) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return d && d[k] != null ? d[k] : m; }); }
  function text(f, lang) {
    var t = T[lang].f[f.code], d = Object.assign({}, f.data);
    if (d.cache === '') d.cache = lang === 'es' ? 'Una caché' : 'A cache';
    if (f.code === 'redirect' && !d.to) d.to = '?';
    return { title: fill(t[0], d), why: fill(t[1], d), fix: fill(t[2], d), proof: f.data.proof || '' };
  }
  function steps(r, lang) {
    if (!r.act || r.verdict === 'inconclusive') return [];
    var ids = r.verdict === 'leak' ? ['purge', 'exclude', 'purge2', 'retest', 'sessions', 'law'] : r.verdict === 'copy' ? ['purge', 'exclude', 'purge2', 'retest', 'sessions'] : ['exclude', 'purge2', 'retest'];
    return ids.map(function (k) { return T[lang].steps[k]; });
  }
  function recipes(r, lang) {
    if (!r.act || r.verdict === 'inconclusive') return [];
    var seen = [], out = [];
    r.caches.concat('any').forEach(function (c) { var x = RECIPES[c]; if (x && seen.indexOf(x) < 0) { seen.push(x); out.push({ cache: c === 'any' ? 'WordPress' : c, text: x[lang], code: x.code }); } });
    return out;
  }
  function message(r, lang) {
    if (!r.act || r.verdict === 'inconclusive') return '';
    var t = T[lang], m = t.msg, lines = [];
    var one = function (f) { if (f.level === 'fix' || f.level === 'check') { var x = text(f, lang); lines.push('- ' + x.title + (x.proof ? ' (' + x.proof + ')' : '')); } };
    r.general.forEach(one);
    r.pages.forEach(function (p) { p.findings.forEach(function (f) { if (p.path) { var n = lines.length; one(f); if (lines.length > n) lines[n] = '- ' + p.path + ': ' + lines[n].slice(2); } else one(f); }); });
    var type = r.har ? (lang === 'es' ? 'cuenta, carrito o pago' : 'account, cart or checkout') : t.type[r.type];
    return [m[0], '', fill(m[1], { type: type }), lines.filter(function (x, i) { return lines.indexOf(x) === i; }).join('\n'), '', m[2], m[3], m[4], m[5], m[6], '', m[7]].join('\n');
  }
  function harNotes(r, lang) {
    if (!r.har) return [];
    var t = T[lang], n = [fill(t.harNote, { n: r.pages.filter(function (p) { return p.role === 'har'; }).length, t: r.har.total })];
    if (r.har.browser) n.push(fill(t.harBrowser, { n: r.har.browser }));
    if (!r.har.sawCookie) n.push(t.harClean);
    return n;
  }

  /* ---------- invented examples ---------- */
  var DEMOS = {
    leak: { type: 'account', seen: 'mine', lscache: '', mine: 'HTTP/2 200\ndate: Wed, 30 Dec 2026 10:00:00 GMT\ncontent-type: text/html; charset=UTF-8\ncache-control: no-cache, must-revalidate, max-age=0, no-store, private\ncf-cache-status: HIT\nage: 412\nserver: cloudflare', other: 'HTTP/2 200\ndate: Wed, 30 Dec 2026 10:01:10 GMT\ncontent-type: text/html; charset=UTF-8\ncache-control: no-cache, must-revalidate, max-age=0, no-store, private\ncf-cache-status: HIT\nage: 482\nserver: cloudflare' },
    litespeed: { type: 'api', seen: '', lscache: '7.9.1', mine: 'HTTP/2 200\ncontent-type: application/json; charset=UTF-8\ncache-control: no-store\ncart-token: invented\nx-litespeed-cache: hit\nserver: LiteSpeed', other: '' },
    healthy: { type: 'account', seen: 'other', lscache: '', mine: 'HTTP/2 200\ncontent-type: text/html; charset=UTF-8\ncache-control: no-cache, must-revalidate, max-age=0, no-store, private\ncf-cache-status: DYNAMIC\nserver: cloudflare', other: 'HTTP/2 302\nlocation: https://shop.example/login/\ncache-control: no-cache, must-revalidate, max-age=0, no-store, private\ncf-cache-status: DYNAMIC\nserver: cloudflare' }
  };

  function render(r, lang) {
    var t = T[lang], o = ['Vitrina ' + VERSION, ''];
    if (r.error) return o.concat(t.error[r.error]).join('\n');
    if (r.verdict === 'empty') return o.concat(t.error.nothing).join('\n');
    o.push('>> ' + t.verdict[r.verdict][0], '   ' + t.verdict[r.verdict][1], '');
    var show = function (f) { var x = text(f, lang); o.push('[' + t.level[f.level] + '] ' + x.title); if (x.proof) o.push('  ' + x.proof); if (x.why) o.push('  ' + x.why); if (x.fix) o.push('  > ' + x.fix); o.push(''); };
    r.general.forEach(show);
    r.pages.forEach(function (p) { o.push('--- ' + t.role[p.role] + (p.path ? ' ' + p.path : '') + ' (' + t.type[p.type] + ')'); p.findings.forEach(show); });
    harNotes(r, lang).forEach(function (n) { o.push(n); }); if (r.har) o.push('');
    var s = steps(r, lang); if (s.length) { o.push(t.now); s.forEach(function (x, i) { o.push('  ' + (i + 1) + '. ' + x); }); o.push(''); }
    var c = recipes(r, lang); if (c.length) { o.push(t.how); c.forEach(function (x) { o.push('  ' + x.cache + ': ' + x.text, x.code.replace(/^/gm, '    '), ''); }); }
    return o.join('\n').trimEnd();
  }

  var api = { VERSION: VERSION, TYPES: TYPES, T: T, DEMOS: DEMOS, parseHeaders: parseHeaders, directives: directives, policy: policy, layers: layers, cookies: cookies, isSession: isSession, typeOf: typeOf, readHar: readHar, analyze: analyze, text: text, steps: steps, recipes: recipes, message: message, harNotes: harNotes, render: render };
  root.Vitrina = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    var fs = require('fs'), args = process.argv.slice(2), inp = { type: 'account' }, lang = 'en', mode = 'text';
    var usage = 'Usage: node vitrina.js --mine headers.txt [--private-window headers2.txt] [--type ' + TYPES.join('|') + ']\n       [--seen mine|other] [--lscache 7.9.1] [--har visit.har] [--lang en|es] [--json|--message]\n       node vitrina.js --demo leak|litespeed|healthy     ("-" reads standard input)';
    var die = function (m) { console.error(m); process.exit(2); };
    var read = function (p) { try { return fs.readFileSync(p === '-' ? 0 : p, 'utf8'); } catch (e) { die('Cannot read ' + p + ': ' + e.code); } };
    for (var i = 0; i < args.length; i++) {
      var a = args[i], v = function () { if (args[i + 1] == null) die(a + ' needs a value\n' + usage); return args[++i]; };
      if (a === '--mine') inp.mine = read(v()); else if (a === '--private-window') inp.other = read(v()); else if (a === '--har') inp.har = read(v());
      else if (a === '--type') { inp.type = v(); if (TYPES.indexOf(inp.type) < 0) die('Unknown type\n' + usage); }
      else if (a === '--seen') { inp.seen = v(); if (!/^(mine|other)$/.test(inp.seen)) die('--seen takes mine or other'); }
      else if (a === '--lscache') inp.lscache = v(); else if (a === '--lang') lang = v() === 'es' ? 'es' : 'en';
      else if (a === '--json') mode = 'json'; else if (a === '--message') mode = 'message';
      else if (a === '--demo') { inp = DEMOS[v()]; if (!inp) die(usage); }
      else if (a === '--help' || a === '-h') { console.log(usage); process.exit(0); }
      else die('Unknown option ' + a + '\n' + usage);
    }
    var r = analyze(inp);
    if (r.verdict === 'empty') die(usage);
    console.log(mode === 'json' ? JSON.stringify(r, null, 2) : mode === 'message' && !r.error ? message(r, lang) : render(r, lang));
    process.exitCode = r.error ? 2 : r.act ? 1 : 0;
  }
})(typeof window !== 'undefined' ? window : globalThis);
