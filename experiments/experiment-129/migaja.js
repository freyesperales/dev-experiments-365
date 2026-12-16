#!/usr/bin/env node
'use strict';
// Migaja — read the Set-Cookie and CORS headers your own website sends and say,
// cookie by cookie, which flags are missing, which ones matter, who sets the
// cookie and where to fix it. Zero dependencies. Never opens a connection:
// you run curl yourself and give it the text.
//
// Rules come from the Cookies draft (draft-ietf-httpbis-rfc6265bis, working
// copy of 10 December 2026), MDN Set-Cookie and CORS pages, Chrome's 400-day
// cap (M104), PHP 8.6 session defaults (19 November 2026) and the OWASP ZAP
// alert catalogue. See RESEARCH.md.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Migaja = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';
  var PROBE_ORIGIN = 'https://cors-check.invalid';
  var DAY = 86400;
  var MAX_AGE_CAP = 400 * DAY; // 34560000 s, draft §5.5 and Chrome M104

  // ---------- small helpers ----------
  function L(en, es) { return { en: en, es: es === undefined ? en : es }; }
  function lower(s) { return String(s || '').toLowerCase(); }
  function trim(s) { return String(s || '').replace(/^[\s\t]+|[\s\t]+$/g, ''); }
  function bytes(s) {
    // UTF-8 length without TextEncoder (works in old Node and every browser)
    var n = 0; s = String(s);
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; } else n += 3;
    }
    return n;
  }
  function human(sec, lang) {
    var es = lang === 'es';
    if (sec < 3600) return Math.round(sec / 60) + ' min';
    if (sec < 2 * DAY) return Math.round(sec / 3600) + (es ? ' h' : ' h');
    if (sec < 400 * DAY) return Math.round(sec / DAY) + (es ? ' días' : ' days');
    var y = sec / (365 * DAY);
    return (Math.round(y * 10) / 10) + (es ? ' años' : ' years');
  }
  function parseUrl(u) {
    var m = /^(https?):\/\/([^\/?#:]+)(?::(\d+))?([^?#]*)/i.exec(trim(u));
    if (!m) return null;
    return { scheme: lower(m[1]), host: lower(m[2]).replace(/\.$/, ''), port: m[3] || '', path: m[4] || '/', href: trim(u) };
  }
  function resolve(base, loc) {
    loc = trim(loc);
    if (/^https?:\/\//i.test(loc)) return loc;
    if (!base) return null;
    var b = parseUrl(base); if (!b) return null;
    var origin = b.scheme + '://' + b.host + (b.port ? ':' + b.port : '');
    if (loc.indexOf('//') === 0) return b.scheme + ':' + loc;
    if (loc.charAt(0) === '/') return origin + loc;
    var dir = b.path.replace(/[^\/]*$/, '');
    return origin + dir + loc;
  }
  function domainMatch(host, domain) {
    if (!host || !domain) return true;
    if (host === domain) return true;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
    return host.length > domain.length && host.slice(-domain.length - 1) === '.' + domain;
  }

  // ---------- Set-Cookie parser (draft-ietf-httpbis-rfc6265bis §5.6) ----------
  function parseSetCookie(line) {
    var raw = String(line);
    var semi = raw.indexOf(';');
    var pair = semi === -1 ? raw : raw.slice(0, semi);
    var rest = semi === -1 ? '' : raw.slice(semi + 1);
    var eq = pair.indexOf('=');
    var name = eq === -1 ? '' : trim(pair.slice(0, eq));
    var value = eq === -1 ? trim(pair) : trim(pair.slice(eq + 1));
    var c = {
      raw: raw, name: name, value: value, secure: false, httpOnly: false, sameSite: null,
      sameSiteRaw: null, partitioned: false, domain: null, domainRaw: null, path: null,
      expires: null, expiresRaw: null, maxAge: null, maxAgeRaw: null, priority: null,
      unknown: [], longAttrs: [], repeated: [], badExpires: false
    };
    var seen = {};
    if (rest) {
      rest.split(';').forEach(function (av) {
        if (!trim(av)) return;
        var i = av.indexOf('=');
        var an = trim(i === -1 ? av : av.slice(0, i));
        var aval = i === -1 ? '' : trim(av.slice(i + 1));
        var k = lower(an);
        if (bytes(aval) > 1024) { c.longAttrs.push(an); return; }
        if (seen[k]) c.repeated.push(an);
        seen[k] = true;
        switch (k) {
          case 'secure': c.secure = true; break;
          case 'httponly': c.httpOnly = true; break;
          case 'partitioned': c.partitioned = true; break;
          case 'samesite':
            c.sameSiteRaw = aval;
            var v = lower(aval);
            c.sameSite = v === 'strict' ? 'Strict' : v === 'lax' ? 'Lax' : v === 'none' ? 'None' : 'invalid';
            break;
          case 'domain':
            c.domainRaw = aval;
            c.domain = aval ? lower(aval).replace(/^\./, '').replace(/\.$/, '') : null;
            break;
          case 'path': c.path = aval.charAt(0) === '/' ? aval : null; break;
          case 'expires':
            c.expiresRaw = aval;
            var t = Date.parse(aval.replace(/-/g, ' '));
            if (isNaN(t)) c.badExpires = true; else c.expires = t;
            break;
          case 'max-age':
            c.maxAgeRaw = aval;
            if (/^-?\d+$/.test(aval)) c.maxAge = parseInt(aval, 10);
            break;
          case 'priority': c.priority = aval; break;
          default: c.unknown.push(an);
        }
      });
    }
    return c;
  }

  // ---------- Known cookies: who sets them, what they are ----------
  // kind: session | login | csrf | cart | infra | platform | consent | analytics | prefs | likely
  var KNOWN = [
    [/^PHPSESSID$/, 'session', 'php', 'PHP session'],
    [/^wordpress_logged_in_[0-9a-f]{20,}$/i, 'login', 'wordpress', 'WordPress login (LOGGED_IN_COOKIE)'],
    [/^wordpress_sec_[0-9a-f]{20,}$/i, 'login', 'wordpress', 'WordPress admin login over HTTPS (SECURE_AUTH_COOKIE)'],
    [/^wordpress_(?!test_cookie|logged_in_|sec_)[0-9a-f]{20,}$/i, 'login', 'wordpress', 'WordPress admin login issued as if the site were plain HTTP (AUTH_COOKIE)'],
    [/^wordpress_test_cookie$/, 'prefs', 'wordpress', 'WordPress "cookies enabled?" test'],
    [/^wp-settings-(time-)?\d+$/, 'prefs', 'wordpress', 'WordPress dashboard preferences'],
    [/^wp_woocommerce_session_[0-9a-f]+$/i, 'cart', 'woocommerce', 'WooCommerce customer session (cart)'],
    [/^woocommerce_(items_in_cart|cart_hash)$/, 'cart', 'woocommerce', 'WooCommerce cart marker'],
    [/^XSRF-TOKEN$/, 'csrf', 'laravel', 'CSRF token meant to be read by JavaScript (Laravel, Angular)'],
    [/^laravel_session$|^[a-z0-9]+(?:-[a-z0-9]+)*-session$/, 'session', 'laravel', 'Laravel session'],
    [/^csrftoken$/, 'csrf', 'django', 'Django CSRF token'],
    [/^sessionid$/, 'session', 'django', 'Django session'],
    [/^JSESSIONID$/, 'session', 'java', 'Java servlet session'],
    [/^ASP\.NET_SessionId$/, 'session', 'aspnet', 'ASP.NET session'],
    [/^\.AspNetCore\.(Session|Cookies|Identity\.Application)$/, 'session', 'aspnet', 'ASP.NET Core session or login'],
    [/^\.AspNetCore\.Antiforgery\./, 'csrf', 'aspnet', 'ASP.NET Core anti-forgery'],
    [/^connect\.sid$/, 'session', 'express', 'Express (express-session) session'],
    [/^ci_session$/, 'session', 'php', 'CodeIgniter session'],
    [/^PrestaShop-[0-9a-f]+$/, 'session', 'prestashop', 'PrestaShop customer session'],
    [/^(_secure_session_id|_shopify_s|_shopify_y|cart|cart_sig|cart_ts|secure_customer_sig|localization)$/, 'platform', 'shopify', 'Set by Shopify (the platform)'],
    [/^(AWSALB|AWSALBCORS|AWSALBTG|AWSALBTGCORS|AWSELB|AWSELBCORS)$/, 'infra', 'aws', 'AWS load balancer stickiness'],
    [/^(__cf_bm|cf_clearance|__cflb|_cfuvid|__cfruid)$/, 'infra', 'cloudflare', 'Cloudflare (bot management or load balancing)'],
    [/^(BIGipServer.*|TS[0-9a-f]{8,})$/, 'infra', 'f5', 'F5 load balancer'],
    [/^(cookielawinfo-.*|CookieConsent|cookieyes-consent|cmplz_.*|moove_gdpr_popup|OptanonConsent|OptanonAlertBoxClosed)$/, 'consent', null, 'Cookie-banner choice'],
    [/^(_ga|_ga_.*|_gid|_gat.*|_fbp|_fbc|_gcl_au|_clck|_clsk|_hjSession.*)$/, 'analytics', null, 'Analytics or ads'],
    [/^(pll_language|wp_lang|lang|language|locale)$/i, 'prefs', null, 'Language preference']
  ];
  var LABEL_ES = {"PHP session": "sesión de PHP", "WordPress login (LOGGED_IN_COOKIE)": "sesión de WordPress (LOGGED_IN_COOKIE)", "WordPress admin login over HTTPS (SECURE_AUTH_COOKIE)": "sesión del administrador de WordPress por HTTPS (SECURE_AUTH_COOKIE)", "WordPress admin login issued as if the site were plain HTTP (AUTH_COOKIE)": "sesión del administrador de WordPress emitida como si el sitio fuera HTTP sin cifrar (AUTH_COOKIE)", "WordPress \"cookies enabled?\" test": "prueba de WordPress \"¿están activadas las cookies?\"", "WordPress dashboard preferences": "preferencias del escritorio de WordPress", "WooCommerce customer session (cart)": "sesión del cliente de WooCommerce (carrito)", "WooCommerce cart marker": "marca del carrito de WooCommerce", "CSRF token meant to be read by JavaScript (Laravel, Angular)": "token CSRF que debe leer JavaScript (Laravel, Angular)", "Laravel session": "sesión de Laravel", "Django CSRF token": "token CSRF de Django", "Django session": "sesión de Django", "Java servlet session": "sesión de Java (servlet)", "ASP.NET session": "sesión de ASP.NET", "ASP.NET Core session or login": "sesión o inicio de sesión de ASP.NET Core", "ASP.NET Core anti-forgery": "antifalsificación de ASP.NET Core", "Express (express-session) session": "sesión de Express (express-session)", "CodeIgniter session": "sesión de CodeIgniter", "PrestaShop customer session": "sesión del cliente de PrestaShop", "Set by Shopify (the platform)": "la pone Shopify (la plataforma)", "AWS load balancer stickiness": "afinidad del balanceador de AWS", "Cloudflare (bot management or load balancing)": "Cloudflare (control de bots o balanceo)", "F5 load balancer": "balanceador F5", "Cookie-banner choice": "elección del aviso de cookies", "Analytics or ads": "analítica o publicidad", "Language preference": "preferencia de idioma", "Probably a session or login cookie (by its name)": "probablemente de sesión (por su nombre)", "Unknown purpose": "propósito desconocido"};
  function classify(name) {
    for (var i = 0; i < KNOWN.length; i++) {
      if (KNOWN[i][0].test(name)) return { kind: KNOWN[i][1], who: KNOWN[i][2], label: KNOWN[i][3], labelEs: LABEL_ES[KNOWN[i][3]] || KNOWN[i][3] };
    }
    if (/sess|sid$|^sid|auth|token|login|jwt|remember/i.test(name)) return { kind: 'likely', who: null, label: 'Probably a session or login cookie (by its name)', labelEs: LABEL_ES['Probably a session or login cookie (by its name)'] };
    return { kind: 'other', who: null, label: 'Unknown purpose', labelEs: LABEL_ES['Unknown purpose'] };
  }
  var MATTERS = { session: 1, login: 1, cart: 1, likely: 1 };

  // ---------- Input parser: curl -D -, curl -I, curl -v, raw header dumps ----------
  function parseInput(text, opts) {
    opts = opts || {};
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var responses = [];
    var cur = null, nextUrl = opts.url || null, lastOrigin = opts.origin || null, reqPath = null, reqHost = null, reqScheme = null;
    var errors = [];
    function start(status, proto) {
      var url = nextUrl;
      if (!url && reqHost) url = (reqScheme || 'https') + '://' + reqHost + (reqPath || '/');
      cur = { url: url, status: status, proto: proto, headers: [], cookies: [], origin: lastOrigin, index: responses.length + 1 };
      responses.push(cur);
      nextUrl = null; reqPath = null; reqHost = null;
    }
    lines.forEach(function (line0) {
      var line = line0;
      var mk = /^>\s*(https?:\/\/\S+)\s*$/i.exec(line);
      if (mk) { nextUrl = mk[1]; cur = null; return; }
      var verbose = /^([<>*])\s?(.*)$/.exec(line);
      if (verbose && verbose[1] === '*') {
        var conn = /Connected to ([^\s(]+)/i.exec(verbose[2]);
        if (conn && !reqHost) reqHost = lower(conn[1]);
        if (/SSL connection|TLS handshake|ALPN/i.test(verbose[2])) reqScheme = 'https';
        return;
      }
      if (verbose && verbose[1] === '>') {
        var rq = /^(GET|HEAD|POST|PUT|OPTIONS|DELETE|PATCH)\s+(\S+)\s+HTTP/i.exec(verbose[2]);
        if (rq) { reqPath = rq[2]; if (cur) cur = null; return; }
        var rh = /^([A-Za-z0-9-]+):\s*(.*)$/.exec(verbose[2]);
        if (rh && lower(rh[1]) === 'host') reqHost = lower(rh[2]).replace(/:\d+$/, '');
        if (rh && lower(rh[1]) === 'origin') lastOrigin = trim(rh[2]);
        if (rh && lower(rh[1]) === ':authority') reqHost = lower(rh[2]);
        if (rh && lower(rh[1]) === ':path') reqPath = rh[2];
        return;
      }
      if (verbose && verbose[1] === '<') line = verbose[2];
      var st = /^(HTTP\/[\d.]+)\s+(\d{3})\b/.exec(trim(line));
      if (st) {
        var prevLoc = cur && cur.location ? resolve(cur.url, cur.location) : null;
        if (prevLoc && !nextUrl) nextUrl = prevLoc;
        start(parseInt(st[2], 10), st[1]);
        return;
      }
      var curlErr = /^curl: \((\d+)\)\s*(.*)$/.exec(trim(line));
      if (curlErr) { errors.push({ code: curlErr[1], text: curlErr[2] }); return; }
      var h = /^([A-Za-z0-9!#$%&'*+.^_`|~-]+):\s?(.*)$/.exec(line);
      if (h) {
        var hn = lower(h[1]);
        if (/^https?$/.test(hn)) return; // a bare URL, not a header
        if (!cur) {
          // Header without a status line (pasted Set-Cookie lines, DevTools copy)
          start(null, null);
        }
        cur.headers.push([h[1], h[2]]);
        if (hn === 'set-cookie') cur.cookies.push(parseSetCookie(h[2]));
        if (hn === 'location') cur.location = trim(h[2]);
      }
    });
    responses.forEach(function (r) {
      r.u = r.url ? parseUrl(r.url) : null;
      r.get = function (n) { n = lower(n); var v = []; r.headers.forEach(function (h) { if (lower(h[0]) === n) v.push(h[1]); }); return v; };
      r.origin = r.origin || opts.origin || null;
    });
    return { responses: responses, curlErrors: errors };
  }

  // ---------- Findings ----------
  function F(level, key, ctx, title, why, todo, zap) {
    return { level: level, key: key, cookie: ctx.cookie || null, response: ctx.response || null, url: ctx.url || null, title: title, why: why, todo: todo, zap: zap || null };
  }

  function lifetime(c, dateHeader) {
    var base = dateHeader ? Date.parse(dateHeader) : NaN;
    if (isNaN(base)) base = Date.now();
    if (c.maxAge !== null) return c.maxAge;
    if (c.expires !== null) return Math.round((c.expires - base) / 1000);
    return null; // session cookie: until the browser closes
  }

  function checkCookie(c, r, site, out, ctxBase) {
    var info = classify(c.name);
    c.info = info;
    var ctx = { cookie: c.name, response: r.index, url: r.url };
    var https = r.u ? r.u.scheme === 'https' : null;
    var host = r.u ? r.u.host : null;
    var important = !!MATTERS[info.kind];
    var infra = info.kind === 'infra' || info.kind === 'platform';
    var life = lifetime(c, (r.get('date')[0] || null));
    c.life = life;
    c.deleting = life !== null && life <= 0;
    var nm = c.name || '(no name)';

    if (c.deleting) {
      out.push(F('note', 'deleting', ctx, L(nm + ' is being deleted', 'Se está borrando ' + nm),
        L('Its expiry is in the past (or Max-Age is 0 or less). That is how a site removes a cookie, for example on logout. Nothing to fix.',
          'Su fecha de caducidad ya pasó (o Max-Age es 0 o menos). Así borra un sitio una cookie, por ejemplo al cerrar sesión. No hay nada que arreglar.'),
        L('Nothing.', 'Nada.')));
      return;
    }

    // Size limits (draft §5.7 step 4 and §5.6)
    if (bytes(c.name) + bytes(c.value) > 4096) {
      out.push(F('fix', 'toolong', ctx, L(nm + ' is too big: browsers drop it', nm + ' es demasiado grande: el navegador la descarta'),
        L('Name plus value add up to ' + (bytes(c.name) + bytes(c.value)) + ' bytes. The cookie rules say a browser ignores the cookie when the sum is "more than 4096 octets".',
          'Nombre más valor suman ' + (bytes(c.name) + bytes(c.value)) + ' bytes. Las reglas de cookies dicen que el navegador la ignora si la suma pasa de 4096 bytes.'),
        L('Store the data on the server and keep only an identifier in the cookie.', 'Guarda los datos en el servidor y deja en la cookie solo un identificador.')));
    }
    c.longAttrs.forEach(function (a) {
      out.push(F('check', 'longattr', ctx, L(nm + ': the ' + a + ' attribute is ignored (over 1024 bytes)', nm + ': el atributo ' + a + ' se ignora (pasa de 1024 bytes)'),
        L('The cookie rules tell browsers to ignore an attribute whose value is longer than 1024 octets, so the cookie is stored as if it were not there.',
          'Las reglas de cookies dicen que el navegador ignora un atributo de más de 1024 bytes; la cookie se guarda como si no lo tuviera.'),
        L('Shorten the value (usually a Domain or Path built by mistake).', 'Acorta el valor (casi siempre es un Domain o Path mal armado).')));
    });

    // Rejections first: prefixes, SameSite=None without Secure, Partitioned without Secure, Secure over http, foreign Domain
    var rejected = false;
    if (c.name.indexOf('__Host-') === 0) {
      var bad = [];
      if (!c.secure) bad.push('Secure');
      if (c.path !== '/') bad.push('Path=/');
      if (c.domainRaw !== null) bad.push(L('no Domain', 'sin Domain').en);
      if (bad.length) {
        rejected = true;
        out.push(F('fix', 'hostprefix', ctx, L(nm + ' is rejected: a __Host- cookie needs ' + bad.join(', '), nm + ' se rechaza: una cookie __Host- necesita ' + bad.join(', ')),
          L('MDN: __Host- cookies "must be set with the Secure attribute by a secure page (HTTPS)", "must not have a Domain attribute specified, and the Path attribute must be set to /". The browser does not store it.',
            'MDN: las cookies __Host- deben llevar Secure y venir de una página HTTPS, no pueden llevar Domain y Path debe ser /. El navegador no la guarda.'),
          L('Set it as: ' + c.name + '=…; Path=/; Secure; HttpOnly; SameSite=Lax (and no Domain).', 'Fíjala así: ' + c.name + '=…; Path=/; Secure; HttpOnly; SameSite=Lax (y sin Domain).')));
      }
    } else if (c.name.indexOf('__Secure-') === 0 && !c.secure) {
      rejected = true;
      out.push(F('fix', 'secureprefix', ctx, L(nm + ' is rejected: a __Secure- cookie needs Secure', nm + ' se rechaza: una cookie __Secure- necesita Secure'),
        L('MDN: __Secure- cookies "must be set with the Secure attribute by a secure page (HTTPS)". The browser does not store it.',
          'MDN: las cookies __Secure- deben llevar Secure y venir de una página HTTPS. El navegador no la guarda.'),
        L('Add "; Secure".', 'Agrega "; Secure".')));
    }
    if ((c.name.indexOf('__Host-') === 0 || c.name.indexOf('__Secure-') === 0) && https === false) {
      rejected = true;
      out.push(F('fix', 'prefixhttp', ctx, L(nm + ' is sent over plain HTTP: its prefix makes browsers reject it', nm + ' llega por HTTP sin cifrar: su prefijo hace que el navegador la rechace'),
        L('Prefixed cookies must come from an HTTPS page.', 'Las cookies con prefijo deben venir de una página HTTPS.'),
        L('Redirect to HTTPS before setting cookies.', 'Redirige a HTTPS antes de fijar cookies.')));
    }
    if (c.sameSite === 'None' && !c.secure) {
      rejected = true;
      out.push(F('fix', 'nonenosecure', ctx, L(nm + ' is thrown away: SameSite=None without Secure', nm + ' se descarta: SameSite=None sin Secure'),
        L('The cookie rules tell the browser to "ignore the cookie entirely" when SameSite=None comes without Secure; MDN: "The Secure attribute must also be set when using this value." This is the classic cause of a customer who comes back from the payment page or an embedded form with an empty cart or logged out.',
          'Las reglas de cookies le dicen al navegador que ignore la cookie por completo si SameSite=None viene sin Secure; MDN: "también debe llevar Secure". Es la causa clásica del cliente que vuelve de la pasarela de pago o de un formulario incrustado con el carrito vacío o sin sesión.'),
        L('Add "; Secure" (the site must be on HTTPS). If the cookie does not need to travel in cross-site requests, use SameSite=Lax instead.',
          'Agrega "; Secure" (el sitio debe estar en HTTPS). Si la cookie no necesita viajar en peticiones desde otros sitios, usa SameSite=Lax.'),
        '10054-2'));
    }
    if (c.partitioned && !c.secure) {
      rejected = true;
      out.push(F('fix', 'partnosecure', ctx, L(nm + ' is rejected: Partitioned without Secure', nm + ' se rechaza: Partitioned sin Secure'),
        L('MDN: when Partitioned is set "the Secure directive must also be set".', 'MDN: si lleva Partitioned, también debe llevar Secure.'),
        L('Add "; Secure".', 'Agrega "; Secure".')));
    }
    if (c.secure && https === false) {
      rejected = true;
      out.push(F('fix', 'securehttp', ctx, L(nm + ' has Secure but arrived over plain HTTP, so browsers ignore it', nm + ' lleva Secure pero llegó por HTTP sin cifrar, así que el navegador la ignora'),
        L('Under the current cookie rules a browser does not let an insecure page set a Secure cookie.', 'Con las reglas actuales, una página sin cifrar no puede fijar una cookie Secure.'),
        L('Redirect http:// to https:// before the application sets any cookie.', 'Redirige http:// a https:// antes de que la aplicación fije cookies.')));
    }
    if (c.domain && host && !domainMatch(host, c.domain)) {
      rejected = true;
      out.push(F('fix', 'foreigndomain', ctx, L(nm + ' is rejected: Domain=' + c.domainRaw + ' does not cover ' + host, nm + ' se rechaza: Domain=' + c.domainRaw + ' no cubre ' + host),
        L('A site can only set cookies for its own name or a parent of it. Usually a copied configuration from another domain or from the staging site.',
          'Un sitio solo puede fijar cookies para su propio nombre o uno superior. Suele ser una configuración copiada de otro dominio o del sitio de pruebas.'),
        L('Remove the Domain attribute (the cookie then belongs to this exact host) or set it to your own domain.', 'Quita el atributo Domain (la cookie queda para este nombre exacto) o pon tu propio dominio.')));
    }
    c.rejected = rejected;
    if (rejected) return;

    // WordPress tells on itself: AUTH_COOKIE on an HTTPS page means is_ssl() is false
    if (info.who === 'wordpress' && info.kind === 'login' && https) {
      if (/^wordpress_(?!logged_in_|sec_)/.test(c.name) || !c.secure) {
        out.push(F('fix', 'wpnotssl', ctx, L('WordPress believes the site is not on HTTPS (' + nm + ')', 'WordPress cree que el sitio no está en HTTPS (' + nm + ')'),
          L('WordPress decides the Secure flag of its login cookies with is_ssl(). On an HTTPS page it should issue wordpress_sec_… with Secure; issuing ' + nm + (c.secure ? '' : ' without Secure') + ' means PHP does not see HTTPS. That happens behind a CDN, proxy or load balancer that ends the encryption. Anyone on the path between that proxy and the server, or any http:// link, can carry the login cookie in clear text.',
            'WordPress decide el Secure de sus cookies de sesión con is_ssl(). En una página HTTPS debería emitir wordpress_sec_… con Secure; emitir ' + nm + (c.secure ? '' : ' sin Secure') + ' significa que PHP no ve HTTPS. Pasa detrás de una CDN, proxy o balanceador que termina el cifrado. La cookie de sesión puede viajar sin cifrar por cualquier enlace http:// o tramo sin cifrar.'),
          L('In wp-config.php, above "That\'s all, stop editing", add the snippet from the WordPress HTTPS guide (see "Where to fix"), and define FORCE_SSL_ADMIN as true. Then log out and in again.',
            'En wp-config.php, antes de "That\'s all, stop editing", agrega el fragmento de la guía HTTPS de WordPress (ver "Dónde se arregla") y define FORCE_SSL_ADMIN en true. Después cierra e inicia sesión de nuevo.'),
          '10011'));
        c.handled = { secure: true };
      }
    }

    // Secure
    if (!c.secure && !(c.handled && c.handled.secure)) {
      if (infra) {
        out.push(F('note', 'infra-secure', ctx, L(nm + ' has no Secure flag, but your provider sets it', nm + ' no lleva Secure, pero la pone tu proveedor'),
          L(info.label + '. You cannot change it from your site; scanners still report it (a known annoyance: zaproxy issue 6264).', info.labelEs + '. No la puedes cambiar desde tu sitio; los escáneres igual la reportan (zaproxy issue 6264).'),
          L('Mark the alert as accepted in your scanner, or ask the provider.', 'Marca el aviso como aceptado en el escáner o pregúntale al proveedor.'), '10011'));
      } else if (important) {
        out.push(F(https === false || info.kind === 'likely' ? 'check' : 'fix', 'nosecure', ctx, L(nm + ' has no Secure flag', nm + ' no lleva Secure'),
          L('Kind of cookie: ' + info.label + '. Without Secure the browser also sends it over plain http://, where anyone on the same Wi-Fi or network path can copy it and use the session.' + (https === false ? ' This page itself is plain HTTP: move the whole site to HTTPS first.' : ''),
            'Tipo de cookie: ' + info.labelEs + '. Sin Secure el navegador también la envía por http:// sin cifrar, donde cualquiera en la misma wifi o en el camino puede copiarla y usar la sesión.' + (https === false ? ' Esta misma página es HTTP sin cifrar: primero pasa todo el sitio a HTTPS.' : '')),
          L('Add Secure (see "Where to fix" for your platform).', 'Agrega Secure (ver "Dónde se arregla" para tu plataforma).'), '10011'));
      } else if (https !== false) {
        out.push(F('check', 'nosecure-minor', ctx, L(nm + ' has no Secure flag', nm + ' no lleva Secure'),
          L(info.label + '. Not a session cookie, so the risk is low, but on an HTTPS site there is no reason to send it over plain HTTP.', info.labelEs + '. No es de sesión, así que el riesgo es bajo, pero en un sitio HTTPS no hay razón para enviarla sin cifrar.'),
          L('Add Secure when you touch the code that sets it.', 'Agrega Secure cuando toques el código que la fija.'), '10011'));
      }
    }

    // HttpOnly
    if (!c.httpOnly) {
      if (info.kind === 'csrf') {
        out.push(F('note', 'csrf-readable', ctx, L(nm + ' has no HttpOnly, on purpose', nm + ' no lleva HttpOnly, a propósito'),
          L('It is a CSRF token that the page\'s own JavaScript must read to send it back. Scanners flag it anyway. Leave it as it is.',
            'Es un token CSRF que el JavaScript de la propia página debe leer para devolverlo. Los escáneres lo marcan igual. Déjalo como está.'),
          L('Nothing. Mark the alert as accepted.', 'Nada. Marca el aviso como aceptado.'), '10010'));
      } else if (infra) {
        out.push(F('note', 'infra-httponly', ctx, L(nm + ' has no HttpOnly, but your provider sets it', nm + ' no lleva HttpOnly, pero la pone tu proveedor'),
          L(info.label + '.', info.labelEs + '.'), L('Mark the alert as accepted.', 'Marca el aviso como aceptado.'), '10010'));
      } else if (important) {
        out.push(F(info.kind === 'likely' ? 'check' : 'fix', 'nohttponly', ctx, L(nm + ' has no HttpOnly flag', nm + ' no lleva HttpOnly'),
          L('Any script running on the page can read it, including one injected through a vulnerable plugin or a compromised third-party script, and send the session away. HttpOnly keeps it out of JavaScript.',
            'Cualquier script de la página puede leerla, incluido uno inyectado por un plugin vulnerable o un script de terceros comprometido, y enviarse la sesión. HttpOnly la deja fuera del alcance de JavaScript.'),
          L('Add HttpOnly. Check first that no script of yours reads this cookie with document.cookie (session cookies almost never need it).',
            'Agrega HttpOnly. Antes revisa que ningún script tuyo la lea con document.cookie (las de sesión casi nunca lo necesitan).'), '10010'));
      } else {
        out.push(F('note', 'nohttponly-minor', ctx, L(nm + ' has no HttpOnly', nm + ' no lleva HttpOnly'),
          L(info.label + '. Cookies like this are often read by the page\'s own scripts; a missing HttpOnly is expected and low risk.', info.labelEs + '. Este tipo de cookie suele leerla un script de la página; que no lleve HttpOnly es normal y de bajo riesgo.'),
          L('Nothing unless it holds a session or personal data.', 'Nada, salvo que guarde una sesión o datos personales.'), '10010'));
      }
    }

    // SameSite
    if (c.sameSite === null) {
      if (!infra) out.push(F(important ? 'check' : 'note', 'nosamesite', ctx, L(nm + ' has no SameSite', nm + ' no lleva SameSite'),
        L('Without it each browser applies its own default. MDN: "Some browsers use Lax as the default value if SameSite is not specified", and in that default the cookie still travels on cross-site POSTs during its first two minutes. Being explicit protects against requests forged from other sites (CSRF) the same way in every browser.',
          'Sin él, cada navegador aplica su propio valor por defecto. MDN: algunos navegadores usan Lax si no se indica, y en ese modo la cookie igual viaja en POST desde otros sitios durante sus primeros dos minutos. Ponerlo explícito protege igual en todos los navegadores contra peticiones falsificadas desde otros sitios (CSRF).'),
        L('Add SameSite=Lax. Use None only if the cookie must travel in requests started by another site (payment return by POST, your page inside an iframe), and then together with Secure.',
          'Agrega SameSite=Lax. Usa None solo si la cookie debe viajar en peticiones iniciadas por otro sitio (retorno de pago por POST, tu página dentro de un iframe), y entonces junto con Secure.'), '10054-1'));
    } else if (c.sameSite === 'invalid') {
      out.push(F('check', 'badsamesite', ctx, L(nm + ': SameSite=' + c.sameSiteRaw + ' is not a valid value', nm + ': SameSite=' + c.sameSiteRaw + ' no es un valor válido'),
        L('Valid values are Strict, Lax and None. Anything else is treated as if SameSite were missing.', 'Los valores válidos son Strict, Lax y None. Cualquier otro se trata como si no estuviera.'),
        L('Write SameSite=Lax (or Strict / None).', 'Escribe SameSite=Lax (o Strict / None).'), '10054-3'));
    } else if (c.sameSite === 'None' && !infra) {
      out.push(F(important ? 'check' : 'note', 'samesitenone', ctx, L(nm + ' uses SameSite=None', nm + ' usa SameSite=None'),
        L('The cookie travels on every request started by other sites, so it gets no protection from SameSite against forged requests (CSRF). That is needed for a few cases (a payment page that posts back to you, a widget in an iframe on another site) and wrong for everything else.',
          'La cookie viaja en todas las peticiones que inicien otros sitios, así que SameSite no la protege contra peticiones falsificadas (CSRF). Hace falta en pocos casos (una pasarela que vuelve a tu sitio con un POST, un widget en un iframe ajeno) y sobra en todo lo demás.'),
        L('If you do not know why it is None, try Lax on a copy of the site and test a full purchase.', 'Si no sabes por qué es None, prueba Lax en una copia del sitio y haz una compra completa de prueba.'), '10054-2'));
    }

    // Domain scope (ZAP 90033 Loosely Scoped Cookie)
    if (c.domain && important && host && c.domain !== host) {
      out.push(F('check', 'domainwide', ctx, L(nm + ' is shared with every subdomain of ' + c.domain, nm + ' se comparte con todos los subdominios de ' + c.domain),
        L('Domain=' + c.domainRaw + ' sends this session cookie to any name under ' + c.domain + ' (blog, staging, an old forgotten subdomain). If one of those is compromised or taken over, it receives your customers\' sessions.',
          'Domain=' + c.domainRaw + ' envía esta cookie de sesión a cualquier nombre bajo ' + c.domain + ' (blog, pruebas, un subdominio viejo olvidado). Si uno de ellos cae o alguien se lo apropia, recibe las sesiones de tus clientes.'),
        L('Leave Domain out so the cookie stays on ' + host + ' only, unless you really share logins across subdomains. Even better, rename it with the __Host- prefix.',
          'Quita Domain para que la cookie quede solo en ' + host + ', salvo que de verdad compartas el inicio de sesión entre subdominios. Mejor aún, renómbrala con el prefijo __Host-.'), '90033'));
    } else if (c.domainRaw !== null && important && !host) {
      out.push(F('note', 'domainset', ctx, L(nm + ' sets Domain=' + c.domainRaw, nm + ' fija Domain=' + c.domainRaw),
        L('A Domain attribute shares the cookie with every subdomain. Add the address you asked for (a "> https://…" line) and Migaja can tell whether that is wider than needed.',
          'El atributo Domain comparte la cookie con todos los subdominios. Agrega la dirección pedida (una línea "> https://…") y Migaja te dirá si es más amplio de lo necesario.'),
        L('Leave Domain out unless you share logins across subdomains.', 'Quita Domain salvo que compartas sesión entre subdominios.'), '90033'));
    }

    // Lifetime
    if (life !== null && life > MAX_AGE_CAP) {
      out.push(F('note', 'over400', ctx, L(nm + ' asks to live ' + human(life, 'en') + '; Chrome keeps it 400 days', nm + ' pide durar ' + human(life, 'es') + '; Chrome la guarda 400 días'),
        L('Since Chrome 104 (August 2022) longer expiries "aren\'t rejected; their expiration date is set to 400 days instead". The cookie rules say the limit "SHOULD NOT be greater than 400 days".',
          'Desde Chrome 104 (agosto de 2022) las caducidades más largas no se rechazan: se recortan a 400 días. Las reglas de cookies dicen que el límite no debería pasar de 400 días.'),
        L('Nothing breaks. Set 400 days or less so every browser behaves the same.', 'No se rompe nada. Pon 400 días o menos para que todos los navegadores se comporten igual.')));
    } else if (life !== null && (info.kind === 'session' || info.kind === 'login') && life > 30 * DAY) {
      out.push(F('check', 'longsession', ctx, L(nm + ' keeps the session open for ' + human(life, 'en'), nm + ' mantiene la sesión abierta ' + human(life, 'es')),
        L('A stolen session cookie works for as long as it lives. WordPress "Remember me" uses 14 days; Laravel\'s default session lasts 120 minutes.',
          'Una cookie de sesión robada sirve mientras viva. El "Recuérdame" de WordPress usa 14 días; la sesión de Laravel por defecto dura 120 minutos.'),
        L('Shorten it unless there is a reason.', 'Acórtala si no hay una razón.')));
    }
    if (c.badExpires) {
      out.push(F('check', 'badexpires', ctx, L(nm + ': the Expires date cannot be read', nm + ': la fecha Expires no se puede leer'),
        L('"' + c.expiresRaw + '" is not a date browsers parse the same way. The cookie may end up lasting only until the browser closes.', '"' + c.expiresRaw + '" no es una fecha que todos los navegadores lean igual. La cookie puede terminar durando solo hasta cerrar el navegador.'),
        L('Use the format: Wed, 21 Oct 2026 07:28:00 GMT, or Max-Age in seconds.', 'Usa el formato: Wed, 21 Oct 2026 07:28:00 GMT, o Max-Age en segundos.')));
    }

    // JWT or readable personal data in the value
    var v = decodeSafe(c.value);
    if (/^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(c.value)) {
      out.push(F('note', 'jwt', ctx, L(nm + ' carries a JWT that anyone can read', nm + ' lleva un JWT que cualquiera puede leer'),
        L('The middle part of a JWT is only base64, not encryption. Whatever it says (user id, email, role) is visible to anyone who sees the cookie.', 'La parte central de un JWT es solo base64, no cifrado. Lo que diga (id, correo, rol) lo ve quien vea la cookie.'),
        L('Keep personal data out of it.', 'No pongas datos personales dentro.')));
    } else if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/.test(v)) {
      out.push(F('check', 'email', ctx, L(nm + ' contains an email address in clear text', nm + ' contiene un correo electrónico sin cifrar'),
        L('Cookies are stored on the device and sent with every request; personal data in them leaks to logs, proxies and shared computers.', 'Las cookies quedan en el equipo y viajan en cada petición; los datos personales en ellas se filtran a registros, proxies y equipos compartidos.'),
        L('Store an identifier instead.', 'Guarda un identificador en su lugar.')));
    }
    if (c.repeated.length) {
      out.push(F('note', 'repeated', ctx, L(nm + ' repeats ' + c.repeated.join(', '), nm + ' repite ' + c.repeated.join(', ')),
        L('When an attribute appears twice the last one wins. Usually the application and a plugin or the server both add it.', 'Si un atributo aparece dos veces, gana el último. Suelen agregarlo la aplicación y un plugin o el servidor a la vez.'),
        L('Keep one.', 'Deja uno.')));
    }
  }
  function decodeSafe(v) { try { return decodeURIComponent(v); } catch (e) { return v; } }

  function checkCors(r, out) {
    var acao = r.get('access-control-allow-origin');
    if (!acao.length) return null;
    var ctx = { response: r.index, url: r.url };
    var cred = r.get('access-control-allow-credentials').some(function (v) { return lower(trim(v)) === 'true'; });
    var vary = r.get('vary').join(',').toLowerCase();
    var probe = r.origin || PROBE_ORIGIN;
    var a = trim(acao[0]);
    var cors = { url: r.url, allowOrigin: a, credentials: cred, reflected: false };
    var where = r.url || L('response ' + r.index, 'respuesta ' + r.index).en;
    if (acao.length > 1 || /,/.test(a) || (/\s/.test(a) && a !== '*')) {
      out.push(F('fix', 'cors-multi', ctx, L('Access-Control-Allow-Origin has more than one value', 'Access-Control-Allow-Origin tiene más de un valor'),
        L('The header takes exactly one origin or *. With two headers, or a list, browsers block the response. Usually the server and the application both add it.',
          'La cabecera admite un solo origen o *. Con dos cabeceras, o una lista, el navegador bloquea la respuesta. Suele pasar porque la añaden el servidor y la aplicación a la vez.'),
        L('Add it in one place only.', 'Añádela en un solo lugar.'), '10098'));
      return cors;
    }
    if (lower(a) === lower(probe) && a !== '*') {
      cors.reflected = true;
      out.push(F(cred ? 'fix' : 'check', cred ? 'cors-reflect-cred' : 'cors-reflect', ctx,
        cred ? L('Any website can read this address with your visitors\' login: the origin is copied back with credentials', 'Cualquier sitio puede leer esta dirección con la sesión de tus visitantes: se devuelve el origen recibido y se permiten credenciales')
          : L('The server copies back whatever origin it is sent', 'El servidor devuelve el origen que reciba, sea cual sea'),
        cred ? L('The request said it came from ' + probe + ', a made-up site, and ' + where + ' answered Access-Control-Allow-Origin: ' + a + ' with Access-Control-Allow-Credentials: true. A page on any site can then make your visitor\'s browser call this address with their cookies and read the answer (account data, orders, tokens). Security advisories published in November and December 2026 describe this same pattern (see RESEARCH.md).',
          'La petición dijo venir de ' + probe + ', un sitio inventado, y ' + where + ' respondió Access-Control-Allow-Origin: ' + a + ' con Access-Control-Allow-Credentials: true. Cualquier página puede hacer que el navegador de tu visitante llame a esta dirección con sus cookies y leer la respuesta (datos de la cuenta, pedidos, tokens). Avisos de seguridad publicados en noviembre y diciembre de 2026 describen este mismo patrón (ver RESEARCH.md).')
          : L('The request said it came from ' + probe + ', a made-up site, and the answer allowed it. Without credentials only public data is exposed, but the setting is an allowlist that lets everything through; adding credentials later would make it critical.',
            'La petición dijo venir de ' + probe + ', un sitio inventado, y la respuesta lo permitió. Sin credenciales solo se expone lo público, pero la configuración es una lista blanca que deja pasar todo; si luego se activan credenciales, pasa a ser crítico.'),
        L('Replace the "copy the Origin" rule with a fixed list of your own origins (for example https://www.example.com) and compare the Origin exactly, not with "contains" or "ends with". In a plugin or framework, look for allowed_origins / Access-Control-Allow-Origin settings.',
          'Cambia la regla de "copiar el Origin" por una lista fija de tus propios orígenes (por ejemplo https://www.example.com) y compara el Origin exacto, no con "contiene" ni "termina en". En un plugin o framework, busca la opción allowed_origins / Access-Control-Allow-Origin.'),
        cred ? '40040' : '10098'));
    } else if (lower(a) === 'null') {
      out.push(F(cred ? 'fix' : 'check', 'cors-null', ctx, L('The server trusts the origin "null"' + (cred ? ' with credentials' : ''), 'El servidor confía en el origen "null"' + (cred ? ' con credenciales' : '')),
        L('Origin "null" is what sandboxed iframes, local files and some redirects send, so any attacker can produce it. Access-Control-Allow-Origin: null' + (cred ? ' with credentials lets such a page read logged-in answers.' : ' opens the response to them.'),
          'El origen "null" lo envían los iframes con sandbox, los archivos locales y algunas redirecciones, así que cualquier atacante puede generarlo. Access-Control-Allow-Origin: null' + (cred ? ' con credenciales le permite a esa página leer respuestas con sesión.' : ' les abre la respuesta.')),
        L('Never allow null. Use a fixed list of your own origins.', 'Nunca permitas null. Usa una lista fija de tus propios orígenes.'), cred ? '40040' : '10098'));
    } else if (a === '*') {
      if (cred) {
        out.push(F('check', 'cors-star-cred', ctx, L('Access-Control-Allow-Origin: * together with Allow-Credentials: true does not work', 'Access-Control-Allow-Origin: * junto con Allow-Credentials: true no funciona'),
          L('MDN: when a request includes credentials and the answer has the wildcard, "the browser will block access to the response". It is not a hole by itself, but whoever tries to "fix" the error usually switches to copying the Origin back, which is the dangerous version.',
            'MDN: si la petición lleva credenciales y la respuesta trae el comodín, el navegador bloquea el acceso a la respuesta. No es un agujero por sí mismo, pero quien intenta "arreglar" el error suele pasar a copiar el Origin, que es la versión peligrosa.'),
          L('Decide: public data, then * without credentials; private data, then a fixed list of origins with credentials.', 'Decide: datos públicos, * sin credenciales; datos privados, lista fija de orígenes con credenciales.'), '10098'));
      } else {
        var sensitive = r.url && /\/(api|wp-json|graphql|login|account|my-account|auth|user|admin|checkout|cart)\b/i.test(r.url);
        var setsSession = r.cookies.some(function (c) { return MATTERS[classify(c.name).kind]; });
        if (sensitive || setsSession) {
          out.push(F('check', 'cors-star-api', ctx, L('Any website can read ' + (r.url ? r.url : 'this address') + ' (Access-Control-Allow-Origin: *)', 'Cualquier sitio puede leer ' + (r.url ? r.url : 'esta dirección') + ' (Access-Control-Allow-Origin: *)'),
            L('The wildcard is fine for fonts, images and truly public data. On an API, login or account address it lets any page read whatever the address returns to an anonymous visitor (and, from inside an office network, what that network can reach). Scanners report it as Cross-Domain Misconfiguration.',
              'El comodín está bien para fuentes, imágenes y datos de verdad públicos. En una API, inicio de sesión o cuenta, permite que cualquier página lea lo que esa dirección devuelve a un visitante anónimo (y, desde la red de una oficina, lo que esa red alcanza). Los escáneres lo reportan como Cross-Domain Misconfiguration.'),
            L('Allow only your own origins on these addresses. Laravel: config/cors.php allowed_origins; WordPress REST: a plugin or a rest_pre_serve_request filter usually adds it, find which one.',
              'Permite solo tus propios orígenes en estas direcciones. Laravel: config/cors.php allowed_origins; WordPress REST: suele añadirlo un plugin o un filtro rest_pre_serve_request, busca cuál.'), '10098'));
        } else {
          out.push(F('note', 'cors-star', ctx, L('Access-Control-Allow-Origin: * on ' + (r.url || 'this address'), 'Access-Control-Allow-Origin: * en ' + (r.url || 'esta dirección')),
            L('Fine for public files (fonts, images, scripts meant to be shared). Scanners still flag it.', 'Está bien para archivos públicos (fuentes, imágenes, scripts para compartir). Los escáneres igual lo marcan.'),
            L('Nothing if this address is public.', 'Nada, si esta dirección es pública.'), '10098'));
        }
      }
    } else {
      // a specific origin
      var ao = parseUrl(a);
      if (r.u && ao && r.u.scheme === 'https' && ao.scheme === 'http') {
        out.push(F('check', 'cors-http', ctx, L('An http:// origin is trusted: ' + a, 'Se confía en un origen http://: ' + a),
          L('Any page served without encryption under that name can be altered on the network and then read this HTTPS address.', 'Una página sin cifrar con ese nombre puede alterarse en la red y luego leer esta dirección HTTPS.'),
          L('Trust only https:// origins.', 'Confía solo en orígenes https://.')));
      }
      if (vary.indexOf('origin') === -1) {
        out.push(F('check', 'cors-vary', ctx, L('Access-Control-Allow-Origin: ' + a + ' without "Vary: Origin"', 'Access-Control-Allow-Origin: ' + a + ' sin "Vary: Origin"'),
          L('MDN: when the server answers with a specific origin "the server should also include Origin in the Vary response header". Without it a CDN or browser cache can serve the answer prepared for one origin to another, and requests break at random.',
            'MDN: si el servidor responde con un origen concreto, también debe incluir Origin en la cabecera Vary. Sin ella, una CDN o la caché del navegador puede servir la respuesta preparada para un origen a otro, y las peticiones fallan al azar.'),
          L('Add the header Vary: Origin to these answers.', 'Agrega la cabecera Vary: Origin a estas respuestas.')));
      }
    }
    if (cred) {
      ['access-control-allow-headers', 'access-control-allow-methods', 'access-control-expose-headers'].forEach(function (hn) {
        if (r.get(hn).some(function (v) { return trim(v) === '*'; })) {
          out.push(F('note', 'cors-wild-' + hn, ctx, L(hn + ': * is taken literally when credentials are allowed', hn + ': * se toma literal cuando se permiten credenciales'),
            L('MDN: with credentials the server "must not specify the * wildcard" here; browsers treat it as a header or method literally named "*".', 'MDN: con credenciales no se puede usar el comodín aquí; el navegador lo trata como un nombre literal "*".'),
            L('List the exact names.', 'Escribe los nombres exactos.')));
        }
      });
    }
    return cors;
  }

  // ---------- Where to fix (verified sources only) ----------
  function phpVersion(responses) {
    for (var i = 0; i < responses.length; i++) {
      var p = responses[i].get('x-powered-by').join(' ');
      var m = /PHP\/(\d+)\.(\d+)(?:\.(\d+))?/i.exec(p);
      if (m) return { major: +m[1], minor: +m[2], text: m[0] };
    }
    return null;
  }
  function fixes(res, findings, lang) {
    var es = lang === 'es';
    var who = {}, need = {};
    res.cookies.forEach(function (c) { if (c.info && c.info.who) who[c.info.who] = true; });
    findings.forEach(function (f) {
      if (f.key === 'nosecure' || f.key === 'nonenosecure') need.secure = true;
      if (f.key === 'nohttponly') need.httponly = true;
      if (f.key === 'nosamesite' || f.key === 'badsamesite') need.samesite = true;
      if (f.key === 'wpnotssl') need.wpssl = true;
    });
    // flags each cookie needs, from its own findings; WordPress login cookies are fixed in wp-config.php
    var cookieNames = {};
    var FLAG = { nosecure: 'secure', nonenosecure: 'secure', nohttponly: 'httponly', nosamesite: 'samesite=lax', badsamesite: 'samesite=lax' };
    findings.forEach(function (f) {
      if (!f.cookie || !FLAG[f.key] || f.level === 'note') return;
      var ci = classify(f.cookie);
      if (ci.who === 'wordpress' && ci.kind === 'login' && need.wpssl) return;
      (cookieNames[f.cookie] = cookieNames[f.cookie] || []);
      if (cookieNames[f.cookie].indexOf(FLAG[f.key]) === -1) cookieNames[f.cookie].push(FLAG[f.key]);
    });
    var out = [];
    if (!need.secure && !need.httponly && !need.samesite && !need.wpssl) return out;
    var php = phpVersion(res.responsesFull || []);
    if (need.wpssl) {
      out.push({ title: es ? 'WordPress detrás de una CDN o proxy (wp-config.php)' : 'WordPress behind a CDN or proxy (wp-config.php)',
        note: es ? 'Fragmento de la guía oficial "HTTPS" de WordPress (Advanced Administration). Pégalo antes de la línea "That\'s all, stop editing".' : 'Snippet from the official WordPress "HTTPS" guide (Advanced Administration). Paste it above the "That\'s all, stop editing" line.',
        code: "define( 'FORCE_SSL_ADMIN', true );\n// in some setups HTTP_X_FORWARDED_PROTO might contain\n// a comma-separated list e.g. http,https\nif ( isset( $_SERVER['HTTP_X_FORWARDED_PROTO'] ) && strpos( $_SERVER['HTTP_X_FORWARDED_PROTO'], 'https' ) !== false ) {\n    $_SERVER['HTTPS'] = 'on';\n}" });
    }
    if (who.php || who.wordpress || who.woocommerce || php) {
      var phpNote = php ? (php.major > 8 || (php.major === 8 && php.minor >= 6)
        ? (es ? php.text + ' ya trae HttpOnly y SameSite=Lax por defecto en la sesión; si faltan, algo los está apagando en php.ini, .user.ini o el código.' : php.text + ' already defaults the session cookie to HttpOnly and SameSite=Lax; if they are missing, something turns them off in php.ini, .user.ini or the code.')
        : (es ? 'El servidor dice ' + php.text + '. Desde PHP 8.6 (19-11-2026) la sesión trae HttpOnly, SameSite=Lax y modo estricto por defecto; en versiones anteriores hay que activarlos a mano. Secure sigue apagado por defecto en todas.' : 'The server says ' + php.text + '. Since PHP 8.6 (19 November 2026) sessions default to HttpOnly, SameSite=Lax and strict mode; older versions need them turned on by hand. Secure is still off by default in every version.'))
        : (es ? 'Desde PHP 8.6 (19-11-2026) la sesión trae HttpOnly, SameSite=Lax y modo estricto por defecto. Secure sigue apagado por defecto.' : 'Since PHP 8.6 (19 November 2026) sessions default to HttpOnly, SameSite=Lax and strict mode. Secure is still off by default.');
      out.push({ title: es ? 'PHP: cookie de sesión (php.ini o .user.ini en la carpeta del sitio)' : 'PHP: session cookie (php.ini, or .user.ini in the site folder)',
        note: phpNote + (es ? ' Esto cambia PHPSESSID; las cookies de sesión de WordPress y WooCommerce las fija su propio código.' : ' This changes PHPSESSID; WordPress and WooCommerce login and cart cookies are set by their own code.'),
        code: 'session.cookie_secure = 1\nsession.cookie_httponly = 1\nsession.cookie_samesite = "Lax"\nsession.use_strict_mode = 1' });
    }
    if (who.laravel) {
      out.push({ title: es ? 'Laravel (.env)' : 'Laravel (.env)',
        note: es ? 'En config/session.php, secure viene de SESSION_SECURE_COOKIE (sin valor por defecto), http_only es true y same_site es lax por defecto.' : 'In config/session.php, secure comes from SESSION_SECURE_COOKIE (no default), http_only defaults to true and same_site to lax.',
        code: 'SESSION_SECURE_COOKIE=true\nSESSION_HTTP_ONLY=true\nSESSION_SAME_SITE=lax' });
    }
    var names = Object.keys(cookieNames).filter(function (n) { var k = classify(n).kind; return k !== 'infra' && k !== 'platform'; });
    if (names.length) {
      var all = {};
      names.forEach(function (n) { cookieNames[n].forEach(function (x) { all[x] = true; }); });
      var seenLine = {};
      var lines = [];
      names.forEach(function (n) {
        // names that end in a long hash (WooCommerce, PrestaShop) become a "~^prefix" regular expression
        var m = /^(.*?[_-])[0-9a-f]{16,}$/i.exec(n);
        var target = m ? '~^' + m[1].replace(/[.]/g, '\\.') : (/^[A-Za-z0-9_.-]+$/.test(n) ? n : null);
        if (!target || seenLine[target]) return;
        seenLine[target] = true;
        lines.push('proxy_cookie_flags ' + target + ' ' + cookieNames[n].join(' ') + ';');
      });
      if (lines.length) out.push({ title: es ? 'nginx como proxy (1.19.3 o superior)' : 'nginx as a proxy (1.19.3 or newer)',
        note: es ? 'proxy_cookie_flags solo actúa sobre respuestas que pasan por proxy_pass (no sobre PHP-FPM con fastcgi_pass). Una línea por cookie, con lo que le falta a cada una; "~" seguido de una expresión regular cubre los nombres que terminan en un código.' : 'proxy_cookie_flags only acts on answers that go through proxy_pass (not on PHP-FPM with fastcgi_pass). One line per cookie, with what each one lacks; "~" followed by a regular expression covers names that end in a code.',
        code: lines.slice(0, 8).join('\n') });
      need = { secure: all.secure, httponly: all.httponly, samesite: all['samesite=lax'] };
      var ap = [];
      if (need.secure) ap.push('Header always edit Set-Cookie "(?i)^((?:(?!;\\s*secure).)+)$" "$1; Secure"');
      if (need.httponly) ap.push('Header always edit Set-Cookie "(?i)^((?:(?!;\\s*httponly).)+)$" "$1; HttpOnly"');
      if (need.samesite) ap.push('Header always edit Set-Cookie "(?i)^((?:(?!;\\s*samesite=).)+)$" "$1; SameSite=Lax"');
      out.push({ title: es ? 'Apache (mod_headers, en el VirtualHost o .htaccess)' : 'Apache (mod_headers, in the VirtualHost or .htaccess)',
        note: es ? 'Último recurso: agrega el atributo a TODAS las cookies que aún no lo tengan. "always" cubre también respuestas de error y redirecciones. Pruébalo en una copia: un SameSite=Lax puede romper el retorno de una pasarela de pago que vuelve por POST.' : 'Last resort: adds the attribute to EVERY cookie that lacks it. "always" also covers error answers and redirects. Test on a copy: SameSite=Lax can break a payment page that returns by POST.',
        code: ap.join('\n') });
    }
    return out;
  }

  // ---------- Analyze ----------
  function analyze(text, opts) {
    opts = opts || {};
    var parsed = parseInput(text, opts);
    var findings = [], cookies = [], cors = [];
    var site = null;
    parsed.responses.forEach(function (r) {
      if (!site && r.u) site = r.u.host;
      r.cookies.forEach(function (c) {
        checkCookie(c, r, site, findings);
        c.response = r.index; c.url = r.url;
        cookies.push(c);
      });
      var co = checkCors(r, findings);
      if (co) cors.push(co);
    });
    // One "WordPress believes it is not on HTTPS" finding, listing every cookie that shows it
    var wp = findings.filter(function (f) { return f.key === 'wpnotssl'; });
    if (wp.length > 1) {
      var names = wp.map(function (f) { return f.cookie; });
      wp[0].title = L('WordPress believes the site is not on HTTPS (' + names.join(', ') + ')', 'WordPress cree que el sitio no está en HTTPS (' + names.join(', ') + ')');
      wp[0].cookies = names;
      findings = findings.filter(function (f) { return f.key !== 'wpnotssl' || f === wp[0]; });
    }
    // Same cookie set twice in one answer with the same scope
    parsed.responses.forEach(function (r) {
      var seen = {};
      r.cookies.forEach(function (c) {
        var k = c.name + '|' + (c.path || '') + '|' + (c.domain || '');
        if (seen[k] && !c.deleting && !seen[k].deleting && seen[k].raw !== c.raw) {
          findings.push(F('check', 'dupcookie', { cookie: c.name, response: r.index, url: r.url }, L(c.name + ' is set twice in the same answer', c.name + ' se fija dos veces en la misma respuesta'),
            L('Two Set-Cookie headers with the same name, path and domain: the browser keeps only the last one. Usually the application and a plugin or cache layer both set it, with different flags.',
              'Dos Set-Cookie con el mismo nombre, ruta y dominio: el navegador se queda solo con el último. Suele pasar porque la aplicación y un plugin o la caché la fijan, con atributos distintos.'),
            L('Find which layer sets the second one and remove it.', 'Busca qué capa fija la segunda y quítala.')));
        }
        seen[k] = c;
      });
    });
    if (!parsed.responses.length) {
      findings.push(F('check', 'empty', {}, L('No HTTP headers found in the text', 'No se encontraron cabeceras HTTP en el texto'),
        L('Migaja reads the output of curl -D - (or -I, or -v) or raw response headers copied from the browser.', 'Migaja lee la salida de curl -D - (o -I, o -v) o las cabeceras de respuesta copiadas del navegador.'),
        L('Run the suggested command and paste everything it prints.', 'Ejecuta el comando sugerido y pega todo lo que imprime.')));
    } else if (!cookies.length && !cors.length) {
      findings.push(F('note', 'nocookies', {}, L('These answers set no cookies and send no CORS headers', 'Estas respuestas no fijan cookies ni envían cabeceras CORS'),
        L('Many home pages set no cookie until the visitor logs in or adds something to the cart. Cached pages (CDN) also often arrive without cookies.',
          'Muchas portadas no fijan cookies hasta que el visitante inicia sesión o agrega algo al carrito. Las páginas en caché (CDN) también suelen llegar sin cookies.'),
        L('Add the address of your login page, account page or cart to the command.', 'Agrega al comando la dirección de tu página de inicio de sesión, de tu cuenta o del carrito.')));
    }
    parsed.curlErrors.forEach(function (e) {
      findings.push(F('check', 'curlerr', {}, L('curl reported error ' + e.code, 'curl informó el error ' + e.code), L(e.text, e.text), L('Check the address and run the command again.', 'Revisa la dirección y ejecuta el comando otra vez.')));
    });
    var order = { fix: 0, check: 1, note: 2 };
    findings.sort(function (a, b) { return order[a.level] - order[b.level]; });
    var res = { version: VERSION, site: site, responses: parsed.responses.map(function (r) { return { index: r.index, url: r.url, status: r.status, cookies: r.cookies.length }; }), cookies: cookies, cors: cors, findings: findings };
    res.responsesFull = parsed.responses;
    var counts = { fix: 0, check: 0, note: 0 };
    findings.forEach(function (f) { counts[f.level]++; });
    res.counts = counts;
    res.verdict = counts.fix ? 'fix' : counts.check ? 'check' : 'ok';
    return res;
  }

  // ---------- Text renderer ----------
  var ZAPNAMES = {
    '10010': 'Cookie No HttpOnly Flag', '10011': 'Cookie Without Secure Flag', '10054-1': 'Cookie without SameSite Attribute',
    '10054-2': 'Cookie with SameSite Attribute None', '10054-3': 'Cookie with Invalid SameSite Attribute', '90033': 'Loosely Scoped Cookie',
    '10098': 'Cross-Domain Misconfiguration', '40040': 'CORS Misconfiguration'
  };
  function yn(b, lang) { return b ? (lang === 'es' ? 'sí' : 'yes') : '—'; }
  function render(res, lang) {
    lang = lang === 'es' ? 'es' : 'en';
    var es = lang === 'es';
    var o = [];
    var verdict = {
      fix: es ? 'Hay cookies o cabeceras CORS que conviene arreglar ya.' : 'Some cookies or CORS headers need fixing now.',
      check: es ? 'Nada grave, pero hay cosas que revisar.' : 'Nothing serious, but there are things worth a look.',
      ok: es ? 'Nada que arreglar en lo que pegaste.' : 'Nothing to fix in what you pasted.'
    }[res.verdict];
    o.push('Migaja ' + VERSION + ' — ' + verdict);
    o.push((es ? 'Leí ' : 'Read ') + res.responses.length + (es ? ' respuesta(s), ' : ' answer(s), ') + res.cookies.length + ' cookie(s)' + (res.cors.length ? (es ? ', ' + res.cors.length + ' con CORS' : ', ' + res.cors.length + ' with CORS') : '') + '.');
    if (res.cookies.length) {
      o.push('');
      o.push(es ? 'Cookies' : 'Cookies');
      res.cookies.forEach(function (c) {
        var life = c.deleting ? (es ? 'borrando' : 'deleting') : c.life === null ? (es ? 'hasta cerrar' : 'browser session') : human(c.life, lang);
        var line = '  ' + (c.name || '(no name)') + '  ·  Secure ' + yn(c.secure, lang) + '  ·  HttpOnly ' + yn(c.httpOnly, lang) + '  ·  SameSite ' + (c.sameSite || '—') +
          '  ·  ' + (c.domain ? 'Domain=' + c.domain : (es ? 'solo este host' : 'this host only')) + '  ·  ' + life + (c.rejected ? (es ? '  ·  RECHAZADA' : '  ·  REJECTED') : '');
        o.push(line);
        o.push('      ' + (c.info ? (es ? c.info.labelEs : c.info.label) : '') + (c.url ? '  (' + c.url + ')' : ''));
      });
    }
    if (res.findings.length) {
      o.push('');
      o.push(es ? 'Hallazgos' : 'Findings');
      var tag = { fix: es ? '[ARREGLAR]' : '[FIX]', check: es ? '[REVISAR]' : '[CHECK]', note: es ? '[NOTA]' : '[NOTE]' };
      res.findings.forEach(function (f) {
        o.push(tag[f.level] + ' ' + f.title[lang] + (f.zap ? '  (ZAP ' + f.zap + ')' : ''));
        o.push('    ' + f.why[lang]);
        o.push('    ' + (es ? 'Qué hacer: ' : 'What to do: ') + f.todo[lang]);
      });
    }
    var fx = fixes(res, res.findings, lang);
    if (fx.length) {
      o.push('');
      o.push(es ? 'Dónde se arregla' : 'Where to fix');
      fx.forEach(function (x) {
        o.push('  ' + x.title);
        o.push('    ' + x.note);
        x.code.split('\n').forEach(function (l) { o.push('      ' + l); });
      });
    }
    var zaps = {};
    res.findings.forEach(function (f) { if (f.zap) zaps[f.zap] = (zaps[f.zap] || 0) + 1; });
    var zk = Object.keys(zaps);
    if (zk.length) {
      o.push('');
      o.push(es ? 'Cómo lo llama tu escáner (OWASP ZAP)' : 'What your scanner calls it (OWASP ZAP)');
      zk.sort().forEach(function (k) { o.push('  ' + k + '  ' + (ZAPNAMES[k] || '') + '  ×' + zaps[k]); });
    }
    return o.join('\n');
  }

  function command(domain, shell) {
    var d = lower(trim(domain)).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return null;
    var urls = ['https://' + d + '/', 'https://' + d + '/wp-json/'];
    if (shell === 'powershell') {
      return "'" + urls.join("','") + "' | % { \"> $_\"; curl.exe -sS -L -D - -o NUL -H \"Origin: " + PROBE_ORIGIN + "\" $_ }";
    }
    return 'for u in ' + urls.join(' ') + '; do echo "> $u"; curl -sS -L -D - -o /dev/null -H "Origin: ' + PROBE_ORIGIN + '" "$u"; done';
  }

  // ---------- Invented demos (example.com / example.net / example.org only) ----------
  var DEMOS = {
    shop: [
      '> https://shop.example.com/my-account/',
      'HTTP/2 200',
      'date: Wed, 16 Dec 2026 10:00:00 GMT',
      'content-type: text/html; charset=UTF-8',
      'x-powered-by: PHP/8.2.29',
      'set-cookie: PHPSESSID=8f2c1d0e9b7a6c5d4e3f2a1b0c9d8e7f; path=/',
      'set-cookie: wordpress_test_cookie=WP%20Cookie%20check; path=/',
      'set-cookie: wordpress_logged_in_0a1b2c3d4e5f60718293a4b5c6d7e8f9=ana%7C1797600000%7Cabc%7Cdef; expires=Wed, 30 Dec 2026 10:00:00 GMT; Max-Age=1209600; path=/; HttpOnly',
      'set-cookie: wordpress_0a1b2c3d4e5f60718293a4b5c6d7e8f9=ana%7C1797600000%7Cabc%7Cghi; expires=Wed, 30 Dec 2026 10:00:00 GMT; Max-Age=1209600; path=/wp-admin; HttpOnly',
      'set-cookie: wp_woocommerce_session_0a1b2c3d4e5f60718293a4b5c6d7e8f9=t_9f8e7d6c5b4a%7C%7C1797600000%7C%7C1797596400%7C%7Cd1e2f3; expires=Fri, 18 Dec 2026 10:00:00 GMT; Max-Age=172800; path=/; domain=.example.com',
      'set-cookie: __cf_bm=AbCdEf0123456789.-1797415200-1.0.1.1-xyz; path=/; expires=Wed, 16-Dec-26 10:30:00 GMT; domain=.example.com; HttpOnly; Secure; SameSite=None',
      '',
      '> https://shop.example.com/wp-json/',
      'HTTP/2 200',
      'content-type: application/json; charset=UTF-8',
      'access-control-allow-origin: https://cors-check.invalid',
      'access-control-allow-credentials: true',
      'access-control-allow-methods: OPTIONS, GET, POST, PUT, PATCH, DELETE',
      'vary: Origin'
    ].join('\n'),
    payment: [
      '> https://tienda.example.net/checkout/',
      'HTTP/1.1 200 OK',
      'Date: Wed, 16 Dec 2026 10:00:00 GMT',
      'Server: Apache',
      'Set-Cookie: PrestaShop-5d41402abc4b2a76b9719d911017c592=def50200a1b2c3; expires=Tue, 05 Jan 2027 10:00:00 GMT; Max-Age=1728000; path=/; domain=tienda.example.net; HttpOnly; SameSite=None',
      'Set-Cookie: cart_token=7c9e6679-7425-40de-944b-e07fc1f90ae7; path=/; SameSite=Lax; Secure',
      'Set-Cookie: __Host-session=abc123; Path=/shop; Secure; HttpOnly; SameSite=Lax',
      'Set-Cookie: newsletter_email=cliente%40example.net; path=/; Secure',
      'Set-Cookie: visitor_pref=compact; expires=Sat, 16 Dec 2028 10:00:00 GMT; path=/; Secure; SameSite=Lax'
    ].join('\n'),
    api: [
      '> https://api.example.org/api/user',
      'HTTP/1.1 200 OK',
      'Date: Wed, 16 Dec 2026 10:00:00 GMT',
      'Content-Type: application/json',
      'Access-Control-Allow-Origin: *',
      'Access-Control-Allow-Credentials: true',
      'Set-Cookie: XSRF-TOKEN=eyJpdiI6IjEyMyJ9; expires=Wed, 16 Dec 2026 12:00:00 GMT; Max-Age=7200; path=/; samesite=lax',
      'Set-Cookie: laravel_session=eyJpdiI6IjQ1NiJ9; expires=Wed, 16 Dec 2026 12:00:00 GMT; Max-Age=7200; path=/; httponly; samesite=lax',
      '',
      '> https://api.example.org/api/public/menu',
      'HTTP/1.1 200 OK',
      'Content-Type: application/json',
      'Access-Control-Allow-Origin: null',
      '',
      '> https://api.example.org/fonts/brand.woff2',
      'HTTP/1.1 200 OK',
      'Content-Type: font/woff2',
      'Access-Control-Allow-Origin: https://www.example.org'
    ].join('\n'),
    clean: [
      '> https://www.example.com/login',
      'HTTP/2 200',
      'date: Wed, 16 Dec 2026 10:00:00 GMT',
      'set-cookie: __Host-sid=Zm9vYmFyYmF6; Path=/; Secure; HttpOnly; SameSite=Lax',
      'set-cookie: XSRF-TOKEN=c2VjcmV0dG9rZW4; Path=/; Secure; SameSite=Lax',
      'access-control-allow-origin: https://app.example.com',
      'access-control-allow-credentials: true',
      'vary: Origin, Accept-Encoding'
    ].join('\n')
  };

  return { VERSION: VERSION, PROBE_ORIGIN: PROBE_ORIGIN, analyze: analyze, render: render, command: command, fixes: fixes, DEMOS: DEMOS,
    _: { parseSetCookie: parseSetCookie, parseInput: parseInput, classify: classify, bytes: bytes, domainMatch: domainMatch, resolve: resolve } };
});

// ---------- CLI ----------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  (function () {
    var M = module.exports;
    var args = process.argv.slice(2);
    var opt = { lang: 'en', json: false };
    var files = [];
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (a === '--lang') opt.lang = args[++i];
      else if (a === '--json') opt.json = true;
      else if (a === '--url') opt.url = args[++i];
      else if (a === '--origin') opt.origin = args[++i];
      else if (a === '--demo') opt.demo = args[++i];
      else if (a === '--command') opt.command = args[++i];
      else if (a === '--powershell') opt.ps = true;
      else if (a === '--version') { console.log(M.VERSION); return; }
      else if (a === '-h' || a === '--help') {
        console.log([
          'Migaja ' + M.VERSION + ' — check the cookies and CORS headers your own site sends.',
          '',
          '  node migaja.js --command example.com [--powershell]   print the curl command to run',
          '  <curl output> | node migaja.js [--lang es] [--json]    read it from stdin',
          '  node migaja.js headers.txt                             read a saved file',
          '  node migaja.js --demo shop|payment|api|clean           invented examples',
          '',
          '  --url URL      address of the answer when the paste has no "> https://…" line',
          '  --origin URL   the Origin you sent, if not ' + M.PROBE_ORIGIN,
          '',
          'Exit code: 2 something to fix, 1 something to check, 0 nothing.'
        ].join('\n'));
        return;
      } else files.push(a);
    }
    if (opt.command) {
      var c = M.command(opt.command, opt.ps ? 'powershell' : 'sh');
      if (!c) { console.error('Not a domain: ' + opt.command); process.exitCode = 64; return; }
      console.log(c); return;
    }
    function done(text) {
      var res = M.analyze(text, { url: opt.url, origin: opt.origin });
      if (opt.json) {
        var copy = Object.assign({}, res); delete copy.responsesFull;
        copy.fixes = M.fixes(res, res.findings, opt.lang);
        console.log(JSON.stringify(copy, null, 2));
      } else console.log(M.render(res, opt.lang));
      process.exitCode = res.verdict === 'fix' ? 2 : res.verdict === 'check' ? 1 : 0;
    }
    if (opt.demo) {
      if (!M.DEMOS[opt.demo]) { console.error('Demos: ' + Object.keys(M.DEMOS).join(', ')); process.exitCode = 64; return; }
      return done(M.DEMOS[opt.demo]);
    }
    if (files.length) return done(files.map(function (f) { return require('fs').readFileSync(f, 'utf8'); }).join('\n'));
    if (process.stdin.isTTY) { console.error('Paste curl output on stdin, give a file, or try --demo shop. --help for more.'); process.exitCode = 64; return; }
    var buf = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', function (d) { buf += d; });
    process.stdin.on('end', function () { done(buf); });
  })();
}
