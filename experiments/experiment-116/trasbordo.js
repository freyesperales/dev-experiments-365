#!/usr/bin/env node
'use strict';
// Trasbordo — reads the redirect chain of a website from pasted `curl -sSIL` output.
// Every hop a visitor makes before reaching the site, which ones travel over plain
// HTTP (Chrome 154 asks before those), where the HSTS header is and is not, loops,
// and the HSTS preload requirements of hstspreload.org checked with its own wording.
// Offline, zero dependencies. Works in the browser (window.Trasbordo) and in Node.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Trasbordo = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // ---------------------------------------------------------------------------
  // Facts copied from the sources (see RESEARCH.md)
  // ---------------------------------------------------------------------------
  var ONE_YEAR = 31536000;            // hstspreload.org: "The max-age must be at least 31536000 seconds (1 year)"
  var TEN_YEARS = 10 * ONE_YEAR;      // chromium/hstspreload header.go: warning above 10 years
  var MAX_REDIRECTS = 3;              // chromium/hstspreload redirects.go: maxRedirects = 3
  var RAMP = [300, 604800, 2592000];  // hstspreload.org deployment recommendations: 5 minutes, 1 week, 1 month
  var CURL_DEFAULT_MAX_REDIRS = 50;   // curl man page, --max-redirs

  // Small list of two-label public suffixes, only to tell "example.co.uk" (a whole
  // registered domain) from "shop.example.com" (a subdomain). Not the full Public Suffix List.
  var SUFFIX2 = ('co.uk org.uk me.uk ac.uk gov.uk ltd.uk com.au net.au org.au com.br net.br org.br com.mx org.mx com.ar com.co ' +
    'com.pe com.ec com.uy com.py com.bo com.ve com.gt com.sv com.do com.pa com.ni com.hn co.cr com.es org.es nom.es co.nz org.nz ' +
    'co.za org.za co.in net.in org.in co.jp ne.jp or.jp co.kr com.cn com.tw com.hk com.sg com.my com.ph co.id co.th com.tr com.ua ' +
    'com.pl com.pt co.il com.sa co.ke com.ng com.eg').split(' ');

  // ---------------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------------
  function parseUrl(s, base) {
    try { return base ? new URL(s, base) : new URL(s); } catch (e) { return null; }
  }
  function normUrl(u) { return u ? u.protocol + '//' + u.host.toLowerCase() + (u.pathname || '/') + (u.search || '') : null; }
  function cleanUrlText(s) { return String(s).replace(/^[<"'`(]+/, '').replace(/[>"'`),;]+$/, ''); }

  function registrable(host) {
    host = String(host || '').toLowerCase().replace(/\.$/, '');
    var p = host.split('.');
    if (p.length <= 2) return host;
    var last2 = p.slice(-2).join('.');
    return SUFFIX2.indexOf(last2) >= 0 ? p.slice(-3).join('.') : last2;
  }
  function isIp(host) { return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\[.*\]$/.test(host) || host.indexOf(':') >= 0 && /^[0-9a-f:]+$/i.test(host); }

  // Follows RFC 6797 section 6.1 and the checks in chromium/hstspreload header.go.
  function parseHsts(value) {
    var h = { raw: value, maxAge: null, includeSubDomains: false, preload: false, problems: [] };
    var parts = String(value).split(';');
    parts.forEach(function (part, idx) {
      var d = part.trim();
      var low = d.toLowerCase();
      if (d === '') { if (parts.length > 1 && idx < parts.length - 1 || parts.length === 1) h.problems.push({ k: 'empty' }); else h.problems.push({ k: 'trailing' }); return; }
      if (low === 'includesubdomains') { if (h.includeSubDomains) h.problems.push({ k: 'repeated', d: 'includeSubDomains' }); h.includeSubDomains = true; return; }
      if (low === 'preload') { if (h.preload) h.problems.push({ k: 'repeated', d: 'preload' }); h.preload = true; return; }
      var m = /^max-age\s*=\s*(.*)$/i.exec(d);
      if (m) {
        var v = m[1].trim().replace(/^"(.*)"$/, '$1');
        if (!/^\d+$/.test(v)) { h.problems.push({ k: 'badmaxage', d: d }); return; }
        if (h.maxAge !== null) { h.problems.push({ k: 'repeated', d: 'max-age' }); return; }
        h.maxAge = Number(v);
        return;
      }
      if (/^max-age\b/i.test(d)) { h.problems.push({ k: 'badmaxage', d: d }); return; }
      if (/^includesubdomains?\b/i.test(d) || /^include-?sub-?domains?$/i.test(d)) { h.problems.push({ k: 'typo', d: d, want: 'includeSubDomains' }); return; }
      h.problems.push({ k: 'unknown', d: d });
    });
    h.problems = h.problems.filter(function (p) { return p.k !== 'trailing'; });
    return h;
  }

  var RE_STATUS = /^HTTP\/(\d(?:\.\d)?)\s+(\d{3})\b\s*(.*)$/i;
  var RE_HEADER = /^([A-Za-z0-9!#$%&'*+.^_`|~-]+):\s?(.*)$/;
  var RE_CURLERR = /^curl(?:\.exe)?: \((\d+)\)\s*(.*)$/i;

  // A "marker" is a line that tells which address the block below it asked for:
  //   > http://example.com      $ curl -sSIL http://example.com      === http://example.com      http://example.com
  function markerUrl(line) {
    var t = line.trim();
    if (!t || RE_STATUS.test(t) || RE_CURLERR.test(t)) return null;
    if (/^[<*{}]/.test(t)) return null;                       // curl -v noise
    if (/^>\s*(GET|HEAD|POST|OPTIONS)\s/i.test(t)) return null; // curl -v request line
    if (/^>\s*[A-Za-z0-9-]+:\s/.test(t)) return null;          // curl -v request header
    var isCmd = /\bcurl(\.exe)?\b/i.test(t);
    if (!isCmd && RE_HEADER.test(t) && !/^https?:\/\//i.test(t)) return null; // a response header such as Location:
    var urls = t.match(/https?:\/\/[^\s"'`<>|;]+/gi);
    if (!urls) {
      if (!isCmd) return null;
      // curl example.com  (no scheme: curl uses http://)
      var bare = /\s((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?)\s*["']?\s*$/i.exec(t);
      return bare ? 'http://' + bare[1] : null;
    }
    if (!isCmd) {
      var rest = t.replace(urls[0], '').replace(/^[>#$=\-\s:.\d)]+|[=\-\s:]+$/g, '');
      if (urls.length > 1 || rest.length > 14) return null;   // a sentence that happens to contain an address
    }
    return cleanUrlText(urls[urls.length - 1]);
  }

  function parse(text, opts) {
    opts = opts || {};
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var chains = [], cur = null, resp = null, verbose = { scheme: null, path: null, pending: null };

    function newChain(start, known) {
      cur = { start: start || null, startKnown: !!known, responses: [], errors: [] };
      chains.push(cur); resp = null; return cur;
    }
    function lastIsFinal() {
      if (!cur || !cur.responses.length) return false;
      var r = cur.responses[cur.responses.length - 1];
      return !(r.status >= 300 && r.status < 400 && r.headers.location);
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.replace(/^\s*<\s?/, '');                 // curl -v prefixes response lines with "< "
      var isVerboseResp = /^\s*<\s?/.test(raw);
      var t = line.trim();

      // curl -v: remember what was asked, to name a chain that has no marker
      var vc = /^\*\s+Connected to \S+ .*port (\d+)/i.exec(raw.trim());
      if (vc) { verbose.scheme = vc[1] === '443' ? 'https' : vc[1] === '80' ? 'http' : verbose.scheme; continue; }
      var vr = /^>\s*(?:GET|HEAD)\s+(\S+)\s+HTTP\//i.exec(raw.trim());
      if (vr) { verbose.path = vr[1]; continue; }
      var vh = /^>\s*Host:\s*(\S+)/i.exec(raw.trim());
      if (vh) { verbose.pending = (verbose.scheme || 'http') + '://' + vh[1] + (verbose.path || '/'); resp = null; continue; }

      var e = RE_CURLERR.exec(t);
      if (e) { if (!cur) newChain(opts.start, !!opts.start); if (!cur.responses.length) cur.errFirst = true; cur.errors.push({ code: Number(e[1]), msg: e[2] }); resp = null; continue; }

      var st = RE_STATUS.exec(t);
      if (st) {
        var status = Number(st[2]);
        if (/connection established/i.test(st[3]) || status < 200) { resp = { skip: true, headers: {} }; continue; } // proxy CONNECT, 100, 103
        // When the output is saved to a file, curl's error line (stderr) can come BEFORE the answers of the
        // same address, so an error with no answers yet does not close the route.
        if (!cur || lastIsFinal() || (cur.errors.length && !cur.errFirst)) {
          var guess = verbose.pending || (chains.length === 0 ? opts.start : null);
          newChain(guess, !!guess);
        }
        verbose.pending = null;
        resp = { status: status, version: st[1], reason: st[3].trim(), headers: {}, order: [] };
        cur.responses.push(resp);
        continue;
      }

      if (resp && t === '') { resp = null; continue; }
      if (resp) {
        var hm = RE_HEADER.exec(t);
        if (hm) {
          var name = hm[1].toLowerCase();
          if (!resp.skip) { (resp.headers[name] = resp.headers[name] || []).push(hm[2].trim()); }
          continue;
        }
        if (!isVerboseResp) resp = null;                       // not a header: fall through, may be a marker
      }

      var mk = markerUrl(raw);
      if (mk) { newChain(mk, true); continue; }
    }

    chains = chains.filter(function (c) { return c.responses.length || c.errors.length; });
    chains.forEach(buildHops);
    return chains;
  }

  function buildHops(chain) {
    var hops = [], url = chain.start ? parseUrl(chain.start) : null;
    chain.responses.forEach(function (r, idx) {
      var hop = { n: idx + 1, url: url ? normUrl(url) : null, scheme: url ? url.protocol.replace(':', '') : null, host: url ? url.hostname.toLowerCase() : null,
        status: r.status, headers: r.headers, location: (r.headers.location || [null])[0], hsts: null, hstsCount: 0 };
      var sts = r.headers['strict-transport-security'];
      if (sts) { hop.hsts = parseHsts(sts[0]); hop.hstsCount = sts.length; }   // RFC 6797 8.1: only the first header counts
      hop.redirect = r.status >= 300 && r.status < 400;
      hop.relative = hop.location ? !/^[a-z][a-z0-9+.-]*:\/\//i.test(hop.location) : false;
      hops.push(hop);
      if (hop.redirect && hop.location) {
        var next = parseUrl(hop.location, url ? url.href : undefined);
        if (!next && !url && hop.relative) next = null;
        url = next;
      } else url = null;
    });
    chain.hops = hops;
    // curl stopped before getting an answer from the next address (TLS error, connection refused...)
    chain.pendingUrl = url ? normUrl(url) : (hops.length === 0 && chain.start ? normUrl(parseUrl(chain.start)) : null);
    var last = hops[hops.length - 1];
    chain.finalUrl = last && !last.redirect ? last.url : null;
    chain.finalStatus = last && !last.redirect ? last.status : null;
    chain.cloudflare = hops.some(function (h) { return /cloudflare/i.test((h.headers.server || []).join(' ')) || h.headers['cf-ray']; });
    return chain;
  }

  // ---------------------------------------------------------------------------
  // Analysis
  // ---------------------------------------------------------------------------
  var ORDER = { fix: 0, check: 1, info: 2, ok: 3 };

  function analyze(input, opts) {
    opts = opts || {};
    var chains = typeof input === 'string' ? parse(input, opts) : input;
    var F = [];
    function add(level, key, vars, items) { F.push({ level: level, key: key, vars: vars || {}, items: items || [] }); }

    var result = { chains: chains, findings: F, verdict: 'empty', domain: null, canonical: null, preload: null, ideal: null, stats: { chains: chains.length, hops: 0 } };
    if (!chains.length) return result;

    // Which site is this about? The registered domain of the first known address.
    var firstHost = null;
    chains.some(function (c) { var h = c.hops.filter(function (x) { return x.host; })[0]; if (h) { firstHost = h.host; return true; } var p = c.pendingUrl && parseUrl(c.pendingUrl); if (p) { firstHost = p.hostname; return true; } return false; });
    var D = firstHost && !isIp(firstHost) ? registrable(firstHost) : null;
    result.domain = D;
    var WWW = D ? 'www.' + D : null;

    var seenHsts = {};        // host -> parsed HSTS seen on an https answer
    var httpsAnswered = {};   // host -> true when an https answer from that host is in the paste
    var httpsBroken = {};     // host -> curl error
    var finals = {};

    chains.forEach(function (c, ci) {
      var label = c.start || ('#' + (ci + 1));
      result.stats.hops += c.hops.length;
      if (!c.startKnown && c.hops.length) add('info', 'nostart', { n: ci + 1 });

      var urls = c.hops.map(function (h) { return h.url; }).filter(Boolean);
      if (c.pendingUrl) urls.push(c.pendingUrl);

      // --- loops ---
      var loopAt = null, seen = {};
      urls.forEach(function (u) { if (seen[u] && !loopAt) loopAt = u; seen[u] = true; });
      var err47 = c.errors.filter(function (e) { return e.code === 47; })[0];
      if (loopAt || err47) {
        var hosts = {}, schemes = {};
        urls.forEach(function (u) { var p = parseUrl(u); if (p) { hosts[p.hostname] = 1; schemes[p.protocol] = 1; } });
        var kind = Object.keys(schemes).length > 1 && Object.keys(hosts).length === 1 ? 'scheme' : Object.keys(hosts).length > 1 && Object.keys(schemes).length === 1 ? 'host' : 'mixed';
        add('fix', 'loop.' + kind, { start: label, at: loopAt || urls[urls.length - 1] || '' }, uniq(urls).slice(0, 6));
        if (c.cloudflare) add('check', 'loop.cloudflare', { start: label });
      }

      c.hops.forEach(function (h, hi) {
        var isStart = hi === 0;
        // --- plain HTTP hops ---
        if (h.scheme === 'http') {
          if (h.hsts) add('info', 'hsts.overhttp', { url: h.url });
          if (!h.redirect && h.status < 400) add('fix', 'http.noredirect', { url: h.url, status: h.status });
          if (!isStart) {
            var prev = c.hops[hi - 1];
            add('fix', prev.scheme === 'https' ? 'hop.downgrade' : 'hop.insecure', { start: label, url: h.url, n: h.n, from: prev.url || '' });
          }
          if (h.redirect && h.location) {
            var to = parseUrl(h.location, h.url);
            if (to && isStart && D && h.host === D) {
              if (to.hostname.toLowerCase() === WWW) add(to.protocol === 'http:' ? 'fix' : 'check', 'wwwfirst', { start: h.url, to: normUrl(to), want: 'https://' + D, secure: to.protocol === 'https:' ? 'y' : 'n' });
              else if (to.protocol === 'https:' && to.hostname.toLowerCase() !== D) add('check', 'firstother', { start: h.url, to: normUrl(to), want: 'https://' + D });
            }
            if (to && to.protocol === 'https:' && (h.status === 302 || h.status === 303 || h.status === 307)) add('info', 'temporary', { url: h.url, status: h.status });
          }
        }
        // --- HTTPS hops ---
        if (h.scheme === 'https') {
          httpsAnswered[h.host] = true;
          if (h.hsts) {
            if (!seenHsts[h.host]) seenHsts[h.host] = h.hsts;
            if (h.hstsCount > 1) add('check', 'hsts.multiple', { url: h.url, n: h.hstsCount, first: h.hsts.raw });
          } else if (h.status < 400) {
            if (h.redirect) add('check', 'hsts.missing.redirect', { url: h.url, to: h.location || '' });
            else add('check', 'hsts.missing.final', { url: h.url });
          }
        }
        if (h.redirect && !h.location) add('check', 'nolocation', { url: h.url || label, status: h.status });
        if (h.headers.refresh) add('check', 'refresh', { url: h.url || label, value: h.headers.refresh[0] });
      });

      // --- curl errors ---
      c.errors.forEach(function (e) {
        if (e.code === 47) return;
        var at = c.pendingUrl || label;
        var p = parseUrl(at);
        if (p && p.protocol === 'https:') httpsBroken[p.hostname.toLowerCase()] = e;
        var k = e.code === 60 ? 'err.cert' : e.code === 35 ? 'err.tls' : e.code === 6 ? 'err.dns' : (e.code === 7 || e.code === 28) ? 'err.connect' : 'err.other';
        var https = p && p.protocol === 'https:';
        add(https || e.code === 6 ? 'fix' : 'check', k, { url: at, code: e.code, msg: e.msg, https: https ? 'y' : 'n', start: label });
      });

      var redirects = c.hops.filter(function (h) { return h.redirect; }).length;
      if (redirects > MAX_REDIRECTS && !loopAt && !err47) add('check', 'toomany', { start: label, n: redirects, max: MAX_REDIRECTS });

      if (c.finalUrl) {
        finals[c.finalUrl] = (finals[c.finalUrl] || 0) + 1;
        if (c.finalStatus >= 400) add('check', c.finalStatus === 405 || c.finalStatus === 501 ? 'final.head' : 'final.error', { url: c.finalUrl, status: c.finalStatus });
      } else if (c.hops.length && c.hops[c.hops.length - 1].redirect && !c.errors.length && !loopAt) {
        add('info', 'incomplete', { start: label });
      }
    });

    // --- where does the site end up? ---
    var finalList = Object.keys(finals).filter(function (u) { return finals[u]; });
    var okFinals = finalList.filter(function (u) { return /^https:/.test(u); });
    result.canonical = (okFinals.length ? okFinals : finalList).sort(function (a, b) { return finals[b] - finals[a]; })[0] || null;
    var finalHosts = uniq(finalList.map(function (u) { var p = parseUrl(u); return p.protocol + '//' + p.hostname; }));
    if (finalHosts.length > 1 && D && finalHosts.every(function (x) { return registrable(parseUrl(x).hostname) === D; })) add('check', 'twofinals', {}, finalHosts);

    // --- HSTS quality, per host that answered over HTTPS ---
    Object.keys(seenHsts).forEach(function (host) {
      var h = seenHsts[host], url = 'https://' + host;
      h.problems.forEach(function (p) {
        if (p.k === 'badmaxage') add('fix', 'hsts.badmaxage', { url: url, d: p.d });
        else if (p.k === 'typo') add('check', 'hsts.typo', { url: url, d: p.d, want: p.want });
        else if (p.k === 'unknown') add('info', 'hsts.unknown', { url: url, d: p.d });
        else if (p.k === 'repeated') add('info', 'hsts.repeated', { url: url, d: p.d });
        else if (p.k === 'empty') add('info', 'hsts.empty', { url: url });
      });
      if (h.maxAge === null) { if (!h.problems.some(function (p) { return p.k === 'badmaxage'; })) add('fix', 'hsts.nomaxage', { url: url, raw: h.raw }); }
      else if (h.maxAge === 0) add('check', 'hsts.zero', { url: url });
      else if (h.maxAge < ONE_YEAR) {
        var stage = RAMP.indexOf(h.maxAge);
        var next = stage >= 0 ? (RAMP[stage + 1] || ONE_YEAR) : nextStage(h.maxAge);
        add('info', 'hsts.ramp', { url: url, age: h.maxAge, human: human(h.maxAge), next: next, nexthuman: human(next) });
      } else if (h.maxAge > TEN_YEARS) add('info', 'hsts.huge', { url: url, age: h.maxAge });
      if (h.preload) {
        var eligible = h.includeSubDomains && h.maxAge !== null && h.maxAge >= ONE_YEAR;
        add('check', D && host !== D ? 'preload.elsewhere' : eligible ? 'preload.sent' : 'preload.sentbad', { url: url, raw: h.raw, domain: D || host });
      } else if (h.includeSubDomains && D && host === D) add('info', 'hsts.subdomains', { url: url, domain: D });
    });
    if (D && seenHsts[WWW] && httpsAnswered[D] && !seenHsts[D]) add('check', 'hsts.wwwonly', { domain: D });
    if (D && seenHsts[WWW] && !httpsAnswered[D] && !httpsBroken[D]) add('info', 'hsts.apexunknown', { domain: D });

    // --- hstspreload.org checklist ---
    if (D) result.preload = preloadChecklist(D, chains, seenHsts, httpsAnswered, httpsBroken, firstHost);
    result.ideal = D ? idealRoute(D, result.canonical, seenHsts) : null;

    // --- all good ---
    if (!F.some(function (f) { return f.level === 'fix' || f.level === 'check'; }) && result.stats.hops) add('ok', 'allgood', { n: chains.length });

    F.sort(function (a, b) { return ORDER[a.level] - ORDER[b.level]; });
    // drop exact duplicates (the same hop is often seen from two starting addresses)
    var seenF = {};
    result.findings = F.filter(function (f) { var id = f.key + '|' + (f.vars.url || f.vars.start || '') + '|' + (f.vars.d || ''); if (seenF[id]) return false; seenF[id] = 1; return true; });
    result.verdict = result.findings.some(function (f) { return f.level === 'fix'; }) ? 'fix' : result.findings.some(function (f) { return f.level === 'check'; }) ? 'check' : result.stats.hops ? 'ok' : 'check';
    return result;
  }

  function uniq(a) { var s = {}, o = []; a.forEach(function (x) { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function nextStage(age) { for (var i = 0; i < RAMP.length; i++) if (age < RAMP[i]) return RAMP[i]; return ONE_YEAR; }
  function human(s) {
    if (s % 31536000 === 0 && s >= 31536000) return (s / 31536000) + 'y';
    if (s >= 86400) return Math.round(s / 86400) + 'd';
    if (s >= 3600) return Math.round(s / 3600) + 'h';
    if (s >= 60) return Math.round(s / 60) + 'min';
    return s + 's';
  }

  // Each row: id, state (pass | fail | unknown), detail vars. The wording of every
  // requirement comes from hstspreload.org and chromium/hstspreload.
  function preloadChecklist(D, chains, seenHsts, httpsAnswered, httpsBroken, firstHost) {
    var WWW = 'www.' + D, rows = [];
    function row(id, state, vars) { rows.push({ id: id, state: state, vars: vars || {} }); }

    row('domain', firstHost === D || firstHost === WWW ? 'pass' : 'fail', { host: firstHost, domain: D });

    var certErr = httpsBroken[D] && (httpsBroken[D].code === 60 || httpsBroken[D].code === 35);
    row('cert', certErr ? 'fail' : httpsBroken[D] ? 'fail' : httpsAnswered[D] ? 'pass' : 'unknown', { url: 'https://' + D });

    var c = chains.filter(function (x) { return x.hops[0] && x.hops[0].url === 'http://' + D + '/'; })[0];
    if (!c) row('samehost', 'unknown', { url: 'http://' + D });
    else {
      var h = c.hops[0], to = h.redirect && h.location ? parseUrl(h.location, h.url) : null;
      if (!to) row('samehost', 'fail', { url: h.url, why: 'noredirect', want: 'https://' + D });
      else if (to.protocol === 'https:' && to.hostname.toLowerCase() === D) row('samehost', 'pass', { url: h.url, to: normUrl(to) });
      else row('samehost', 'fail', { url: h.url, why: to.hostname.toLowerCase() === WWW ? 'www' : 'other', to: normUrl(to), want: 'https://' + D });
    }

    var wwwState = httpsBroken[WWW] ? 'fail' : httpsAnswered[WWW] ? 'pass' : 'unknown';
    row('www', wwwState, { url: 'https://' + WWW });

    var hs = seenHsts[D];
    if (!hs) row('header', httpsAnswered[D] ? 'fail' : 'unknown', { url: 'https://' + D, why: 'none' });
    else {
      var miss = [];
      if (hs.maxAge === null) miss.push('max-age');
      else if (hs.maxAge < ONE_YEAR) miss.push('max-age>=' + ONE_YEAR + ' (now ' + hs.maxAge + ')');
      if (!hs.includeSubDomains) miss.push('includeSubDomains');
      if (!hs.preload) miss.push('preload');
      row('header', miss.length ? 'fail' : 'pass', { url: 'https://' + D, missing: miss.join(', '), raw: hs.raw });
    }

    // "If you are serving an additional redirect from your HTTPS site, that redirect must still have the HSTS header"
    var apexRedirect = null;
    chains.forEach(function (x) { x.hops.forEach(function (hp) { if (hp.url === 'https://' + D + '/' && hp.redirect && !apexRedirect) apexRedirect = hp; }); });
    if (apexRedirect) row('redirecthsts', apexRedirect.hsts ? 'pass' : 'fail', { url: apexRedirect.url, to: apexRedirect.location });

    var insecure = false, many = false;
    chains.forEach(function (x) {
      if (x.hops.filter(function (hp) { return hp.redirect; }).length > MAX_REDIRECTS) many = true;
      x.hops.forEach(function (hp, i) { if (i > 0 && hp.scheme === 'http') insecure = true; });
    });
    row('chain', insecure || many ? 'fail' : 'pass', { why: insecure ? 'insecure' : 'many', max: MAX_REDIRECTS });

    var ready = rows.every(function (r) { return r.state === 'pass'; });
    var failed = rows.some(function (r) { return r.state === 'fail'; });
    var asked = Object.keys(seenHsts).some(function (k) { return seenHsts[k].preload; });
    return { rows: rows, state: ready ? 'ready' : !asked ? 'notasked' : failed ? 'notready' : 'unknown', asked: asked };
  }

  function idealRoute(D, canonical, seenHsts) {
    var WWW = 'www.' + D;
    var c = canonical ? parseUrl(canonical) : null;
    var useWww = c ? c.hostname.toLowerCase() === WWW : false;
    var target = (useWww ? WWW : D);
    var cur = seenHsts[D] || seenHsts[WWW];
    var age = cur && cur.maxAge ? cur.maxAge : RAMP[0];
    var header = 'max-age=' + age + (cur && !cur.includeSubDomains ? '' : '; includeSubDomains');
    if (!cur) header = 'max-age=' + RAMP[0];
    var routes = useWww
      ? [['http://' + D, 'https://' + D, 'https://' + WWW], ['http://' + WWW, 'https://' + WWW], ['https://' + D, 'https://' + WWW]]
      : [['http://' + D, 'https://' + D], ['http://' + WWW, 'https://' + WWW, 'https://' + D], ['https://' + WWW, 'https://' + D]];
    return { domain: D, target: target, www: useWww, header: header, routes: routes, nginx: nginxConf(D, useWww, header), apache: apacheConf(D, useWww, header) };
  }

  function nginxConf(D, useWww, header) {
    var other = useWww ? D : 'www.' + D, target = useWww ? 'www.' + D : D;
    return [
      '# 1) Plain HTTP: go to HTTPS on the SAME name first',
      'server {',
      '    listen 80;',
      '    server_name ' + D + ' www.' + D + ';',
      '    return 301 https://$host$request_uri;',
      '}',
      '# 2) HTTPS on the name you do not use: send the HSTS header, then go to the main name',
      'server {',
      '    listen 443 ssl;',
      '    server_name ' + other + ';',
      '    # ssl_certificate ...; ssl_certificate_key ...;  (the certificate must cover this name too)',
      '    add_header Strict-Transport-Security "' + header + '" always;',
      '    return 301 https://' + target + '$request_uri;',
      '}',
      '# 3) The site itself',
      'server {',
      '    listen 443 ssl;',
      '    server_name ' + target + ';',
      '    add_header Strict-Transport-Security "' + header + '" always;',
      '    # ... the rest of your site',
      '}'
    ].join('\n');
  }
  function apacheConf(D, useWww, header) {
    var esc = function (h) { return h.replace(/\./g, '\\.'); };
    var other = useWww ? D : 'www.' + D, target = useWww ? 'www.' + D : D;
    return [
      '# .htaccess (needs mod_rewrite and mod_headers)',
      'RewriteEngine On',
      '# 1) Plain HTTP: go to HTTPS on the SAME name first',
      '#    Behind Cloudflare or another proxy, %{HTTPS} can be "off" on every request and this rule loops.',
      '#    In that case use the commented line instead of the next one.',
      'RewriteCond %{HTTPS} off',
      '# RewriteCond %{HTTP:X-Forwarded-Proto} !https',
      'RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]',
      '# 2) HTTPS on the name you do not use: go to the main name',
      'RewriteCond %{HTTP_HOST} ^' + esc(other) + '$ [NC]',
      'RewriteRule ^ https://' + target + '%{REQUEST_URI} [L,R=301]',
      '# 3) HSTS on every HTTPS answer, redirects included ("always")',
      'Header always set Strict-Transport-Security "' + header + '" "expr=%{HTTPS} == \'on\'"'
    ].join('\n');
  }

  // ---------------------------------------------------------------------------
  // Words (English / neutral Spanish)
  // ---------------------------------------------------------------------------
  var W = {
    en: {
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.info': 'NOTE', 'lv.ok': 'OK', fixlabel: 'What to do',
      'v.fix': 'Visitors can hit a warning, a loop or an unprotected hop on the way to your site.',
      'v.check': 'The site is reachable, but the route has weak spots worth fixing.',
      'v.ok': 'Every hop is HTTPS and the HSTS header is where it should be.',
      'v.empty': 'No HTTP answers found in the text. Paste the output of the command shown above.',
      route: 'Route', asked: 'asked for', hop: 'hop', nohsts: 'no HSTS', hstsword: 'HSTS', unknownurl: '(address not shown in the paste)',
      stopped: 'curl stopped here', ends: 'ends', plainhttp: 'plain HTTP',
      preload: 'HSTS preload list: the hstspreload.org requirements', pre_ready: 'Meets every requirement that can be read from the paste.',
      pre_notready: 'Not eligible yet.', pre_notasked: 'Your header does not ask for preload, and that is fine. This list is only for reference.', pre_unknown: 'Cannot tell yet: some addresses are missing from the paste.',
      pre_warn: 'Before you ask for it: hstspreload.org itself says "HSTS preloading is not recommended". It applies to every subdomain, including internal ones that are not public, and leaving the list "may take 6-12 weeks to reach most Chrome users". Plain HSTS (without preload) already gives most of the benefit.',
      'p.pass': 'yes', 'p.fail': 'no', 'p.unknown': 'not in the paste',
      ideal: 'The route it should have', idealnote: 'Each arrow is one redirect. Plain HTTP only on the very first request; the HSTS header on every HTTPS answer.',
      header: 'Header to send on HTTPS answers', rampnote: 'Raise max-age in stages (5 minutes, 1 week, 1 month, then 1 year), waiting the full time at each stage and checking that nothing breaks. Add includeSubDomains only when every subdomain works over HTTPS.',
      cmd: 'Command', read: 'Read'
    },
    es: {
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.info': 'NOTA', 'lv.ok': 'BIEN', fixlabel: 'Qué hacer',
      'v.fix': 'Tus visitantes pueden toparse con un aviso, un bucle o un salto sin protección antes de llegar a tu sitio.',
      'v.check': 'Se llega al sitio, pero la ruta tiene puntos débiles que conviene arreglar.',
      'v.ok': 'Todos los saltos van por HTTPS y la cabecera HSTS está donde debe.',
      'v.empty': 'No se encontraron respuestas HTTP en el texto. Pega la salida del comando que aparece arriba.',
      route: 'Ruta', asked: 'se pidió', hop: 'salto', nohsts: 'sin HSTS', hstsword: 'HSTS', unknownurl: '(dirección que no aparece en lo pegado)',
      stopped: 'curl se detuvo aquí', ends: 'termina', plainhttp: 'HTTP sin cifrar',
      preload: 'Lista de precarga HSTS: los requisitos de hstspreload.org', pre_ready: 'Cumple todos los requisitos que se pueden leer en lo pegado.',
      pre_notready: 'Todavía no cumple.', pre_notasked: 'Tu cabecera no pide la precarga, y está bien así. Esta lista es solo de referencia.', pre_unknown: 'Aún no se puede saber: faltan direcciones en lo pegado.',
      pre_warn: 'Antes de pedirla: el propio hstspreload.org dice «HSTS preloading is not recommended» (no se recomienda la precarga). Se aplica a todos los subdominios, también a los internos que no son públicos, y salir de la lista «may take 6-12 weeks to reach most Chrome users» (de 6 a 12 semanas). HSTS normal, sin preload, ya da casi todo el beneficio.',
      'p.pass': 'sí', 'p.fail': 'no', 'p.unknown': 'no está en lo pegado',
      ideal: 'La ruta que debería tener', idealnote: 'Cada flecha es una redirección. HTTP sin cifrar solo en la primera petición; la cabecera HSTS en todas las respuestas HTTPS.',
      header: 'Cabecera para las respuestas HTTPS', rampnote: 'Sube max-age por etapas (5 minutos, 1 semana, 1 mes y luego 1 año), esperando el tiempo completo en cada una y comprobando que nada se rompa. Agrega includeSubDomains solo cuando todos los subdominios funcionen por HTTPS.',
      cmd: 'Comando', read: 'Leído'
    }
  };

  // key -> [title, body, fix] per language. {x} is replaced by vars.x
  var TXT = {
    en: {
      'hop.insecure': ['Hop {n} travels over plain HTTP: {url}', 'From {start}, the visitor is sent to another http:// address before reaching HTTPS. Anyone on the same network can read or rewrite that hop. Since Chrome 154, when the HTTPS version of an address in the route does not answer, Chrome shows its "Ask-before-HTTP" warning before continuing, and several insecure redirects can mean several warnings.', 'Make the first redirect go to https:// on the same name, and only then change the name. No address in the route should start with http:// except the one the visitor typed.'],
      'hop.downgrade': ['The route goes back from HTTPS to plain HTTP: {url}', '{from} redirects to an http:// address. The visitor leaves the encrypted connection in the middle of the route. The hstspreload.org checker reports this as "Insecure redirect".', 'Change that redirect so it points to https://. Look for an old rule in the server, in the CMS "site address" setting or in a redirect plugin.'],
      'http.noredirect': ['{url} answers over plain HTTP and does not redirect (status {status})', 'The site can be used without encryption: passwords, forms and cookies travel in clear text. hstspreload.org requires "Redirect from HTTP to HTTPS on the same host".', 'Add a permanent redirect (301) from http:// to https:// on the same name. If you use Cloudflare, "Always Use HTTPS" does it at the edge.'],
      'wwwfirst': ['{start} jumps to www before securing the bare domain', 'The first redirect goes to {to}. The bare domain never answers over HTTPS in this route, so browsers never record HSTS for it, and an includeSubDomains sent by www only covers names under www. The hstspreload.org checker rejects this as "HTTP redirects to www first": the address "should immediately redirect to {want} (HTTPS) before adding the www subdomain".', 'Two steps instead of one: {start} → {want} (with the HSTS header) → https://www. The bare domain needs a certificate that covers it.'],
      'firstother': ['{start} redirects straight to another name: {to}', 'The first redirect skips the HTTPS version of the name the visitor typed. The hstspreload.org checker expects the first redirect "to a secure page on the same host ({want})".', 'If this name is only a forwarder, it is fine as long as {to} is yours. If it is your main domain, redirect to {want} first.'],
      'temporary': ['{url} redirects to HTTPS with a temporary status ({status})', 'It works, but a 302, 303 or 307 is not stored by browsers by default, so every visit repeats the plain-HTTP request. A 301 or 308 "is heuristically cacheable" (RFC 9110).', 'Use 301 (or 308) for the http:// to https:// redirect once you are sure it is permanent.'],
      'hsts.overhttp': ['{url} sends the HSTS header over plain HTTP', 'It has no effect there: browsers must ignore HSTS received over an insecure connection, and RFC 6797 says a host "MUST NOT include the STS header field in HTTP responses conveyed over non-secure transport". The hstspreload.org checker calls it "Unnecessary HSTS header over HTTP".', 'Harmless, but send the header only on HTTPS answers so you can tell whether the HTTPS side really has it.'],
      'hsts.missing.redirect': ['The HTTPS redirect at {url} has no HSTS header', 'This address answers over HTTPS and redirects to {to} without the Strict-Transport-Security header. Browsers record HSTS per name, so this name stays unprotected: the next visit can start over plain HTTP again. hstspreload.org: "If you are serving an additional redirect from your HTTPS site, that redirect must still have the HSTS header (rather than the page it redirects to)".', 'Send the header on redirects too. In nginx add "always" to add_header; in Apache use "Header always set". Many setups add the header only to pages, not to redirects.'],
      'hsts.missing.final': ['{url} does not send the HSTS header', 'Without Strict-Transport-Security, a browser that is told to open http:// will try plain HTTP first every time, and the redirect to HTTPS can be intercepted on a shared network.', 'Start small: Strict-Transport-Security: max-age=300, then raise it in stages (see the route below).'],
      'hsts.multiple': ['{url} sends {n} HSTS headers', 'Usually the server and the CMS or a plugin each add their own. A browser must "process only the first such header field" (RFC 6797), which here is: {first}', 'Keep one. Remove it from the place you control least (the plugin), and check again.'],
      'hsts.badmaxage': ['The HSTS header at {url} has a max-age browsers cannot read: {d}', 'A header that does not follow the grammar is ignored completely, so this site has no HSTS in practice.', 'Write it as max-age= followed by a number of seconds, for example max-age=31536000.'],
      'hsts.nomaxage': ['The HSTS header at {url} has no max-age: {raw}', 'max-age is the only required part. Without it browsers ignore the whole header.', 'Add max-age with a number of seconds.'],
      'hsts.typo': ['Misspelt directive in the HSTS header at {url}: {d}', 'Browsers ignore directives they do not know, so this one is not doing anything.', 'Write it exactly as {want}.'],
      'hsts.unknown': ['Unknown directive in the HSTS header at {url}: {d}', 'Browsers ignore it. It may be a typing mistake.', ''],
      'hsts.repeated': ['The HSTS header at {url} repeats {d}', 'The hstspreload.org checker warns about repeated directives; strict parsers may reject the header.', 'Leave each directive once.'],
      'hsts.empty': ['The HSTS header at {url} has an empty directive or an extra semicolon', 'It usually still works, but the hstspreload.org checker warns about it.', ''],
      'hsts.zero': ['{url} sends max-age=0: it is switching HSTS off', 'max-age=0 tells browsers to forget the HSTS policy for this name. That is the right thing only if you are deliberately turning HSTS off or leaving the preload list.', 'If it is not on purpose, set a real value (start with max-age=300).'],
      'hsts.ramp': ['HSTS at {url} lasts {human} (max-age={age})', 'hstspreload.org recommends raising max-age in stages (5 minutes, 1 week, 1 month) and to "wait the full max-age of the stage before you move on". The preload list needs at least 31536000 (1 year).', 'When this stage has passed without problems, the next one is max-age={next} ({nexthuman}).'],
      'hsts.huge': ['max-age at {url} is longer than 10 years ({age})', 'The hstspreload.org checker notes that this is "an unusually long value". One or two years is what most sites use.', ''],
      'hsts.subdomains': ['includeSubDomains is on for {domain}', 'Every subdomain of {domain} must work over HTTPS, including internal ones that are not public (webmail, intranet, old panels, printers with a web page). A browser that has seen this header will refuse plain HTTP on all of them.', 'List your subdomains before raising max-age.'],
      'hsts.wwwonly': ['www sends HSTS, the bare domain {domain} does not', 'HSTS is recorded per name. The header on www does not protect {domain} itself, which is the name people type.', 'Send the same header on the HTTPS answers of {domain}, redirects included.'],
      'hsts.apexunknown': ['The paste does not show whether https://{domain} sends HSTS', 'Only www was checked. HSTS on www does not protect the bare domain.', 'Run the command for all four addresses (see above).'],
      'preload.elsewhere': ['{url} sends "preload", but the list reads the header of {domain}', 'Only whole registered domains are accepted, and the checker looks at the HSTS header of https://{domain}. On this name the word preload does nothing except announce an intention.', 'Remove "preload" here unless you really plan to preload {domain}, and read the warning in the checklist below first.'],
      'preload.sent': ['{url} sends "preload" with everything the list asks of the header', 'hstspreload.org: a site that sends the preload directive "is considered to be requesting inclusion in the preload list". The page describes no ownership check: the header is the consent, and the form only asks for the domain name. Once listed, every subdomain is HTTPS-only in all major browsers and leaving "may take 6-12 weeks to reach most Chrome users, and may take longer for other browsers".', 'If you chose this on purpose, fine. If it came from a copied snippet or a plugin default, remove "preload" from the header now.'],
      'preload.sentbad': ['{url} sends "preload" but the header does not meet the list requirements: {raw}', 'The preload list needs max-age of at least 31536000, includeSubDomains and preload together. As it is, the word preload does nothing useful and only signals an intention.', 'Decide: either complete the requirements knowing the consequences, or remove "preload".'],
      'loop.scheme': ['Redirect loop between HTTP and HTTPS starting at {start}', 'The same address appears twice: {at}. One layer sends visitors to HTTPS and another sends them back to HTTP. Browsers show ERR_TOO_MANY_REDIRECTS or "The page isn\'t redirecting properly" and the site is down for everyone.', 'Find the two rules that disagree. Typical pair: a proxy or CDN that talks to your server over HTTP while the server (or the CMS) redirects every HTTP request to HTTPS.'],
      'loop.host': ['Redirect loop between two names starting at {start}', 'The same address appears twice: {at}. One rule adds www and another removes it. The site is down for everyone (ERR_TOO_MANY_REDIRECTS).', 'Pick one main name and make every layer agree: the server rule, the CMS "site address" setting and any redirect at the DNS or CDN provider.'],
      'loop.mixed': ['Redirect loop starting at {start}', 'The same address appears twice: {at}. The site is down for everyone (ERR_TOO_MANY_REDIRECTS).', 'Follow the route below hop by hop and find which rule sends visitors back.'],
      'loop.cloudflare': ['This site is behind Cloudflare: the causes Cloudflare documents for this loop', 'Cloudflare lists: SSL/TLS mode "Flexible" while the origin redirects HTTP to HTTPS; mode "Full" or "Full (strict)" while the origin redirects HTTPS to HTTP; "Always Use HTTPS" or HSTS on while the origin redirects HTTPS to HTTP; a redirect rule that conflicts.', 'In the Cloudflare panel open SSL/TLS and look at the encryption mode first. With a certificate on your server, "Full (strict)" plus no HTTPS-to-HTTP rule at the origin ends the loop.'],
      'toomany': ['{n} redirects before reaching the site from {start}', 'Each one is a full round trip for the visitor. The hstspreload.org checker stops with "Too many redirects" above {max}.', 'Merge steps: one hop to HTTPS on the same name, one hop to the main name.'],
      'twofinals': ['Different starting addresses end at different sites', 'The same site is being served under more than one name or protocol. Visitors and search engines see two copies, and cookies and HSTS apply to only one of them.', 'Choose one final address and redirect the others to it.'],
      'nolocation': ['{url} answers {status} without a Location header', 'A redirect status with no destination leaves the browser with a blank page.', 'Check the rule that produces this answer.'],
      'refresh': ['{url} redirects with a Refresh header: {value}', 'This kind of redirect happens after the page is delivered. Tools that follow redirects (curl, the hstspreload.org checker, some search engines) do not see it.', 'Use a real 301 redirect.'],
      'err.cert': ['The certificate at {url} is not accepted', 'curl reported: ({code}) {msg}. Browsers will show a full-page certificate error on this address. hstspreload.org requires a valid certificate, and with HSTS active visitors cannot click through the error.', 'Renew or reissue the certificate so it covers this exact name (bare domain and www are different names).'],
      'err.tls': ['The secure connection to {url} fails', 'curl reported: ({code}) {msg}. Something breaks in the TLS handshake: no certificate for this name, an old protocol, or the port is answering something that is not HTTPS.', 'Ask your hosting provider to enable HTTPS for this exact name.'],
      'err.dns': ['{url} does not exist in DNS', 'curl reported: ({code}) {msg}. If people type this name (for example with www), they get an error page.', 'Create the DNS record for this name, or ignore this if you do not use the name at all.'],
      'err.connect': ['Nothing answers at {url}', 'curl reported: ({code}) {msg}. If this is the HTTPS version of a name in your route, Chrome cannot upgrade the visit and, since Chrome 154, shows the "Ask-before-HTTP" warning before falling back to plain HTTP. Chrome remembers the visitor\'s choice for 15 days.', 'Enable HTTPS (port 443) for this name. Domain forwarding services often answer only on port 80: ask the provider whether they support HTTPS.'],
      'err.other': ['curl stopped at {url}', 'curl reported: ({code}) {msg}.', 'Run the command again; if it repeats, look up the number in the curl error list.'],
      'final.head': ['{url} answers {status} to this kind of request', 'Some servers reject HEAD requests, which is what curl -I sends. The redirects above are still valid.', 'To see the real answer use: curl -sSL -o /dev/null -D - ' + '{url}'],
      'final.error': ['The route ends in an error: {status} at {url}', 'The redirects work but the destination does not answer with a page.', 'Open the address in a browser. If it works there, the server may be blocking curl.'],
      'incomplete': ['The route from {start} is cut', 'The last answer in the paste is a redirect. curl -I without -L shows only the first hop.', 'Use -L so curl follows the redirects: curl -sSIL ' + '{start}'],
      'nostart': ['Block {n} does not say which address was asked for', 'curl -I does not print the address. The first hop is shown without a name, and the checks that depend on it are skipped.', 'Put a line with the address before each block (the command above does it), or use the "address you asked for" box.'],
      'allgood': ['Nothing to fix in the {n} route(s) read', 'Every redirect goes to HTTPS on the same name first, no hop travels over plain HTTP after the first request, and the HTTPS answers carry the HSTS header.', '']
    },
    es: {
      'hop.insecure': ['El salto {n} viaja por HTTP sin cifrar: {url}', 'Desde {start}, el visitante pasa por otra dirección http:// antes de llegar a HTTPS. Cualquiera en la misma red puede leer o reescribir ese salto. Desde Chrome 154, cuando la versión HTTPS de una dirección de la ruta no responde, Chrome muestra su aviso «Ask-before-HTTP» antes de continuar, y varias redirecciones inseguras pueden significar varios avisos.', 'Haz que la primera redirección vaya a https:// en el mismo nombre y solo después cambie de nombre. Ninguna dirección de la ruta debería empezar con http://, salvo la que escribió el visitante.'],
      'hop.downgrade': ['La ruta vuelve de HTTPS a HTTP sin cifrar: {url}', '{from} redirige a una dirección http://. El visitante sale de la conexión cifrada a mitad de camino. El comprobador de hstspreload.org lo informa como «Insecure redirect».', 'Cambia esa redirección para que apunte a https://. Busca una regla antigua en el servidor, en el ajuste «dirección del sitio» del gestor de contenidos o en un plugin de redirecciones.'],
      'http.noredirect': ['{url} responde por HTTP sin cifrar y no redirige (estado {status})', 'El sitio se puede usar sin cifrado: contraseñas, formularios y cookies viajan en texto claro. hstspreload.org exige redirigir de HTTP a HTTPS en el mismo nombre.', 'Agrega una redirección permanente (301) de http:// a https:// en el mismo nombre. Si usas Cloudflare, «Always Use HTTPS» lo hace en el borde.'],
      'wwwfirst': ['{start} salta a www antes de asegurar el dominio sin www', 'La primera redirección va a {to}. En esta ruta el dominio sin www nunca responde por HTTPS, así que los navegadores nunca anotan HSTS para él, y un includeSubDomains enviado por www solo cubre los nombres que cuelgan de www. El comprobador de hstspreload.org lo rechaza con «HTTP redirects to www first»: la dirección debe redirigir de inmediato a {want} (HTTPS) antes de agregar el www.', 'Dos pasos en vez de uno: {start} → {want} (con la cabecera HSTS) → https://www. El dominio sin www necesita un certificado que lo cubra.'],
      'firstother': ['{start} redirige directo a otro nombre: {to}', 'La primera redirección se salta la versión HTTPS del nombre que escribió el visitante. El comprobador de hstspreload.org espera que la primera redirección vaya a una página segura en el mismo nombre ({want}).', 'Si este nombre es solo un reenvío, está bien mientras {to} sea tuyo. Si es tu dominio principal, redirige primero a {want}.'],
      'temporary': ['{url} redirige a HTTPS con un estado temporal ({status})', 'Funciona, pero los navegadores no guardan por defecto un 302, 303 o 307, así que cada visita repite la petición por HTTP sin cifrar. Un 301 o un 308 sí se puede guardar (RFC 9110).', 'Usa 301 (o 308) para la redirección de http:// a https:// cuando tengas claro que es definitiva.'],
      'hsts.overhttp': ['{url} envía la cabecera HSTS por HTTP sin cifrar', 'Ahí no tiene efecto: los navegadores deben ignorar la cabecera HSTS recibida por una conexión insegura, y el RFC 6797 dice que no debe enviarse por transporte no seguro. El comprobador de hstspreload.org lo llama «Unnecessary HSTS header over HTTP».', 'No hace daño, pero envíala solo en las respuestas HTTPS para poder distinguir si el lado HTTPS de verdad la tiene.'],
      'hsts.missing.redirect': ['La redirección HTTPS en {url} no lleva la cabecera HSTS', 'Esta dirección responde por HTTPS y redirige a {to} sin la cabecera Strict-Transport-Security. Los navegadores anotan HSTS por nombre, así que este nombre queda sin protección: la próxima visita puede volver a empezar por HTTP sin cifrar. hstspreload.org pide que, si hay una redirección adicional desde el sitio HTTPS, esa redirección lleve la cabecera (y no solo la página a la que redirige).', 'Envía la cabecera también en las redirecciones. En nginx agrega «always» a add_header; en Apache usa «Header always set». Muchas configuraciones la ponen solo en las páginas.'],
      'hsts.missing.final': ['{url} no envía la cabecera HSTS', 'Sin Strict-Transport-Security, un navegador al que le piden abrir http:// prueba cada vez primero por HTTP sin cifrar, y la redirección a HTTPS se puede interceptar en una red compartida.', 'Empieza con poco: Strict-Transport-Security: max-age=300, y súbelo por etapas (mira la ruta más abajo).'],
      'hsts.multiple': ['{url} envía {n} cabeceras HSTS', 'Lo habitual es que el servidor y el gestor de contenidos o un plugin agreguen cada uno la suya. El navegador solo procesa la primera (RFC 6797), que aquí es: {first}', 'Deja una. Quítala del lugar que menos controlas (el plugin) y vuelve a comprobar.'],
      'hsts.badmaxage': ['La cabecera HSTS en {url} tiene un max-age que los navegadores no pueden leer: {d}', 'Una cabecera que no respeta la gramática se ignora entera, así que en la práctica este sitio no tiene HSTS.', 'Escríbelo como max-age= seguido de un número de segundos, por ejemplo max-age=31536000.'],
      'hsts.nomaxage': ['La cabecera HSTS en {url} no tiene max-age: {raw}', 'max-age es la única parte obligatoria. Sin ella los navegadores ignoran toda la cabecera.', 'Agrega max-age con un número de segundos.'],
      'hsts.typo': ['Directiva mal escrita en la cabecera HSTS de {url}: {d}', 'Los navegadores ignoran las directivas que no conocen, así que esta no está haciendo nada.', 'Escríbela exactamente así: {want}.'],
      'hsts.unknown': ['Directiva desconocida en la cabecera HSTS de {url}: {d}', 'Los navegadores la ignoran. Puede ser un error al escribir.', ''],
      'hsts.repeated': ['La cabecera HSTS en {url} repite {d}', 'El comprobador de hstspreload.org avisa de las directivas repetidas; un lector estricto puede rechazar la cabecera.', 'Deja cada directiva una sola vez.'],
      'hsts.empty': ['La cabecera HSTS en {url} tiene una directiva vacía o un punto y coma de más', 'Normalmente funciona igual, pero el comprobador de hstspreload.org lo avisa.', ''],
      'hsts.zero': ['{url} envía max-age=0: está apagando HSTS', 'max-age=0 le dice al navegador que olvide la política HSTS de este nombre. Solo es correcto si estás apagando HSTS a propósito o saliendo de la lista de precarga.', 'Si no es a propósito, pon un valor real (empieza con max-age=300).'],
      'hsts.ramp': ['HSTS en {url} dura {human} (max-age={age})', 'hstspreload.org recomienda subir max-age por etapas (5 minutos, 1 semana, 1 mes) y esperar el tiempo completo de cada etapa antes de pasar a la siguiente. La lista de precarga pide al menos 31536000 (1 año).', 'Cuando esta etapa pase sin problemas, la siguiente es max-age={next} ({nexthuman}).'],
      'hsts.huge': ['max-age en {url} supera los 10 años ({age})', 'El comprobador de hstspreload.org anota que es un valor inusualmente largo. Uno o dos años es lo que usa la mayoría.', ''],
      'hsts.subdomains': ['includeSubDomains está activo en {domain}', 'Todos los subdominios de {domain} tienen que funcionar por HTTPS, también los internos que no son públicos (correo web, intranet, paneles antiguos, impresoras con página web). Un navegador que ya vio esta cabecera se negará a usar HTTP sin cifrar en todos ellos.', 'Haz la lista de tus subdominios antes de subir max-age.'],
      'hsts.wwwonly': ['www envía HSTS y el dominio sin www ({domain}) no', 'HSTS se anota por nombre. La cabecera en www no protege a {domain}, que es el nombre que la gente escribe.', 'Envía la misma cabecera en las respuestas HTTPS de {domain}, redirecciones incluidas.'],
      'hsts.apexunknown': ['Lo pegado no muestra si https://{domain} envía HSTS', 'Solo se revisó www. HSTS en www no protege al dominio sin www.', 'Ejecuta el comando para las cuatro direcciones (ver arriba).'],
      'preload.elsewhere': ['{url} envía «preload», pero la lista lee la cabecera de {domain}', 'Solo se aceptan dominios registrados completos, y el comprobador mira la cabecera HSTS de https://{domain}. En este nombre la palabra preload no hace nada más que anunciar una intención.', 'Quita «preload» de aquí salvo que de verdad pienses precargar {domain}, y lee antes la advertencia de la lista de requisitos de abajo.'],
      'preload.sent': ['{url} envía «preload» con todo lo que la lista pide a la cabecera', 'hstspreload.org considera que un sitio que envía la directiva preload está pidiendo entrar en la lista de precarga. La página no describe ninguna comprobación de propiedad: la cabecera es el consentimiento y el formulario solo pide el nombre del dominio. Una vez dentro, todos los subdominios quedan solo por HTTPS en los navegadores principales, y salir tarda de 6 a 12 semanas en llegar a la mayoría de usuarios de Chrome, y más en otros navegadores.', 'Si lo elegiste a propósito, bien. Si vino de un fragmento copiado o del valor por defecto de un plugin, quita «preload» de la cabecera ahora.'],
      'preload.sentbad': ['{url} envía «preload», pero la cabecera no cumple los requisitos de la lista: {raw}', 'La lista de precarga pide max-age de al menos 31536000, includeSubDomains y preload juntos. Tal como está, la palabra preload no aporta nada y solo declara una intención.', 'Decide: o completas los requisitos sabiendo las consecuencias, o quitas «preload».'],
      'loop.scheme': ['Bucle de redirecciones entre HTTP y HTTPS desde {start}', 'La misma dirección aparece dos veces: {at}. Una capa manda al visitante a HTTPS y otra lo devuelve a HTTP. El navegador muestra ERR_TOO_MANY_REDIRECTS y el sitio está caído para todos.', 'Busca las dos reglas que se contradicen. La pareja típica: un proxy o CDN que habla con tu servidor por HTTP mientras el servidor (o el gestor de contenidos) redirige todo HTTP a HTTPS.'],
      'loop.host': ['Bucle de redirecciones entre dos nombres desde {start}', 'La misma dirección aparece dos veces: {at}. Una regla agrega el www y otra lo quita. El sitio está caído para todos (ERR_TOO_MANY_REDIRECTS).', 'Elige un nombre principal y haz que todas las capas coincidan: la regla del servidor, el ajuste «dirección del sitio» del gestor de contenidos y cualquier redirección en el proveedor de DNS o CDN.'],
      'loop.mixed': ['Bucle de redirecciones desde {start}', 'La misma dirección aparece dos veces: {at}. El sitio está caído para todos (ERR_TOO_MANY_REDIRECTS).', 'Sigue la ruta de abajo salto por salto y encuentra qué regla devuelve al visitante.'],
      'loop.cloudflare': ['El sitio está detrás de Cloudflare: las causas que Cloudflare documenta para este bucle', 'Cloudflare enumera: modo SSL/TLS «Flexible» mientras el origen redirige HTTP a HTTPS; modo «Full» o «Full (strict)» mientras el origen redirige HTTPS a HTTP; «Always Use HTTPS» o HSTS activos mientras el origen redirige HTTPS a HTTP; una regla de redirección en conflicto.', 'En el panel de Cloudflare abre SSL/TLS y mira primero el modo de cifrado. Con certificado en tu servidor, «Full (strict)» y ninguna regla de HTTPS a HTTP en el origen terminan el bucle.'],
      'toomany': ['{n} redirecciones antes de llegar al sitio desde {start}', 'Cada una es un viaje completo de ida y vuelta para el visitante. El comprobador de hstspreload.org se detiene con «Too many redirects» por encima de {max}.', 'Junta pasos: un salto a HTTPS en el mismo nombre y un salto al nombre principal.'],
      'twofinals': ['Direcciones de partida distintas terminan en sitios distintos', 'El mismo sitio se sirve con más de un nombre o protocolo. Visitantes y buscadores ven dos copias, y las cookies y HSTS valen solo para una.', 'Elige una dirección final y redirige las demás hacia ella.'],
      'nolocation': ['{url} responde {status} sin cabecera Location', 'Un estado de redirección sin destino deja al navegador con una página en blanco.', 'Revisa la regla que produce esta respuesta.'],
      'refresh': ['{url} redirige con una cabecera Refresh: {value}', 'Este tipo de redirección ocurre después de entregar la página. Las herramientas que siguen redirecciones (curl, el comprobador de hstspreload.org, algunos buscadores) no la ven.', 'Usa una redirección 301 de verdad.'],
      'err.cert': ['El certificado de {url} no se acepta', 'curl informó: ({code}) {msg}. Los navegadores mostrarán un error de certificado a pantalla completa en esta dirección. hstspreload.org exige un certificado válido, y con HSTS activo el visitante no puede saltarse el error.', 'Renueva o vuelve a emitir el certificado para que cubra exactamente este nombre (con www y sin www son nombres distintos).'],
      'err.tls': ['La conexión segura con {url} falla', 'curl informó: ({code}) {msg}. Algo se rompe al negociar TLS: no hay certificado para este nombre, el protocolo es antiguo o el puerto responde algo que no es HTTPS.', 'Pide a tu proveedor de hosting que active HTTPS para este nombre exacto.'],
      'err.dns': ['{url} no existe en el DNS', 'curl informó: ({code}) {msg}. Si la gente escribe este nombre (por ejemplo con www), recibe una página de error.', 'Crea el registro DNS de este nombre, o ignóralo si no lo usas para nada.'],
      'err.connect': ['Nada responde en {url}', 'curl informó: ({code}) {msg}. Si es la versión HTTPS de un nombre de tu ruta, Chrome no puede mejorar la visita y, desde Chrome 154, muestra el aviso «Ask-before-HTTP» antes de volver a HTTP sin cifrar. Chrome recuerda la decisión del visitante durante 15 días.', 'Activa HTTPS (puerto 443) para este nombre. Los servicios de reenvío de dominios muchas veces responden solo en el puerto 80: pregunta al proveedor si admite HTTPS.'],
      'err.other': ['curl se detuvo en {url}', 'curl informó: ({code}) {msg}.', 'Ejecuta el comando otra vez; si se repite, busca el número en la lista de errores de curl.'],
      'final.head': ['{url} responde {status} a este tipo de petición', 'Algunos servidores rechazan las peticiones HEAD, que es lo que envía curl -I. Las redirecciones de arriba siguen siendo válidas.', 'Para ver la respuesta real usa: curl -sSL -o /dev/null -D - ' + '{url}'],
      'final.error': ['La ruta termina en un error: {status} en {url}', 'Las redirecciones funcionan, pero el destino no responde con una página.', 'Abre la dirección en un navegador. Si ahí funciona, puede que el servidor esté bloqueando a curl.'],
      'incomplete': ['La ruta desde {start} está cortada', 'La última respuesta pegada es una redirección. curl -I sin -L muestra solo el primer salto.', 'Usa -L para que curl siga las redirecciones: curl -sSIL ' + '{start}'],
      'nostart': ['El bloque {n} no dice qué dirección se pidió', 'curl -I no imprime la dirección. El primer salto se muestra sin nombre y se omiten las comprobaciones que dependen de él.', 'Pon una línea con la dirección antes de cada bloque (el comando de arriba lo hace) o usa la casilla «dirección que pediste».'],
      'allgood': ['Nada que arreglar en la(s) {n} ruta(s) leída(s)', 'Cada redirección va primero a HTTPS en el mismo nombre, ningún salto viaja por HTTP sin cifrar después de la primera petición y las respuestas HTTPS llevan la cabecera HSTS.', '']
    }
  };

  var PRE = {
    en: {
      domain: 'A whole registered domain, not a subdomain', cert: 'Valid certificate on {url}', samehost: 'HTTP redirects to HTTPS on the same host first',
      www: 'www works over HTTPS (if it exists in DNS)', header: 'HSTS header on {url} with max-age of 1 year or more, includeSubDomains and preload',
      redirecthsts: 'The HTTPS redirect at {url} carries the HSTS header', chain: 'No insecure redirect and no more than {max} redirects',
      'why.www': 'first redirect goes to {to}; it must be {want}', 'why.other': 'first redirect goes to {to}; it must be {want}', 'why.noredirect': 'does not redirect; it must go to {want}',
      'why.missing': 'missing: {missing}', 'why.none': 'no HSTS header', 'why.sub': '{host} is a subdomain; only {domain} can be submitted'
    },
    es: {
      domain: 'Un dominio registrado completo, no un subdominio', cert: 'Certificado válido en {url}', samehost: 'HTTP redirige primero a HTTPS en el mismo nombre',
      www: 'www funciona por HTTPS (si existe en el DNS)', header: 'Cabecera HSTS en {url} con max-age de 1 año o más, includeSubDomains y preload',
      redirecthsts: 'La redirección HTTPS en {url} lleva la cabecera HSTS', chain: 'Ninguna redirección insegura y no más de {max} redirecciones',
      'why.www': 'la primera redirección va a {to}; debe ser {want}', 'why.other': 'la primera redirección va a {to}; debe ser {want}', 'why.noredirect': 'no redirige; debe ir a {want}',
      'why.missing': 'falta: {missing}', 'why.none': 'sin cabecera HSTS', 'why.sub': '{host} es un subdominio; solo se puede inscribir {domain}'
    }
  };

  function fill(s, vars) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? String(vars[k]) : m; }); }
  function words(lang) { return W[lang === 'es' ? 'es' : 'en']; }
  function finding(f, lang) {
    var t = TXT[lang === 'es' ? 'es' : 'en'][f.key] || [f.key, '', ''];
    return { title: fill(t[0], f.vars), body: fill(t[1], f.vars), fix: fill(t[2], f.vars) };
  }
  function verdictText(r, lang) { return words(lang)['v.' + r.verdict]; }
  function preloadRow(row, lang) {
    var P = PRE[lang === 'es' ? 'es' : 'en'];
    var why = '';
    if (row.state === 'fail') {
      if (row.id === 'samehost') why = fill(P['why.' + row.vars.why], row.vars);
      else if (row.id === 'header') why = row.vars.why === 'none' ? P['why.none'] : fill(P['why.missing'], row.vars);
      else if (row.id === 'domain') why = fill(P['why.sub'], row.vars);
    }
    return { label: fill(P[row.id], row.vars), state: row.state, stateText: words(lang)['p.' + row.state], why: why };
  }

  function hstsShort(h, w) {
    if (!h) return w.nohsts;
    var bits = [];
    if (h.maxAge !== null) bits.push('max-age=' + h.maxAge);
    if (h.includeSubDomains) bits.push('includeSubDomains');
    if (h.preload) bits.push('preload');
    return w.hstsword + ': ' + (bits.join('; ') || h.raw);
  }
  // One line per hop, for the page and for the terminal.
  function routeLines(chain, lang) {
    var w = words(lang), out = [];
    chain.hops.forEach(function (h) {
      var s = h.n + '. ' + (h.url || w.unknownurl) + '  [' + h.status + ']';
      if (h.scheme === 'https') s += '  ' + hstsShort(h.hsts, w);
      else if (h.scheme === 'http') s += '  ' + w.plainhttp;
      if (h.redirect && h.location) s += '  →  ' + h.location;
      out.push({ text: s, insecure: h.scheme === 'http' && h.n > 1, hop: h });
    });
    chain.errors.forEach(function (e) { out.push({ text: '✗ ' + (chain.pendingUrl || '') + '  ' + w.stopped + ': (' + e.code + ') ' + e.msg, error: true }); });
    return out;
  }

  function toText(r, lang) {
    var w = words(lang), L = [];
    L.push('Trasbordo — ' + verdictText(r, lang));
    if (r.verdict === 'empty') return L.join('\n');
    r.chains.forEach(function (c, i) {
      L.push('');
      L.push(w.route + ' ' + (i + 1) + ' — ' + w.asked + ': ' + (c.start || w.unknownurl));
      routeLines(c, lang).forEach(function (x) { L.push('  ' + x.text); });
    });
    L.push('');
    r.findings.forEach(function (f) {
      var t = finding(f, lang);
      L.push('[' + w['lv.' + f.level] + '] ' + t.title);
      if (t.body) L.push('    ' + t.body);
      f.items.forEach(function (it) { L.push('      - ' + it); });
      if (t.fix) L.push('    ' + w.fixlabel + ': ' + t.fix);
    });
    if (r.preload) {
      L.push('');
      L.push(w.preload + ' (' + r.domain + ')');
      r.preload.rows.forEach(function (row) { var p = preloadRow(row, lang); L.push('  [' + p.stateText + '] ' + p.label + (p.why ? ' — ' + p.why : '')); });
      L.push('  ' + w['pre_' + r.preload.state]);
      L.push('  ' + w.pre_warn);
    }
    if (r.ideal && r.verdict !== 'ok') {
      L.push('');
      L.push(w.ideal);
      r.ideal.routes.forEach(function (rt) { L.push('  ' + rt.join('  →  ')); });
      L.push('  ' + w.header + ': Strict-Transport-Security: ' + r.ideal.header);
    }
    return L.join('\n');
  }

  function command(domain, shell) {
    var d = String(domain || 'example.com').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '') || 'example.com';
    if (!/^[a-z0-9.-]+$/.test(d)) d = 'example.com';
    var list = ['http://' + d, 'http://www.' + d, 'https://' + d, 'https://www.' + d];
    if (shell === 'powershell') return list.map(function (u) { return "'" + u + "'"; }).join(',') + ' | % { "> $_"; curl.exe -sSIL --max-redirs 10 $_ }';
    return 'for u in ' + list.join(' ') + '; do echo "> $u"; curl -sSIL --max-redirs 10 "$u"; done';
  }

  // ---------------------------------------------------------------------------
  // Examples (invented sites on example.com / example.net / example.org)
  // ---------------------------------------------------------------------------
  var DEMOS = {
    wwwfirst: [
      '> http://example.com', 'HTTP/1.1 301 Moved Permanently', 'Server: nginx', 'Location: http://www.example.com/', '',
      'HTTP/1.1 301 Moved Permanently', 'Server: nginx', 'Location: https://www.example.com/', '',
      'HTTP/2 200', 'server: nginx', 'content-type: text/html; charset=UTF-8', 'strict-transport-security: max-age=31536000; includeSubDomains; preload', '',
      '> http://www.example.com', 'HTTP/1.1 301 Moved Permanently', 'Server: nginx', 'Location: https://www.example.com/', '',
      'HTTP/2 200', 'server: nginx', 'strict-transport-security: max-age=31536000; includeSubDomains; preload', '',
      '> https://example.com', 'curl: (7) Failed to connect to example.com port 443 after 2043 ms: Could not connect to server', '',
      '> https://www.example.com', 'HTTP/2 200', 'server: nginx', 'strict-transport-security: max-age=31536000; includeSubDomains; preload', ''
    ].join('\n'),
    loop: [
      '> http://example.org', 'HTTP/1.1 301 Moved Permanently', 'Server: cloudflare', 'CF-RAY: 8f0000000000abcd-MAD', 'Location: https://example.org/', '',
      'HTTP/2 301', 'server: cloudflare', 'cf-ray: 8f0000000000abce-MAD', 'location: http://example.org/', '',
      'HTTP/1.1 301 Moved Permanently', 'Server: cloudflare', 'Location: https://example.org/', '',
      'HTTP/2 301', 'server: cloudflare', 'location: http://example.org/', '',
      'curl: (47) Maximum (10) redirects followed', ''
    ].join('\n'),
    nohsts: [
      '> http://example.net', 'HTTP/1.1 302 Found', 'Server: Apache', 'Location: https://example.net/', '',
      'HTTP/1.1 301 Moved Permanently', 'Server: Apache', 'Location: https://www.example.net/', '',
      'HTTP/1.1 200 OK', 'Server: Apache', 'Strict-Transport-Security: max-age=604800', 'Strict-Transport-Security: max-age=31536000; includeSubdomain', '',
      '> https://www.example.net', 'HTTP/1.1 200 OK', 'Server: Apache', 'Strict-Transport-Security: max-age=604800', 'Strict-Transport-Security: max-age=31536000; includeSubdomain', ''
    ].join('\n'),
    clean: [
      '> http://example.com', 'HTTP/1.1 301 Moved Permanently', 'Location: https://example.com/', '',
      'HTTP/2 301', 'location: https://www.example.com/', 'strict-transport-security: max-age=63072000; includeSubDomains', '',
      'HTTP/2 200', 'strict-transport-security: max-age=63072000; includeSubDomains', '',
      '> http://www.example.com', 'HTTP/1.1 301 Moved Permanently', 'Location: https://www.example.com/', '',
      'HTTP/2 200', 'strict-transport-security: max-age=63072000; includeSubDomains', '',
      '> https://example.com', 'HTTP/2 301', 'location: https://www.example.com/', 'strict-transport-security: max-age=63072000; includeSubDomains', '',
      'HTTP/2 200', 'strict-transport-security: max-age=63072000; includeSubDomains', '',
      '> https://www.example.com', 'HTTP/2 200', 'strict-transport-security: max-age=63072000; includeSubDomains', ''
    ].join('\n')
  };

  return {
    version: '1.0.0', parse: parse, analyze: analyze, toText: toText, finding: finding, words: words, verdictText: verdictText,
    preloadRow: preloadRow, routeLines: routeLines, command: command, DEMOS: DEMOS,
    _: { parseHsts: parseHsts, registrable: registrable, markerUrl: markerUrl, human: human, ONE_YEAR: ONE_YEAR, MAX_REDIRECTS: MAX_REDIRECTS, CURL_DEFAULT_MAX_REDIRS: CURL_DEFAULT_MAX_REDIRS, TXT: TXT }
  };
});

// -----------------------------------------------------------------------------
// CLI
// -----------------------------------------------------------------------------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var T = module.exports, fs = require('fs');
  var args = process.argv.slice(2), lang = 'en', json = false, demo = null, start = null, files = [], cmd = null;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') lang = args[++i] === 'es' ? 'es' : 'en';
    else if (a === '--es') lang = 'es';
    else if (a === '--json') json = true;
    else if (a === '--demo') demo = args[++i] || 'wwwfirst';
    else if (a === '--start') start = args[++i];
    else if (a === '--command') cmd = args[++i] || 'example.com';
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node trasbordo.js [file...] [--start URL] [--lang es] [--json] [--demo wwwfirst|loop|nohsts|clean] [--command DOMAIN]\n' +
        'Reads the output of curl -sSIL (one or several addresses) from files or standard input.\n' +
        '--command prints the line to run for your domain. Nothing is sent anywhere: this tool never opens a connection.\n' +
        'Exit code 1 when something needs fixing.');
      process.exit(0);
    } else files.push(a);
  }
  if (cmd) { console.log(T.command(cmd, process.platform === 'win32' ? 'powershell' : 'sh')); process.exit(0); }
  var input;
  if (demo) {
    if (!T.DEMOS[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(T.DEMOS).join(', ')); process.exit(2); }
    input = T.DEMOS[demo];
  } else if (files.length && !(files.length === 1 && files[0] === '-')) {
    input = files.map(function (f) { try { return fs.readFileSync(f, 'utf8'); } catch (e) { console.error('Cannot read ' + f + ': ' + e.message); process.exit(2); } }).join('\n\n');
  } else {
    if (process.stdin.isTTY) { console.error('Pipe the output of curl in, or pass a file. --help for options.'); process.exit(2); }
    input = fs.readFileSync(0, 'utf8');
  }
  var r = T.analyze(input, { start: start });
  if (json) {
    console.log(JSON.stringify({ verdict: r.verdict, domain: r.domain, canonical: r.canonical, findings: r.findings.map(function (f) { var t = T.finding(f, lang); return { level: f.level, key: f.key, title: t.title, body: t.body, fix: t.fix, items: f.items }; }),
      routes: r.chains.map(function (c) { return { start: c.start, hops: c.hops.map(function (h) { return { url: h.url, status: h.status, location: h.location, hsts: h.hsts ? h.hsts.raw : null }; }), errors: c.errors }; }), preload: r.preload, ideal: r.ideal }, null, 2));
  } else console.log(T.toText(r, lang));
  process.exit(r.verdict === 'fix' ? 1 : 0);
}
