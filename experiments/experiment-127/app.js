'use strict';
// Browser front end for Membrete. Everything is rendered with textContent, and
// the logo preview is drawn from the parsed file only after the checks pass the
// "no script, no outside reference" rules, inside an <img> (which never runs
// scripts or loads outside resources).
(function () {
  var M = window.Membrete;
  var UI = {
    en: {
      hook: 'Will Gmail show your logo next to your emails? Drop your BIMI logo (SVG) or the certificate file (PEM), or type your domain. Membrete checks the logo against the SVG Tiny PS profile and Gmail\'s rules, repairs the usual export problems, and reads your BIMI and DMARC records.',
      label: 'Logo (SVG), certificate (PEM) or a BIMI/DMARC record', drop: 'or drop a .svg, .svgz or .pem file here', pick: 'Choose a file',
      how: 'Where do I get these?',
      how1: 'The logo: the .svg your designer exported (Illustrator: Save As, SVG, profile "SVG Tiny 1.2"). If it is already published, open the l= address of your BIMI record and save the file.',
      how2: 'The certificate: the .pem file your certificate authority sent with your VMC or CMC, or the one at the a= address of your BIMI record.',
      how3: 'The domain: what comes after @ in your email address.',
      go: 'Check', try: 'Try an example:', d1: 'Illustrator export', d2: 'CSS classes', d3: 'Bitmap inside', d4: 'Ready logo', d5: 'DMARC pct=50',
      dom: 'Your domain', ask: 'Check DNS', asking: 'Asking…', sel: 'Selector',
      askhint: 'Asks public DNS for default._bimi.your-domain and the DMARC record (and the main domain\'s, for a subdomain). The logo and certificate those records point to cannot be downloaded from this page (browsers block it); open the addresses shown and drop the files above, or use the command line.',
      private: 'Your files never leave your browser. "Check DNS" sends only record names to Cloudflare\'s public DNS (or Google\'s if Cloudflare fails), as any mail server does.',
      found: 'What we found', fixh: 'Repair', fixd: 'Changes that do not alter the drawing: version and baseProfile, x/y, title and description, width/height for a square viewBox, CSS classes and style="…" into attributes, comments, DOCTYPE and editor data. Anything else stays listed for you.',
      company: 'Company name for <title>', dorepair: 'Repair the logo', download: 'Download the repaired SVG', copy: 'Copy', copied: 'Copied',
      changes: 'What changed', still: 'After the repair', preview: 'Preview (as drawn by your browser)', previewNo: 'No preview: the file has parts that are not allowed.',
      logoIn: 'Logo inside the certificate', dnsh: 'DNS records', open: 'Open',
      foot1: 'Checks every element and attribute against the official SVG Tiny PS schema of the BIMI Group (draft-svg-tiny-ps-abrotman-13), plus Gmail\'s rules (at least 96 × 96 pixels in absolute units, 32 KB, no text, solid background), reads the logo out of a VMC/CMC certificate (RFC 3709 logotype data), checks the certificate dates and order, and reads the BIMI record (draft-brand-indicators-for-message-identification-15) and DMARC policy (RFC 9989). It cannot tell whether a certificate authority will accept your trademark, and it does not verify certificate signatures.'
    },
    es: {
      hook: '¿Gmail mostrará tu logo junto a tus correos? Arrastra tu logo BIMI (SVG) o el archivo del certificado (PEM), o escribe tu dominio. Membrete revisa el logo según el perfil SVG Tiny PS y las reglas de Gmail, repara los problemas típicos de exportación y lee tus registros BIMI y DMARC.',
      label: 'Logo (SVG), certificado (PEM) o un registro BIMI/DMARC', drop: 'o arrastra aquí un archivo .svg, .svgz o .pem', pick: 'Elegir archivo',
      how: '¿De dónde saco esto?',
      how1: 'El logo: el .svg que exportó tu diseñador (Illustrator: Guardar como, SVG, perfil «SVG Tiny 1.2»). Si ya está publicado, abre la dirección l= de tu registro BIMI y guarda el archivo.',
      how2: 'El certificado: el archivo .pem que te mandó la autoridad certificadora con tu VMC o CMC, o el de la dirección a= de tu registro BIMI.',
      how3: 'El dominio: lo que va después de la @ en tu correo.',
      go: 'Revisar', try: 'Prueba un ejemplo:', d1: 'Exportado de Illustrator', d2: 'Clases CSS', d3: 'Imagen de píxeles adentro', d4: 'Logo listo', d5: 'DMARC pct=50',
      dom: 'Tu dominio', ask: 'Revisar el DNS', asking: 'Consultando…', sel: 'Selector',
      askhint: 'Pregunta al DNS público por default._bimi.tu-dominio y por el registro DMARC (y el del dominio principal, si es un subdominio). El logo y el certificado a los que apuntan esos registros no se pueden descargar desde esta página (el navegador lo bloquea): abre las direcciones que aparecen y arrastra los archivos arriba, o usa la línea de comandos.',
      private: 'Tus archivos no salen de tu navegador. «Revisar el DNS» envía solo nombres de registros al DNS público de Cloudflare (o al de Google si Cloudflare falla), como hace cualquier servidor de correo.',
      found: 'Qué encontramos', fixh: 'Reparar', fixd: 'Cambios que no alteran el dibujo: version y baseProfile, x/y, título y descripción, width/height con viewBox cuadrado, clases CSS y style="…" a atributos, comentarios, DOCTYPE y datos del editor. Lo demás queda en la lista para ti.',
      company: 'Nombre de la empresa para <title>', dorepair: 'Reparar el logo', download: 'Descargar el SVG reparado', copy: 'Copiar', copied: 'Copiado',
      changes: 'Qué cambió', still: 'Después de la reparación', preview: 'Vista previa (como lo dibuja tu navegador)', previewNo: 'Sin vista previa: el archivo tiene partes que no están permitidas.',
      logoIn: 'Logo dentro del certificado', dnsh: 'Registros DNS', open: 'Abrir',
      foot1: 'Revisa cada elemento y atributo contra el esquema oficial SVG Tiny PS de BIMI Group (draft-svg-tiny-ps-abrotman-13), más las reglas de Gmail (al menos 96 × 96 píxeles en unidades absolutas, 32 KB, sin texto, fondo sólido); saca el logo de un certificado VMC/CMC (datos de logotipo del RFC 3709), revisa las fechas y el orden de los certificados, y lee el registro BIMI (draft-brand-indicators-for-message-identification-15) y la política DMARC (RFC 9989). No puede saber si una autoridad certificadora aceptará tu marca y no verifica las firmas de los certificados.'
    }
  };
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'es' ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var input = $('input'), lastBytes = null, last = null, repaired = null, previewUrl = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en')); $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t; });
    if (last) render(last);
  }
  function copy(text, btn) {
    var done = function () { btn.textContent = UI[lang].copied; setTimeout(function () { btn.textContent = UI[lang].copy; }, 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
  }
  function findingsBox(list, box) {
    var w = M.words(lang), order = { fix: 0, check: 1, ok: 2, info: 3 };
    list.slice().sort(function (x, y) { return order[x.level] - order[y.level]; }).forEach(function (f) {
      var tx = M.finding(f, lang);
      var g = el('div', 'group ' + f.level);
      var top = el('div', 'top'); top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level])); top.appendChild(el('span', 'title2', tx.title)); g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      box.appendChild(g);
    });
  }
  // A preview only for files with no forbidden element or outside reference.
  function safeForPreview(a) {
    return a && a.doc && !a.findings.some(function (f) { return /^(el\.forbidden|el\.foreign|attr\.external|attr\.event|attr\.hrefext|doc\.entities|doc\.stylesheet|xml\.broken)$/.test(f.key); });
  }
  function showPreview(svgText, a) {
    var box = $('preview'); box.textContent = '';
    if (previewUrl) { var old = previewUrl; setTimeout(function () { URL.revokeObjectURL(old); }, 10000); previewUrl = null; }
    if (!svgText) { box.hidden = true; return; }
    box.hidden = false;
    box.appendChild(el('h3', null, UI[lang].preview));
    if (!safeForPreview(a)) { box.appendChild(el('p', 'hint', UI[lang].previewNo)); return; }
    previewUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
    var row = el('div', 'shapes');
    [['circle', 96], ['square', 96], ['circle', 40]].forEach(function (s) {
      var f = el('figure', 'shape ' + s[0]); var img = el('img'); img.src = previewUrl; img.alt = ''; img.width = s[1]; img.height = s[1];
      f.appendChild(img); f.appendChild(el('figcaption', null, s[1] + ' px')); row.appendChild(f);
    });
    box.appendChild(row);
  }

  function render(state) {
    var w = M.words(lang), all = state.findings.concat(state.dns || []).concat(state.logo ? state.logo.findings : []);
    var v = M.verdictOf(all);
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + v;
    $('vtext').textContent = w['verdict.' + v];
    var kind = state.kind === 'pem' ? 'PEM' : state.kind === 'svg' && state.svg && state.svg.info.bytes ? 'SVG · ' + (state.svg.info.bytes / 1024).toFixed(1) + ' KB' : state.kind === 'dns' ? 'DNS' : '';
    $('vkind').textContent = kind;
    var box = $('findings'); box.textContent = '';
    if (state.dns && state.dns.length) { box.appendChild(el('h3', null, UI[lang].dnsh)); findingsBox(state.dns, box); if (state.links) state.links.forEach(function (u) { var p = el('p', 'hint'); var a = el('a', null, u); a.href = u; a.rel = 'noopener noreferrer'; a.target = '_blank'; p.appendChild(a); box.appendChild(p); }); }
    if (state.findings.length) findingsBox(state.findings, box);
    if (state.logo) { box.appendChild(el('h3', null, UI[lang].logoIn)); findingsBox(state.logo.findings, box); }
    // Repair panel for SVG.
    var canRepair = state.kind === 'svg' && state.svg && state.svg.doc;
    $('fix').hidden = !canRepair;
    if (canRepair && !$('company').value && state.svg.info.title) $('company').value = state.svg.info.title;
    var shown = state.kind === 'svg' ? state.svg : state.logo;
    showPreview(shown && shown.doc ? M.serialize(shown.doc) : null, shown);
    renderRepair();
  }
  function renderRepair() {
    var box = $('fixout'); box.textContent = '';
    $('dl').hidden = !repaired; $('copyfix').hidden = !repaired;
    if (!repaired) return;
    var w = M.words(lang);
    box.appendChild(el('h3', null, UI[lang].changes));
    var ul = el('ul');
    var seen = {};
    repaired.changes.forEach(function (c) { var t = M.finding({ key: c.key, vars: c.vars }, lang).title; if (seen[t]) return; seen[t] = 1; ul.appendChild(el('li', null, t)); });
    box.appendChild(ul);
    var v = M.verdictOf(repaired.analysis.findings);
    var vd = el('div', 'verdict ' + v); vd.appendChild(el('strong', null, UI[lang].still + ': ' + w['verdict.' + v])); box.appendChild(vd);
    findingsBox(repaired.analysis.findings.filter(function (f) { return f.level !== 'ok'; }), box);
    var pre = el('pre', 'code', repaired.svg); box.appendChild(pre);
    showPreview(repaired.svg, repaired.analysis);
  }

  function run(value) {
    repaired = null;
    var r = M.check(value);
    last = { kind: r.kind, findings: r.findings, svg: r.svg || null, logo: r.logo || null, dns: [] };
    render(last);
  }
  function check() { lastBytes = null; run(input.value); }
  function readFile(file) {
    if (!file) return;
    if (file.size > M.LIMITS.input) { input.value = ''; run(''); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var bytes = new Uint8Array(fr.result);
      lastBytes = bytes;
      var gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
      var printable = !gz && !(bytes[0] === 0x89 || bytes[0] === 0xff || (bytes[0] === 0x30 && bytes[1] === 0x82));
      input.value = printable ? new TextDecoder('utf-8').decode(bytes) : '(' + file.name + ', ' + bytes.length + ' bytes)';
      run(bytes);
    };
    fr.readAsArrayBuffer(file);
  }
  function ask() {
    var d = $('dom').value.trim(), sel = $('sel').value.trim() || 'default';
    if (!d) { $('dom').focus(); return; }
    var btn = $('ask'); btn.disabled = true; btn.textContent = UI[lang].asking;
    M.lookup(d, window.fetch.bind(window), { selector: sel }).then(function (res) {
      repaired = null;
      var links = [res.l, res.a].filter(function (u) { return u && /^https:\/\//i.test(u); });
      if (last && input.value.trim()) { last.dns = res.findings; last.links = links; }
      else last = { kind: 'dns', findings: [], dns: res.findings, links: links };
      render(last);
    }).then(function () { btn.disabled = false; btn.textContent = UI[lang].ask; });
  }
  function doRepair() {
    var src = lastBytes || input.value;
    var rep = M.repair(src, { title: $('company').value, lang: lang });
    repaired = rep.ok ? rep : null;
    renderRepair();
  }

  $('go').addEventListener('click', check);
  $('ask').addEventListener('click', ask);
  $('dorepair').addEventListener('click', doRepair);
  $('copyfix').addEventListener('click', function () { if (repaired) copy(repaired.svg, $('copyfix')); });
  $('dl').addEventListener('click', function () {
    if (!repaired) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([repaired.svg], { type: 'image/svg+xml' }));
    a.download = 'logo-bimi.svg'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });
  $('file').addEventListener('change', function (e) { readFile(e.target.files[0]); });
  var dz = $('drop');
  ['dragenter', 'dragover'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
  dz.addEventListener('drop', function (e) { readFile(e.dataTransfer.files[0]); });
  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = M.DEMOS[b.getAttribute('data-demo')]; $('company').value = ''; check(); });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') check(); });
  $('dom').addEventListener('keydown', function (e) { if (e.key === 'Enter') ask(); });
  setLang(lang);
})();
