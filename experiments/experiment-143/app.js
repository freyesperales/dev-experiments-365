/* Mirilla — browser demo. Everything runs here; the page forbids itself any network request (CSP connect-src 'none'). */
(function () {
  'use strict';
  var M = window.Mirilla, COUNT = Object.keys(M.REPORTED).length;
  var UI = {
    en: {
      hook: 'An extension that reads every page also reads your AI chats, your mail and your bank. Open your browser\'s settings file and see which ones can, which appear in published reports, and what to do with each.',
      oneTitle: 'Open your browser\'s settings file', oneHelp: 'It holds the list of extensions, what each may read and whether it is switched on. Choose the file or drop it here.',
      oneNote: 'In the Windows file window you can paste the path as it is. If you use several profiles, open chrome://version or edge://version and look at "Profile path". Only the extensions part is read; the rest of the file is ignored.',
      fileLabel: 'Choose the settings file', folderLabel: 'Add the Extensions folder',
      folderHelp: 'The folder is optional. It is next to the file and shows whether any extension removes protections from the sites you open. If the browser will not open it there, copy it to your desktop first.',
      pasteTitle: 'No access to that file? Paste a manifest.json or a list of IDs', pasteHelp: 'In chrome://extensions, turn on Developer mode, select the whole page and copy it. With IDs alone, only the published reports can be checked.',
      ownLabel: 'Your bank, your shop, your customer panel', ownHelp: 'Optional. Write their addresses to see which extensions reach them.',
      try: 'Or try invented settings:', dOffice: 'An office computer', dLimited: 'Limited to a click', clear: 'Clear',
      private: 'Nothing leaves this page: it forbids itself any network request, and it stores nothing.',
      loaded: function (a, b) { return 'Extensions read: ' + a + (b ? ' (' + b + ' with their folder)' : ''); }, reading: 'Reading…',
      copy: 'Copy', copied: 'Copied', failed: 'Select and copy by hand', sources: 'Reports used',
      limits: 'Limits: it shows what an extension can do, not what it does. The list has ' + COUNT + ' IDs from published reports, compiled on ' + M.LIST_DATE + ': not being in it does not prove that an extension is safe. Firefox and Safari are not covered.'
    },
    es: {
      hook: 'Una extensión que lee todas las páginas también lee tus chats de IA, tu correo y tu banco. Abre el archivo de ajustes de tu navegador y mira cuáles pueden, cuáles aparecen en informes publicados y qué hacer con cada una.',
      oneTitle: 'Abre el archivo de ajustes de tu navegador', oneHelp: 'Ahí está la lista de extensiones, lo que cada una puede leer y si está encendida. Elige el archivo o suéltalo aquí.',
      oneNote: 'En la ventana de archivos de Windows puedes pegar la ruta tal cual. Si usas varios perfiles, abre chrome://version o edge://version y mira «Ruta de perfil». Solo se lee la parte de las extensiones; el resto del archivo se ignora.',
      fileLabel: 'Elegir el archivo de ajustes', folderLabel: 'Agregar la carpeta Extensions',
      folderHelp: 'La carpeta es opcional. Está junto al archivo y muestra si alguna extensión quita protecciones a los sitios que abres. Si el navegador no la abre ahí, cópiala antes al escritorio.',
      pasteTitle: '¿No llegas a ese archivo? Pega un manifest.json o una lista de identificadores', pasteHelp: 'En chrome://extensions, activa el Modo de desarrollador, selecciona toda la página y cópiala. Con solo los identificadores se pueden revisar los informes publicados, nada más.',
      ownLabel: 'Tu banco, tu tienda, tu panel de clientes', ownHelp: 'Opcional. Escribe sus direcciones para ver qué extensiones llegan a ellos.',
      try: 'O prueba con ajustes inventados:', dOffice: 'Un computador de oficina', dLimited: 'Limitadas a un clic', clear: 'Limpiar',
      private: 'Nada sale de esta página: se prohíbe a sí misma cualquier petición de red, y no guarda nada.',
      loaded: function (a, b) { return 'Extensiones leídas: ' + a + (b ? ' (' + b + ' con su carpeta)' : ''); }, reading: 'Leyendo…',
      copy: 'Copiar', copied: 'Copiado', failed: 'Selecciónalo y cópialo a mano', sources: 'Informes usados',
      limits: 'Límites: muestra lo que una extensión puede hacer, no lo que hace. La lista tiene ' + COUNT + ' identificadores de informes publicados, reunidos el ' + M.LIST_DATE + ': no estar en ella no prueba que una extensión sea segura. No cubre Firefox ni Safari.'
    }
  };
  var SOURCES = [
    ['OX Security', 'https://www.ox.security/blog/malicious-chrome-extensions-steal-chatgpt-deepseek-conversations/'],
    ['Microsoft', 'https://www.microsoft.com/en-us/security/blog/2026/03/05/malicious-ai-assistant-extensions-harvest-llm-chat-histories/'],
    ['Koi Security (Nudge Security)', 'https://www.nudgesecurity.com/post/vpn-adblock-extensions-harvest-and-exfiltrate-ai-chat-conversations'],
    ['Akamai 2026-02', 'https://www.akamai.com/blog/security-research/aiframe-fake-ai-assistant-extensions-targeting-260000-chrome-users-via-injected-iframes'],
    ['Akamai 2026-09', 'https://www.akamai.com/blog/security-research/when-productivity-extensions-become-attack-platforms'],
    ['SecurityScorecard', 'https://securityscorecard.com/resources/research/the-ai-browser-extension-boom-security-findings-from-1000-ai-chrome-extensions/']
  ];
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var settings = [], folder = [], error = '', timer = null, turn = 0;
  var CLS = { remove: 'off', limit: 'limit', check: 'check', info: '', ok: 'on' }, VCLS = { remove: 'off', limit: 'off', check: 'check', partial: 'check', ok: 'on' };

  function copyBox(text) {
    var u = UI[lang], box = el('div', 'batch'), pre = el('pre', null, text), b = el('button', null, u.copy); b.type = 'button';
    b.addEventListener('click', function () {
      var no = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = u.failed; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { b.textContent = u.copied; }, no); else no();
    });
    box.appendChild(pre); box.appendChild(b); return box;
  }
  function table(r) {
    var t = M.T[lang], groups = Object.keys(t.groups).filter(function (g) { return g !== 'own' || r.sites.length; });
    var wrap = el('div', 'scroll'), tb = el('table'), h = el('thead'), row = el('tr'), body = el('tbody');
    wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', t.name);
    [t.name].concat(groups.map(function (g) { return t.groups[g]; })).forEach(function (x) { var c = el('th', null, x); c.scope = 'col'; row.appendChild(c); });
    h.appendChild(row); tb.appendChild(h);
    r.extensions.forEach(function (e) {
      var tr = el('tr'), n = el('th', null, M.label(e, lang) + (e.enabled === false ? ' (' + t.off + ')' : '')); n.scope = 'row'; tr.appendChild(n);
      groups.forEach(function (g) { var v = e.enabled === false ? 'no' : e.reach[g]; tr.appendChild(el('td', v === '?' ? 'no' : v, t.reach[v])); });
      body.appendChild(tr);
    });
    tb.appendChild(body); wrap.appendChild(tb); return wrap;
  }
  function card(e) {
    var t = M.T[lang], c = el('article', 'item ' + CLS[e.level]), top = el('div', 'top');
    top.appendChild(el('span', 'chip', t.level[e.level])); top.appendChild(el('span', 'name', M.label(e, lang) + (e.version ? ' ' + e.version : ''))); c.appendChild(top);
    e.findings.forEach(function (f) {
      var x = M.text(f, lang), p = el('p'); p.appendChild(el('strong', null, x.title + '. ')); p.appendChild(document.createTextNode(x.why)); c.appendChild(p);
      if (x.fix) c.appendChild(el('p', 'fix', x.fix));
    });
    if (e.id) c.appendChild(el('p', 'proof', e.id)); return c;
  }
  function draw() {
    var u = UI[lang], t = M.T[lang], out = $('out'); document.documentElement.lang = lang;
    ['hook', 'one-title', 'one-help', 'one-note', 'file-label', 'folder-label', 'folder-help', 'paste-title', 'paste-help', 'own-label', 'own-help', 'try', 'd-office', 'd-limited', 'clear', 'private', 'limits'].forEach(function (id) {
      $(id).textContent = u[id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); })];
    });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en')); $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    var p = M.readText($('paste').value), inFile = p.kind === 'settings';
    var list = M.merge(settings.concat(inFile ? p.list : []), folder.concat(inFile ? [] : p.list));
    var err = error || (/^(unknown|nosettings)$/.test(p.kind) ? p.kind : '') || (inFile && !list.length ? 'none' : '');
    $('error').textContent = err ? t.error[err] : ''; out.textContent = '';
    $('loaded').textContent = settings.length || folder.length ? u.loaded(list.length, list.filter(function (e) { return e.folder; }).length) : '';
    var r = M.analyze(list, $('own').value), vt = t.verdict[r.verdict];
    out.classList.toggle('hidden', !vt); if (!vt) return;
    var v = el('div', 'verdict ' + VCLS[r.verdict]); v.setAttribute('role', 'status'); v.appendChild(el('strong', null, vt[0])); v.appendChild(el('p', null, vt[1]));
    if (r.known) v.appendChild(el('p', null, t.count(r.readChats, r.active))); out.appendChild(v);
    if (r.known && !r.stateSeen) out.appendChild(el('p', 'facts', t.nostate));
    out.appendChild(table(r));
    var s = M.steps(r, lang); if (s.length) { out.appendChild(el('h2', null, t.steps)); var ol = el('ol'); s.forEach(function (x) { ol.appendChild(el('li', null, x)); }); out.appendChild(ol); }
    var m = M.message(r, lang); if (m) { out.appendChild(el('h2', null, t.message)); out.appendChild(copyBox(m)); }
    out.appendChild(el('h2', null, t.cards)); r.extensions.forEach(function (e) { out.appendChild(card(e)); });
    var pol = M.policy(r); if (pol) { out.appendChild(el('h2', null, t.policy)); out.appendChild(el('p', null, t.policyText)); if (pol.debug) out.appendChild(el('p', null, t.policyDebug)); out.appendChild(copyBox(pol.json)); }
    var src = el('p', 'facts', u.sources + ': ');
    SOURCES.forEach(function (x, i) { if (i) src.appendChild(document.createTextNode(' · ')); var a = el('a', null, x[0]); a.href = x[1]; a.rel = 'noreferrer'; src.appendChild(a); }); out.appendChild(src);
  }
  function later() { clearTimeout(timer); timer = setTimeout(draw, 250); }
  async function openFile(f) {
    var me = ++turn, raw = '', x; error = ''; $('loaded').textContent = UI[lang].reading;
    try { raw = await f.text(); x = M.readText(raw); } catch (e) { x = { list: [], kind: 'unknown' }; }
    if (me !== turn) return;
    settings = [];
    if (x.kind === 'settings') { settings = x.list; if (!x.list.length) error = 'none'; }
    else if (x.kind === 'manifest' || x.kind === 'ids') $('paste').value = raw;
    else error = x.kind === 'empty' ? 'unknown' : x.kind;
    draw();
  }
  async function openFolder(files) {
    var me = ++turn; error = ''; $('loaded').textContent = UI[lang].reading;
    var l = await M.readFiles(files.filter(function (f) { return /\.json$/i.test(f.name); }).map(function (f) { return { path: f.webkitRelativePath || f.name, size: f.size, read: function () { return f.text(); } }; }));
    if (me !== turn) return; folder = l; if (!l.length) error = 'none'; draw();
  }
  $('file').addEventListener('change', function () { var f = this.files[0]; if (f) openFile(f).then(function () { $('file').value = ''; }); });
  $('folder').addEventListener('change', function () { var l = Array.prototype.slice.call(this.files); if (l.length) openFolder(l).then(function () { $('folder').value = ''; }); });
  ['dragover', 'dragleave', 'drop'].forEach(function (n) {
    window.addEventListener(n, function (e) { e.preventDefault(); $('drop').classList.toggle('over', n === 'dragover'); if (n === 'drop' && e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]); });
  });
  $('paste').addEventListener('input', later); $('own').addEventListener('input', later);
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); }); $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  function set(d) { turn++; error = ''; folder = []; settings = d ? M.readText(d.text).list : []; $('paste').value = ''; $('own').value = d ? d.sites : ''; draw(); }
  $('clear').addEventListener('click', function () { set(null); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-demo]'), function (b) { b.addEventListener('click', function () { set(M.DEMOS[b.getAttribute('data-demo')]); }); });
  draw();
})();
