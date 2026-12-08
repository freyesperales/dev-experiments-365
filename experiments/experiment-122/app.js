'use strict';
// Browser front end for Carnada. Everything is rendered with textContent: the
// pasted email is never interpreted as HTML, and its links are never made
// clickable. The page has no network access at all (see its CSP).
(function () {
  var C = window.Carnada;
  var UI = {
    en: {
      hook: 'Got an email that says it is from Shopify, or from a Shopify app such as Triple Whale? Paste it. Carnada reads who really sent it, whether the signature belongs to Shopify, where each link goes and which lures it uses.',
      label: 'The email, ideally the full original with headers', how: 'How do I copy the original?',
      how1: 'Gmail: open the email, the three dots, "Show original", then "Copy to clipboard".',
      how2: 'Outlook on the web: the three dots, View, "View message source". Outlook desktop: File, Properties, "Internet headers" (then also copy the text).',
      how3: 'Apple Mail: View, Message, "Raw Source". Or drop a saved .eml file on the box.',
      how4: 'Only have the text? Paste it anyway: links and wording can still be checked, the sender cannot.',
      go: 'Check this email', clear: 'Clear', try: 'Try an example:',
      d1: 'Fake suspension', d2: 'Gmail "Legal Team"', d3: 'Collaborator code', d4: 'Fake Triple Whale', d5: 'Refund call', d6: 'Real Shopify',
      drop: 'or drop a .eml file here',
      private: 'The email never leaves your browser. This page has no network access at all: it cannot send what you paste anywhere, and it never opens the links it finds.',
      found: 'What we found', steps: 'What to do', sender: 'Sender', subject: 'Subject', none: '(not found)',
      linksTitle: 'Every link in the message (not clickable)', lshopify: 'Shopify', lstore: 'a store', lbad: 'danger', lother: 'outside Shopify', limage: 'image',
      empty: 'Paste an email first.',
      foot1: 'Checks the sender against the four sending domains in the Shopify Help Center, reads the top Authentication-Results header your provider added (SPF, DKIM, DMARC), decodes MIME (quoted-printable, base64, encoded words), classifies every link (Shopify and shopifysvc.com, stores on myshopify.com, look-alikes, punycode, bare IPs, open hosting and link shorteners, text that hides another address) and spots the lures of real reported scams. It cannot see a scam that a real, signed message carries in plain words, which is why it always sends you to your admin.'
    },
    es: {
      hook: '¿Te llegó un correo que dice ser de Shopify o de una app de Shopify como Triple Whale? Pégalo. Carnada lee quién lo envió de verdad, si la firma es de Shopify, adónde lleva cada enlace y qué anzuelos usa.',
      label: 'El correo, idealmente el original completo con cabeceras', how: '¿Cómo copio el original?',
      how1: 'Gmail: abre el correo, los tres puntos, «Mostrar original» y luego «Copiar al portapapeles».',
      how2: 'Outlook en la web: los tres puntos, Ver, «Ver origen del mensaje». Outlook de escritorio: Archivo, Propiedades, «Encabezados de Internet» (y copia también el texto).',
      how3: 'Apple Mail: Visualización, Mensaje, «Fuente original». O suelta un archivo .eml guardado sobre el cuadro.',
      how4: '¿Solo tienes el texto? Pégalo igual: se pueden revisar los enlaces y las palabras, no el remitente.',
      go: 'Revisar este correo', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'Suspensión falsa', d2: '«Legal Team» en Gmail', d3: 'Código de colaborador', d4: 'Triple Whale falso', d5: 'Llamada por reembolso', d6: 'Shopify real',
      drop: 'o suelta aquí un archivo .eml',
      private: 'El correo nunca sale de tu navegador. Esta página no tiene ningún acceso a la red: no puede enviar lo que pegas a ninguna parte y nunca abre los enlaces que encuentra.',
      found: 'Lo que encontramos', steps: 'Qué hacer', sender: 'Remitente', subject: 'Asunto', none: '(no encontrado)',
      linksTitle: 'Todos los enlaces del mensaje (no se pueden abrir desde aquí)', lshopify: 'Shopify', lstore: 'una tienda', lbad: 'peligro', lother: 'fuera de Shopify', limage: 'imagen',
      empty: 'Primero pega un correo.',
      foot1: 'Compara el remitente con los cuatro dominios de envío del centro de ayuda de Shopify, lee la cabecera Authentication-Results de más arriba, la que agregó tu proveedor (SPF, DKIM, DMARC), decodifica MIME (quoted-printable, base64, palabras codificadas), clasifica cada enlace (Shopify y shopifysvc.com, tiendas en myshopify.com, imitaciones, punycode, IP sin nombre, alojamiento abierto y acortadores, texto que esconde otra dirección) y detecta los anzuelos de estafas reales denunciadas. No puede ver una estafa que un mensaje real y firmado trae escrita en palabras, por eso siempre te manda a tu panel.'
    }
  };
  var lang = /(?:^|[?&])lang=es\b/.test(location.search) || (!/(?:^|[?&])lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var last = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function applyLang() {
    document.documentElement.lang = lang;
    var L = UI[lang];
    document.querySelectorAll('[data-t]').forEach(function (n) { var k = n.getAttribute('data-t'); if (L[k] != null) n.textContent = L[k]; });
    $('btn-en').setAttribute('aria-pressed', String(lang === 'en'));
    $('btn-es').setAttribute('aria-pressed', String(lang === 'es'));
    if (last) render(last);
  }

  function render(r) {
    var L = UI[lang], lv = C.T[lang].level;
    $('out').hidden = false;
    var v = C.verdictText(r, lang);
    $('verdict').className = 'verdict ' + r.verdict;
    $('vtext').textContent = v.title;
    $('vdetail').textContent = v.detail;
    var meta = $('meta'); meta.textContent = '';
    [[L.sender, r.from && r.from.address ? (r.from.name ? r.from.name + ' <' + r.from.address + '>' : r.from.address) : L.none], [L.subject, r.subject || L.none]].forEach(function (p) {
      var d = el('div'); d.appendChild(el('span', 'k', p[0] + ': ')); d.appendChild(el('span', 'mono', p[1])); meta.appendChild(d);
    });
    var box = $('findings'); box.textContent = '';
    r.findings.forEach(function (f) {
      var w = C.words(f, lang), g = el('div', 'group ' + f.level), top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, lv[f.level]));
      top.appendChild(el('span', 'title2', w.title));
      g.appendChild(top);
      if (w.detail) g.appendChild(el('p', null, w.detail));
      if (w.fix) g.appendChild(el('p', 'fixline', w.fix));
      box.appendChild(g);
    });
    var ol = $('steps'); ol.textContent = '';
    C.steps(r, lang).forEach(function (s) { ol.appendChild(el('li', null, s)); });
    var lb = $('links'); lb.textContent = '';
    $('linkwrap').hidden = !r.links.length;
    r.links.forEach(function (l) {
      var row = el('div', 'link ' + l.cls);
      var tag = l.kind === 'image' ? L.limage : ({ shopify: L.lshopify, store: L.lstore, bad: L.lbad, other: L.lother })[l.cls];
      row.appendChild(el('span', 'chip ' + ({ shopify: 'ok', store: 'check', bad: 'fix', other: 'info' })[l.cls], tag));
      row.appendChild(el('span', 'mono', l.url));
      if (l.label && l.label !== l.url) row.appendChild(el('span', 'lbl', '“' + l.label.slice(0, 80) + '”'));
      lb.appendChild(row);
    });
  }

  function check() {
    var t = $('mail').value;
    if (!t.trim()) { $('msg').textContent = UI[lang].empty; return; }
    $('msg').textContent = '';
    last = C.analyze(t);
    render(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('go').addEventListener('click', check);
  $('clear').addEventListener('click', function () { $('mail').value = ''; $('out').hidden = true; last = null; $('mail').focus(); });
  $('btn-en').addEventListener('click', function () { lang = 'en'; applyLang(); });
  $('btn-es').addEventListener('click', function () { lang = 'es'; applyLang(); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { $('mail').value = C.DEMOS[b.getAttribute('data-demo')]; check(); });
  });
  var ta = $('mail');
  ta.addEventListener('dragover', function (e) { e.preventDefault(); ta.classList.add('over'); });
  ta.addEventListener('dragleave', function () { ta.classList.remove('over'); });
  ta.addEventListener('drop', function (e) {
    e.preventDefault(); ta.classList.remove('over');
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { $('msg').textContent = 'Max 5 MB'; return; }
    var rd = new FileReader();
    rd.onload = function () { ta.value = String(rd.result); check(); };
    rd.readAsText(f);
  });
  applyLang();
})();
