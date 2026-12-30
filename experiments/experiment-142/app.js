/* Vitrina — browser demo. Everything runs here; the page forbids itself any network request (CSP connect-src 'none'). */
(function () {
  'use strict';
  var V = window.Vitrina;
  var UI = {
    en: {
      hook: 'Could one customer see another\'s account, cart or address? It happens when a cache keeps a personal page and gives it to the next visitor. Paste what your page answers and find out.',
      typeLabel: 'What page is it?', seenLabel: 'In the private window I saw…', lsLabel: 'LiteSpeed Cache version (if you use it)',
      seen: { '': 'I have not tried yet', mine: 'my own data', other: 'the login page, or nothing of mine' },
      mineLabel: '1. Your page, signed in', mineHelp: 'Sign in to your own site as a customer, open the page twice and copy its response headers.',
      otherLabel: '2. The same address in a private window', otherHelp: 'Optional, and the test that settles it. Do not sign in there. Paste its headers too.',
      howTitle: 'How to copy the headers',
      how: ['Open the page of your site and press F12 (on a Mac, Option + Command + I). Choose the Network tab.', 'Reload the page. Click the first line of the list: it is the page itself.', 'In Headers, select everything under "Response Headers" and copy it. Do not copy "Request Headers": your session goes there.', 'Use only your own site and your own test account.'],
      harLabel: 'Open a HAR file', harHelp: 'Quicker for several pages: with the Network tab open, visit account, cart and checkout, then Export HAR (sanitized).',
      try: 'Or try invented data:', dLeak: 'A leak', dLitespeed: 'A cart in LiteSpeed', dHealthy: 'All in order', clear: 'Clear',
      private: 'Nothing leaves this page: it forbids itself any network request. Nothing is stored, and cookie values are never shown.',
      copy: 'Copy', copied: 'Copied', failed: 'Select and copy by hand',
      limits: 'Limits: headers say what a cache declares, and some caches declare nothing. A CDN keeps separate copies in each region, so one good test does not cover them all. The private window is the test that counts.'
    },
    es: {
      hook: '¿Podría un cliente ver la cuenta, el carrito o la dirección de otro? Pasa cuando una caché guarda una página personal y se la da al siguiente visitante. Pega lo que responde tu página y compruébalo.',
      typeLabel: '¿Qué página es?', seenLabel: 'En la ventana privada vi…', lsLabel: 'Versión de LiteSpeed Cache (si lo usas)',
      seen: { '': 'todavía no lo pruebo', mine: 'mis propios datos', other: 'la página de acceso, o nada mío' },
      mineLabel: '1. Tu página, con sesión iniciada', mineHelp: 'Entra a tu propio sitio como cliente, abre la página dos veces y copia sus cabeceras de respuesta.',
      otherLabel: '2. La misma dirección en una ventana privada', otherHelp: 'Opcional, y es la prueba que lo aclara. No inicies sesión ahí. Pega también sus cabeceras.',
      howTitle: 'Cómo copiar las cabeceras',
      how: ['Abre la página de tu sitio y presiona F12 (en Mac, Opción + Comando + I). Elige la pestaña Red.', 'Recarga la página. Haz clic en la primera línea de la lista: es la página misma.', 'En Encabezados, selecciona todo lo que está bajo «Encabezados de respuesta» y cópialo. No copies los «Encabezados de solicitud»: ahí va tu sesión.', 'Usa solo tu propio sitio y una cuenta de prueba tuya.'],
      harLabel: 'Abrir un archivo HAR', harHelp: 'Más rápido para varias páginas: con la pestaña Red abierta, visita cuenta, carrito y pago, y después usa Exportar HAR (depurado).',
      try: 'O prueba con datos inventados:', dLeak: 'Una fuga', dLitespeed: 'Un carrito en LiteSpeed', dHealthy: 'Todo en orden', clear: 'Limpiar',
      private: 'Nada sale de esta página: se prohíbe a sí misma cualquier petición de red. No se guarda nada, y nunca se muestra el valor de una cookie.',
      copy: 'Copiar', copied: 'Copiado', failed: 'Selecciónalo y cópialo a mano',
      limits: 'Límites: las cabeceras dicen lo que una caché declara, y algunas no declaran nada. Una CDN guarda copias distintas en cada región, así que una prueba buena no las cubre todas. La ventana privada es la prueba que cuenta.'
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var har = '', timer = null, CLS = { fix: 'off', check: 'check', ok: 'on', info: '' };

  function options(sel, map, keys) {
    var v = sel.value; sel.textContent = '';
    keys.forEach(function (k) { var o = el('option', null, map[k]); o.value = k; sel.appendChild(o); });
    sel.value = keys.indexOf(v) >= 0 ? v : keys[0];
  }
  function copyBox(text) {
    var u = UI[lang], box = el('div', 'batch'), pre = el('pre', null, text), b = el('button', null, u.copy); b.type = 'button';
    b.addEventListener('click', function () {
      var ok = function () { b.textContent = u.copied; }, no = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = u.failed; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, no); else no();
    });
    box.appendChild(pre); box.appendChild(b); return box;
  }
  function card(f) {
    var x = V.text(f, lang), c = el('article', 'item ' + CLS[f.level]), top = el('div', 'top');
    top.appendChild(el('span', 'chip', V.T[lang].level[f.level])); top.appendChild(el('span', 'name', x.title)); c.appendChild(top);
    if (x.proof) c.appendChild(el('p', 'proof', x.proof)); if (x.why) c.appendChild(el('p', null, x.why)); if (x.fix) c.appendChild(el('p', 'fix', x.fix));
    return c;
  }
  function draw() {
    var u = UI[lang], t = V.T[lang], out = $('out');
    document.documentElement.lang = lang;
    ['hook', 'type-label', 'seen-label', 'ls-label', 'mine-label', 'mine-help', 'other-label', 'other-help', 'how-title', 'har-label', 'har-help', 'try', 'd-leak', 'd-litespeed', 'd-healthy', 'clear', 'private', 'limits'].forEach(function (id) { $(id).textContent = u[id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); })]; });
    options($('type'), t.type, V.TYPES); options($('seen'), u.seen, ['', 'mine', 'other']);
    $('how').textContent = ''; u.how.forEach(function (x) { $('how').appendChild(el('li', null, x)); });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en')); $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    var r = V.analyze({ mine: $('mine').value, other: $('other').value, har: har, type: $('type').value, seen: $('seen').value, lscache: $('lscache').value });
    out.textContent = ''; $('error').textContent = r.error ? t.error[r.error] : '';
    out.classList.toggle('hidden', !!r.error || r.verdict === 'empty');
    if (r.error || r.verdict === 'empty') return;
    var vt = t.verdict[r.verdict], v = el('div', 'verdict ' + (/^(leak|copy|exposed)$/.test(r.verdict) ? 'off' : /^(check|inconclusive)$/.test(r.verdict) ? 'check' : 'on'));
    v.setAttribute('role', 'status'); v.appendChild(el('strong', null, vt[0])); v.appendChild(el('p', null, vt[1])); out.appendChild(v);
    V.harNotes(r, lang).forEach(function (n) { out.appendChild(el('p', 'facts', n)); });
    var s = V.steps(r, lang);
    if (s.length) { out.appendChild(el('h2', null, t.now)); var ol = el('ol'); s.forEach(function (x) { ol.appendChild(el('li', null, x)); }); out.appendChild(ol); }
    r.general.forEach(function (f) { out.appendChild(card(f)); });
    r.pages.forEach(function (p) {
      out.appendChild(el('h3', null, t.role[p.role] + (p.path ? ': ' + p.path : '') + ' (' + t.type[p.type] + ')'));
      p.findings.forEach(function (f) { out.appendChild(card(f)); });
    });
    var c = V.recipes(r, lang);
    if (c.length) { out.appendChild(el('h2', null, t.how)); c.forEach(function (x) { out.appendChild(el('h3', null, x.cache)); out.appendChild(el('p', null, x.text)); out.appendChild(copyBox(x.code)); }); }
    var m = V.message(r, lang); if (m) { out.appendChild(el('h2', null, t.message)); out.appendChild(copyBox(m)); }
  }
  function later() { clearTimeout(timer); timer = setTimeout(draw, 250); }
  ['mine', 'other', 'lscache'].forEach(function (id) { $(id).addEventListener('input', later); });
  ['type', 'seen'].forEach(function (id) { $(id).addEventListener('change', draw); });
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); }); $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  $('har').addEventListener('change', function () {
    var f = this.files[0], input = this; if (!f) return;
    f.text().then(function (x) { har = x || ' x'; input.value = ''; draw(); });
  });
  function set(d) { har = ''; $('mine').value = d.mine || ''; $('other').value = d.other || ''; $('type').value = d.type || 'account'; $('seen').value = d.seen || ''; $('lscache').value = d.lscache || ''; draw(); }
  $('clear').addEventListener('click', function () { set({}); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-demo]'), function (b) { b.addEventListener('click', function () { set(V.DEMOS[b.getAttribute('data-demo')]); }); });
  draw();
})();
