#!/usr/bin/env node
'use strict';
// Huérfano — find the DNS records you forgot. Paste your DNS zone (the export
// from Cloudflare, cPanel or any panel, or dig output, or a list of
// subdomains) and Huérfano lists every record that hands part of your domain
// to an outside service: a subdomain pointing at Heroku, Azure, an S3 bucket,
// GitHub Pages, Shopify or Netlify; a subdomain whose DNS is run by another
// account; a mail server elsewhere; an SPF include of somebody else's domain.
// If that service was closed and the record stayed, anyone who opens an
// account there can serve pages (and get certificates, and receive mail) on
// your subdomain. That is a subdomain takeover.
// Offline it classifies every record. With --live (or the "Check in DNS"
// button) it asks public DNS-over-HTTPS whether each outside address still
// exists. It never opens your subdomains or the services: DNS questions only.
// Zero dependencies. Node CLI and browser. Daily Security Lab · Experiment 123
// · MIT licence. Service data adapted from can-i-take-over-xyz (CC BY 4.0),
// the OWASP Subdomain Takeover Prevention Cheat Sheet and vendor docs; see
// RESEARCH.md.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Huerfano = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';

  // ---------------------------------------------------------------------------
  // 0. Services that can be claimed by someone else (see RESEARCH.md)
  // ---------------------------------------------------------------------------
  // risk:  'high'   = OWASP "High Risk: Takeover Possible When Resource Is
  //                   Removed", or can-i-take-over-xyz "Vulnerable".
  //        'edge'   = can-i-take-over-xyz "Edge case" or OWASP "Conditional
  //                   Risk": possible under some conditions.
  //        'low'    = listed as "Not vulnerable" (kept so it is not reported
  //                   as an unknown outside service).
  // nx:    true when a deleted resource makes its address disappear from DNS
  //        (NXDOMAIN), so the live check can prove the record is dangling.
  //        For the others the address keeps resolving after deletion and only
  //        the page tells (fp = the text the provider shows when unclaimed).
  // src:   O = OWASP cheat sheet, C = can-i-take-over-xyz, M = Microsoft
  //        Learn, H = Heroku Dev Center, N = Netlify docs, V = Vercel docs,
  //        G = GitHub Docs.
  var SERVICES = [
    { id: 's3', name: 'Amazon S3', sfx: ['s3.amazonaws.com', 's3-website.amazonaws.com'], re: /(^|\.)s3([.-][a-z0-9-]+)*\.amazonaws\.com$/, risk: 'high', nx: false, fp: 'NoSuchBucket / The specified bucket does not exist', src: 'O,C', claim: 'bucket' },
    { id: 'beanstalk', name: 'AWS Elastic Beanstalk', sfx: ['elasticbeanstalk.com'], risk: 'high', nx: true, src: 'O,C', claim: 'environment' },
    { id: 'elb', name: 'AWS Elastic Load Balancing', sfx: ['elb.amazonaws.com'], risk: 'low', nx: true, src: 'C' },
    { id: 'cloudfront', name: 'Amazon CloudFront', sfx: ['cloudfront.net'], risk: 'edge', nx: false, fp: 'ViewerCertificateException / Bad request', src: 'O,C', why: 'cloudfront' },
    { id: 'azure', name: 'Microsoft Azure', sfx: ['azurewebsites.net', 'cloudapp.net', 'cloudapp.azure.com', 'trafficmanager.net', 'azureedge.net', 'azurefd.net', 'blob.core.windows.net', 'azure-api.net', 'azurecontainer.io', 'azurehdinsight.net', 'database.windows.net', 'azuredatalakestore.net', 'search.windows.net', 'azurecr.io', 'redis.cache.windows.net', 'servicebus.windows.net', 'visualstudio.com'], risk: 'high', nx: true, fp: '404 Web Site not found', src: 'O,C,M', claim: 'resource', why: 'azure' },
    { id: 'gcs', name: 'Google Cloud Storage', sfx: ['storage.googleapis.com', 'c.storage.googleapis.com'], risk: 'edge', nx: false, fp: 'NoSuchBucket', src: 'O', claim: 'bucket' },
    { id: 'github', name: 'GitHub Pages', sfx: ['github.io'], risk: 'edge', nx: false, fp: "There isn't a GitHub Pages site here.", src: 'O,C,G', why: 'github' },
    { id: 'heroku', name: 'Heroku', sfx: ['herokuapp.com', 'herokudns.com', 'herokussl.com'], risk: 'high', nx: false, fp: 'No such app', src: 'O,C,H', claim: 'app' },
    { id: 'shopify', name: 'Shopify', sfx: ['myshopify.com'], risk: 'edge', nx: false, fp: 'Sorry, this shop is currently unavailable.', src: 'O,C', why: 'shopify' },
    { id: 'netlify', name: 'Netlify', sfx: ['netlify.app', 'netlify.com', 'netlifyglobalcdn.com'], risk: 'edge', nx: false, fp: 'Not Found - Request ID:', src: 'O,C,N', claim: 'site' },
    { id: 'vercel', name: 'Vercel', sfx: ['vercel.app', 'vercel-dns.com', 'vercel-dns-0.com', 'now.sh'], risk: 'edge', nx: false, fp: 'DEPLOYMENT_NOT_FOUND', src: 'C,V', why: 'shared' },
    { id: 'fastly', name: 'Fastly', sfx: ['fastly.net', 'fastlylb.net'], risk: 'high', nx: false, fp: 'Fastly error: unknown domain', src: 'O', why: 'shared' },
    { id: 'zendesk', name: 'Zendesk', sfx: ['zendesk.com'], risk: 'edge', nx: false, fp: 'Help Center Closed', src: 'O,C', why: 'zendesk' },
    { id: 'tumblr', name: 'Tumblr', sfx: ['tumblr.com'], risk: 'edge', nx: false, fp: "Whatever you were looking for doesn't currently exist at this address", src: 'O,C' },
    { id: 'cargo', name: 'Cargo Collective', sfx: ['cargocollective.com'], risk: 'high', nx: false, fp: '404 Not Found', src: 'O,C' },
    { id: 'webflow', name: 'Webflow', sfx: ['webflow.io', 'proxy-ssl.webflow.com'], risk: 'edge', nx: false, fp: "The page you are looking for doesn't exist or has been moved.", src: 'C' },
    { id: 'bitbucket', name: 'Bitbucket', sfx: ['bitbucket.io'], risk: 'high', nx: false, fp: 'Repository not found', src: 'C', claim: 'site' },
    { id: 'ghost', name: 'Ghost', sfx: ['ghost.io'], risk: 'high', nx: false, fp: 'Site unavailable / Failed to resolve DNS path for this host', src: 'C', claim: 'site' },
    { id: 'wordpresscom', name: 'WordPress.com', sfx: ['wordpress.com'], risk: 'high', nx: false, fp: 'Do you want to register …wordpress.com?', src: 'C', claim: 'site' },
    { id: 'surge', name: 'Surge.sh', sfx: ['surge.sh'], risk: 'high', nx: false, fp: 'project not found', src: 'C', claim: 'site' },
    { id: 'helpscout', name: 'Help Scout Docs', sfx: ['helpscoutdocs.com'], risk: 'high', nx: false, fp: 'No settings were found for this company:', src: 'C' },
    { id: 'ngrok', name: 'ngrok', sfx: ['ngrok.io', 'ngrok.app', 'ngrok-free.app'], risk: 'high', nx: false, fp: 'Tunnel … not found', src: 'C' },
    { id: 'discourse', name: 'Discourse', sfx: ['trydiscourse.com'], risk: 'high', nx: true, src: 'C' },
    { id: 'readme', name: 'ReadMe', sfx: ['readme.io'], risk: 'high', nx: false, fp: 'The creators of this project are still working on making everything perfect!', src: 'C' },
    { id: 'uberflip', name: 'Uberflip', sfx: ['read.uberflip.com'], risk: 'high', nx: false, fp: "The URL you've accessed does not provide a hub.", src: 'C' },
    { id: 'uptimerobot', name: 'UptimeRobot status page', sfx: ['stats.uptimerobot.com'], risk: 'high', nx: false, fp: 'page not found', src: 'C' },
    { id: 'strikingly', name: 'Strikingly', sfx: ['strikinglydns.com'], risk: 'high', nx: false, fp: 'PAGE NOT FOUND.', src: 'C' },
    { id: 'helpjuice', name: 'Helpjuice', sfx: ['helpjuice.com'], risk: 'high', nx: false, fp: "We could not find what you're looking for.", src: 'C' },
    { id: 'surveysparrow', name: 'SurveySparrow', sfx: ['surveysparrow.com'], risk: 'high', nx: false, fp: 'Account not found.', src: 'C' },
    { id: 'youtrack', name: 'JetBrains YouTrack', sfx: ['youtrack.cloud'], risk: 'high', nx: false, fp: 'is not a registered InCloud YouTrack', src: 'C' },
    { id: 'agilecrm', name: 'Agile CRM', sfx: ['agilecrm.com'], risk: 'high', nx: false, fp: 'Sorry, this page is no longer available.', src: 'C' },
    { id: 'anima', name: 'Anima', sfx: ['animaapp.io'], risk: 'high', nx: false, fp: 'The page you were looking for does not exist.', src: 'C' },
    { id: 'gemfury', name: 'Gemfury', sfx: ['furyns.com'], risk: 'high', nx: false, fp: '404: This page could not be found.', src: 'C' },
    { id: 'launchrock', name: 'LaunchRock', sfx: ['launchrock.com'], risk: 'high', nx: false, fp: 'HTTP 500', src: 'C' },
    { id: 'hatena', name: 'Hatena Blog', sfx: ['hatenablog.com'], risk: 'high', nx: false, fp: '404 Blog is not found', src: 'C' },
    { id: 'helprace', name: 'Helprace', sfx: ['helprace.com'], risk: 'high', nx: false, fp: 'HTTP 301', src: 'C' }
  ];
  // Delegations of a subdomain to another DNS service (NS records). OWASP:
  // "If the account at the DNS provider is closed, anyone who creates a new
  // account can potentially claim the delegated zone"; Route 53 is listed as a
  // conditional case; can-i-take-over-xyz lists DigitalOcean as vulnerable.
  var NS_SERVICES = [
    { id: 'route53', name: 'AWS Route 53', re: /(^|\.)awsdns-\d+\.(com|net|org|co\.uk)$/ },
    { id: 'azuredns', name: 'Azure DNS', re: /(^|\.)azure-dns\.(com|net|org|info)$/ },
    { id: 'gcpdns', name: 'Google Cloud DNS', re: /(^|\.)googledomains\.com$/ },
    { id: 'digitalocean', name: 'DigitalOcean', re: /(^|\.)digitalocean\.com$/ },
    { id: 'cloudflare', name: 'Cloudflare', re: /(^|\.)ns\.cloudflare\.com$/ },
    { id: 'vercel', name: 'Vercel', re: /(^|\.)vercel-dns\.com$/ },
    { id: 'netlify', name: 'Netlify', re: /(^|\.)nsone\.net$/ }
  ];
  // Mail and SPF services that are shared infrastructure (not claimable by
  // name), so an MX or include pointing there is not reported as unknown.
  var KNOWN_SHARED = ['google.com', 'googlemail.com', '_spf.google.com', 'outlook.com', 'protection.outlook.com', 'spf.protection.outlook.com', 'zoho.com', 'zoho.eu', 'zohomail.com', 'mailgun.org', 'sendgrid.net', 'amazonses.com', 'mx.cloudflare.net', 'mailchimp.com', 'mcsv.net', 'mandrillapp.com', 'servers.mcsv.net', 'hubspotemail.net', 'secureserver.net', 'emailsrvr.com', 'messagingengine.com', 'icloud.com', 'yandex.net', 'protonmail.ch', 'brevo.com', 'sendinblue.com', 'mailjet.com', 'sparkpostmail.com', 'zendesk.com', 'shopify.com', 'freshdesk.com', 'hostinger.com', 'titan.email', 'ovh.net', 'ionos.com', 'fastcomet.com', 'mimecast.com', 'pphosted.com', 'barracudanetworks.com'];
  // Two-label public suffixes used to find the registrable domain (the part
  // somebody can buy). Not the full Public Suffix List: common cases only.
  var SLD = ['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'com.br', 'net.br', 'org.br', 'com.mx', 'org.mx', 'gob.mx', 'com.ar', 'org.ar', 'gob.ar', 'com.co', 'org.co', 'com.pe', 'org.pe', 'com.ec', 'com.uy', 'com.py', 'com.bo', 'com.ve', 'com.gt', 'com.do', 'com.pa', 'co.cr', 'com.sv', 'com.hn', 'com.ni', 'gob.cl', 'com.es', 'org.es', 'nom.es', 'gob.es', 'co.jp', 'ne.jp', 'or.jp', 'co.nz', 'co.za', 'com.cn', 'com.tr', 'co.in', 'com.sg', 'com.hk', 'co.kr', 'com.tw', 'co.il', 'com.pl', 'co.id', 'com.my', 'com.ph', 'com.vn', 'uk.com', 'us.com', 'eu.com'];

  // ---------------------------------------------------------------------------
  // 1. Small helpers
  // ---------------------------------------------------------------------------
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function stripDot(s) { return low(s).replace(/\.+$/, ''); }
  function isHost(s) { return /^(\*\.)?([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/i.test(s); }
  function within(host, dom) { host = stripDot(host); dom = stripDot(dom); return !!dom && (host === dom || host.slice(-(dom.length + 1)) === '.' + dom); }
  function registrable(host) {
    var h = stripDot(host).replace(/^\*\./, ''), p = h.split('.');
    if (p.length <= 2) return h;
    var last2 = p.slice(-2).join('.');
    return SLD.indexOf(last2) >= 0 ? p.slice(-3).join('.') : last2;
  }
  function matchService(host) {
    var h = stripDot(host);
    for (var i = 0; i < SERVICES.length; i++) {
      var s = SERVICES[i];
      if (s.re && s.re.test(h)) return s;
      for (var j = 0; j < s.sfx.length; j++) if (within(h, s.sfx[j])) return s;
    }
    return null;
  }
  function matchNs(host) { var h = stripDot(host); for (var i = 0; i < NS_SERVICES.length; i++) if (NS_SERVICES[i].re.test(h)) return NS_SERVICES[i]; return null; }
  function knownShared(host) { var h = stripDot(host); for (var i = 0; i < KNOWN_SHARED.length; i++) if (within(h, KNOWN_SHARED[i])) return true; return false; }
  function privateIp(ip) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
    if (m) {
      var a = +m[1], b = +m[2];
      if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a === 0) return true;
      return false;
    }
    var v = low(ip);
    return v === '::1' || /^f[cd][0-9a-f]{2}:/.test(v) || /^fe[89ab][0-9a-f]:/.test(v);
  }

  // ---------------------------------------------------------------------------
  // 2. Parser: BIND zone files (Cloudflare and cPanel exports), dig output,
  //    "name TYPE value" lines copied from a DNS panel, or bare hostnames.
  // ---------------------------------------------------------------------------
  var TYPES = ['A', 'AAAA', 'CNAME', 'ALIAS', 'ANAME', 'MX', 'NS', 'TXT', 'SPF', 'SRV', 'CAA', 'SOA', 'PTR', 'HTTPS', 'SVCB', 'DNAME', 'TLSA', 'DS', 'DNSKEY', 'NAPTR', 'URI', 'LOC', 'CERT', 'SSHFP', 'SMIMEA', 'OPENPGPKEY', 'HINFO', 'RP'];
  var CLASSES = ['IN', 'CH', 'HS', 'CS'];

  // Splits a line into tokens, keeping "quoted strings" whole and dropping a
  // ; comment that is not inside quotes. Returns {tokens, quoted[]}.
  function tokenize(line) {
    var out = [], q = [], cur = '', inQ = false, wasQ = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (inQ) {
        if (c === '\\' && i + 1 < line.length) { cur += line[++i]; continue; }
        if (c === '"') { inQ = false; continue; }
        cur += c; continue;
      }
      if (c === '"') { inQ = true; wasQ = true; continue; }
      if (c === ';') break;
      if (c === ' ' || c === '\t' || c === '\r') { if (cur || wasQ) { out.push(cur); q.push(wasQ); } cur = ''; wasQ = false; continue; }
      cur += c;
    }
    if (cur || wasQ) { out.push(cur); q.push(wasQ); }
    return { tokens: out, quoted: q };
  }

  // Joins records written over several lines with ( ), as SOA usually is.
  function joinParens(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n'), out = [], buf = null, depth = 0;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i], cut = '', inQ = false;
      for (var k = 0; k < raw.length; k++) { var c = raw[k]; if (c === '"') inQ = !inQ; if (c === ';' && !inQ) break; cut += c; }
      var opens = (cut.replace(/"[^"]*"/g, '').match(/\(/g) || []).length, closes = (cut.replace(/"[^"]*"/g, '').match(/\)/g) || []).length;
      if (buf === null) { buf = { text: cut, full: raw, line: i + 1 }; depth = opens - closes; }
      else { buf.text += ' ' + cut; buf.full += ' ' + raw; depth += opens - closes; }
      if (depth <= 0) { buf.text = buf.text.replace(/[()]/g, ' '); out.push(buf); buf = null; depth = 0; }
    }
    if (buf) { buf.text = buf.text.replace(/[()]/g, ' '); out.push(buf); }
    return out;
  }

  function parse(text, opts) {
    opts = opts || {};
    var origin = opts.domain ? stripDot(opts.domain) : '', originFrom = opts.domain ? 'option' : '';
    var records = [], hosts = [], skipped = [], last = null, ttlDefault = null;
    var lines = joinParens(text);
    // A first pass for $ORIGIN or the SOA owner, so relative names work even
    // when the SOA comes after other lines.
    if (!origin) {
      for (var p = 0; p < lines.length; p++) {
        var m = /^\s*\$ORIGIN\s+(\S+)/i.exec(lines[p].text);
        if (m) { origin = stripDot(m[1]); originFrom = '$ORIGIN'; break; }
        var t0 = tokenize(lines[p].text).tokens, si = t0.map(function (x) { return x.toUpperCase(); }).indexOf('SOA');
        if (si > 0 && /\./.test(t0[0]) && t0[0] !== '@') { origin = stripDot(t0[0]); originFrom = 'SOA'; break; }
      }
    }
    var curOrigin = origin;
    function abs(name) {
      if (name === '@' || name === '') return curOrigin || '@';
      if (/\.$/.test(name)) return stripDot(name);
      if (curOrigin && !within(name, curOrigin)) return low(name) + '.' + curOrigin;
      return low(name);
    }
    // Targets: BIND would append the origin to a name without a final dot, but
    // DNS panels show absolute names without it. A target with a dot in it is
    // taken as absolute; a single label is relative to the zone.
    function absTarget(v) {
      v = low(v);
      if (v === '@') return curOrigin || '@';
      if (/\.$/.test(v)) return stripDot(v);
      if (v.indexOf('.') < 0 && curOrigin) return v + '.' + curOrigin;
      if (curOrigin && within(v, curOrigin + '.' + curOrigin)) return v.slice(0, -(curOrigin.length + 1));
      return v;
    }
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i], raw = L.text;
      if (!raw.trim()) continue;
      var dm = /^\s*\$(ORIGIN|TTL|INCLUDE|GENERATE)\s*(\S*)/i.exec(raw);
      if (dm) {
        if (dm[1].toUpperCase() === 'ORIGIN' && dm[2]) curOrigin = stripDot(dm[2]);
        if (dm[1].toUpperCase() === 'TTL') ttlDefault = dm[2];
        continue;
      }
      var tk = tokenize(raw), toks = tk.tokens;
      if (!toks.length) continue;
      // Bare hostname (a list of subdomains).
      if (toks.length === 1 && isHost(stripDot(toks[0])) && toks[0].indexOf('.') > 0) { hosts.push({ name: stripDot(toks[0]), line: L.line }); continue; }
      // Header rows copied from a panel table.
      if (/^(name|nombre|host|type|tipo|record|registro)$/i.test(toks[0]) && toks.some(function (x) { return /^(type|tipo|value|valor|content|contenido|data|datos|points|apunta)/i.test(x); })) continue;
      var up = toks.map(function (x) { return x.toUpperCase(); });
      var ti = -1;
      for (var k = 0; k < Math.min(up.length, 5); k++) if (TYPES.indexOf(up[k]) >= 0 && !tk.quoted[k]) { ti = k; break; }
      if (ti < 0) { skipped.push({ line: L.line, text: raw.trim().slice(0, 120) }); continue; }
      var head = toks.slice(0, ti), name = null;
      // Panel rows that start with the type: "CNAME  www  target  Auto".
      if (ti === 0 && toks.length >= 3) { head = [toks[1]]; toks.splice(1, 1); tk.quoted.splice(1, 1); up.splice(1, 1); }
      var startsBlank = /^[ \t]/.test(raw);
      // head: [name] [ttl] [class] in any order of ttl/class.
      var rest = head.filter(function (x) { return !/^\d+[smhdw]?$/i.test(x) && CLASSES.indexOf(x.toUpperCase()) < 0; });
      if (rest.length) name = abs(rest[0]);
      else if (startsBlank && last) name = last;
      else name = curOrigin || '@';
      last = name;
      var type = up[ti] === 'SPF' ? 'TXT' : up[ti], data = toks.slice(ti + 1), dq = tk.quoted.slice(ti + 1);
      // A panel row may put the TTL after the value ("www CNAME host 3600").
      if (data.length >= 2 && /^(\d+|auto|automatic|automático)$/i.test(data[data.length - 1]) && !dq[data.length - 1] && /^(CNAME|ALIAS|ANAME|A|AAAA|NS|PTR|MX)$/.test(type) && !(type === 'MX' && data.length === 2 && /^\d+$/.test(data[0]))) data = data.slice(0, -1);
      // Cloudflare exports mark proxied records in a comment (cf_tags / cf-proxied).
      var proxied = /cf[-_]proxied:\s*true/i.test(L.full || '');
      var rec = { name: name, type: type, line: L.line, proxied: proxied };
      if (type === 'CNAME' || type === 'ALIAS' || type === 'ANAME' || type === 'NS' || type === 'PTR' || type === 'DNAME') rec.target = data[0] ? absTarget(data[0]) : '';
      else if (type === 'MX') { rec.priority = /^\d+$/.test(data[0] || '') ? +data[0] : null; rec.target = absTarget(rec.priority == null ? (data[0] || '') : (data[1] || '')); }
      else if (type === 'SRV') rec.target = data[3] ? absTarget(data[3]) : '';
      else if (type === 'A' || type === 'AAAA') rec.value = low(data[0] || '');
      else if (type === 'TXT') rec.value = data.join(dq.every(Boolean) ? '' : ' ');
      else rec.value = data.join(' ');
      if ((rec.target === '' || rec.target === undefined) && rec.value === undefined) { skipped.push({ line: L.line, text: raw.trim().slice(0, 120) }); continue; }
      records.push(rec);
    }
    // Still no zone name: the registrable domain most owner names share.
    if (!origin) {
      var count = {};
      records.concat(hosts).forEach(function (r) { if (r.name && r.name !== '@' && r.name.indexOf('.') > 0) { var d = registrable(r.name); count[d] = (count[d] || 0) + 1; } });
      var best = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0];
      if (best) { origin = best; originFrom = 'guess'; }
    }
    // Names typed without the zone ("www", "*") get it now.
    if (origin) records.forEach(function (r) {
      if (r.name === '@') r.name = origin;
      else if (r.name.indexOf('.') < 0) r.name = r.name + '.' + origin;
      if (r.target && r.target !== '.' && r.target.indexOf('.') < 0) r.target = r.target === '@' ? origin : r.target + '.' + origin;
    });
    return { domain: origin, domainFrom: originFrom, records: records, hosts: hosts, skipped: skipped };
  }

  // ---------------------------------------------------------------------------
  // 3. SPF: the outside domains an SPF record trusts
  // ---------------------------------------------------------------------------
  function spfDomains(txt) {
    var out = [];
    if (!/^\s*v=spf1(\s|$)/i.test(txt)) return out;
    txt.split(/\s+/).forEach(function (t) {
      var m = /^[+~?-]?(include|redirect|exists|a|mx|ptr)[:=]([^\s/]+)/i.exec(t);
      if (m && m[2].indexOf('%{') < 0) out.push({ mech: m[1].toLowerCase(), domain: stripDot(m[2]) });
    });
    return out;
  }

  // ---------------------------------------------------------------------------
  // 4. Offline analysis
  // ---------------------------------------------------------------------------
  // A finding: {key, level: fix|check|info|ok, name, target, service, data}
  function analyze(text, opts) {
    opts = opts || {};
    var z = typeof text === 'string' ? parse(text, opts) : text;
    var dom = z.domain, items = [], seen = {};
    function add(f) { var k = f.key + '|' + f.name + '|' + (f.target || ''); if (seen[k]) return; seen[k] = 1; items.push(f); }
    function owned(h) { return dom && dom !== '@' && within(h, dom); }
    var counts = { records: z.records.length, outside: 0, cnames: 0 };
    z.records.forEach(function (r) {
      var nm = r.name, wild = /^\*(\.|$)/.test(nm);
      if (r.type === 'CNAME' || r.type === 'ALIAS' || r.type === 'ANAME' || r.type === 'DNAME') {
        counts.cnames++;
        if (!r.target || owned(r.target)) return;
        counts.outside++;
        var s = matchService(r.target);
        if (s && s.risk !== 'low') add({ key: wild ? 'wildService' : 'service', level: 'check', name: nm, target: r.target, service: s.id, risk: s.risk, proxied: r.proxied, line: r.line });
        else if (s) add({ key: 'serviceLow', level: 'info', name: nm, target: r.target, service: s.id, line: r.line });
        else if (knownShared(r.target)) add({ key: 'outsideShared', level: 'ok', name: nm, target: r.target, line: r.line });
        else add({ key: wild ? 'wildOutside' : 'outside', level: wild ? 'check' : 'info', name: nm, target: r.target, line: r.line });
      } else if (r.type === 'NS') {
        if (!dom || stripDot(nm) === dom || nm === '@') return;
        if (owned(r.target)) return;
        var n = matchNs(r.target);
        var prev = items.filter(function (x) { return x.key === 'delegation' && x.name === nm; })[0];
        if (prev) { prev.target += ', ' + r.target; return; }
        add({ key: 'delegation', level: 'check', name: nm, target: r.target, ns: n ? n.id : null, nsName: n ? n.name : null, line: r.line });
      } else if (r.type === 'MX') {
        if (!r.target || r.target === '.' || owned(r.target)) return;
        var sv = matchService(r.target);
        if (sv && sv.risk !== 'low') add({ key: 'mxService', level: 'check', name: nm, target: r.target, service: sv.id, line: r.line });
        else add({ key: 'mxOutside', level: knownShared(r.target) ? 'ok' : 'info', name: nm, target: r.target, shared: knownShared(r.target), line: r.line });
      } else if (r.type === 'TXT') {
        spfDomains(r.value).forEach(function (d) {
          if (owned(d.domain)) return;
          add({ key: 'spfOutside', level: knownShared(d.domain) ? 'ok' : 'info', name: nm, target: d.domain, mech: d.mech, shared: knownShared(d.domain), line: r.line });
        });
      } else if (r.type === 'A' || r.type === 'AAAA') {
        if (privateIp(r.value)) add({ key: 'privateIp', level: 'check', name: nm, target: r.value, line: r.line });
      } else if (r.type === 'SRV') {
        if (r.target && r.target !== '.' && !owned(r.target)) { var s2 = matchService(r.target); if (s2 && s2.risk !== 'low') add({ key: 'service', level: 'check', name: nm, target: r.target, service: s2.id, risk: s2.risk, line: r.line }); }
      }
    });
    z.hosts.forEach(function (h) { add({ key: 'hostOnly', level: 'info', name: h.name, line: h.line }); });
    var res = { version: VERSION, domain: dom, domainFrom: z.domainFrom, counts: counts, hosts: z.hosts.map(function (h) { return h.name; }), skipped: z.skipped, findings: items, live: null };
    finish(res);
    return res;
  }

  var ORDER = { fix: 0, check: 1, info: 2, ok: 3 };
  function finish(res) {
    res.findings.sort(function (a, b) { return ORDER[a.level] - ORDER[b.level] || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    var lv = res.findings.map(function (f) { return f.level; });
    res.verdict = lv.indexOf('fix') >= 0 ? 'fix' : lv.indexOf('check') >= 0 ? 'check' : 'ok';
    if (!res.counts.records && !res.hosts.length) res.verdict = 'empty';
    else if (!res.counts.records && !res.live && res.verdict === 'ok') res.verdict = 'hosts';
    return res;
  }

  // ---------------------------------------------------------------------------
  // 5. Live check over DNS-over-HTTPS (JSON API of Cloudflare and Google)
  // ---------------------------------------------------------------------------
  // Only DNS questions are asked: never an HTTP request to your subdomains or
  // to the services. Status: 0 NOERROR, 2 SERVFAIL, 3 NXDOMAIN, 5 REFUSED.
  var RESOLVERS = [
    { id: 'cloudflare', url: function (n, t) { return 'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(n) + '&type=' + t; }, headers: { accept: 'application/dns-json' } },
    { id: 'google', url: function (n, t) { return 'https://dns.google/resolve?name=' + encodeURIComponent(n) + '&type=' + t; }, headers: {} }
  ];
  var TYPE_NUM = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28 };
  function parseDoh(j, type) {
    var st = j && typeof j.Status === 'number' ? j.Status : -1;
    var r = { status: st === 0 ? 'ok' : st === 3 ? 'nxdomain' : st === 2 ? 'servfail' : st === 5 ? 'refused' : 'error', cname: [], answers: [] };
    (j && j.Answer || []).forEach(function (a) {
      if (a.type === 5) r.cname.push(stripDot(a.data));
      if (a.type === TYPE_NUM[type]) r.answers.push(String(a.data));
    });
    if (r.status === 'ok' && !r.answers.length && !r.cname.length) r.status = 'nodata';
    return r;
  }
  function makeResolver(fetchFn) {
    var cache = {};
    return function resolve(name, type) {
      var key = name + '|' + type;
      if (cache[key]) return cache[key];
      var i = 0;
      function next(err) {
        if (i >= RESOLVERS.length) return Promise.resolve({ status: 'error', error: String(err || 'no resolver answered'), cname: [], answers: [] });
        var R = RESOLVERS[i++];
        return Promise.resolve().then(function () { return fetchFn(R.url(name, type), { headers: R.headers }); }).then(function (resp) {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          return resp.json();
        }).then(function (j) { var p = parseDoh(j, type); p.resolver = R.id; return p; }, function (e) { return next(e && e.message); });
      }
      cache[key] = next();
      return cache[key];
    };
  }
  // Runs fn over items with at most n at a time.
  function pool(items, n, fn) {
    var i = 0, out = new Array(items.length);
    function worker() { if (i >= items.length) return Promise.resolve(); var k = i++; return Promise.resolve(fn(items[k], k)).then(function (v) { out[k] = v; return worker(); }); }
    var ws = []; for (var w = 0; w < Math.min(n, items.length); w++) ws.push(worker());
    return Promise.all(ws).then(function () { return out; });
  }

  var MAX_LIVE = 150;
  function live(res, fetchFn, opts) {
    opts = opts || {};
    var resolve = makeResolver(fetchFn), dom = res.domain, extra = [];
    var stats = { asked: 0, errors: 0, limited: false };
    function ask(n, t) { stats.asked++; return resolve(n, t).then(function (r) { if (r.status === 'error') stats.errors++; return r; }); }
    // 1. Bare hostnames: find out where each one points.
    var hosts = res.hosts.slice(0, MAX_LIVE);
    if (res.hosts.length > MAX_LIVE) stats.limited = true;
    return pool(hosts, 4, function (h) {
      return ask(h, 'A').then(function (r) {
        if (r.status === 'nxdomain') return { name: h, gone: true };
        return { name: h, cname: r.cname[r.cname.length - 1] || null, status: r.status };
      });
    }).then(function (hostInfo) {
      res.findings = res.findings.filter(function (f) { return f.key !== 'hostOnly'; });
      var added = [];
      hostInfo.forEach(function (hi) {
        if (!hi) return;
        if (hi.gone || !hi.cname || (dom && within(hi.cname, dom))) { added.push({ key: 'hostPlain', level: 'ok', name: hi.name, target: hi.cname, gone: !!hi.gone }); return; }
        var s = matchService(hi.cname);
        if (s && s.risk !== 'low') added.push({ key: 'service', level: 'check', name: hi.name, target: hi.cname, service: s.id, risk: s.risk, viaLive: true });
        else added.push({ key: knownShared(hi.cname) ? 'outsideShared' : 'outside', level: 'info', name: hi.name, target: hi.cname, viaLive: true, service: s ? s.id : null });
      });
      res.findings = res.findings.concat(added);
      // 2. Each outside target: does it still exist? Is its domain registered?
      var work = res.findings.filter(function (f) { return /^(service|wildService|outside|wildOutside|outsideShared|serviceLow|mxService|mxOutside|spfOutside|delegation)$/.test(f.key); });
      if (work.length > MAX_LIVE) { stats.limited = true; work = work.slice(0, MAX_LIVE); }
      return pool(work, 4, function (f) {
        if (f.key === 'delegation') {
          return ask(f.name, 'SOA').then(function (r) { f.live = r.status; if (r.status === 'servfail' || r.status === 'refused') { f.level = 'fix'; f.key = 'delegationBroken'; } else if (r.status === 'ok' || r.status === 'nodata') f.liveOk = true; });
        }
        var t = f.target, type = f.key === 'spfOutside' ? 'TXT' : 'A';
        return ask(t, f.key === 'spfOutside' && f.mech !== 'include' && f.mech !== 'redirect' ? 'A' : type).then(function (r) {
          f.live = r.status;
          var svc = f.service ? SERVICES.filter(function (s) { return s.id === f.service; })[0] : null;
          var regTarget = registrable(t), mustCheckDomain = !svc && !knownShared(t);
          var p = mustCheckDomain && r.status === 'nxdomain' ? ask(regTarget, 'NS') : Promise.resolve(null);
          return p.then(function (rd) {
            if (rd && rd.status === 'nxdomain') { f.level = 'fix'; f.key = f.key === 'spfOutside' ? 'spfUnregistered' : f.key.indexOf('mx') === 0 ? 'mxUnregistered' : 'unregistered'; f.regDomain = regTarget; return; }
            if (r.status === 'nxdomain') {
              if (f.key === 'spfOutside') { f.level = 'check'; f.key = 'spfGone'; return; }
              if (f.key === 'mxService' || f.key === 'mxOutside') { f.level = 'fix'; f.key = 'mxGone'; return; }
              f.level = 'fix'; f.key = /^wild/.test(f.key) ? 'wildGone' : 'gone'; return;
            }
            if (r.status === 'ok' || r.status === 'nodata') {
              f.liveOk = true;
              if (svc && svc.nx) { f.level = 'info'; f.key = 'serviceAlive'; }
            }
          });
        });
      }).then(function () {
        res.live = stats;
        res.findings = res.findings.concat(extra);
        return finish(res);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 6. Words (English and Spanish)
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.info': 'INFO', 'lv.ok': 'OK',
      'verdict.fix': 'A record points at something that no longer exists: remove it today',
      'verdict.check': 'Some records hand part of your domain to outside services: confirm you still use each one',
      'verdict.ok': 'No forgotten record found in what you pasted',
      'verdict.empty': 'No DNS records found in what you pasted',
      'verdict.hosts': 'Only names, no records: check them in DNS to see where each one points',
      'zone': 'Zone', 'zone.guess': '(guessed from the names; pass --domain to be sure)', 'records': 'records read', 'outsideCount': 'point outside your domain',
      'live.on': 'Checked in public DNS: {n} questions{err}', 'live.err': ', {e} without answer (is something blocking DNS-over-HTTPS?)', 'live.off': 'Not checked in DNS yet. Run again with --live (or press "Check in DNS") to find which ones are already dangling.', 'live.limited': 'Only the first {m} were checked.',
      'skipped': '{n} lines were not understood (first: line {line}).',
      'risk.high': 'anyone can claim a deleted one', 'risk.edge': 'can be claimed in some cases',
      'service': ['{name} points to {svc}: {target}', 'If that {claim} was deleted and this record stayed, anyone who opens an account at {svc} can create one with the same address and serve their pages on {name} ({risk}).', 'Do you still use it? If not, delete this DNS record first, then close the {claim}. If you do, open {name} yourself: a page saying "{fp}" means it is already orphaned.'],
      'serviceNoFp': ['{name} points to {svc}: {target}', 'If that {claim} was deleted and this record stayed, anyone who opens an account at {svc} can create one with the same address and serve their pages on {name} ({risk}).', 'Do you still use it? If not, delete this DNS record first, then close the {claim}.'],
      'wildService': ['A wildcard (*) sends every unused subdomain to {svc}: {target}', 'Every name under {name} that you never created goes to that service. If the account is closed, each one can be claimed. OWASP advises restricting wildcard records.', 'Replace the wildcard with one record per subdomain you really use.'],
      'serviceAlive': ['{name} points to {svc} and it still exists: {target}', 'For {svc} a deleted resource disappears from DNS, and this one answers. Keep this record in your list and remove it the day you close the service.', ''],
      'serviceLow': ['{name} points to {svc}: {target}', 'This service is listed as not claimable by others. Still delete the record if you stopped using it.', ''],
      'gone': ['{name} points to an address that no longer exists: {target}', 'The DNS says this name does not exist (NXDOMAIN). The resource was deleted but your record stayed: this is a dangling record, the first step of a subdomain takeover.', 'Delete this record now. Then look at what was on {name} and whether anything links to it.'],
      'wildGone': ['The wildcard * points to an address that no longer exists: {target}', 'Every unused subdomain of {name} points at a deleted resource.', 'Delete the wildcard record now.'],
      'unregistered': ['{name} points to a domain nobody owns: {reg}', 'The record points to {target}, but {reg} is not registered any more. Anyone can buy it for a few dollars and control {name}.', 'Delete this record now.'],
      'outside': ['{name} points outside your domain: {target}', 'Not a service with a known takeover pattern, but it is still somebody else\'s address. Make sure you know whose it is.', 'If you do not recognise it, ask whoever runs your website before deleting it.'],
      'wildOutside': ['A wildcard (*) sends every unused subdomain to {target}', 'Every name under {name} that you never created goes to that outside address.', 'Replace the wildcard with one record per subdomain you really use.'],
      'outsideShared': ['{name} points to a large shared service: {target}', 'Shared platforms like this are not claimed by address. Nothing to do if you still use it.', ''],
      'delegation': ['{name} is run by another DNS service: {target}', 'These NS records hand the whole {name} zone to {nsname}. OWASP: if the account there is closed, someone who opens a new account may claim the zone and control every record under it.', 'Do you still use that zone? If not, delete these NS records. If you do, keep the account active.'],
      'delegationBroken': ['{name} is handed to a DNS service that no longer answers for it: {target}', 'The delegation is broken (the servers {live} the question). Someone can create that zone in a new account at the provider and take over {name}.', 'Delete these NS records now, or recreate the zone in your own account.'],
      'mxService': ['Mail for {name} goes to {svc}: {target}', 'If that account is closed, whoever claims it receives the mail sent to {name}, including password resets. OWASP also notes that some certificate authorities validate by email.', 'Check you still use it. If not, delete the MX record.'],
      'mxOutside': ['Mail for {name} goes to {target}', 'An outside mail server.', ''],
      'mxGone': ['Mail for {name} goes to a server that does not exist: {target}', 'Mail to {name} cannot be delivered, and if somebody claims that name they receive it.', 'Delete this MX record or point it at your real mail server.'],
      'mxUnregistered': ['Mail for {name} goes to a domain nobody owns: {reg}', 'Anyone who buys {reg} receives mail sent to {name}, including password resets.', 'Delete this MX record now.'],
      'spfOutside': ['Your SPF ({name}) trusts {target}', 'Servers allowed by {target} can send mail as you.', ''],
      'spfGone': ['Your SPF trusts a name that does not exist: {target}', 'The include does nothing today, and it costs one of the 10 lookups SPF allows. If the name appears again in somebody else\'s hands, they can send mail as you.', 'Remove it from your SPF record.'],
      'spfUnregistered': ['Your SPF trusts a domain nobody owns: {reg}', 'Anyone who buys {reg} can publish an SPF record there and send mail that passes as yours. This is how the "SubdoMailing" campaign sent millions of messages from hijacked brand subdomains.', 'Remove it from your SPF record today.'],
      'privateIp': ['{name} points to an internal address: {target}', 'A private address in public DNS does not work from the internet and tells strangers how your internal network is laid out.', 'Delete it from the public zone, or move it to your internal DNS.'],
      'hostOnly': ['{name}', 'Only a name: run the DNS check to see where it points.', ''],
      'hostPlain': ['{name}', 'Does not point to an outside service.', ''],
      'proxied': 'Proxied through Cloudflare: visitors do not see the target, but Cloudflare still sends your traffic there, so treat this record like any other.',
      'steps': ['Delete every FIX record today, in your DNS panel.', 'For every CHECK record, confirm with whoever runs it that the service still exists and is yours. Write down owner and purpose: that list is your defence.', 'When you close a service, delete its DNS record first, wait for the TTL, then close the service (OWASP order).', 'Where the service offers domain verification (GitHub Pages, Azure App Service with asuid, Vercel), turn it on.', 'Run this again every few months, and after every website or provider change.'],
      'steps.title': 'What to do'
    },
    es: {
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.info': 'INFO', 'lv.ok': 'BIEN',
      'verdict.fix': 'Un registro apunta a algo que ya no existe: bórralo hoy',
      'verdict.check': 'Algunos registros entregan parte de tu dominio a servicios externos: confirma que sigues usando cada uno',
      'verdict.ok': 'No encontramos registros olvidados en lo que pegaste',
      'verdict.empty': 'No encontramos registros DNS en lo que pegaste',
      'verdict.hosts': 'Solo nombres, sin registros: revísalos en el DNS para ver adónde apunta cada uno',
      'zone': 'Zona', 'zone.guess': '(deducida de los nombres; usa --domain para indicarla)', 'records': 'registros leídos', 'outsideCount': 'apuntan fuera de tu dominio',
      'live.on': 'Revisado en el DNS público: {n} preguntas{err}', 'live.err': ', {e} sin respuesta (¿algo bloquea DNS sobre HTTPS?)', 'live.off': 'Todavía no se revisó en el DNS. Ejecútalo de nuevo con --live (o pulsa «Revisar en el DNS») para saber cuáles ya quedaron colgando.', 'live.limited': 'Solo se revisaron los primeros {m}.',
      'skipped': 'No se entendieron {n} líneas (la primera: línea {line}).',
      'risk.high': 'cualquiera puede reclamar uno borrado', 'risk.edge': 'se puede reclamar en algunos casos',
      'service': ['{name} apunta a {svc}: {target}', 'Si ese recurso de {svc} se borró y este registro quedó, cualquiera que abra una cuenta en {svc} puede crear uno con la misma dirección y publicar sus páginas en {name} ({risk}).', '¿Todavía lo usas? Si no, borra primero este registro DNS y después cierra el servicio. Si lo usas, abre {name} tú mismo: una página que diga «{fp}» significa que ya quedó huérfano.'],
      'serviceNoFp': ['{name} apunta a {svc}: {target}', 'Si ese recurso de {svc} se borró y este registro quedó, cualquiera que abra una cuenta en {svc} puede crear uno con la misma dirección y publicar sus páginas en {name} ({risk}).', '¿Todavía lo usas? Si no, borra primero este registro DNS y después cierra el servicio.'],
      'wildService': ['Un comodín (*) manda todos los subdominios que no usas a {svc}: {target}', 'Cada nombre bajo {name} que nunca creaste va a ese servicio. Si la cuenta se cierra, cualquiera de ellos se puede reclamar. OWASP recomienda limitar los registros comodín.', 'Cambia el comodín por un registro para cada subdominio que de verdad uses.'],
      'serviceAlive': ['{name} apunta a {svc} y todavía existe: {target}', 'En {svc} un recurso borrado desaparece del DNS, y este responde. Mantén este registro en tu lista y bórralo el día que cierres el servicio.', ''],
      'serviceLow': ['{name} apunta a {svc}: {target}', 'Este servicio figura como no reclamable por terceros. Igual borra el registro si ya no lo usas.', ''],
      'gone': ['{name} apunta a una dirección que ya no existe: {target}', 'El DNS dice que ese nombre no existe (NXDOMAIN). El recurso se borró y tu registro quedó: es un registro colgante, el primer paso para que alguien se apropie del subdominio.', 'Borra este registro ahora. Después revisa qué había en {name} y si algo enlaza a él.'],
      'wildGone': ['El comodín * apunta a una dirección que ya no existe: {target}', 'Todos los subdominios que no usas de {name} apuntan a un recurso borrado.', 'Borra el registro comodín ahora.'],
      'unregistered': ['{name} apunta a un dominio que no es de nadie: {reg}', 'El registro apunta a {target}, pero {reg} ya no está registrado. Cualquiera puede comprarlo por unos pocos dólares y controlar {name}.', 'Borra este registro ahora.'],
      'outside': ['{name} apunta fuera de tu dominio: {target}', 'No es un servicio con un patrón de apropiación conocido, pero sigue siendo una dirección de otro. Asegúrate de saber de quién es.', 'Si no la reconoces, pregunta a quien administra tu sitio antes de borrarla.'],
      'wildOutside': ['Un comodín (*) manda todos los subdominios que no usas a {target}', 'Cada nombre bajo {name} que nunca creaste va a esa dirección externa.', 'Cambia el comodín por un registro para cada subdominio que de verdad uses.'],
      'outsideShared': ['{name} apunta a un servicio grande y compartido: {target}', 'En plataformas compartidas como esta nadie reclama la dirección. No hay nada que hacer si la sigues usando.', ''],
      'delegation': ['{name} lo administra otro servicio de DNS: {target}', 'Estos registros NS entregan toda la zona {name} a {nsname}. OWASP: si la cuenta allí se cierra, quien abra una cuenta nueva puede reclamar la zona y controlar todos sus registros.', '¿Todavía usas esa zona? Si no, borra estos registros NS. Si la usas, mantén activa la cuenta.'],
      'delegationBroken': ['{name} está entregado a un servicio de DNS que ya no responde por él: {target}', 'La delegación está rota (los servidores respondieron {live}). Alguien puede crear esa zona en una cuenta nueva del proveedor y quedarse con {name}.', 'Borra estos registros NS ahora, o vuelve a crear la zona en tu propia cuenta.'],
      'mxService': ['El correo de {name} va a {svc}: {target}', 'Si esa cuenta se cierra, quien la reclame recibe el correo enviado a {name}, incluidos los cambios de contraseña. OWASP también advierte que algunas autoridades de certificados validan por correo.', 'Confirma que lo sigues usando. Si no, borra el registro MX.'],
      'mxOutside': ['El correo de {name} va a {target}', 'Un servidor de correo externo.', ''],
      'mxGone': ['El correo de {name} va a un servidor que no existe: {target}', 'El correo a {name} no se puede entregar, y si alguien reclama ese nombre, lo recibe.', 'Borra este registro MX o apúntalo a tu servidor de correo real.'],
      'mxUnregistered': ['El correo de {name} va a un dominio que no es de nadie: {reg}', 'Quien compre {reg} recibe el correo enviado a {name}, incluidos los cambios de contraseña.', 'Borra este registro MX ahora.'],
      'spfOutside': ['Tu SPF ({name}) confía en {target}', 'Los servidores que autorice {target} pueden enviar correo a tu nombre.', ''],
      'spfGone': ['Tu SPF confía en un nombre que no existe: {target}', 'Ese include hoy no hace nada y gasta una de las 10 consultas que permite SPF. Si el nombre vuelve a existir en manos de otro, podrá enviar correo a tu nombre.', 'Quítalo de tu registro SPF.'],
      'spfUnregistered': ['Tu SPF confía en un dominio que no es de nadie: {reg}', 'Quien compre {reg} puede publicar ahí un SPF y enviar correo que pasa como tuyo. Así envió millones de mensajes la campaña «SubdoMailing» desde subdominios de marcas conocidas.', 'Quítalo de tu registro SPF hoy.'],
      'privateIp': ['{name} apunta a una dirección interna: {target}', 'Una dirección privada en el DNS público no funciona desde internet y le cuenta a cualquiera cómo está armada tu red interna.', 'Bórrala de la zona pública o pásala a tu DNS interno.'],
      'hostOnly': ['{name}', 'Solo un nombre: revisa en el DNS para ver adónde apunta.', ''],
      'hostPlain': ['{name}', 'No apunta a un servicio externo.', ''],
      'proxied': 'Pasa por el proxy de Cloudflare: los visitantes no ven el destino, pero Cloudflare igual envía tu tráfico allí, así que trata este registro como cualquier otro.',
      'steps': ['Borra hoy, en tu panel de DNS, cada registro marcado ARREGLAR.', 'Para cada registro marcado REVISAR, confirma con quien lo administra que el servicio sigue existiendo y es tuyo. Anota dueño y propósito: esa lista es tu defensa.', 'Cuando cierres un servicio, borra primero su registro DNS, espera el TTL y después cierra el servicio (el orden que recomienda OWASP).', 'Donde el servicio ofrezca verificar el dominio (GitHub Pages, Azure App Service con asuid, Vercel), actívalo.', 'Vuelve a revisarlo cada pocos meses y después de cada cambio de sitio o de proveedor.'],
      'steps.title': 'Qué hacer'
    }
  };
  var CLAIM = { en: { bucket: 'bucket', environment: 'environment', resource: 'resource', app: 'app', site: 'site' }, es: {} };
  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v[k] != null ? v[k] : ''; }); }
  function serviceById(id) { for (var i = 0; i < SERVICES.length; i++) if (SERVICES[i].id === id) return SERVICES[i]; return null; }
  // Returns {level, title, detail, fix, extra[]} for one finding.
  function words(f, lang) {
    var L = T[lang] || T.en, s = f.service ? serviceById(f.service) : null;
    var key = f.key;
    if (key === 'service' && s && !s.fp) key = 'serviceNoFp';
    var v = { name: f.name, target: f.target, svc: s ? s.name : '', fp: s ? s.fp : '', reg: f.regDomain || '', live: f.live || '', nsname: f.nsName || (lang === 'es' ? 'otro proveedor' : 'another provider'),
      claim: s ? (lang === 'es' ? 'recurso' : (CLAIM.en[s.claim] || 'resource')) : '', risk: s ? (L['risk.' + s.risk] || '') : '' };
    var t = L[key] || [key, '', ''];
    var extra = [];
    if (f.proxied) extra.push(L.proxied);
    if (s && s.why && WHY[lang] && WHY[lang][s.why] && /^(service|wildService)$/.test(f.key)) extra.push(WHY[lang][s.why]);
    return { level: f.level, title: fmt(t[0], v), detail: fmt(t[1], v), fix: fmt(t[2] || '', v), extra: extra };
  }
  var WHY = {
    en: {
      azure: 'Azure App Service: add the asuid TXT record with your verification ID so no other subscription can attach this name (Microsoft Learn).',
      github: 'GitHub: verify your domain in your account or organisation settings; then only your repositories can publish on it and its immediate subdomains (GitHub Docs).',
      shopify: 'Shopify: the address is shared by all stores; the risk is another store connecting your subdomain if your store no longer has it.',
      shared: 'This address is shared by many customers, so DNS cannot tell whether your project still has the domain: check it in your account.',
      cloudfront: 'OWASP: a deleted CloudFront distribution alone is not enough to take the name over (a valid certificate is needed), but the stale record should still go.',
      zendesk: 'OWASP lists Zendesk as claimable; can-i-take-over-xyz lists it as not vulnerable. Treat it as a record to keep up to date.'
    },
    es: {
      azure: 'Azure App Service: agrega el registro TXT asuid con tu ID de verificación para que ninguna otra suscripción pueda usar este nombre (Microsoft Learn).',
      github: 'GitHub: verifica tu dominio en la configuración de tu cuenta u organización; así solo tus repositorios pueden publicar en él y en sus subdominios directos (GitHub Docs).',
      shopify: 'Shopify: todas las tiendas comparten esa dirección; el riesgo es que otra tienda conecte tu subdominio si la tuya ya no lo tiene.',
      shared: 'Muchos clientes comparten esta dirección, así que el DNS no puede saber si tu proyecto todavía tiene el dominio: revísalo en tu cuenta.',
      cloudfront: 'OWASP: borrar una distribución de CloudFront no basta para apropiarse del nombre (hace falta un certificado válido), pero el registro viejo igual debe irse.',
      zendesk: 'OWASP pone a Zendesk entre los reclamables; can-i-take-over-xyz dice que no es vulnerable. Tómalo como un registro que debes mantener al día.'
    }
  };

  function toText(res, lang) {
    lang = T[lang] ? lang : 'en';
    var L = T[lang], out = [];
    out.push('Huérfano ' + VERSION);
    if (res.domain) out.push(L.zone + ': ' + res.domain + (res.domainFrom === 'guess' ? ' ' + L['zone.guess'] : '') + ' · ' + res.counts.records + ' ' + L.records + (res.counts.outside ? ' · ' + res.counts.outside + ' ' + L.outsideCount : ''));
    out.push('');
    out.push('>> ' + L['verdict.' + res.verdict]);
    if (res.live) out.push('   ' + fmt(L['live.on'], { n: res.live.asked, err: res.live.errors ? fmt(L['live.err'], { e: res.live.errors }) : '' }) + (res.live.limited ? ' ' + fmt(L['live.limited'], { m: MAX_LIVE }) : ''));
    else if (res.verdict !== 'empty') out.push('   ' + L['live.off']);
    if (res.skipped.length) out.push('   ' + fmt(L.skipped, { n: res.skipped.length, line: res.skipped[0].line }));
    out.push('');
    var shown = res.findings.filter(function (f) { return f.level !== 'ok'; });
    shown.forEach(function (f) {
      var w = words(f, lang), tag = ('[' + L['lv.' + f.level] + ']' + '            ').slice(0, 11);
      out.push(tag + w.title);
      if (w.detail) out.push('           ' + w.detail);
      w.extra.forEach(function (x) { out.push('           ' + x); });
      if (w.fix) out.push('           -> ' + w.fix);
    });
    if (res.verdict === 'fix' || res.verdict === 'check') {
      out.push('');
      out.push(L['steps.title'] + ':');
      L.steps.forEach(function (s, i) { out.push('  ' + (i + 1) + '. ' + s); });
    }
    return out.join('\n');
  }

  // ---------------------------------------------------------------------------
  // 7. Invented examples (example.com / .example only)
  // ---------------------------------------------------------------------------
  var DEMOS = {
    cloudflare: [
      ';; Domain:     example.com.',
      ';; Exported:   2026-12-09 10:12:44',
      '$ORIGIN example.com.',
      'example.com.\t3600\tIN\tSOA\tava.ns.cloudflare.com. dns.cloudflare.com. 2052345678 10000 2400 604800 3600',
      'example.com.\t1\tIN\tA\t203.0.113.10 ; cf_tags=cf-proxied:true',
      'www.example.com.\t1\tIN\tCNAME\texample.com. ; cf_tags=cf-proxied:true',
      'blog.example.com.\t1\tIN\tCNAME\texample-blog-2019.herokuapp.com. ; cf_tags=cf-proxied:true',
      'promo.example.com.\t1\tIN\tCNAME\texample-blackfriday.s3-website-us-east-1.amazonaws.com.',
      'docs.example.com.\t1\tIN\tCNAME\texample-shop.github.io.',
      'shop.example.com.\t1\tIN\tCNAME\tshops.myshopify.com.',
      'old.example.com.\t1\tIN\tCNAME\texample-legacy.azurewebsites.net.',
      'status.example.com.\t1\tIN\tCNAME\tstats.uptimerobot.com.',
      'vpn.example.com.\t1\tIN\tA\t10.0.4.20',
      'dev.example.com.\t3600\tIN\tNS\tns-1203.awsdns-22.org.',
      'dev.example.com.\t3600\tIN\tNS\tns-341.awsdns-42.com.',
      'example.com.\t1\tIN\tMX\t1 smtp.google.com.',
      'example.com.\t1\tIN\tTXT\t"v=spf1 include:_spf.google.com include:mail.oldnewsletter.example ~all"',
      'example.com.\t1\tIN\tTXT\t"google-site-verification=abc123"'
    ].join('\n'),
    cpanel: [
      '; cPanel zone file for example.com',
      '$TTL 14400',
      '@\t86400\tIN\tSOA\tns1.example-host.com. admin.example.com. (',
      '\t\t2026120901 ; serial',
      '\t\t3600 ; refresh',
      '\t\t1800 ; retry',
      '\t\t1209600 ; expire',
      '\t\t86400 ) ; minimum',
      'example.com.\t86400\tIN\tNS\tns1.example-host.com.',
      'example.com.\t14400\tIN\tA\t198.51.100.7',
      'mail\t14400\tIN\tCNAME\texample.com.',
      'www\t14400\tIN\tCNAME\texample.com.',
      'tienda\t14400\tIN\tCNAME\tmitienda-antigua.netlify.app.',
      'landing\t14400\tIN\tCNAME\tcampana-2024.webflow.io.',
      'ayuda\t14400\tIN\tCNAME\texample.helpscoutdocs.com.',
      'example.com.\t14400\tIN\tMX\t0 example.com.',
      'example.com.\t14400\tIN\tTXT\t"v=spf1 +a +mx +ip4:198.51.100.7 ~all"'
    ].join('\n'),
    panel: [
      'Type\tName\tContent\tTTL',
      'A\texample.com\t203.0.113.10\tAuto',
      'CNAME\twww\texample.com\tAuto',
      'CNAME\tnews\texample-news.ghost.io\tAuto',
      'CNAME\tapp\tcname.vercel-dns-0.com\tAuto',
      'CNAME\t*\texample-landing.surge.sh\tAuto',
      'MX\texample.com\tmx1.forwardemail.example\t3600'
    ].join('\n'),
    clean: [
      '$ORIGIN example.com.',
      '@\t3600\tIN\tA\t203.0.113.10',
      'www\t3600\tIN\tCNAME\texample.com.',
      '@\t3600\tIN\tMX\t1 smtp.google.com.',
      '@\t3600\tIN\tTXT\t"v=spf1 include:_spf.google.com -all"',
      '_dmarc\t3600\tIN\tTXT\t"v=DMARC1; p=reject"'
    ].join('\n'),
    list: ['blog.example.com', 'shop.example.com', 'docs.example.com', 'old.example.com'].join('\n')
  };

  return { VERSION: VERSION, parse: parse, analyze: analyze, live: live, toText: toText, words: words, T: T, DEMOS: DEMOS, SERVICES: SERVICES, MAX_LIVE: MAX_LIVE,
    _: { tokenize: tokenize, joinParens: joinParens, registrable: registrable, matchService: matchService, matchNs: matchNs, spfDomains: spfDomains, privateIp: privateIp, parseDoh: parseDoh, makeResolver: makeResolver, within: within } };
});

if (typeof module === 'object' && module.exports && typeof require === 'function' && require.main === module) {
  var H = module.exports, fs = require('fs');
  var args = process.argv.slice(2), lang = 'en', json = false, demo = null, file = null, liveMode = false, domain = null;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') lang = args[++i] || 'en';
    else if (a === '--json') json = true;
    else if (a === '--live') liveMode = true;
    else if (a === '--domain') domain = args[++i];
    else if (a === '--demo') demo = args[++i];
    else if (a === '-h' || a === '--help') {
      console.log([
        'Usage: node huerfano.js [zone.txt | -] [--domain example.com] [--live] [--lang es] [--json]',
        '       node huerfano.js --demo ' + Object.keys(H.DEMOS).join('|'),
        'Reads a DNS zone export (BIND, Cloudflare, cPanel), dig output, panel rows or a list of subdomains,',
        'and lists the records that hand part of your domain to an outside service that someone else could claim.',
        '--live asks public DNS-over-HTTPS (Cloudflare, then Google) whether each outside address still exists.',
        'Exit code 1 when a record must be fixed, 0 otherwise, 2 for bad input.'
      ].join('\n'));
      process.exit(0);
    } else file = a;
  }
  var text = '';
  if (demo) {
    if (!H.DEMOS[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(H.DEMOS).join(', ')); process.exit(2); }
    text = H.DEMOS[demo];
  } else if (file && file !== '-') {
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { console.error('Cannot read ' + file + ': ' + e.message); process.exit(2); }
  } else if (file === '-' || !process.stdin.isTTY) {
    text = fs.readFileSync(0, 'utf8');
  } else { console.error('Pass a zone file, pipe it in, or try --demo cloudflare. --help for options.'); process.exit(2); }
  if (!text.trim()) { console.error('The input is empty.'); process.exit(2); }
  var r = H.analyze(text, { domain: domain });
  if (r.verdict === 'empty') { console.log(H.toText(r, lang)); process.exit(2); }
  var done = function (res) {
    if (json) console.log(JSON.stringify(res, null, 2)); else console.log(H.toText(res, lang));
    process.exit(res.verdict === 'fix' ? 1 : 0);
  };
  if (liveMode) {
    if (typeof fetch !== 'function') { console.error('This Node has no fetch(): use Node 18 or newer for --live.'); process.exit(2); }
    H.live(r, fetch).then(done, function (e) { console.error('Live check failed: ' + (e && e.message)); process.exit(2); });
  } else done(r);
}
