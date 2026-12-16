'use strict';
// Browser front end for Migaja. Everything is rendered with textContent:
// pasted text is never parsed as HTML and never sent anywhere.
(function () {
  var M = window.Migaja;
  var UI = {
    en: {
      hook: 'Your scanner says your cookies are missing Secure, HttpOnly or SameSite, or that CORS is misconfigured. Paste the headers your site sends and see which cookies actually matter, who sets each one, and where to fix it.',
      s1: '1. Write your domain and copy the command', copy: 'Copy', copied: 'Copied',
      cmdnote: 'The command asks your own home page and its /wp-json/ address for their headers, saying it comes from a made-up site (cors-check.invalid) so you can see whether the server trusts any origin. Add your login, account or cart page: many sites only set session cookies there. This page never contacts your site.',
      s2: '2. Paste what the command printed (or the response headers from your browser\'s DevTools, or your scanner\'s Set-Cookie lines)',
      how: 'My paste has no "> https://…" line', startlabel: 'Address of the page:',
      go: 'Check the cookies', clear: 'Clear', try: 'Try an example:',
      d1: 'WooCommerce shop behind a CDN', d2: 'Cart lost after payment', d3: 'API with CORS problems', d4: 'Done right',
      private: 'Runs only in your browser. This page blocks its own network access, so what you paste never leaves your computer. Cookie values can be session keys: do not paste them anywhere else.',
      cookies: 'Your cookies', th1: 'Cookie', th2: 'Scope', th3: 'Lifetime', found: 'What we found', where: 'Where to fix', zap: 'What your scanner calls it (OWASP ZAP)',
      v: { fix: 'Some cookies or CORS headers need fixing now.', check: 'Nothing serious, but there are things worth a look.', ok: 'Nothing to fix in what you pasted.' },
      sub: function (r) { return 'Read ' + r.responses.length + ' answer(s), ' + r.cookies.length + ' cookie(s)' + (r.cors.length ? ', ' + r.cors.length + ' with CORS headers' : '') + '.'; },
      chip: { fix: 'FIX', check: 'CHECK', note: 'NOTE' }, todo: 'What to do: ', host: 'this host only', sess: 'until the browser closes', del: 'being deleted', rej: 'rejected by the browser',
      foot1: 'Migaja reads what you paste. It only sees the cookies set in those answers (not the ones set later by JavaScript or on pages you did not include), and it cannot tell which origins you intend to trust. Rules and quoted texts come from the IETF cookies draft (rfc6265bis, working copy of 10 December 2026), MDN\'s Set-Cookie and CORS pages, Chrome\'s 400-day cap, the PHP 8.6 release notes, the WordPress HTTPS guide, the Laravel session config, nginx and Apache docs and the OWASP ZAP alert list. A clean result here is not a security audit.'
    },
    es: {
      hook: '¿Tu escáner dice que a tus cookies les falta Secure, HttpOnly o SameSite, o que el CORS está mal configurado? Pega las cabeceras que envía tu sitio y mira qué cookies importan de verdad, quién pone cada una y dónde se arregla.',
      s1: '1. Escribe tu dominio y copia el comando', copy: 'Copiar', copied: 'Copiado',
      cmdnote: 'El comando le pide las cabeceras a tu portada y a su dirección /wp-json/, diciendo que viene de un sitio inventado (cors-check.invalid) para ver si el servidor confía en cualquier origen. Agrega tu página de inicio de sesión, de cuenta o el carrito: muchos sitios solo fijan cookies de sesión ahí. Esta página nunca se conecta a tu sitio.',
      s2: '2. Pega lo que imprimió el comando (o las cabeceras de respuesta de las herramientas de desarrollo del navegador, o las líneas Set-Cookie de tu escáner)',
      how: 'Lo que pego no tiene una línea "> https://…"', startlabel: 'Dirección de la página:',
      go: 'Revisar las cookies', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'Tienda WooCommerce detrás de una CDN', d2: 'Carrito perdido tras el pago', d3: 'API con problemas de CORS', d4: 'Bien hecho',
      private: 'Funciona solo en tu navegador. Esta página bloquea su propio acceso a la red, así que lo que pegues nunca sale de tu equipo. Los valores de las cookies pueden ser llaves de sesión: no los pegues en ningún otro lugar.',
      cookies: 'Tus cookies', th1: 'Cookie', th2: 'Alcance', th3: 'Duración', found: 'Lo que encontramos', where: 'Dónde se arregla', zap: 'Cómo lo llama tu escáner (OWASP ZAP)',
      v: { fix: 'Hay cookies o cabeceras CORS que conviene arreglar ya.', check: 'Nada grave, pero hay cosas que revisar.', ok: 'Nada que arreglar en lo que pegaste.' },
      sub: function (r) { return 'Leí ' + r.responses.length + ' respuesta(s), ' + r.cookies.length + ' cookie(s)' + (r.cors.length ? ', ' + r.cors.length + ' con cabeceras CORS' : '') + '.'; },
      chip: { fix: 'ARREGLAR', check: 'REVISAR', note: 'NOTA' }, todo: 'Qué hacer: ', host: 'solo este host', sess: 'hasta cerrar el navegador', del: 'se está borrando', rej: 'el navegador la rechaza',
      foot1: 'Migaja lee lo que pegas. Solo ve las cookies fijadas en esas respuestas (no las que pone JavaScript después ni las de páginas que no incluiste) y no sabe en qué orígenes quieres confiar. Las reglas y las citas vienen del borrador de cookies del IETF (rfc6265bis, copia de trabajo del 10 de diciembre de 2026), las páginas Set-Cookie y CORS de MDN, el tope de 400 días de Chrome, las notas de PHP 8.6, la guía HTTPS de WordPress, la configuración de sesión de Laravel, la documentación de nginx y Apache y la lista de avisos de OWASP ZAP. Un resultado limpio aquí no es una auditoría de seguridad.'
    }
  };
  var ZAPNAMES = { '10010': 'Cookie No HttpOnly Flag', '10011': 'Cookie Without Secure Flag', '10054-1': 'Cookie without SameSite Attribute', '10054-2': 'Cookie with SameSite Attribute None', '10054-3': 'Cookie with Invalid SameSite Attribute', '90033': 'Loosely Scoped Cookie', '10098': 'Cross-Domain Misconfiguration', '40040': 'CORS Misconfiguration' };
  var lang = /[?&]lang=es\b/.test(location.search) || (!/[?&]lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var shell = /Win/i.test(navigator.platform || '') ? 'powershell' : 'sh';
  var last = null;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  function human(sec) {
    var es = lang === 'es', D = 86400;
    if (sec < 3600) return Math.round(sec / 60) + ' min';
    if (sec < 2 * D) return Math.round(sec / 3600) + ' h';
    if (sec < 400 * D) return Math.round(sec / D) + (es ? ' días' : ' days');
    return (Math.round(sec / (365 * D) * 10) / 10) + (es ? ' años' : ' years');
  }
  function setLang(l) {
    lang = l;
    document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en'));
    $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (n) { var v = UI[l][n.getAttribute('data-t')]; if (typeof v === 'string') n.textContent = v; });
    if (last) show(last);
  }
  function updateCmd() {
    var d = $('domain').value || 'example.com';
    $('cmd').textContent = M.command(d, shell) || M.command('example.com', shell);
    $('sh').setAttribute('aria-pressed', String(shell === 'sh'));
    $('ps').setAttribute('aria-pressed', String(shell === 'powershell'));
  }
  function mark(td, b) { td.textContent = b ? '✓' : '✗'; td.className = b ? 'y' : 'n'; }
  function show(res) {
    var t = UI[lang];
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + res.verdict;
    $('vtext').textContent = t.v[res.verdict];
    $('vsub').textContent = t.sub(res);
    var rows = $('rows'); rows.textContent = '';
    $('ck-s').hidden = !res.cookies.length;
    res.cookies.forEach(function (c) {
      var tr = el('tr', c.rejected ? 'rej' : '');
      var n = el('td', 'name', c.name || '(no name)');
      n.appendChild(el('small', '', (c.info ? (lang === 'es' ? c.info.labelEs : c.info.label) : '') + (c.rejected ? ' · ' + t.rej : '')));
      tr.appendChild(n);
      var s = el('td'); mark(s, c.secure); tr.appendChild(s);
      var h = el('td'); mark(h, c.httpOnly); tr.appendChild(h);
      var ss = el('td', c.sameSite && c.sameSite !== 'invalid' && c.sameSite !== 'None' ? 'y' : c.sameSite ? 'n' : 'm', c.sameSite || '—'); tr.appendChild(ss);
      tr.appendChild(el('td', '', c.domain ? 'Domain=' + c.domain : t.host));
      tr.appendChild(el('td', '', c.deleting ? t.del : c.life === null ? t.sess : human(c.life)));
      rows.appendChild(tr);
    });
    var box = $('findings'); box.textContent = '';
    res.findings.forEach(function (f) {
      var g = el('div', 'group ' + f.level);
      var top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, t.chip[f.level]));
      top.appendChild(el('span', 'title', f.title[lang]));
      if (f.zap) top.appendChild(el('span', 'zap', 'ZAP ' + f.zap));
      g.appendChild(top);
      g.appendChild(el('p', '', f.why[lang]));
      g.appendChild(el('p', 'todo', t.todo + f.todo[lang]));
      box.appendChild(g);
    });
    var fx = M.fixes(res, res.findings, lang);
    $('fix-s').hidden = !fx.length;
    var fb = $('fixes'); fb.textContent = '';
    fx.forEach(function (x) {
      var d = el('div', 'fixbox');
      d.appendChild(el('h3', '', x.title));
      d.appendChild(el('p', 'private', x.note));
      d.appendChild(el('pre', 'conf', x.code));
      fb.appendChild(d);
    });
    var z = {}; res.findings.forEach(function (f) { if (f.zap) z[f.zap] = (z[f.zap] || 0) + 1; });
    var keys = Object.keys(z).sort();
    $('zap-s').hidden = !keys.length;
    var zl = $('zaps'); zl.textContent = '';
    keys.forEach(function (k) { zl.appendChild(el('li', '', k + '  ' + (ZAPNAMES[k] || '') + '  ×' + z[k])); });
  }
  function run() {
    var text = $('input').value;
    var url = $('start').value.trim() || undefined;
    last = M.analyze(text, { url: url });
    show(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  $('sh').addEventListener('click', function () { shell = 'sh'; updateCmd(); });
  $('ps').addEventListener('click', function () { shell = 'powershell'; updateCmd(); });
  $('domain').addEventListener('input', updateCmd);
  $('copy').addEventListener('click', function () {
    var txt = $('cmd').textContent;
    var done = function () { $('copy').textContent = UI[lang].copied; setTimeout(function () { $('copy').textContent = UI[lang].copy; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () {}); else done();
  });
  $('go').addEventListener('click', run);
  $('clear').addEventListener('click', function () { $('input').value = ''; $('start').value = ''; $('out').hidden = true; last = null; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-demo]'), function (b) {
    b.addEventListener('click', function () { $('input').value = M.DEMOS[b.getAttribute('data-demo')]; $('start').value = ''; run(); });
  });
  updateCmd();
  setLang(lang);
})();
