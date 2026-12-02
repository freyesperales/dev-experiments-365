'use strict';
// Browser front end for Trasbordo. Everything is rendered with textContent:
// pasted text is never parsed as HTML and never sent anywhere.
(function () {
  var T = window.Trasbordo;
  var UI = {
    en: {
      hook: 'Someone types your domain. How many stops before they reach your site, and is every one of them encrypted? Paste the output of one command and see the whole route: hops over plain HTTP (Chrome now asks before those), where the HSTS header is missing, loops, and whether the domain meets the HSTS preload list requirements.',
      s1: '1. Write your domain and copy the command', copy: 'Copy', copied: 'Copied',
      cmdnote: 'The command asks your own site for its headers four times (with and without www, with and without https) and prints the answers. It is the same thing a browser does. This page never contacts your site: you run the command, you paste the result.',
      s2: '2. Paste what the command printed', how: 'I only have the output of curl -I, without the ">" lines', startlabel: 'Address you asked for:',
      go: 'Read the route', clear: 'Clear', try: 'Try an example:',
      d1: 'Jumps to www over HTTP', d2: 'Loop behind a CDN', d3: 'HSTS in the wrong place', d4: 'Clean route',
      private: 'Runs only in your browser. This page blocks its own network access, so what you paste never leaves your computer.',
      routes: 'The route, hop by hop', found: 'What we found', ideal: 'The route it should have',
      foot1: 'Trasbordo reads what you paste; it cannot see redirects made by JavaScript or by a meta tag inside the page, and it trusts curl\'s own certificate check. The rules and the quoted texts come from hstspreload.org and its open-source checker, RFC 6797, Chrome\'s "Ask-before-HTTP" adoption guide and Cloudflare\'s redirect-loop page. A clean result here is not a security audit.'
    },
    es: {
      hook: 'Alguien escribe tu dominio. ¿Cuántas paradas hace antes de llegar a tu sitio, y todas van cifradas? Pega la salida de un comando y mira la ruta completa: saltos por HTTP sin cifrar (Chrome ahora pregunta antes de darlos), dónde falta la cabecera HSTS, bucles, y si el dominio cumple los requisitos de la lista de precarga HSTS.',
      s1: '1. Escribe tu dominio y copia el comando', copy: 'Copiar', copied: 'Copiado',
      cmdnote: 'El comando le pide a tu propio sitio sus cabeceras cuatro veces (con y sin www, con y sin https) y muestra las respuestas. Es lo mismo que hace un navegador. Esta página nunca se conecta a tu sitio: tú ejecutas el comando y pegas el resultado.',
      s2: '2. Pega lo que mostró el comando', how: 'Solo tengo la salida de curl -I, sin las líneas con «>»', startlabel: 'Dirección que pediste:',
      go: 'Leer la ruta', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'Salta a www por HTTP', d2: 'Bucle detrás de una CDN', d3: 'HSTS en el lugar equivocado', d4: 'Ruta limpia',
      private: 'Funciona solo en tu navegador. Esta página se bloquea a sí misma el acceso a la red, así que lo que pegas nunca sale de tu computador.',
      routes: 'La ruta, salto por salto', found: 'Qué encontramos', ideal: 'La ruta que debería tener',
      foot1: 'Trasbordo lee lo que pegas; no puede ver las redirecciones hechas con JavaScript o con una etiqueta meta dentro de la página, y confía en la comprobación de certificado del propio curl. Las reglas y los textos citados vienen de hstspreload.org y su comprobador de código abierto, el RFC 6797, la guía de adaptación de «Ask-before-HTTP» de Chrome y la página de Cloudflare sobre bucles de redirección. Un resultado limpio aquí no es una auditoría de seguridad.'
    }
  };
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'es' ? 'es' : 'en';
  var shell = /Win/i.test(navigator.platform || '') ? 'powershell' : 'sh';
  var $ = function (id) { return document.getElementById(id); };
  var input = $('input'), last = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function showCmd() {
    $('cmd').textContent = T.command($('domain').value, shell);
    $('sh').setAttribute('aria-pressed', String(shell === 'sh')); $('ps').setAttribute('aria-pressed', String(shell === 'powershell'));
  }
  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en')); $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t; });
    if (last) render(last);
  }

  function render(r) {
    var w = T.words(lang);
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + (r.verdict === 'empty' ? '' : r.verdict);
    $('vtext').textContent = T.verdictText(r, lang);

    var rb = $('routes'); rb.textContent = '';
    r.chains.forEach(function (c, i) {
      var box = el('div', 'routebox');
      box.appendChild(el('h3', null, w.route + ' ' + (i + 1) + ' — ' + w.asked + ': ' + (c.start || w.unknownurl)));
      var ol = el('ol', 'hops');
      c.hops.forEach(function (h) {
        var li = el('li', h.scheme === 'http' ? (h.n > 1 ? 'bad' : 'plain') : '');
        li.appendChild(el('span', 'st', String(h.status)));
        li.appendChild(el('span', null, h.url || w.unknownurl));
        if (h.scheme === 'http') li.appendChild(el('span', 'tag ' + (h.n > 1 ? 'bad' : 'no'), w.plainhttp));
        if (h.scheme === 'https') {
          var bits = [];
          if (h.hsts) { if (h.hsts.maxAge !== null) bits.push('max-age=' + h.hsts.maxAge); if (h.hsts.includeSubDomains) bits.push('includeSubDomains'); if (h.hsts.preload) bits.push('preload'); }
          li.appendChild(el('span', 'tag ' + (h.hsts ? 'yes' : 'no'), h.hsts ? w.hstsword + ': ' + (bits.join('; ') || h.hsts.raw) : w.nohsts));
        }
        if (h.redirect && h.location) li.appendChild(el('span', 'arrow', '→ ' + h.location));
        ol.appendChild(li);
      });
      c.errors.forEach(function (e) {
        var li = el('li', 'err');
        li.appendChild(el('span', 'st', '✗'));
        li.appendChild(el('span', null, (c.pendingUrl || '') + ' — ' + w.stopped + ': (' + e.code + ') ' + e.msg));
        ol.appendChild(li);
      });
      box.appendChild(ol);
      rb.appendChild(box);
    });

    var fb = $('findings'); fb.textContent = '';
    r.findings.forEach(function (f) {
      var tx = T.finding(f, lang);
      var g = el('div', 'group ' + f.level);
      var top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level]));
      top.appendChild(el('span', 'title', tx.title));
      g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (f.items.length) { var ul = el('ul', 'items'); f.items.forEach(function (i) { ul.appendChild(el('li', null, i)); }); g.appendChild(ul); }
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      fb.appendChild(g);
    });

    var showIdeal = !!r.ideal && r.verdict !== 'ok' && r.verdict !== 'empty';
    $('ideal-s').hidden = !showIdeal;
    if (showIdeal) {
      $('idealnote').textContent = w.idealnote;
      var ir = $('idealroutes'); ir.textContent = '';
      r.ideal.routes.forEach(function (rt) { ir.appendChild(el('li', null, rt.join('  →  '))); });
      $('headerlabel').textContent = w.header + ':';
      $('headerval').textContent = 'Strict-Transport-Security: ' + r.ideal.header;
      $('rampnote').textContent = w.rampnote;
      $('nginx').textContent = r.ideal.nginx;
      $('apache').textContent = r.ideal.apache;
    }

    $('pre-s').hidden = !r.preload;
    if (r.preload) {
      $('pretitle').textContent = w.preload + ' (' + r.domain + ')';
      $('prewarn').textContent = w.pre_warn;
      var pr = $('prerows'); pr.textContent = '';
      r.preload.rows.forEach(function (row) {
        var p = T.preloadRow(row, lang), tr = el('tr');
        tr.appendChild(el('td', 's ' + p.state, p.stateText));
        tr.appendChild(el('td', null, p.label + (p.why ? ' — ' + p.why : '')));
        pr.appendChild(tr);
      });
      $('prestate').textContent = w['pre_' + r.preload.state];
    }
  }

  function run() {
    last = T.analyze(input.value, { start: $('start').value.trim() || null });
    render(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  $('sh').addEventListener('click', function () { shell = 'sh'; showCmd(); });
  $('ps').addEventListener('click', function () { shell = 'powershell'; showCmd(); });
  $('domain').addEventListener('input', showCmd);
  $('copy').addEventListener('click', function () {
    var b = $('copy'), text = $('cmd').textContent;
    var done = function () { b.textContent = UI[lang].copied; setTimeout(function () { b.textContent = UI[lang].copy; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    else { var r = document.createRange(); r.selectNodeContents($('cmd')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  });
  $('go').addEventListener('click', run);
  $('clear').addEventListener('click', function () { input.value = ''; $('start').value = ''; last = null; $('out').hidden = true; input.focus(); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = T.DEMOS[b.getAttribute('data-demo')]; $('start').value = ''; run(); });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run(); });

  showCmd();
  setLang(lang);
})();
