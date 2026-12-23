#!/usr/bin/env node
/* Vigencia — when does your domain name expire, what happens the day after, and is it locked against being taken away?
 * Reads the public registration record: RDAP (JSON) or pasted WHOIS text, in English or Spanish. Zero dependencies.
 * The same file runs in Node (CLI, tests) and in the browser. MIT. */
(function (root) {
  'use strict';
  var VERSION = '1.0.0', AS_OF = '2026-12-23', DAY = 86400000;
  var REG = typeof module !== 'undefined' && module.exports ? require('./registries.js') : root.VigenciaRegistries;

  // ------------------------------------------------------------------ names and dates
  function cleanDomain(text) {
    var s = String(text || '').trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@\s\/]*@/, '').replace(/[\/?#:].*$/, '').replace(/\.$/, '');
    if (!s || /\s/.test(s)) return null;
    try { s = new URL('http://' + s).hostname; } catch (e) { return null; }
    s = s.replace(/^www\./, '');
    if (/^[\d.]+$/.test(s) || !/^([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(s)) return null;
    return s;
  }
  function tldOf(domain) { return domain ? domain.split('.').pop() : ''; }
  // The names a person may have meant, longest first: shop.example.co.uk -> shop.example.co.uk, example.co.uk, co.uk
  function candidates(domain) {
    var p = domain.split('.'), out = [];
    for (var i = 0; i <= p.length - 2; i++) out.push(p.slice(i).join('.'));
    return out.slice(0, 4);
  }
  function serverFor(domain) {
    var tld = tldOf(domain), s = REG.SERVERS;
    for (var url in s) if ((' ' + s[url] + ' ').indexOf(' ' + tld + ' ') >= 0) return url.replace(/\/?$/, '/');
    return null;
  }
  var MONTHS = { jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, oct: 10, nov: 11, dec: 12, dic: 12 };
  var ZONES = { CLST: '-03:00', CLT: '-04:00', UTC: 'Z', GMT: 'Z', Z: 'Z' };
  // Returns ISO text, or null. Refuses a day/month order it cannot know (03/04/2027) unless dayFirst.
  function readDate(text, dayFirst) {
    var s = String(text || '').trim(), m, y, mo, d, rest = '';
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(.*)$/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4]; }
    else if ((m = /^(\d{1,2})[-\s.]([a-z]{3})[a-z]*[-\s.](\d{4})/i.exec(s)) && MONTHS[m[2].toLowerCase()]) { d = +m[1]; mo = MONTHS[m[2].toLowerCase()]; y = +m[3]; }
    else if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/.exec(s))) {
      y = +m[3];
      if (+m[1] > 12 || dayFirst) { d = +m[1]; mo = +m[2]; } else if (+m[2] > 12) { d = +m[2]; mo = +m[1]; } else if (m[1] === m[2]) { d = mo = +m[1]; } else return null;
    } else return null;
    var day = new Date(Date.UTC(y, mo - 1, d));
    if (day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return null;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; }, base = y + '-' + pad(mo) + '-' + pad(d);
    var t = /^[T\s]+(\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2}|[A-Z]{3,4})?/i.exec(rest);
    if (!t) return base;
    var z = t[2] ? ZONES[t[2].toUpperCase()] || (/^[+-]/.test(t[2]) ? t[2].replace(/^([+-]\d{2}):?(\d{2})$/, '$1:$2') : 'Z') : 'Z';
    // The day stays the one the registry prints (NIC Chile writes Chilean time), so the offset is kept.
    var full = base + 'T' + (t[1].length === 5 ? t[1] + ':00' : t[1]) + z.toUpperCase();
    return isNaN(Date.parse(full)) ? base : full;
  }
  // A bare date lasts until the end of that day.
  function instant(iso) { return iso.length === 10 ? Date.parse(iso + 'T23:59:59Z') : Date.parse(iso); }
  function dayNumber(ms) { return Math.floor(ms / DAY); }
  function addDays(iso, n) { return new Date(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); }

  // ------------------------------------------------------------------ status codes
  // RDAP writes "client transfer prohibited", WHOIS writes clientTransferProhibited (RFC 8056 maps one to the other).
  var CODES = ['addPeriod', 'autoRenewPeriod', 'inactive', 'ok', 'active', 'pendingCreate', 'pendingDelete', 'pendingRenew', 'pendingRestore', 'pendingTransfer', 'pendingUpdate', 'redemptionPeriod', 'renewPeriod', 'transferPeriod',
    'serverDeleteProhibited', 'serverHold', 'serverRenewProhibited', 'serverTransferProhibited', 'serverUpdateProhibited', 'clientDeleteProhibited', 'clientHold', 'clientRenewProhibited', 'clientTransferProhibited', 'clientUpdateProhibited'];
  var BY_KEY = {}; CODES.forEach(function (c) { BY_KEY[c.toLowerCase()] = c; });
  function readStatus(text) {
    var s = String(text || '').replace(/https?:\/\/\S+/g, '').replace(/\(.*?\)/g, '').trim();
    return BY_KEY[s.toLowerCase().replace(/[^a-z]/g, '')] || null;
  }

  // ------------------------------------------------------------------ readers
  function empty() { return { domain: null, registrar: null, registrarUrl: null, holder: null, created: null, changed: null, transferred: null, expires: null, registrarExpires: null, status: [], unknownStatus: [], nameservers: [], signed: null, source: null }; }
  function addStatus(rec, text) {
    var c = readStatus(text), raw = String(text).trim();
    if (c) { if (rec.status.indexOf(c) < 0) rec.status.push(c); } else if (raw && rec.unknownStatus.indexOf(raw) < 0) rec.unknownStatus.push(raw);
  }
  function fromRdap(j) {
    var rec = empty(); rec.source = 'rdap';
    rec.domain = cleanDomain(j.ldhName || j.unicodeName);
    (Array.isArray(j.status) ? j.status : []).forEach(function (s) { addStatus(rec, s); });
    (Array.isArray(j.events) ? j.events : []).forEach(function (e) {
      var d = e && readDate(e.eventDate); if (!d) return;
      var k = { registration: 'created', expiration: 'expires', 'last changed': 'changed', transfer: 'transferred', 'registrar expiration': 'registrarExpires' }[String(e.eventAction).toLowerCase()];
      if (k) rec[k] = d;
    });
    (Array.isArray(j.entities) ? j.entities : []).forEach(function (e) {
      var roles = (e && e.roles) || [], card = (e && e.vcardArray && e.vcardArray[1]) || [], fn = null;
      card.forEach(function (c) { if (c && c[0] === 'fn' && typeof c[3] === 'string') fn = c[3].trim(); });
      if (roles.indexOf('registrar') >= 0 && fn) rec.registrar = fn;
      if (roles.indexOf('registrant') >= 0 && fn && !/redacted|privacy|withheld/i.test(fn)) rec.holder = fn;
    });
    (Array.isArray(j.links) ? j.links : []).forEach(function (l) { if (l && l.rel === 'related' && /^https:\/\//i.test(l.href || '') && !rec.registrarUrl) rec.registrarUrl = l.href; });
    (Array.isArray(j.nameservers) ? j.nameservers : []).forEach(function (n) { if (n && n.ldhName) rec.nameservers.push(String(n.ldhName).toLowerCase().replace(/\.$/, '')); });
    if (j.secureDNS && typeof j.secureDNS.delegationSigned === 'boolean') rec.signed = j.secureDNS.delegationSigned;
    return rec;
  }
  var LABELS = [
    ['domain', /^(domain name|domain|nombre de dominio|dominio)$/],
    ['registrarExpires', /^(registrar registration expiration date)$/],
    ['expires', /^(registry expiry date|expiration date|expiry date|expires|expires on|expire date|expiration time|paid-till|renewal date|fecha de expiraci[oó]n|fecha de caducidad|fecha caducidad|fecha de vencimiento|vencimiento|caducidad)$/],
    ['created', /^(creation date|created|created on|registered on|registration time|fecha de creaci[oó]n|fecha de alta|fecha alta)$/],
    ['changed', /^(updated date|last updated|last modified|changed|fecha de [uú]ltima modificaci[oó]n)$/],
    ['registrar', /^(registrar|registrar name|sponsoring registrar|agente registrador)$/],
    ['holder', /^(registrant name|registrant organi[sz]ation|registrant|titular|nombre del titular)$/],
    ['status', /^(domain status|status|estado)$/],
    ['ns', /^(name server|name servers|nserver|nameserver|nameservers|servidor de nombre|servidores? dns|servidor dns)$/],
    ['signed', /^dnssec$/]
  ];
  var ALL_LABELS = 'Domain Name|Registry Expiry Date|Registrar Registration Expiration Date|Expiration Date|Creation Date|Updated Date|Registrar|Domain Status|Name Server|DNSSEC|Titular|Agente Registrador|Fecha de creación|Fecha de última modificación|Fecha de expiración|Fecha de caducidad|Servidor de Nombre|Sitio web|Fecha Actual|Renovar ahora';
  function fromWhois(text) {
    var rec = empty(), found = 0; rec.source = 'whois';
    var lines = String(text).split(/\r?\n/), out = [];
    // A web page copied as one long line, or a table copied with tabs: put every known label at the start of its own line.
    if (lines.filter(function (l) { return l.trim(); }).length < 3) out = String(text).replace(new RegExp('\\s+(' + ALL_LABELS + ')(?=\\s*:|$|\\s)', 'g'), '\n$1').split('\n'); else out = lines;
    var pending = null, bad = null;
    out.forEach(function (raw) {
      var line = raw.replace(/^[\s>*]+/, '').trim(); if (!line || /^[%#]/.test(line)) return;
      var m = /^([^:\t]{2,45}?)\s*(?::|\t)\s*(.*)$/.exec(line), key = null, val = '';
      if (m) { key = label(m[1]); val = m[2].trim(); }
      if (!key) { var k = label(line.replace(/:$/, '')); if (k) { pending = k; return; } if (pending && !m) { key = pending; val = line; } else { pending = null; return; } }
      if (!val) { pending = key; return; }
      if (key !== 'ns') pending = null; else pending = 'ns';
      if (key === 'domain') { if (!rec.domain) { rec.domain = cleanDomain(val.split(/\s/)[0]); if (rec.domain) found++; } }
      else if (key === 'status') { val.split(/\s*,\s*/).forEach(function (v) { addStatus(rec, v); }); found++; }
      else if (key === 'ns') { var n = val.split(/[\s(]/)[0].toLowerCase().replace(/\.$/, ''); if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(n)) { if (rec.nameservers.indexOf(n) < 0) rec.nameservers.push(n); found++; } else pending = null; }
      else if (key === 'signed') { if (/^(signed|yes|s[ií])/i.test(val)) rec.signed = true; else if (/^(unsigned|no)/i.test(val)) rec.signed = false; }
      else if (key === 'registrar' || key === 'holder') { if (!rec[key] && !/redacted|privacy|withheld/i.test(val)) { rec[key] = val; found++; } }
      else { var d = readDate(val, /(^|\.)es$/.test(rec.domain || '')); if (d) { if (!rec[key]) rec[key] = d; found++; } else if (key === 'expires' || key === 'registrarExpires') bad = val; }
    });
    if (!rec.domain) { var w = /www\.nic\.cl\/registry\/Whois\.do\?d=([a-z0-9.-]+\.cl)/i.exec(text) || /(?:^|\s)((?:[a-z0-9-]+\.)+cl)\b/im.exec(text.split(/Servidor de Nombre|Name server/i)[0]); if (w) rec.domain = cleanDomain(w[1]); }
    if (bad && !rec.expires && !rec.registrarExpires) rec.badDate = bad.slice(0, 40);
    return found ? rec : null;
  }
  function label(s) { s = s.trim().toLowerCase().replace(/\s+/g, ' '); for (var i = 0; i < LABELS.length; i++) if (LABELS[i][1].test(s)) return LABELS[i][0]; return null; }

  function read(text) {
    var s = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!s) return { error: 'empty' };
    if (s[0] === '{') {
      var j; try { j = JSON.parse(s); } catch (e) { return { error: 'json' }; }
      if (j.errorCode === 404) return { error: 'notfound' };
      if (j.objectClassName !== 'domain') return { error: 'notdomain' };
      return { record: fromRdap(j) };
    }
    if (/^(no match for|not found|no data found|domain not found|the queried object does not exist)/im.test(s) || /no entries found|no existe\b/i.test(s.slice(0, 300))) return { error: 'notfound' };
    var rec = fromWhois(s);
    return rec ? { record: rec } : { error: 'unreadable' };
  }
  // The registry's record is the base; the registrar's own record (or the date typed by hand) adds the date the owner really paid until.
  function merge(base, extra) {
    var r = JSON.parse(JSON.stringify(base));
    if (!extra) return r;
    if (extra.domain && r.domain && extra.domain !== r.domain) { var e = new Error('other'); e.code = 'other'; throw e; }
    r.registrarExpires = extra.registrarExpires || extra.expires || r.registrarExpires;
    ['holder', 'registrar', 'created', 'changed'].forEach(function (k) { if (!r[k]) r[k] = extra[k]; });
    extra.status.forEach(function (c) { if (r.status.indexOf(c) < 0 && c !== 'ok' && c !== 'active') r.status.push(c); });
    return r;
  }

  // For registries that publish no expiry date: the date the owner sees in the registrar account.
  function typed(domain, date) { var r = empty(), d = readDate(date); r.domain = domain; r.registrarExpires = d; r.source = 'typed'; return d ? r : null; }

  // ------------------------------------------------------------------ rules
  // Sponsored domains are outside ICANN's 30-day redemption rule, so they are treated as "ask your registrar".
  var SPONSORED = ' aero asia cat coop edu gov int jobs mil mobi museum post tel travel xxx arpa ';
  function family(tld) { return tld === 'es' ? 'es' : tld === 'cl' ? 'cl' : tld.length === 2 || SPONSORED.indexOf(' ' + tld + ' ') >= 0 || /^xn--/.test(tld) ? 'other' : 'gtld'; }
  function has(rec, c) { return rec.status.indexOf(c) >= 0; }

  function analyze(rec, opts) {
    var now = opts && opts.now ? Date.parse(opts.now.length === 10 ? opts.now + 'T12:00:00Z' : opts.now) : Date.now();
    var today = new Date(now).toISOString().slice(0, 10), tld = tldOf(rec.domain), fam = family(tld), F = [];
    var add = function (code, level, v) { F.push(Object.assign({ code: code, level: level }, v || {})); };
    var daysTo = function (iso) { return dayNumber(Date.parse(iso.slice(0, 10) + 'T00:00:00Z')) - dayNumber(now); };
    // Whose date counts: the earlier one, because the registrar can still delete a name the registry renewed by itself.
    var both = rec.expires && rec.registrarExpires, gap = both ? Math.round((instant(rec.expires) - instant(rec.registrarExpires)) / DAY) : 0;
    var date = both ? (gap > 1 ? rec.registrarExpires : rec.expires) : rec.expires || rec.registrarExpires;
    var left = date ? daysTo(date) : null, expired = date ? instant(date) < now : false;
    var dying = has(rec, 'redemptionPeriod') || has(rec, 'pendingDelete') || has(rec, 'pendingRestore');

    if (has(rec, 'redemptionPeriod')) add('redemption', 'fix', { until: rec.changed && instant(rec.changed) <= now && -daysTo(rec.changed) <= 30 ? addDays(rec.changed, 30) : null });
    else if (has(rec, 'pendingRestore')) add('restoring', 'fix');
    else if (has(rec, 'pendingDelete')) add('deleting', 'fix');
    if (!dying && (has(rec, 'clientHold') || has(rec, 'serverHold'))) add('hold', 'fix', { who: has(rec, 'serverHold') ? 'registry' : 'registrar', status: has(rec, 'serverHold') ? 'serverHold' : 'clientHold' });
    if (has(rec, 'pendingTransfer')) add('transferring', 'fix');
    if (!dying && date) {
      if (expired) add('expired', 'fix', { date: date, ago: Math.max(0, -left), fam: fam });
      else if (left <= 7) add('soon', 'fix', { date: date, left: left, fam: fam });
      else if (left <= 30) add('soon', 'check', { date: date, left: left, fam: fam });
    }
    if (!dying && has(rec, 'autoRenewPeriod') && !(both && gap > 1 && expired)) add('autorenew', 'check', { date: rec.expires });
    if (!date && !dying) add(rec.badDate ? 'baddate' : 'nodate', 'check', { raw: rec.badDate });
    if (both && gap > 1 && !expired) add('twodates', 'check', { registry: rec.expires, registrar: rec.registrarExpires });
    if (has(rec, 'pendingUpdate')) add('updating', 'check');
    if (has(rec, 'serverRenewProhibited') || has(rec, 'clientRenewProhibited')) add('norenew', 'check');
    if (has(rec, 'inactive') && !dying) add('inactive', 'check');
    if (!dying) {
      var locked = has(rec, 'clientTransferProhibited') || has(rec, 'serverTransferProhibited');
      if (locked) add('locked', 'ok');
      else if (fam === 'gtld' && !has(rec, 'pendingTransfer')) { if (rec.status.length) add('unlocked', 'check'); else add('lockunknown', 'info'); }
      else if (fam !== 'gtld') add('lockcc', 'info', { tld: tld });
      if (fam === 'gtld' && locked && !has(rec, 'clientUpdateProhibited') && !has(rec, 'serverUpdateProhibited')) add('noupdatelock', 'info');
    }
    if (rec.transferred && instant(rec.transferred) <= now && -daysTo(rec.transferred) <= 60) add('moved', 'check', { date: rec.transferred, registrar: rec.registrar });
    else if (rec.changed && instant(rec.changed) <= now && -daysTo(rec.changed) <= 14) add('changed', 'info', { date: rec.changed });
    if (rec.signed) add('dnssec', 'info');
    if (rec.unknownStatus.length) add('unknown', 'info', { list: rec.unknownStatus.slice(0, 5) });

    var order = { fix: 0, check: 1, info: 2, ok: 3 };
    F = F.map(function (f, i) { return [f, i]; }).sort(function (a, b) { return order[a[0].level] - order[b[0].level] || a[1] - b[1]; }).map(function (x) { return x[0]; });
    return { version: VERSION, today: today, domain: rec.domain, tld: tld, family: fam, record: rec, date: date, left: left, expired: expired, verdict: F.some(function (f) { return f.level === 'fix'; }) ? 'fix' : F.some(function (f) { return f.level === 'check'; }) ? 'check' : 'ok', findings: F, timeline: dying ? [] : timeline(date, fam, expired) };
  }
  // Only dates that a published rule supports. "First possible" for .com and the like: each registrar decides when it deletes.
  function timeline(date, fam) {
    if (!date) return [];
    var d = date.slice(0, 10), out = [];
    if (fam === 'gtld') { out.push(['g-30', addDays(d, -30)], ['g-7', addDays(d, -7)], ['g0', d], ['g5', addDays(d, 5)], ['g30', addDays(d, 30)], ['g35', addDays(d, 35)]); }
    else if (fam === 'es') out.push(['e0', d], ['e5', addDays(d, 5)], ['e10', addDays(d, 10)]);
    else if (fam === 'cl') out.push(['c0', d], ['c30', addDays(d, 30)]);
    else out.push(['o0', d]);
    return out.map(function (x) { return { key: x[0], date: x[1] }; });
  }

  // ------------------------------------------------------------------ words
  var M = { en: 'January February March April May June July August September October November December'.split(' '), es: 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ') };
  function longDate(iso, lang) { var p = iso.slice(0, 10).split('-'); return lang === 'es' ? +p[2] + ' de ' + M.es[p[1] - 1] + ' de ' + p[0] : +p[2] + ' ' + M.en[p[1] - 1] + ' ' + p[0]; }
  function nDays(n, lang) { return lang === 'es' ? n + (n === 1 ? ' día' : ' días') : n + (n === 1 ? ' day' : ' days'); }
  var T = {
    en: {
      level: { fix: 'ACT NOW', check: 'CHECK', info: 'GOOD TO KNOW', ok: 'FINE' }, todo: 'Do', facts: 'The public record', timeline: 'What happens around the expiry date', byhand: 'What no public record can tell you', message: 'Message for whoever manages your domain',
      f: { domain: 'Domain', expires: 'Expires', registrarExpires: 'Expires, according to the registrar', registrar: 'Registered through', holder: 'Holder', created: 'Registered on', changed: 'Last changed', nameservers: 'DNS servers', status: 'Status codes' },
      err: { empty: 'Type your domain, or paste its registration record.', domain: 'That does not look like a domain name. Type it like example.com.', json: 'That JSON is cut short or damaged. Copy it again, whole.', notdomain: 'That JSON is not the record of a domain name.', unreadable: 'No registration data found in that text. Copy the whole result of the lookup, with the names of the fields (Expiration date, Registrar…).', notfound: 'The registry has no record of this name. Check the spelling. If it is spelled right and it was yours, it is no longer registered: contact the company you paid for it today.', nordap: 'This ending has no public lookup that a web page can use. Open the registry\'s own search and paste the whole result below. If it does not show the expiry date, take it from your registrar account and type it.', network: 'The registry did not answer this page. Some registries refuse requests from a browser. Search your domain at lookup.icann.org, or with whois, and paste the result below.', limit: 'The registry is limiting requests from your connection. Wait a few minutes and try again.', other: 'The two records are for different domains.', nodomain: 'That text has no domain name in it. Type the domain above and paste the record again.' }
    },
    es: {
      level: { fix: 'ACTÚA YA', check: 'REVISA', info: 'CONVIENE SABERLO', ok: 'BIEN' }, todo: 'Qué hacer', facts: 'El registro público', timeline: 'Qué pasa alrededor del vencimiento', byhand: 'Lo que ningún registro público te dice', message: 'Mensaje para quien administra tu dominio',
      f: { domain: 'Dominio', expires: 'Vence', registrarExpires: 'Vence, según el registrador', registrar: 'Registrado a través de', holder: 'Titular', created: 'Registrado el', changed: 'Último cambio', nameservers: 'Servidores DNS', status: 'Códigos de estado' },
      err: { empty: 'Escribe tu dominio o pega su ficha de registro.', domain: 'Eso no parece un dominio. Escríbelo así: ejemplo.com.', json: 'Ese JSON está cortado o dañado. Cópialo de nuevo, completo.', notdomain: 'Ese JSON no es la ficha de un dominio.', unreadable: 'No hay datos de registro en ese texto. Copia el resultado completo de la consulta, con los nombres de los campos (Fecha de expiración, Agente Registrador…).', notfound: 'El registro no tiene ninguna ficha con ese nombre. Revisa cómo lo escribiste. Si está bien escrito y era tuyo, ya no está registrado: contacta hoy a la empresa a la que se lo pagabas.', nordap: 'Esta terminación no tiene una consulta pública que una página web pueda usar. Abre el buscador del propio registro y pega abajo el resultado completo. Si no muestra el vencimiento, búscalo en tu cuenta del registrador y escríbelo.', network: 'El registro no le respondió a esta página. Algunos rechazan las consultas desde un navegador. Busca tu dominio en lookup.icann.org, o con whois, y pega el resultado abajo.', limit: 'El registro está limitando las consultas desde tu conexión. Espera unos minutos y prueba de nuevo.', other: 'Las dos fichas son de dominios distintos.', nodomain: 'Ese texto no trae el nombre del dominio. Escríbelo arriba y pega la ficha de nuevo.' }
    }
  };
  var TIME = {
    en: { 'g-30': 'Around now your registrar must send the first renewal notice. If nobody at your company gets it, check the contact email and the spam folder.', 'g-7': 'Around now it must send the second one.', g0: 'Expiry. From here the registrar may delete the name at any time. Many wait some days, but no rule obliges them.', g5: 'By now you must have received another notice, with instructions to renew, if it was neither renewed nor deleted.', g30: 'If it was deleted on the day it expired, last day to restore it. It costs extra: the registrar has to publish the fee.', g35: 'In that same case, the earliest day anyone can register it.', e0: 'Expiry. The website and the email stop working.', e5: 'Last day to pay under the registry\'s instruction. After it, the name is free for anyone.', e10: 'The registry\'s own help page says the name is lost on this day instead. The two texts disagree: count on 5 days, not 10.', c0: 'Expiry. NIC Chile switches it off: the website and the email stop working.', c30: 'Last day to pay the restoration, online only. It adds one year from the original expiry date.', o0: 'Expiry. This ending has its own rules for what comes next: ask your registrar how many days you would have and what it would cost.' },
    es: { 'g-30': 'Por estas fechas el registrador debe enviar el primer aviso de renovación. Si no le llega a nadie de tu empresa, revisa el correo de contacto y la carpeta de spam.', 'g-7': 'Por estas fechas debe enviar el segundo.', g0: 'Vencimiento. Desde aquí el registrador puede eliminar el dominio cuando quiera. Muchos esperan unos días, pero ninguna norma los obliga.', g5: 'A esta altura tienes que haber recibido otro aviso, con instrucciones para renovar, si no se renovó ni se eliminó.', g30: 'Si lo eliminaron el mismo día en que venció, último día para recuperarlo. Cuesta más: el registrador tiene que publicar la tarifa.', g35: 'En ese mismo caso, el primer día en que cualquiera puede registrarlo.', e0: 'Vencimiento. La web y el correo dejan de funcionar.', e5: 'Último día para pagar según la instrucción del registro. Después, el nombre queda libre para cualquiera.', e10: 'La página de ayuda del propio registro dice, en cambio, que se pierde este día. Los dos textos no coinciden: cuenta con 5 días, no con 10.', c0: 'Vencimiento. NIC Chile lo desactiva: la web y el correo dejan de funcionar.', c30: 'Último día para pagar la restauración, solo en línea. Suma un año desde la fecha de expiración original.', o0: 'Vencimiento. Esta terminación tiene sus propias reglas para lo que sigue: pregunta a tu registrador cuántos días tendrías y cuánto costaría.' }
  };
  var BYHAND = {
    en: ['Whether automatic renewal is on, and whether the card on file is still valid.', 'In whose name it is registered. If it is the agency, a freelancer or someone who left, ask in writing to have it changed to your company.', 'Who can log in to the registrar account, and whether it has two-step verification. A lock does not help if someone enters the account and removes it.', 'Which email receives the notices. If it is an address on this same domain, it stops working the day the domain fails, and you cannot recover the password. Use one on another domain.'],
    es: ['Si la renovación automática está activada y si la tarjeta guardada sigue vigente.', 'A nombre de quién está registrado. Si es la agencia, un freelance o alguien que ya no trabaja contigo, pide por escrito que lo pasen a tu empresa.', 'Quién puede entrar a la cuenta del registrador y si tiene verificación en dos pasos. El bloqueo no sirve si alguien entra a la cuenta y lo quita.', 'Qué correo recibe los avisos. Si es una dirección de este mismo dominio, deja de funcionar el día en que falla el dominio y no podrás recuperar la contraseña. Usa una de otro dominio.']
  };
  function words(f, lang) {
    var es = lang === 'es', D = function (x) { return longDate(x, lang); }, N = function (n) { return nDays(n, lang); };
    var p = function (en, esp) { var a = es ? esp : en; return { title: a[0], why: a[1], fix: a[2] || '' }; };
    switch (f.code) {
      case 'redemption': return p(['It has been deleted, and you can still get it back', 'The registrar asked the registry to delete it. It is held for 30 days in all and nobody else can register it during that time. The website and the email are off.' + (f.until ? ' If the last change in the record was the deletion, the last day would be around ' + D(f.until) + '.' : ''), 'Contact your registrar today and ask to restore it. It charges a restoration fee on top of the renewal; it has to publish the amount.'],
        ['Está eliminado, y todavía puedes recuperarlo', 'El registrador pidió al registro que lo eliminara. Queda retenido 30 días en total y en ese plazo nadie más puede registrarlo. La web y el correo están apagados.' + (f.until ? ' Si el último cambio de la ficha fue la eliminación, el último día sería cerca del ' + D(f.until) + '.' : ''), 'Contacta hoy a tu registrador y pide que lo restaure. Cobra una tarifa de restauración además de la renovación; tiene que publicar el monto.']);
      case 'restoring': return p(['It is being restored, but it is not finished', 'Your registrar asked to restore it and still has to send the registry a document. If it does not, usually within seven days, the name goes back to being deleted.', 'Ask your registrar to confirm in writing that it sent the restoration report. Check again tomorrow.'],
        ['Lo están restaurando, pero no ha terminado', 'Tu registrador pidió restaurarlo y todavía debe enviar un documento al registro. Si no lo hace, por lo general en siete días, el dominio vuelve a quedar eliminado.', 'Pide a tu registrador que confirme por escrito que envió el informe de restauración. Vuelve a comprobarlo mañana.']);
      case 'deleting': return p(['It is about to be released', 'The period to restore it is over. In a few days the registry removes it and anyone can register it.', 'Call your registrar now and ask what options are left. Get ready to register it again the moment it is free, and warn your customers and your bank if your email depended on it.'],
        ['Está a punto de quedar libre', 'El plazo para restaurarlo terminó. En unos días el registro lo borra y cualquiera puede registrarlo.', 'Llama ya a tu registrador y pregunta qué opciones quedan. Prepárate para registrarlo de nuevo en cuanto quede libre, y avisa a tus clientes y a tu banco si tu correo dependía de él.']);
      case 'hold': return p(['It is suspended: the website and the email do not work', 'The ' + f.who + ' switched it off (' + f.status + '). The record does not say why. ICANN lists non-payment, legal disputes and pending deletion among the usual reasons for a registrar\'s hold.', 'Contact your registrar and ask exactly what is missing. Look in the inbox of the contact address, spam too, for a message asking you to pay or to confirm your details.'],
        ['Está suspendido: la web y el correo no funcionan', 'Lo apagó el ' + (f.who === 'registry' ? 'registro' : 'registrador') + ' (' + f.status + '). La ficha no dice por qué. ICANN menciona falta de pago, disputas legales y eliminación en curso entre los motivos habituales cuando lo hace el registrador.', 'Contacta a tu registrador y pregunta qué falta exactamente. Busca en el correo de contacto, también en spam, un mensaje que pida pagar o confirmar tus datos.']);
      case 'transferring': return p(['Someone asked to move it to another company', 'There is a transfer in progress. If it was you, all is well. If not, someone may be taking it.', 'If you did not ask for it, contact your registrar right now and ask it to reject the transfer. Then change the password of the account.'],
        ['Alguien pidió moverlo a otra empresa', 'Hay un traslado en curso. Si fuiste tú, todo va bien. Si no, puede que te lo estén quitando.', 'Si no lo pediste, contacta ahora mismo a tu registrador y pide que rechace el traslado. Después cambia la contraseña de la cuenta.']);
      case 'expired': return p(['It expired ' + (f.ago ? N(f.ago) + ' ago' : 'today'), 'The date was ' + D(f.date) + '. ' + ({ gtld: 'The registrar may delete it at any time from that day on, although you can usually still renew it.', es: 'Under .es rules you have 5 days from expiry to pay.', cl: 'Under .cl rules you have 30 days from expiry to pay the restoration.', other: 'How long you have left depends on the rules of this ending.' })[f.fam], 'Renew it now, from the account where it is registered. Do not pay from a link in an email: open the registrar\'s website yourself.'],
        [f.ago ? 'Venció hace ' + N(f.ago) : 'Venció hoy', 'La fecha era el ' + D(f.date) + '. ' + ({ gtld: 'Desde ese día el registrador puede eliminarlo cuando quiera, aunque normalmente todavía puedes renovarlo.', es: 'Con las reglas del .es tienes 5 días desde el vencimiento para pagar.', cl: 'Con las reglas del .cl tienes 30 días desde el vencimiento para pagar la restauración.', other: 'Cuánto te queda depende de las reglas de esta terminación.' })[f.fam], 'Renuévalo ya, desde la cuenta donde está registrado. No pagues desde el enlace de un correo: abre tú la web del registrador.']);
      case 'soon': return p([f.left === 0 ? 'It expires today' : 'It expires in ' + N(f.left), 'The date is ' + D(f.date) + '.' + (f.fam === 'gtld' ? ' Your registrar must have sent a notice about a month before. If nobody got it, the contact email may be wrong or belong to someone else.' : ''), 'Renew it, or confirm that automatic renewal is on and the card is valid. If someone else manages it, send them the message below.'],
        [f.left === 0 ? 'Vence hoy' : 'Vence en ' + N(f.left), 'La fecha es el ' + D(f.date) + '.' + (f.fam === 'gtld' ? ' Tu registrador tiene que haber enviado un aviso cerca de un mes antes. Si no le llegó a nadie, puede que el correo de contacto esté mal o sea de otra persona.' : ''), 'Renuévalo, o confirma que la renovación automática está activada y que la tarjeta es válida. Si lo administra otra persona, envíale el mensaje de abajo.']);
      case 'autorenew': return p(['The date you see may not be paid for', 'The registry extended the name by itself because it had just expired (autoRenewPeriod). During this period the registrar can still delete it if nobody paid the renewal.', 'Open your registrar account and check that the renewal is paid. The expiry date that counts is the one shown there.'],
        ['La fecha que ves puede no estar pagada', 'El registro extendió el dominio por su cuenta porque acababa de vencer (autoRenewPeriod). En este período el registrador todavía puede eliminarlo si nadie pagó la renovación.', 'Entra a tu cuenta del registrador y comprueba que la renovación está pagada. La fecha que cuenta es la que aparece ahí.']);
      case 'twodates': return p(['There are two expiry dates', 'The registry says ' + D(f.registry) + ' and your registrar says ' + D(f.registrar) + '. The registry renews by itself; what you paid for is the earlier one.', 'Plan with the earlier date.'],
        ['Hay dos fechas de vencimiento', 'El registro dice ' + D(f.registry) + ' y tu registrador dice ' + D(f.registrar) + '. El registro renueva por su cuenta; lo que pagaste es la más cercana.', 'Cuenta con la fecha más cercana.']);
      case 'nodate': return p(['The record does not show when it expires', 'Some registries do not publish the date.', 'Look for it in the account where the domain is registered and note it in your calendar.'],
        ['La ficha no muestra cuándo vence', 'Algunos registros no publican la fecha.', 'Búscala en la cuenta donde está registrado el dominio y anótala en tu calendario.']);
      case 'baddate': return p(['The expiry date could not be read', 'It says "' + f.raw + '", which can be read in more than one way or is not a date.', 'Write it as year-month-day (2027-04-03) in the text and try again.'],
        ['No se pudo leer la fecha de vencimiento', 'Dice «' + f.raw + '», que se puede leer de más de una forma o no es una fecha.', 'Escríbela como año-mes-día (2027-04-03) en el texto y prueba de nuevo.']);
      case 'updating': return p(['A change to the domain is in progress', 'Someone asked to change its data or its DNS servers.', 'If it was not you or your provider, contact the registrar now.'],
        ['Hay un cambio en curso', 'Alguien pidió cambiar sus datos o sus servidores DNS.', 'Si no fuiste tú ni tu proveedor, contacta ahora al registrador.']);
      case 'norenew': return p(['Renewal is blocked', 'It is unusual. ICANN links it to legal disputes or to a pending deletion.', 'Ask your registrar why, well before the expiry date.'],
        ['La renovación está bloqueada', 'Es poco común. ICANN lo relaciona con disputas legales o con una eliminación en curso.', 'Pregunta el motivo a tu registrador, con tiempo antes del vencimiento.']);
      case 'inactive': return p(['It has no DNS servers', 'The name is registered but points nowhere, so there is no website or email.', 'If you use it, ask your registrar or your hosting provider to set the DNS servers.'],
        ['No tiene servidores DNS', 'El nombre está registrado, pero no apunta a ninguna parte: no hay web ni correo.', 'Si lo usas, pide a tu registrador o a tu hosting que configure los servidores DNS.']);
      case 'unlocked': return p(['It is not locked against transfers', 'The clientTransferProhibited status is missing. With it, the registry rejects any request to move the domain to another company.', 'In your registrar account look for "transfer lock" or "domain lock" and turn it on. It is normal for it to be off if you are moving the domain yourself.'],
        ['No está bloqueado contra traslados', 'Falta el estado clientTransferProhibited. Con él, el registro rechaza cualquier petición de mover el dominio a otra empresa.', 'En tu cuenta del registrador busca «bloqueo de transferencia» o «bloqueo del dominio» y actívalo. Es normal que esté apagado si tú mismo lo estás trasladando.']);
      case 'lockunknown': return p(['The record shows no status codes', 'Without them it is not possible to know whether it is locked against transfers.', 'Look for the lock in your registrar account.'],
        ['La ficha no muestra códigos de estado', 'Sin ellos no se puede saber si está bloqueado contra traslados.', 'Busca el bloqueo en tu cuenta del registrador.']);
      case 'lockcc': return p(['The transfer lock is not checked for .' + f.tld, 'Each country manages this in its own way, and a record without a lock does not mean it is unprotected.', 'Ask your registrar how a transfer is authorised and who receives the request.'],
        ['El bloqueo de traslado no se evalúa en .' + f.tld, 'Cada país lo maneja a su manera, y que la ficha no muestre un bloqueo no significa que esté desprotegido.', 'Pregunta a tu registrador cómo se autoriza un traslado y a quién le llega la petición.']);
      case 'locked': return p(['Locked against transfers', 'The registry rejects requests to move it to another company until the lock is removed.'],
        ['Bloqueado contra traslados', 'El registro rechaza las peticiones de moverlo a otra empresa mientras el bloqueo esté puesto.']);
      case 'noupdatelock': return p(['Its DNS servers can be changed without a second step', 'It has the transfer lock but not the one for changes (clientUpdateProhibited). That is common and not a fault.', 'If your sales depend on this domain, ask your registrar whether it offers a lock on changes, or a registry lock.'],
        ['Sus servidores DNS se pueden cambiar sin un segundo paso', 'Tiene el bloqueo de traslado, pero no el de cambios (clientUpdateProhibited). Es común y no es una falla.', 'Si tus ventas dependen de este dominio, pregunta a tu registrador si ofrece un bloqueo de cambios o un bloqueo de registro (registry lock).']);
      case 'moved': return p(['It changed company recently', 'It was transferred on ' + D(f.date) + (f.registrar ? ' and is now with ' + f.registrar : '') + '.', 'If you did not order it, contact your previous registrar today: they can dispute the transfer.'],
        ['Cambió de empresa hace poco', 'Se trasladó el ' + D(f.date) + (f.registrar ? ' y ahora está en ' + f.registrar : '') + '.', 'Si no lo ordenaste, contacta hoy a tu registrador anterior: puede disputar el traslado.']);
      case 'changed': return p(['Something changed in the last two weeks', 'The record was modified on ' + D(f.date) + '. It can be a renewal or any other change; the record does not say which.', 'If you do not know what it was, check that the DNS servers above are your provider\'s.'],
        ['Algo cambió en las últimas dos semanas', 'La ficha se modificó el ' + D(f.date) + '. Puede ser una renovación o cualquier otro cambio; no dice cuál.', 'Si no sabes qué fue, comprueba que los servidores DNS de arriba son los de tu proveedor.']);
      case 'dnssec': return p(['DNSSEC is on: careful when you change DNS provider', 'If you change the DNS servers and the old DNSSEC record (DS) stays at the registrar, the domain stops working for many visitors.', 'Before the change, ask your registrar to remove the DS record, and turn DNSSEC on again afterwards.'],
        ['DNSSEC está activo: cuidado al cambiar de proveedor de DNS', 'Si cambias los servidores DNS y el registro antiguo de DNSSEC (DS) queda en el registrador, el dominio deja de funcionar para muchos visitantes.', 'Antes del cambio, pide a tu registrador que quite el registro DS y vuelve a activar DNSSEC después.']);
      case 'unknown': return p(['Codes this tool does not know', f.list.join(', ')], ['Códigos que esta herramienta no conoce', f.list.join(', ')]);
    }
    return { title: f.code, why: '', fix: '' };
  }
  function verdictWords(r, lang) {
    var es = lang === 'es', first = r.findings[0], w = r.verdict !== 'ok' ? words(first, lang) : null;
    if (r.verdict === 'ok') return { title: es ? 'Vence en ' + nDays(r.left, lang) + '. Nada urgente' : 'It expires in ' + nDays(r.left, lang) + '. Nothing urgent', text: es ? 'Vence el ' + longDate(r.date, lang) + '. Anótalo en tu calendario y revisa la lista de lo que esta ficha no puede decir.' : 'It expires on ' + longDate(r.date, lang) + '. Save it in your calendar and go through the list of what this record cannot tell.' };
    return { title: w.title, text: w.fix || w.why };
  }
  function message(r, lang) {
    var es = lang === 'es', d = r.domain, q = [];
    if (es) {
      q.push('¿A nombre de quién está registrado y con qué empresa está la cuenta?' + (r.record.registrar ? ' El registro público muestra: ' + r.record.registrar + '.' : ''));
      q.push(r.date ? 'El registro público dice que vence el ' + longDate(r.date, 'es') + '. ¿Está pagada la próxima renovación? ¿Es automática, y con qué tarjeta?' : '¿En qué fecha vence y cómo se renueva?');
      q.push('¿Qué correo recibe los avisos? Necesito que también llegue a uno de mi empresa, en otro dominio.');
      if (r.findings.some(function (f) { return f.code === 'unlocked'; })) q.push('El bloqueo de traslado no aparece activado (clientTransferProhibited). ¿Puedes activarlo?');
      q.push('¿La cuenta tiene verificación en dos pasos, y quién puede entrar?');
      return 'Hola:\n\nEstoy ordenando los datos de nuestro dominio ' + d + ' y necesito que me confirmes por escrito:\n\n' + q.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') + '\n\nSi no está a nombre de nuestra empresa, dime qué necesitas para cambiarlo.\n\nGracias.';
    }
    q.push('In whose name is it registered, and which company holds the account?' + (r.record.registrar ? ' The public record shows: ' + r.record.registrar + '.' : ''));
    q.push(r.date ? 'The public record says it expires on ' + longDate(r.date, 'en') + '. Is the next renewal paid? Is it automatic, and on which card?' : 'When does it expire, and how is it renewed?');
    q.push('Which email address receives the notices? I need them to reach one of ours too, on another domain.');
    if (r.findings.some(function (f) { return f.code === 'unlocked'; })) q.push('The transfer lock does not appear to be on (clientTransferProhibited). Can you turn it on?');
    q.push('Does the account have two-step verification, and who can log in?');
    return 'Hello,\n\nI am putting the details of our domain ' + d + ' in order and need you to confirm in writing:\n\n' + q.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') + '\n\nIf it is not in our company\'s name, tell me what you need to change it.\n\nThank you.';
  }
  function ics(r, lang) {
    if (!r.date || r.expired) return '';
    var es = lang === 'es', c = function (d) { return d.replace(/-/g, ''); }, d = r.date.slice(0, 10), esc = function (s) { return s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n'); };
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dev-experiments-365//Vigencia//EN'];
    [60, 30, 7, 0].filter(function (n) { return addDays(d, -n) > r.today; }).forEach(function (n) {
      var when = addDays(d, -n);
      var title = n ? (es ? 'El dominio ' + r.domain + ' vence en ' + n + ' días' : 'Domain ' + r.domain + ' expires in ' + n + ' days') : (es ? 'Hoy vence el dominio ' + r.domain : 'Domain ' + r.domain + ' expires today');
      L.push('BEGIN:VEVENT', 'UID:' + r.domain + '-' + d + '-' + n + '@vigencia', 'DTSTAMP:' + c(r.today) + 'T000000Z', 'DTSTART;VALUE=DATE:' + c(when), 'DTEND;VALUE=DATE:' + c(addDays(when, 1)), 'SUMMARY:' + esc(title), 'DESCRIPTION:' + esc(es ? 'Comprueba que la renovación está pagada en la cuenta del registrador.' : 'Check that the renewal is paid in the registrar account.'), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title), 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
    });
    if (L.length === 3) return '';
    L.push('END:VCALENDAR');
    var fold = function (s) { var out = [], cur = '', size = 0; Array.from(s).forEach(function (ch) { var b = new TextEncoder().encode(ch).length; if (size + b > 74) { out.push(cur); cur = ' '; size = 1; } cur += ch; size += b; }); out.push(cur); return out.join('\r\n'); };
    return L.map(fold).join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------------ lookup (one GET to the registry of that ending)
  async function lookup(domain, fetcher) {
    var url = serverFor(domain); if (!url) return { error: 'nordap' };
    var names = candidates(domain), f = fetcher || fetch;
    for (var i = 0; i < names.length; i++) {
      var res;
      try { res = await f(url + 'domain/' + names[i], { headers: { Accept: 'application/rdap+json' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined }); }
      catch (e) { return { error: 'network' }; }
      if (res.status === 429) return { error: 'limit' };
      if (res.status === 404 || res.status === 400 || res.status === 422) continue; // maybe a subdomain: try the name one level up
      if (!res.ok) return { error: 'network' };
      var j; try { j = await res.json(); } catch (e) { return { error: 'network' }; }
      if (j.objectClassName !== 'domain') return { error: 'network' };
      var rec = fromRdap(j); if (!rec.domain) rec.domain = names[i];
      return { record: rec };
    }
    return { error: 'notfound' };
  }

  // Where a person can look a name up by hand.
  function searchPage(domain) {
    var tld = tldOf(domain);
    if (tld === 'cl') return 'https://www.nic.cl/registry/Whois.do?d=' + encodeURIComponent(domain);
    if (tld === 'es') return 'https://www.dominios.es/';
    return serverFor(domain) ? 'https://lookup.icann.org/en/lookup?name=' + encodeURIComponent(domain) : 'https://www.iana.org/domains/root/db/' + encodeURIComponent(tld) + '.html';
  }

  // Invented records on reserved names. Dates are relative to AS_OF.
  var DEMOS = {
    locked: 'Domain Name: SHOP.EXAMPLE\nRegistry Expiry Date: 2027-09-14T10:00:00Z\nCreation Date: 2019-09-14T10:00:00Z\nUpdated Date: 2026-09-10T08:00:00Z\nRegistrar: Example Registrar, Inc.\nDomain Status: clientTransferProhibited https://icann.org/epp#clientTransferProhibited\nName Server: NS1.HOST.EXAMPLE\nName Server: NS2.HOST.EXAMPLE\nDNSSEC: unsigned',
    soon: 'Domain Name: BAKERY.EXAMPLE\nRegistry Expiry Date: 2027-01-11T10:00:00Z\nCreation Date: 2017-01-11T10:00:00Z\nUpdated Date: 2026-01-12T08:00:00Z\nRegistrar: Example Registrar, Inc.\nDomain Status: ok https://icann.org/epp#ok\nName Server: NS1.HOST.EXAMPLE\nName Server: NS2.HOST.EXAMPLE\nDNSSEC: signedDelegation',
    deleted: 'Domain Name: WORKSHOP.EXAMPLE\nRegistry Expiry Date: 2026-11-02T10:00:00Z\nCreation Date: 2015-11-02T10:00:00Z\nUpdated Date: 2026-12-12T08:00:00Z\nRegistrar: Example Registrar, Inc.\nDomain Status: redemptionPeriod https://icann.org/epp#redemptionPeriod\nDomain Status: pendingDelete https://icann.org/epp#pendingDelete',
    cl: 'ejemplo.cl\nTitular: Panadería Inventada SpA\nAgente Registrador: NIC Chile\nFecha de creación: 2016-12-28 10:20:30 CLST\nFecha de última modificación: 2025-12-20 11:00:00 CLST\nFecha de expiración: 2026-12-28 10:20:30 CLST\nServidor de Nombre: ns1.host.example\nServidor de Nombre: ns2.host.example'
  };

  function render(r, lang, withMessage) {
    var t = T[lang], w = verdictWords(r, lang), L = ['Vigencia ' + VERSION + ' · ' + r.domain + ' · ' + longDate(r.today, lang), '', '>> ' + w.title, '   ' + w.text, '', t.facts];
    facts(r, lang).forEach(function (x) { L.push('  ' + x[0] + ': ' + x[1]); });
    L.push('');
    r.findings.forEach(function (f) { var x = words(f, lang); L.push('[' + t.level[f.level] + '] ' + x.title, '  ' + x.why); if (x.fix) L.push('  ' + t.todo + ': ' + x.fix); });
    if (r.timeline.length) { L.push('', t.timeline); r.timeline.forEach(function (x) { L.push('  ' + x.date + '  ' + TIME[lang][x.key]); }); }
    L.push('', t.byhand); BYHAND[lang].forEach(function (x) { L.push('  - ' + x); });
    if (withMessage) L.push('', t.message, '', message(r, lang));
    return L.join('\n');
  }
  function facts(r, lang) {
    var t = T[lang].f, c = r.record, out = [[t.domain, r.domain]];
    if (c.expires) out.push([t.expires, longDate(c.expires, lang)]);
    if (c.registrarExpires) out.push([t.registrarExpires, longDate(c.registrarExpires, lang)]);
    ['registrar', 'holder'].forEach(function (k) { if (c[k]) out.push([t[k], c[k]]); });
    ['created', 'changed'].forEach(function (k) { if (c[k]) out.push([t[k], longDate(c[k], lang)]); });
    if (c.nameservers.length) out.push([t.nameservers, c.nameservers.join(', ')]);
    if (c.status.length) out.push([t.status, c.status.join(', ')]);
    return out;
  }

  async function cli(argv, io) {
    var lang = 'en', opt = {}, args = [];
    for (var i = 0; i < argv.length; i++) {
      var a = argv[i];
      if (a === '--lang') lang = argv[++i] === 'es' ? 'es' : 'en';
      else if (a === '--json' || a === '--message' || a === '--help' || a === '--version') opt[a.slice(2)] = true;
      else if (a === '--file' || a === '--registrar' || a === '--ics' || a === '--today' || a === '--expires' || a === '--demo') { opt[a.slice(2)] = argv[++i]; if (opt[a.slice(2)] === undefined) opt[a.slice(2)] = a === '--demo' ? 'soon' : ''; }
      else if (a[0] === '-' && a !== '-') { io.err('Unknown option ' + a + '. Try --help'); return 2; } else args.push(a);
    }
    if (opt.version) { io.out(VERSION); return 0; }
    if (opt.help || (!args.length && !opt.file && !opt.demo)) {
      io.out('Vigencia ' + VERSION + ' — when your domain expires, what happens next and whether it is locked\n\n  node vigencia.js example.com              ask the registry (one request, RDAP)\n  node vigencia.js --file record.txt        read a saved WHOIS or RDAP record (- for standard input)\n  node vigencia.js example.es --expires 2027-05-04   no lookup: use the date in your account\n  node vigencia.js --demo [locked|soon|deleted|cl]\n\nOptions: --registrar FILE (the registrar\'s own record, to compare dates)  --lang es  --message  --ics FILE  --json  --today YYYY-MM-DD\nExit codes: 0 nothing urgent, 1 something to act on or check, 2 usage or input error');
      return opt.help ? 0 : 2;
    }
    var fs = require('fs'), t = T[lang], got;
    if (opt.today !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(readDate(opt.today) || '')) { io.err('--today YYYY-MM-DD'); return 2; }
    try {
      if (opt.demo) { if (!DEMOS[opt.demo]) { io.err('Demos: ' + Object.keys(DEMOS).join(', ')); return 2; } got = read(DEMOS[opt.demo]); opt.today = opt.today || AS_OF; }
      else if (opt.file) { got = read(fs.readFileSync(opt.file === '-' ? 0 : opt.file, 'utf8')); if (got.record && !got.record.domain && args[0]) got.record.domain = cleanDomain(args[0]); }
      else if (opt.expires !== undefined) { var n = cleanDomain(args[0]), h = n && typed(n, opt.expires); if (!h) { io.err(n ? '--expires YYYY-MM-DD' : t.err.domain); return 2; } got = { record: h }; }
      else { var d = cleanDomain(args[0]); got = d ? await lookup(d, io.fetch) : { error: 'domain' }; }
      if (got.record && !got.record.domain) got = { error: 'nodomain' };
      if (got.error) { io.err(t.err[got.error]); return got.error === 'notfound' ? 1 : 2; }
      if (opt.registrar) { var x = read(fs.readFileSync(opt.registrar, 'utf8')); if (x.error) { io.err(t.err[x.error]); return 2; } got.record = merge(got.record, x.record); }
    } catch (e) { io.err(e.code === 'other' ? t.err.other : e.message); return 2; }
    var r = analyze(got.record, opt.today ? { now: opt.today } : {});
    if (opt.ics) { var cal = ics(r, lang); if (cal) fs.writeFileSync(opt.ics, cal); }
    io.out(opt.json ? JSON.stringify(r, null, 2) : render(r, lang, opt.message));
    return r.verdict === 'ok' ? 0 : 1;
  }

  var api = { VERSION: VERSION, AS_OF: AS_OF, T: T, TIME: TIME, BYHAND: BYHAND, DEMOS: DEMOS, CODES: CODES, cleanDomain: cleanDomain, candidates: candidates, serverFor: serverFor, searchPage: searchPage, readDate: readDate, readStatus: readStatus, read: read, typed: typed, merge: merge, analyze: analyze, words: words, verdictWords: verdictWords, message: message, ics: ics, lookup: lookup, longDate: longDate, facts: facts, family: family, render: render, cli: cli };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    if (require.main === module) cli(process.argv.slice(2), { out: function (s) { console.log(s); }, err: function (s) { console.error(s); } }).then(function (c) { process.exitCode = c; });
  } else root.Vigencia = api;
})(typeof self !== 'undefined' ? self : this);
