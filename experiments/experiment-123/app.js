'use strict';
// Browser front end for Huérfano. Everything is rendered with textContent.
// The page can talk only to the two DNS-over-HTTPS resolvers (see its CSP),
// and only when you press "Check in DNS". It never opens your subdomains.
(function () {
  var H = window.Huerfano;
  var UI = {
    en: {
      hook: 'Find the DNS records you forgot. Paste your DNS zone: Huérfano lists every subdomain, delegation, mail server and SPF include that hands part of your domain to an outside service, and checks in DNS which ones are already orphaned. A forgotten one lets a stranger publish pages, get certificates or receive mail on your name.',
      label: 'Your DNS records (zone export, panel rows, dig output, or one subdomain per line)', how: 'Where do I get them?',
      how1: 'Cloudflare: DNS, Records, "Import and Export", Export. Paste the file here.',
      how2: 'cPanel: Zone Editor, or ask your host for the "zone file" (BIND format).',
      how3: 'Any other panel: select the records table and copy it. Rows like "CNAME  blog  something.herokuapp.com" work.',
      how4: 'Only know your subdomains? Write one per line and press "Check in DNS".',
      go: 'Check these records', live: 'Check in DNS', clear: 'Clear', try: 'Try an example:',
      d1: 'Cloudflare export', d2: 'cPanel zone', d3: 'Panel rows', d4: 'Subdomain list', d5: 'Clean zone',
      drop: 'or drop the exported file here',
      private: 'Your records never leave your browser. "Check these records" works with no network at all. "Check in DNS" asks public DNS-over-HTTPS (Cloudflare, then Google) only for the outside names it found, as any browser does when it opens a page. It never visits your subdomains or the services.',
      found: 'What we found', steps: 'What to do', showAll: 'Also show the records that are fine ({n})',
      liveOff: 'Not checked in DNS yet. Press "Check in DNS" to find which ones are already dangling.', empty: 'Paste your DNS records first.', checking: 'Asking DNS…', domainLabel: 'Your domain (optional)',
      foot1: 'Service list adapted from can-i-take-over-xyz (EdOverflow, CC BY 4.0, file last changed 2025-02-08) and the OWASP Subdomain Takeover Prevention Cheat Sheet, plus Microsoft, GitHub, Heroku, Netlify and Vercel docs. DNS alone proves an address is gone only where the provider removes it (Azure, Elastic Beanstalk, Discourse) or when a whole domain is unregistered; for the others it tells you which page text means "orphaned".'
    },
    es: {
      hook: 'Encuentra los registros DNS que olvidaste. Pega tu zona DNS: Huérfano lista cada subdominio, delegación, servidor de correo e include de SPF que entrega parte de tu dominio a un servicio externo, y revisa en el DNS cuáles ya quedaron huérfanos. Uno olvidado le permite a un desconocido publicar páginas, sacar certificados o recibir correo a tu nombre.',
      label: 'Tus registros DNS (exportación de la zona, filas del panel, salida de dig, o un subdominio por línea)', how: '¿De dónde los saco?',
      how1: 'Cloudflare: DNS, Records, «Import and Export», Export. Pega aquí el archivo.',
      how2: 'cPanel: Zone Editor, o pide a tu proveedor el «archivo de zona» (formato BIND).',
      how3: 'Cualquier otro panel: selecciona la tabla de registros y cópiala. Sirven filas como «CNAME  blog  algo.herokuapp.com».',
      how4: '¿Solo conoces tus subdominios? Escribe uno por línea y pulsa «Revisar en el DNS».',
      go: 'Revisar estos registros', live: 'Revisar en el DNS', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'Exportación de Cloudflare', d2: 'Zona de cPanel', d3: 'Filas de un panel', d4: 'Lista de subdominios', d5: 'Zona limpia',
      drop: 'o suelta aquí el archivo exportado',
      private: 'Tus registros nunca salen de tu navegador. «Revisar estos registros» funciona sin ninguna conexión. «Revisar en el DNS» le pregunta al DNS público sobre HTTPS (Cloudflare y, si falla, Google) solo por los nombres externos que encontró, como hace cualquier navegador al abrir una página. Nunca visita tus subdominios ni los servicios.',
      found: 'Lo que encontramos', steps: 'Qué hacer', showAll: 'Mostrar también los registros que están bien ({n})',
      liveOff: 'Todavía no se revisó en el DNS. Pulsa «Revisar en el DNS» para saber cuáles ya quedaron colgando.', empty: 'Primero pega tus registros DNS.', checking: 'Preguntando al DNS…', domainLabel: 'Tu dominio (opcional)',
      foot1: 'Lista de servicios adaptada de can-i-take-over-xyz (EdOverflow, CC BY 4.0, archivo modificado por última vez el 2025-02-08) y de la hoja de referencia de OWASP para prevenir la apropiación de subdominios, más la documentación de Microsoft, GitHub, Heroku, Netlify y Vercel. El DNS solo prueba que una dirección desapareció cuando el proveedor la elimina (Azure, Elastic Beanstalk, Discourse) o cuando todo un dominio quedó sin registrar; para los demás te dice qué texto en la página significa «huérfano».'
    }
  };
  var lang = /(?:^|[?&])lang=es\b/.test(location.search) || (!/(?:^|[?&])lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var last = null, busy = false;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v[k] != null ? v[k] : ''; }); }

  function applyLang() {
    document.documentElement.lang = lang;
    var L = UI[lang];
    document.querySelectorAll('[data-t]').forEach(function (n) { var k = n.getAttribute('data-t'); if (L[k] != null) n.textContent = L[k]; });
    $('btn-en').setAttribute('aria-pressed', String(lang === 'en'));
    $('btn-es').setAttribute('aria-pressed', String(lang === 'es'));
    if (last) render(last);
  }

  function render(r) {
    var T = H.T[lang], L = UI[lang];
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + (r.verdict === 'empty' || r.verdict === 'hosts' ? 'check' : r.verdict);
    $('vtext').textContent = T['verdict.' + r.verdict];
    var meta = [];
    if (r.domain) meta.push(T.zone + ': ' + r.domain + (r.domainFrom === 'guess' ? ' ' + T['zone.guess'].replace('--domain', '"' + L.domainLabel + '"') : '') + ' · ' + r.counts.records + ' ' + T.records + (r.counts.outside ? ' · ' + r.counts.outside + ' ' + T.outsideCount : ''));
    if (r.live) meta.push(fmt(T['live.on'], { n: r.live.asked, err: r.live.errors ? fmt(T['live.err'], { e: r.live.errors }) : '' }) + (r.live.limited ? ' ' + fmt(T['live.limited'], { m: H.MAX_LIVE }) : ''));
    else if (r.verdict !== 'empty') meta.push(L.liveOff);
    if (r.skipped.length) meta.push(fmt(T.skipped, { n: r.skipped.length, line: r.skipped[0].line }));
    $('vdetail').textContent = meta.join('\n');
    var box = $('findings'); box.textContent = '';
    var shown = r.findings.filter(function (f) { return f.level !== 'ok'; }), fine = r.findings.filter(function (f) { return f.level === 'ok'; });
    shown.forEach(function (f) { box.appendChild(card(f)); });
    if (fine.length) {
      var d = el('details', 'fine'); d.appendChild(el('summary', null, fmt(L.showAll, { n: fine.length })));
      fine.forEach(function (f) { d.appendChild(card(f)); });
      box.appendChild(d);
    }
    var ol = $('steps'); ol.textContent = '';
    $('stepwrap').hidden = !(r.verdict === 'fix' || r.verdict === 'check');
    T.steps.forEach(function (s) { ol.appendChild(el('li', null, s)); });
  }
  function card(f) {
    var T = H.T[lang], w = H.words(f, lang), g = el('div', 'group ' + f.level), top = el('div', 'top');
    top.appendChild(el('span', 'chip ' + f.level, T['lv.' + f.level]));
    top.appendChild(el('span', 'title2', w.title));
    g.appendChild(top);
    if (w.detail) g.appendChild(el('p', null, w.detail));
    w.extra.forEach(function (x) { g.appendChild(el('p', 'extra', x)); });
    if (w.fix) g.appendChild(el('p', 'fixline', w.fix));
    return g;
  }

  function current() {
    var t = $('zone').value;
    if (!t.trim()) { $('msg').textContent = UI[lang].empty; return null; }
    $('msg').textContent = '';
    var d = $('domain').value.trim();
    return H.analyze(t, { domain: d || null });
  }
  function check() { var r = current(); if (!r) return; last = r; render(r); $('out').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function checkLive() {
    if (busy) return;
    var r = current(); if (!r) return;
    busy = true; $('live').disabled = true; $('msg').textContent = UI[lang].checking;
    H.live(r, window.fetch.bind(window)).then(function (res) {
      last = res; render(res); $('msg').textContent = '';
      $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, function (e) { $('msg').textContent = String(e && e.message || e); }).then(function () { busy = false; $('live').disabled = false; });
  }

  $('go').addEventListener('click', check);
  $('live').addEventListener('click', checkLive);
  $('clear').addEventListener('click', function () { $('zone').value = ''; $('domain').value = ''; $('out').hidden = true; last = null; $('zone').focus(); });
  $('btn-en').addEventListener('click', function () { lang = 'en'; applyLang(); });
  $('btn-es').addEventListener('click', function () { lang = 'es'; applyLang(); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { $('zone').value = H.DEMOS[b.getAttribute('data-demo')]; $('domain').value = ''; check(); });
  });
  var ta = $('zone');
  ta.addEventListener('dragover', function (e) { e.preventDefault(); ta.classList.add('over'); });
  ta.addEventListener('dragleave', function () { ta.classList.remove('over'); });
  ta.addEventListener('drop', function (e) {
    e.preventDefault(); ta.classList.remove('over');
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { $('msg').textContent = 'Max 2 MB'; return; }
    var rd = new FileReader();
    rd.onload = function () { ta.value = String(rd.result); check(); };
    rd.readAsText(f);
  });
  applyLang();
})();
