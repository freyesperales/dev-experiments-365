#!/usr/bin/env node
/* Preaviso — which of your Shopify apps will stop working, when, and what to do before.
 * One file, zero dependencies, no network. Runs in the browser and in Node 18+. MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Preaviso = factory();
  if (typeof require === 'function' && typeof module === 'object' && require.main === module) module.exports.main(process.argv.slice(2));
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = '1.0.0', AS_OF = '2026-12-22';

  // Dates published by Shopify (sources in RESEARCH.md).
  var D = {
    delistIp: '2026-11-20',      // public apps without an IP allowlist: delisted, no new installs
    newTokens: '2026-12-01',     // custom and merchant-created apps created from this day need expiring tokens
    agencyIp: '2027-01-01',      // custom apps installed outside the owner's organization need an IP allowlist
    delistTokens: '2027-01-01',  // public apps with non-expiring tokens: delisted, no new installs
    removal: '2027-01-15',       // public apps without an IP allowlist: uninstalled from every store
    scriptTags: '2027-03-01',    // script tags stop loading on storefronts
    tokensOff: '2027-04-01'      // Admin API rejects non-expiring tokens of public apps
  };
  var IDLE_DAYS = 180;           // merchant-owned custom apps are paused after this many days (Shopify, 2026-12-18)
  var IDLE_WARN = 150;           // this tool's choice: warn a month earlier

  // Permissions worth a second look. Names are Shopify's; the selection and the grouping are this tool's.
  var SENSITIVE = {
    customers: ['read_customers', 'write_customers', 'read_all_orders', 'read_orders', 'write_orders', 'read_draft_orders', 'write_draft_orders', 'read_customer_payment_methods'],
    storefront: ['write_themes', 'write_script_tags', 'write_pixels', 'write_online_store_pages', 'write_content', 'write_online_store_navigation'],
    money: ['write_gift_cards', 'write_gift_card_transactions', 'write_discounts', 'write_price_rules', 'write_store_credit_account_transactions', 'write_payment_gateways', 'read_shopify_payments_bank_accounts', 'write_payment_customizations']
  };
  // Incidents announced by an app's own maker. Matched by name only: a match means "read this notice", not "you were affected".
  var INCIDENTS = [{ match: /\byotpo\b/i, name: 'Yotpo', date: '2026-12-14', url: 'https://www.yotpo.com/blog/notice-of-security-incident/', how: 'https://www.yotpo.com/blog/rotate-yotpo-api-keys' }];

  // ---------------------------------------------------------------------------
  // Dates (whole days, no time zone surprises)
  // ---------------------------------------------------------------------------
  function toDay(s) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t / 864e5 : null;
  }
  function iso(day) { return new Date(day * 864e5).toISOString().slice(0, 10); }
  function todayLocal() { var n = new Date(); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); }
  var MONTHS = { en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] };
  function longDate(s, lang) {
    var p = s.split('-'), m = MONTHS[lang][+p[1] - 1];
    return lang === 'es' ? +p[2] + ' de ' + m + ' de ' + p[0] : +p[2] + ' ' + m + ' ' + p[0];
  }

  // ---------------------------------------------------------------------------
  // Reading the list (CSV with ; , or tab; English or Spanish headers)
  // ---------------------------------------------------------------------------
  var COLS = {
    name: ['app', 'name', 'nombre', 'aplicacion'],
    type: ['type', 'origin', 'tipo', 'origen'],
    ip: ['ip_restricted', 'ip', 'ip_restringida'],
    tokens: ['expiring_tokens', 'tokens', 'tokens_que_vencen'],
    notice: ['removal_notice', 'notice', 'aviso_de_retiro', 'aviso'],
    scripttag: ['script_tag', 'scripttag'],
    activity: ['last_activity', 'activity', 'ultima_actividad'],
    created: ['created', 'creada'],
    essential: ['essential', 'esencial'],
    scopes: ['permissions', 'scopes', 'permisos']
  };
  var TYPES = {
    store: ['store', 'public', 'app store', 'app_store', 'publica', 'tienda de apps'],
    agency: ['agency', 'partner', 'developer', 'agencia', 'desarrollador'],
    own: ['own', 'mine', 'merchant', 'propia', 'mia']
  };
  function plain(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function yesNo(v) {
    var p = plain(v);
    if (['yes', 'y', 'si', 's', 'true', '1', 'x', 'on'].indexOf(p) >= 0) return 'yes';
    if (['no', 'n', 'false', '0', 'off'].indexOf(p) >= 0) return 'no';
    return '?';
  }
  function typeOf(v) { var p = plain(v); for (var k in TYPES) if (TYPES[k].indexOf(p) >= 0) return k; return '?'; }
  function parseScopes(v) {
    var s = String(v == null ? '' : v).replace(/^\s*scopes\s*=\s*/, '');
    var seen = {}, out = [];
    (s.toLowerCase().match(/\b(?:unauthenticated_|customer_)?(?:read|write)_[a-z_]+\b/g) || []).forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }
  function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    var first = text.split(/\r?\n/).find(function (l) { return l.trim(); }) || '';
    var sep = ['\t', ';', ','].map(function (c) { return [c, first.split(c).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
  }
  function readList(text) {
    var rows = parseCsv(text);
    if (!rows.length) return { apps: [], error: 'empty' };
    var head = rows[0].map(function (h) { return plain(h).replace(/[\s-]+/g, '_'); }), idx = {};
    Object.keys(COLS).forEach(function (k) { var at = head.findIndex(function (h) { return COLS[k].indexOf(h) >= 0; }); if (at >= 0) idx[k] = at; });
    if (idx.name == null || idx.type == null) return { apps: [], error: 'header' };
    return {
      apps: rows.slice(1).map(function (r) { var a = {}; Object.keys(idx).forEach(function (k) { a[k] = (r[idx[k]] || '').trim(); }); return a; }),
      missing: Object.keys(COLS).filter(function (k) { return idx[k] == null; })
    };
  }
  function toCsv(apps) {
    var cell = function (v) {
      v = v === '?' || v == null ? '' : String(v);
      if (/^[=+\-@\t]/.test(v)) v = "'" + v; // a spreadsheet must not run an app name as a formula
      return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    return ['app,type,ip_restricted,expiring_tokens,removal_notice,script_tag,last_activity,created,essential,permissions'].concat(apps.map(function (a) {
      return [a.name, a.type, a.ip, a.tokens, a.notice, a.scripttag, a.activity, a.created, a.essential, Array.isArray(a.scopes) ? a.scopes.join(' ') : a.scopes].map(cell).join(',');
    })).join('\n') + '\n';
  }
  function normalize(a) {
    var badDates = [];
    var date = function (v) { v = String(v || '').trim(); if (!v) return null; var d = toDay(v); if (d == null) { badDates.push(v); return null; } return iso(d); };
    return {
      name: String(a.name || '').trim() || '(?)', type: TYPES[a.type] ? a.type : typeOf(a.type), ip: yesNo(a.ip), tokens: yesNo(a.tokens), notice: yesNo(a.notice), scripttag: yesNo(a.scripttag),
      activity: date(a.activity), created: date(a.created), essential: yesNo(a.essential) === 'yes', scopes: Array.isArray(a.scopes) ? parseScopes(a.scopes.join(' ')) : parseScopes(a.scopes), badDates: badDates
    };
  }

  // ---------------------------------------------------------------------------
  // Rules. level: fix = something stops working · check = decide or ask · info
  // ---------------------------------------------------------------------------
  function check(a, today) {
    var out = [], now = toDay(today);
    var add = function (key, level, date, p) { out.push({ key: key, level: level, date: date || null, left: date ? toDay(date) - now : null, past: date ? now >= toDay(date) : false, p: p || {} }); };
    var idle = a.activity ? now - toDay(a.activity) : null;
    var groups = Object.keys(SENSITIVE).filter(function (g) { return SENSITIVE[g].some(function (s) { return a.scopes.indexOf(s) >= 0; }); });
    var newApp = a.created && toDay(a.created) >= toDay(D.newTokens);

    if (a.badDates.length) add('bad-date', 'check', null, { v: a.badDates.join(', ') });
    if (idle != null && idle < 0) { add('bad-date', 'check', null, { v: a.activity }); idle = null; }

    if (a.type === '?') add('type', 'check');
    if (a.type === 'store') {
      if (a.ip === 'no' || (a.notice === 'yes' && a.ip === '?')) add('removal', 'fix', D.removal);
      else if (a.notice === 'yes') add('notice-conflict', 'check', D.removal);
      else if (a.ip === '?') add('ip-unknown', 'check', D.removal);
      if (a.tokens === 'no') add('tokens-off', 'fix', D.tokensOff);
      else if (a.tokens === '?') add('tokens-unknown', 'check', D.tokensOff);
    }
    if (a.type === 'agency') {
      if (a.ip === 'no') add('agency-ip', 'check', D.agencyIp);
      else if (a.ip === '?') add('agency-ip-unknown', 'check', D.agencyIp);
    }
    if (a.type === 'agency' || a.type === 'own') {
      if (a.tokens === 'no' && newApp) add('new-tokens', 'fix', null);
      else if (a.tokens === 'no') add('old-tokens', groups.length && a.ip !== 'yes' ? 'check' : 'info', null, { noip: a.ip === 'no' });
    }
    if (a.type === 'own') {
      if (idle != null && idle >= IDLE_DAYS) add('paused', 'fix', null, { idle: idle });
      else if (idle != null && idle >= IDLE_WARN) add('pause-soon', 'check', iso(toDay(a.activity) + IDLE_DAYS), { idle: idle });
      if (a.ip === 'no') add('own-ip', 'info');
    } else if (idle != null && idle >= IDLE_DAYS) add('unused', 'check', null, { idle: idle });
    if (a.scripttag === 'yes') add('script-tag', 'fix', D.scriptTags, { own: a.type === 'own' });
    if (groups.length) add('permissions', 'info', null, { groups: groups, scopes: a.scopes.filter(function (s) { return groups.some(function (g) { return SENSITIVE[g].indexOf(s) >= 0; }); }) });
    INCIDENTS.forEach(function (i) { if (i.match.test(a.name)) add('incident', 'check', null, i); });
    var rank = { fix: 0, check: 1, info: 2 };
    out.sort(function (x, y) { return rank[x.level] - rank[y.level] || (x.date || '9').localeCompare(y.date || '9'); });
    return out;
  }
  function analyze(list, opts) {
    opts = opts || {};
    var today = opts.today || todayLocal();
    if (toDay(today) == null) throw new Error('today must be YYYY-MM-DD');
    var rank = { fix: 0, check: 1, info: 2, ok: 3 };
    var apps = list.map(function (raw) {
      var a = normalize(raw); a.findings = check(a, today);
      a.level = a.findings.length ? a.findings[0].level : 'ok'; if (a.level === 'info') a.level = 'ok';
      a.first = a.findings.filter(function (f) { return f.level === 'fix' && f.date; }).map(function (f) { return f.date; }).sort()[0] || null;
      return a;
    });
    apps.sort(function (x, y) { return rank[x.level] - rank[y.level] || (x.first || '9').localeCompare(y.first || '9') || (y.essential - x.essential); });
    var by = {};
    apps.forEach(function (a) { a.findings.forEach(function (f) { if (f.level === 'fix' && f.date) (by[f.date + '|' + f.key] = by[f.date + '|' + f.key] || { date: f.date, key: f.key, left: f.left, past: f.past, apps: [] }).apps.push(a.name); }); });
    var calendar = Object.keys(by).sort().map(function (k) { return by[k]; });
    var stops = apps.filter(function (a) { return a.level === 'fix'; }).length, ask = apps.filter(function (a) { return a.level === 'check'; }).length;
    return { version: VERSION, today: today, apps: apps, calendar: calendar, counts: { fix: stops, check: ask, ok: apps.length - stops - ask }, verdict: !apps.length ? 'empty' : stops ? 'stops' : ask ? 'ask' : 'clear' };
  }

  // ---------------------------------------------------------------------------
  // Words
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      level: { fix: 'STOPS', check: 'CHECK', info: 'NOTE', ok: 'OK' }, type: { store: 'Shopify App Store', agency: 'made for you by an agency or developer', own: 'created by your store', '?': 'origin not given' },
      essential: 'essential', what: 'Do', calendar: 'Dates', message: 'Message for its developer', upd: 'Rules as published by Shopify, read on',
      left: function (n) { return n === 1 ? '1 day left' : n + ' days left'; }, passed: 'date passed',
      verdict: {
        empty: ['No apps yet', 'Add the apps you see in Settings > Apps.'],
        stops: ['Apps that stop working: {n} of {t}', 'Start with the first one below. Write to its developer before you uninstall anything.'],
        ask: ['No app with a confirmed stop date, {n} to check', 'Look up the missing answers in Settings > Apps, or ask the developer.'],
        clear: ['Nothing to do for these dates', 'None of these apps is affected by the dates this tool knows, going by the answers you gave.']
      },
      cal: { removal: 'uninstalled by Shopify', 'tokens-off': 'loses access to your store data', 'script-tag': 'its script stops loading in your store' },
      f: {
        type: ['Who made this app?', 'The dates are different for an App Store app, one an agency built for you and one your store created.', 'If you can find it in the Shopify App Store it is a store app. If a person or agency built it for you, ask them whether they own it or created it inside your store.'],
        'bad-date': ['This date could not be read: {v}', 'Dates must be written year-month-day, such as 2026-12-22, and activity cannot be in the future.', 'Correct it and look again.'],
        removal: ['Shopify will uninstall it from your store', 'It does not limit where its keys to your store can be used from (IP restriction). Shopify cuts its access and uninstalls it from every store unless the developer turns that on by 14 January 2027, 11:59 PM ET.', 'Ask the developer for a date in writing. Meanwhile, save what lives inside the app (reviews, points, subscriptions, form entries, settings) and test a replacement. Do not uninstall it to "try again": new installs are blocked, so you could not put it back.'],
        'removal:past': ['Shopify was due to uninstall it on this date', 'Apps without the IP restriction lose access and are uninstalled from every store.', 'Check whether it is still in Settings > Apps. If it is gone, ask the developer today for a copy of your data: Shopify tells them to delete it, and its terms give them 30 days from the uninstall.'],
        'notice-conflict': ['The notice and the IP answer do not match', 'You say Shopify shows a removal notice, but also that the IP restriction is on. The developer may have just fixed it (Shopify then withdraws the notice), or the notice is about something else.', 'Open the app in Settings > Apps again. If the notice is still there, ask the developer.'],
        'ip-unknown': ['Does it restrict access by IP address?', 'If it does not, Shopify uninstalls it on this date.', 'Open Settings > Apps, choose the app and look at its security information. A removal notice in your admin means no.'],
        'tokens-off': ['It will lose access to your store data', 'It uses keys that never expire. From 1 January 2027 it leaves the App Store and cannot be installed again; on this date Shopify starts refusing those keys and the app stops reading or changing your store.', 'Ask the developer when they will move to expiring tokens. Do not uninstall it after 1 January unless you have a replacement: you could not reinstall it until they fix it.'],
        'tokens-off:past': ['It should have lost access to your store data', 'Since this date Shopify refuses keys that never expire from App Store apps.', 'Open the app: if it is broken, the developer has to update it and you may have to approve it again.'],
        'tokens-unknown': ['Do its access tokens expire?', 'If they do not, the app stops working on this date.', 'Settings > Apps shows it in the app\'s security information.'],
        'agency-ip': ['Its developer has a deadline to meet', 'An app that an agency owns and installed in your store must limit where its keys can be used from. Shopify has not announced that it will uninstall yours, but the agency cannot install any of its apps in client stores until all of them comply.', 'Forward the message below to whoever built it. If they no longer answer, plan to replace the app: nobody is looking after its keys.'],
        'agency-ip-unknown': ['Ask its developer about the IP restriction', 'Apps an agency owns and installs in client stores need it from this date. An app created inside your own store is exempt.', 'Send the message below to whoever built it.'],
        'new-tokens': ['It breaks a rule already in force', 'Apps created since 1 December 2026 must use tokens that expire, and Shopify requires it for access to your store data.', 'Whoever built it has to request expiring tokens. Check first that the creation date is right.'],
        'old-tokens': ['Its key never expires', 'That is allowed for apps created before 1 December 2026, but if the key leaks it keeps working until someone replaces it.', 'Ask for tokens that expire, or at least for the IP restriction. Whoever holds the key should know where it is stored.'],
        paused: ['Shopify has paused it, or is about to', '{idle} days without activity. Since 18 December 2026 Shopify pauses the access of apps your store created after 180 idle days. The app stays installed and keeps its key.', 'If nobody uses it, uninstall it: that ends the key. If you need it, someone with access to the Dev Dashboard can press "Reactivate API access".'],
        'pause-soon': ['Shopify will pause it if nobody uses it', '{idle} days without activity. At 180 days Shopify pauses its access.', 'Decide now: uninstall it if it is left over, or note who would reactivate it.'],
        'own-ip': ['No IP restriction', 'It is not required for apps your store created, but Shopify recommends it.', 'Whoever manages it can add it in the Dev Dashboard, in the app\'s settings.'],
        unused: ['No activity for {idle} days', 'It still holds permission to enter your store, and nobody seems to use it.', 'Check that nothing depends on it, save its data and uninstall it. If it is delisted you will not be able to reinstall it.'],
        'script-tag': ['Its script stops loading in your store', 'It adds its code with a script tag, a method Shopify switches off on this date. What it shows to customers (pop-up, chat, reviews, tracking) disappears unless the developer has replaced it.', 'Ask the developer for the "app embed" version and turn it on in the theme editor, under App embeds.'],
        'script-tag:own': ['Its script stops loading in your store', 'It adds its code with a script tag, a method Shopify switches off on this date.', 'Whoever built it has to replace it. If the app was created in the Shopify admin it cannot use app embeds: the script has to go into the theme.'],
        'script-tag:past': ['Its script no longer loads in your store', 'Shopify stopped loading script tags on this date.', 'Check on your store that what the app shows is still there. If not, ask for the "app embed" version.'],
        permissions: ['What it can touch', 'It has permission over: {groups}.', 'If the app does not need that for its job, ask why it has it. ({scopes})'],
        incident: ['{name} announced a security incident', 'Its maker reported that someone got into customer data (notice updated {date}). This is matched by name; it does not mean your store was affected.', 'Read the notice and change the keys it lists: {url} · {how}']
      },
      groups: { customers: 'customers and orders', storefront: 'what your store shows', money: 'gift cards, discounts or payments' },
      msg: {
        hi: 'Hello,\n\nWe use {app} in our Shopify store and need to plan ahead. Could you confirm in writing:', bye: 'If any answer is no, please tell us the date it will be ready and how we can export our data.\n\nThank you.',
        ipStore: 'Is the IP allowlist enforced for the app? Shopify uninstalls public apps without it on 15 January 2027.', ipAgency: 'Does your organization own this app, and is its IP allowlist enforced? Shopify requires it from 1 January 2027 for custom apps installed outside the owner\'s organization.',
        tokStore: 'Does the app use only expiring offline access tokens? Shopify rejects the others from 1 April 2027.', tokCustom: 'Can the app move to expiring access tokens? Its current key does not expire.', tokNew: 'The app was created after 1 December 2026: does it use expiring access tokens, as Shopify requires?',
        net: 'If the app loads anything in our storefront, has it declared its network access? Shopify asks for it from 1 January 2027.', tag: 'Does it still use script tags? They stop loading on 1 March 2027. Is there an app embed version?', perm: 'What does the app use these permissions for? {scopes}'
      },
      err: { empty: 'The list is empty.', header: 'The first line must name the columns, at least: app,type' }
    },
    es: {
      level: { fix: 'SE CORTA', check: 'REVISAR', info: 'NOTA', ok: 'BIEN' }, type: { store: 'Shopify App Store', agency: 'hecha para ti por una agencia o un desarrollador', own: 'creada por tu tienda', '?': 'origen sin indicar' },
      essential: 'esencial', what: 'Qué hacer', calendar: 'Fechas', message: 'Mensaje para su desarrollador', upd: 'Reglas publicadas por Shopify, leídas el',
      left: function (n) { return n === 1 ? 'queda 1 día' : 'quedan ' + n + ' días'; }, passed: 'fecha cumplida',
      verdict: {
        empty: ['Todavía no hay apps', 'Agrega las apps que ves en Configuración > Apps.'],
        stops: ['Apps que dejan de funcionar: {n} de {t}', 'Empieza por la primera de la lista. Escribe a su desarrollador antes de desinstalar nada.'],
        ask: ['Ninguna app con fecha de corte confirmada, {n} por revisar', 'Busca las respuestas que faltan en Configuración > Apps o pregunta al desarrollador.'],
        clear: ['Nada que hacer por estas fechas', 'Según tus respuestas, a ninguna de estas apps le afectan las fechas que conoce esta herramienta.']
      },
      cal: { removal: 'Shopify la desinstala', 'tokens-off': 'pierde el acceso a los datos de tu tienda', 'script-tag': 'su script deja de cargarse en tu tienda' },
      f: {
        type: ['¿Quién hizo esta app?', 'Las fechas cambian según sea una app de la App Store, una que te hizo una agencia o una creada por tu tienda.', 'Si la encuentras en la Shopify App Store, es de la tienda de apps. Si te la hizo una persona o agencia, pregunta si la app es suya o si la creó dentro de tu tienda.'],
        'bad-date': ['No se pudo leer esta fecha: {v}', 'Las fechas se escriben año-mes-día, por ejemplo 2026-12-22, y la actividad no puede estar en el futuro.', 'Corrígela y vuelve a mirar.'],
        removal: ['Shopify la desinstalará de tu tienda', 'No limita desde dónde se pueden usar sus llaves de tu tienda (restricción por IP). Shopify le corta el acceso y la desinstala de todas las tiendas, salvo que el desarrollador lo active a más tardar el 14 de enero de 2027 a las 23:59, hora del este de EE. UU.', 'Pide al desarrollador una fecha por escrito. Mientras tanto, guarda lo que vive dentro de la app (reseñas, puntos, suscripciones, formularios, ajustes) y prueba un reemplazo. No la desinstales para «probar de nuevo»: las instalaciones nuevas están bloqueadas y no podrías volver a ponerla.'],
        'removal:past': ['Shopify debía desinstalarla en esta fecha', 'Las apps sin restricción por IP pierden el acceso y se desinstalan de todas las tiendas.', 'Mira si sigue en Configuración > Apps. Si ya no está, pide hoy al desarrollador una copia de tus datos: Shopify le ordena borrarlos y sus términos le dan 30 días desde la desinstalación.'],
        'notice-conflict': ['El aviso y la respuesta sobre la IP no calzan', 'Dices que Shopify muestra un aviso de retiro, pero también que la restricción por IP está activa. Puede que el desarrollador acabe de arreglarlo (Shopify retira entonces el aviso) o que el aviso sea por otra cosa.', 'Abre otra vez la app en Configuración > Apps. Si el aviso sigue, pregunta al desarrollador.'],
        'ip-unknown': ['¿Restringe el acceso por dirección IP?', 'Si no lo hace, Shopify la desinstala en esta fecha.', 'Abre Configuración > Apps, elige la app y mira su información de seguridad. Si tu panel muestra un aviso de retiro, la respuesta es no.'],
        'tokens-off': ['Perderá el acceso a los datos de tu tienda', 'Usa llaves que no vencen nunca. Desde el 1 de enero de 2027 sale de la App Store y no se puede volver a instalar; en esta fecha Shopify empieza a rechazar esas llaves y la app deja de leer y cambiar tu tienda.', 'Pregunta al desarrollador cuándo pasará a tokens que vencen. No la desinstales después del 1 de enero sin tener un reemplazo: no podrías reinstalarla hasta que lo arreglen.'],
        'tokens-off:past': ['Ya debería haber perdido el acceso a los datos de tu tienda', 'Desde esta fecha Shopify rechaza las llaves que no vencen en las apps de la App Store.', 'Abre la app: si falla, el desarrollador tiene que actualizarla y quizá tengas que aprobarla de nuevo.'],
        'tokens-unknown': ['¿Vencen sus tokens de acceso?', 'Si no vencen, la app deja de funcionar en esta fecha.', 'Configuración > Apps lo muestra en la información de seguridad de la app.'],
        'agency-ip': ['Su desarrollador tiene un plazo que cumplir', 'Una app que es de una agencia y está instalada en tu tienda debe limitar desde dónde se usan sus llaves. Shopify no ha anunciado que vaya a desinstalar la tuya, pero la agencia no podrá instalar ninguna app en tiendas de clientes hasta que todas cumplan.', 'Reenvía el mensaje de abajo a quien la hizo. Si ya no responde, planifica reemplazarla: nadie está cuidando sus llaves.'],
        'agency-ip-unknown': ['Pregunta a su desarrollador por la restricción por IP', 'Las apps que son de una agencia y están en tiendas de clientes la necesitan desde esta fecha. Una app creada dentro de tu propia tienda está exenta.', 'Envía el mensaje de abajo a quien la hizo.'],
        'new-tokens': ['Incumple una regla que ya está vigente', 'Las apps creadas desde el 1 de diciembre de 2026 deben usar tokens que vencen; Shopify lo exige para acceder a los datos de tu tienda.', 'Quien la hizo tiene que pedir tokens que vencen. Antes, comprueba que la fecha de creación sea correcta.'],
        'old-tokens': ['Su llave no vence nunca', 'Está permitido en apps creadas antes del 1 de diciembre de 2026, pero si la llave se filtra sigue sirviendo hasta que alguien la cambie.', 'Pide tokens que vencen o, al menos, la restricción por IP. Quien tiene la llave debe saber dónde está guardada.'],
        paused: ['Shopify la pausó o está por hacerlo', '{idle} días sin actividad. Desde el 18 de diciembre de 2026 Shopify pausa el acceso de las apps creadas por tu tienda tras 180 días sin uso. La app sigue instalada y conserva su llave.', 'Si nadie la usa, desinstálala: así la llave deja de servir. Si la necesitas, alguien con acceso al Dev Dashboard puede pulsar «Reactivate API access».'],
        'pause-soon': ['Shopify la pausará si nadie la usa', '{idle} días sin actividad. A los 180 días Shopify pausa su acceso.', 'Decide ahora: desinstálala si sobra o anota quién la reactivaría.'],
        'own-ip': ['Sin restricción por IP', 'No es obligatoria en las apps creadas por tu tienda, pero Shopify la recomienda.', 'Quien la administra puede agregarla en el Dev Dashboard, en los ajustes de la app.'],
        unused: ['Sin actividad desde hace {idle} días', 'Conserva permiso para entrar en tu tienda y parece que nadie la usa.', 'Comprueba que nada dependa de ella, guarda sus datos y desinstálala. Si está fuera de la App Store no podrás reinstalarla.'],
        'script-tag': ['Su script deja de cargarse en tu tienda', 'Agrega su código con un «script tag», un método que Shopify apaga en esta fecha. Lo que muestra a los clientes (ventana emergente, chat, reseñas, medición) desaparece si el desarrollador no lo reemplazó.', 'Pide al desarrollador la versión con «app embed» y actívala en el editor del tema, en el apartado de app embeds.'],
        'script-tag:own': ['Su script deja de cargarse en tu tienda', 'Agrega su código con un «script tag», un método que Shopify apaga en esta fecha.', 'Quien la hizo tiene que reemplazarlo. Si la app se creó en el panel de Shopify no puede usar «app embeds»: el script tiene que pasar al tema.'],
        'script-tag:past': ['Su script ya no se carga en tu tienda', 'Shopify dejó de cargar los «script tags» en esta fecha.', 'Comprueba en tu tienda que siga apareciendo lo que muestra la app. Si no está, pide la versión con «app embed».'],
        permissions: ['Qué puede tocar', 'Tiene permiso sobre: {groups}.', 'Si la app no lo necesita para su trabajo, pregunta por qué lo tiene. ({scopes})'],
        incident: ['{name} informó de un incidente de seguridad', 'Su fabricante comunicó que alguien accedió a datos de clientes (aviso actualizado el {date}). Se detecta por el nombre; no significa que tu tienda esté afectada.', 'Lee el aviso y cambia las llaves que indica: {url} · {how}']
      },
      groups: { customers: 'clientes y pedidos', storefront: 'lo que muestra tu tienda', money: 'tarjetas de regalo, descuentos o pagos' },
      msg: {
        hi: 'Hola:\n\nUsamos {app} en nuestra tienda Shopify y necesitamos planificar. ¿Nos pueden confirmar por escrito lo siguiente?', bye: 'Si alguna respuesta es no, indíquennos en qué fecha estará listo y cómo podemos exportar nuestros datos.\n\nGracias.',
        ipStore: '¿La app tiene activa la lista de IP permitidas (IP allowlist)? Shopify desinstala el 15 de enero de 2027 las apps públicas que no la tengan.', ipAgency: '¿La app pertenece a su organización y tiene activa la lista de IP permitidas (IP allowlist)? Shopify la exige desde el 1 de enero de 2027 en las apps a medida instaladas fuera de la organización dueña.',
        tokStore: '¿La app usa solo tokens de acceso que vencen (expiring offline access tokens)? Shopify rechaza los demás desde el 1 de abril de 2027.', tokCustom: '¿Se puede pasar la app a tokens de acceso que vencen? Su llave actual no vence.', tokNew: 'La app se creó después del 1 de diciembre de 2026: ¿usa tokens que vencen, como exige Shopify?',
        net: 'Si la app carga algo en nuestra tienda online, ¿declaró su acceso de red (network access)? Shopify lo pide desde el 1 de enero de 2027.', tag: '¿Todavía usa script tags? Dejan de cargarse el 1 de marzo de 2027. ¿Hay una versión con app embed?', perm: '¿Para qué usa la app estos permisos? {scopes}'
      },
      err: { empty: 'La lista está vacía.', header: 'La primera línea debe nombrar las columnas, al menos: app,type' }
    }
  };
  function fill(s, p) { return s.replace(/\{(\w+)\}/g, function (m, k) { return p[k] != null ? p[k] : m; }); }
  function words(f, lang) {
    var t = T[lang], k = f.key, w = (f.past && t.f[k + ':past']) || (f.p.own && t.f[k + ':own']) || t.f[k], p = Object.assign({}, f.p);
    if (p.groups) { p.groups = p.groups.map(function (g) { return t.groups[g]; }).join('; '); p.scopes = p.scopes.join(', '); }
    if (k === 'incident') p.date = longDate(f.p.date, lang);
    return { title: fill(w[0], p), why: fill(w[1], p), fix: fill(w[2], p) };
  }
  function when(f, lang) { return f.date ? longDate(f.date, lang) + ' · ' + (f.past ? T[lang].passed : T[lang].left(f.left)) : ''; }
  function verdictWords(res, lang) { var v = T[lang].verdict[res.verdict], p = { n: res.verdict === 'stops' ? res.counts.fix : res.counts.check, t: res.apps.length }; return { title: fill(v[0], p), text: fill(v[1], p) }; }

  // Ready-to-send questions, only the ones this app needs. None for apps the store created itself.
  function message(a, lang) {
    if (a.type !== 'store' && a.type !== 'agency') return null;
    var m = T[lang].msg, q = [], has = function (k) { return a.findings.some(function (f) { return f.key === k; }); };
    if (has('removal') || has('ip-unknown') || has('notice-conflict')) q.push(m.ipStore);
    if (has('agency-ip') || has('agency-ip-unknown')) q.push(m.ipAgency);
    if (has('tokens-off') || has('tokens-unknown')) q.push(m.tokStore);
    if (has('old-tokens')) q.push(m.tokCustom);
    if (has('new-tokens')) q.push(m.tokNew);
    if (has('script-tag')) q.push(m.tag);
    if (!q.length) return null;
    q.push(m.net);
    var perm = a.findings.find(function (f) { return f.key === 'permissions'; });
    if (perm) q.push(fill(m.perm, { scopes: perm.p.scopes.join(', ') }));
    return fill(m.hi, { app: a.name }) + '\n\n' + q.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') + '\n\n' + m.bye;
  }

  // Calendar file (RFC 5545): one all-day event per future date, with an alarm 7 days before.
  function ics(res, lang) {
    var esc = function (s) { return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); };
    var fold = function (l) { // 75 octets per line, never splitting a character
      var out = '', n = 0;
      Array.from(l).forEach(function (c) { var b = new TextEncoder().encode(c).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; });
      return out;
    };
    var ev = res.calendar.filter(function (c) { return !c.past; });
    if (!ev.length) return null;
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dev-experiments-365//Preaviso ' + VERSION + '//EN'];
    ev.forEach(function (c) {
      var title = 'Shopify: ' + c.apps.join(', ') + ' — ' + T[lang].cal[c.key], day = c.date.replace(/-/g, '');
      L.push('BEGIN:VEVENT', 'UID:' + c.key + '-' + day + '@preaviso', 'DTSTAMP:' + res.today.replace(/-/g, '') + 'T000000Z', 'DTSTART;VALUE=DATE:' + day, 'SUMMARY:' + esc(title), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title), 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  function render(res, lang, withMsg) {
    var t = T[lang], v = verdictWords(res, lang), o = ['Preaviso ' + VERSION + ' · ' + longDate(res.today, lang), '', '>> ' + v.title, '   ' + v.text];
    if (res.calendar.length) { o.push('', t.calendar); res.calendar.forEach(function (c) { o.push('  ' + c.date + '  ' + c.apps.join(', ') + ': ' + t.cal[c.key] + ' (' + (c.past ? t.passed : t.left(c.left)) + ')'); }); }
    res.apps.forEach(function (a) {
      o.push('', '[' + t.level[a.level] + '] ' + a.name + ' (' + t.type[a.type] + (a.essential ? ', ' + t.essential : '') + ')');
      a.findings.forEach(function (f) { var w = words(f, lang), d = when(f, lang); o.push('  - ' + t.level[f.level] + ': ' + w.title + (d ? ' — ' + d : ''), '    ' + w.why, '    ' + t.what + ': ' + w.fix); });
      var m = withMsg && message(a, lang);
      if (m) o.push('', '    ' + t.message + ':', m.replace(/^/gm, '    | '));
    });
    o.push('', t.upd + ' ' + longDate(AS_OF, lang) + '.');
    return o.join('\n');
  }

  function demo() {
    return [
      { name: 'Example Reviews', type: 'store', ip: 'no', tokens: 'yes', notice: 'yes', scripttag: 'yes', activity: '2026-12-21', essential: 'yes', scopes: 'read_customers read_orders read_products' },
      { name: 'Example Loyalty', type: 'store', ip: 'yes', tokens: 'no', notice: 'no', scripttag: 'no', activity: '2026-12-20', essential: 'yes', scopes: 'write_customers write_discounts' },
      { name: 'ERP connector', type: 'agency', ip: 'no', tokens: 'no', notice: 'no', scripttag: 'no', activity: '2026-12-22', created: '2025-03-10', essential: 'yes', scopes: 'read_all_orders write_orders write_products' },
      { name: 'Old price import', type: 'own', ip: 'no', tokens: 'no', notice: 'no', scripttag: 'no', activity: '2026-04-02', created: '2024-06-01', scopes: 'write_products' },
      { name: 'Example Shipping Labels', type: 'store', ip: 'yes', tokens: 'yes', notice: 'no', scripttag: 'no', activity: '2026-12-21', essential: 'yes', scopes: '' }
    ];
  }

  // ---------------------------------------------------------------------------
  // CLI
  // ---------------------------------------------------------------------------
  function main(argv) {
    var fs = require('fs'), o = { lang: 'en' }, die = function (m) { console.error(m); process.exit(2); };
    for (var i = 0; i < argv.length; i++) {
      var a = argv[i], val = function () { if (i + 1 >= argv.length) die(a + ' needs a value (try --help)'); return argv[++i]; };
      if (a === '--help' || a === '-h') {
        console.log('Preaviso ' + VERSION + ' — which of your Shopify apps stop working, when, and what to do before.\n' +
          'Usage: node preaviso.js apps.csv [--lang en|es] [--messages] [--ics dates.ics] [--json] [--today YYYY-MM-DD]\n       node preaviso.js --demo | --template\n' +
          'Columns: app,type,ip_restricted,expiring_tokens,removal_notice,script_tag,last_activity,created,essential,permissions\n' +
          '  type: store, agency or own · yes/no columns: leave empty if you do not know · dates: YYYY-MM-DD\n' +
          'Offline: no network call. Exit codes: 0 nothing to do, 1 something stops or needs checking, 2 usage or input error.');
        return;
      } else if (a === '--lang') o.lang = val(); else if (a === '--today') o.today = val(); else if (a === '--ics') o.ics = val();
      else if (a === '--json') o.json = true; else if (a === '--messages') o.msg = true; else if (a === '--demo') o.demo = true;
      else if (a === '--template') { process.stdout.write(toCsv([])); return; } else if (a === '--version') { console.log(VERSION); return; }
      else if (a[0] === '-' && a !== '-') die('Unknown option: ' + a + ' (try --help)'); else o.file = a;
    }
    if (!Object.prototype.hasOwnProperty.call(T, o.lang)) die('--lang must be en or es');
    if (o.today && toDay(o.today) == null) die('--today must be YYYY-MM-DD');
    var list;
    if (o.demo) { list = demo(); o.today = o.today || AS_OF; }
    else {
      if (!o.file) die('Give a CSV file, or --demo (try --help)');
      var text; try { text = fs.readFileSync(o.file === '-' ? 0 : o.file, 'utf8'); } catch (e) { die('Cannot read ' + o.file + ': ' + e.message); }
      var r = readList(text); if (r.error) die(T[o.lang].err[r.error]); list = r.apps;
      if (!list.length) die(T[o.lang].err.empty);
    }
    var res = analyze(list, { today: o.today });
    if (o.ics) { var c = ics(res, o.lang); if (c) { if (fs.existsSync(o.ics)) die(o.ics + ' already exists'); fs.writeFileSync(o.ics, c); } }
    console.log(o.json ? JSON.stringify(res, null, 2) : render(res, o.lang, o.msg));
    process.exitCode = res.verdict === 'clear' ? 0 : 1;
  }

  return { VERSION: VERSION, AS_OF: AS_OF, DATES: D, SENSITIVE: SENSITIVE, T: T, analyze: analyze, readList: readList, toCsv: toCsv, parseScopes: parseScopes, words: words, when: when, verdictWords: verdictWords, message: message, ics: ics, render: render, demo: demo, longDate: longDate, toDay: toDay, main: main };
});
