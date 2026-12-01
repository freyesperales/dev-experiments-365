'use strict';
// Browser front end for Polizón. Files are read locally with FileReader and
// everything is rendered with textContent: pasted code is never run or parsed as HTML.
(function () {
  var P = window.Polizon;
  var UI = {
    en: {
      hook: 'Think your WordPress site was broken into? Paste or drop a file list, your .htaccess or .user.ini, the theme\'s functions.php or the user list. See where an intruder could be hiding so they can come back, and the order to clean it so it does not rebuild itself.',
      label: 'Files, settings, code or users', how: 'What can I paste, and how do I get it?',
      how1: 'File list: in your hosting\'s terminal, in the folder with wp-config.php: find . -type f -printf "%TY-%Tm-%Td %TH:%TM %p\\n"  (or just find . -type f, or ls -laR).',
      how2: 'Files: drop .htaccess, .user.ini, functions.php or any suspicious PHP file here, or use "Choose files". Several at once is fine.',
      how3: 'Several files in one paste: head -n 100000 .htaccess .user.ini wp-content/themes/*/functions.php',
      how4: 'Users: wp user list --fields=ID,user_login,user_email,user_registered,roles --format=csv',
      how5: 'No terminal? Your hosting\'s file manager can download .htaccess and functions.php; open them and paste here.',
      go: 'Look for stowaways', choose: 'Choose files', clear: 'Clear', try: 'Try an example:',
      d1: 'Infected site', d2: 'Hidden admin', d3: 'Redirect only visitors see', d4: 'Clean site',
      private: 'Runs only in your browser. This page blocks its own network access, so what you paste or drop never leaves your computer. It only reads files; it never changes anything on your site.',
      found: 'What we found', cleanup: 'Cleanup order (do it in one pass, or it rebuilds itself)', next: 'Next read-only checks',
      loaded: 'Files loaded: ', plus: 'plus the text box',
      foot1: 'Polizón looks for the shapes attackers leave behind; it is not an antivirus. A clean result does not prove a site is clean, and a finding is a lead for a person to read, not a verdict. The cleanup order follows Sucuri\'s write-up of the self-healing SC malware (30 Sep 2026) and WordPress\'s "My site was hacked" guide.'
    },
    es: {
      hook: '¿Crees que entraron a tu WordPress? Pega o arrastra una lista de archivos, tu .htaccess o .user.ini, el functions.php del tema o la lista de usuarios. Ve dónde puede esconderse un intruso para volver, y el orden de limpieza para que no se reconstruya.',
      label: 'Archivos, ajustes, código o usuarios', how: '¿Qué puedo pegar y cómo lo saco?',
      how1: 'Lista de archivos: en la terminal del hosting, en la carpeta de wp-config.php: find . -type f -printf "%TY-%Tm-%Td %TH:%TM %p\\n"  (o solo find . -type f, o ls -laR).',
      how2: 'Archivos: arrastra aquí .htaccess, .user.ini, functions.php o cualquier PHP sospechoso, o usa «Elegir archivos». Varios a la vez sirve.',
      how3: 'Varios archivos en un solo pegado: head -n 100000 .htaccess .user.ini wp-content/themes/*/functions.php',
      how4: 'Usuarios: wp user list --fields=ID,user_login,user_email,user_registered,roles --format=csv',
      how5: '¿Sin terminal? El administrador de archivos del hosting deja descargar .htaccess y functions.php; ábrelos y pégalos aquí.',
      go: 'Buscar polizones', choose: 'Elegir archivos', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'Sitio infectado', d2: 'Administrador oculto', d3: 'Redirección que solo ven los visitantes', d4: 'Sitio limpio',
      private: 'Funciona solo en tu navegador. Esta página se bloquea a sí misma el acceso a la red, así que lo que pegas o arrastras nunca sale de tu computador. Solo lee; nunca cambia nada en tu sitio.',
      found: 'Qué encontramos', cleanup: 'Orden de limpieza (de una sola vez, o se reconstruye)', next: 'Siguientes comprobaciones (solo lectura)',
      loaded: 'Archivos cargados: ', plus: 'más el cuadro de texto',
      foot1: 'Polizón busca las formas que dejan los atacantes; no es un antivirus. Un resultado limpio no prueba que el sitio esté limpio, y un hallazgo es una pista para que la lea una persona, no un veredicto. El orden de limpieza sigue el análisis de Sucuri sobre el malware autorreparable SC (30-09-2026) y la guía «Mi sitio fue hackeado» de WordPress.'
    }
  };
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'es' ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var input = $('input'), dropped = [], last = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en')); $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t; });
    showLoaded();
    if (last) render(last);
  }
  function showLoaded() {
    var p = $('loaded');
    p.hidden = !dropped.length;
    if (dropped.length) p.textContent = UI[lang].loaded + dropped.map(function (d) { return d.name; }).join(', ') + (input.value.trim() ? ' · ' + UI[lang].plus : '');
  }

  function render(r) {
    var w = P.words(lang);
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + (r.verdict === 'empty' ? '' : r.verdict);
    $('vtext').textContent = P.verdictText(r, lang);
    $('vread').textContent = w.read + ': ' + r.stats.inputs.map(function (x) { return x.name + ' (' + w['k.' + x.kind] + ')'; }).join(', ');
    var box = $('findings'); box.textContent = '';
    r.findings.forEach(function (f) {
      var tx = P.finding(f, lang);
      var g = el('div', 'group ' + f.level);
      var top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level]));
      top.appendChild(el('span', 'title', tx.title));
      if (f.src) top.appendChild(el('span', 'src', f.src));
      g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (f.items.length) {
        var ul = el('ul', 'items');
        f.items.slice(0, 30).forEach(function (i) { ul.appendChild(el('li', null, i)); });
        if (f.items.length > 30) ul.appendChild(el('li', null, '… +' + (f.items.length - 30)));
        g.appendChild(ul);
      }
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      box.appendChild(g);
    });
    var ol = $('cleanup'); ol.textContent = '';
    $('cleanup-s').hidden = !r.cleanup.length;
    r.cleanup.forEach(function (k) { ol.appendChild(el('li', null, w['c.' + k])); });
    var nx = $('next'); nx.textContent = '';
    r.next.forEach(function (k) { var li = el('li'); li.appendChild(el('code', null, w['n.' + k])); nx.appendChild(li); });
  }
  function go() {
    var parts = dropped.slice();
    if (input.value.trim()) parts.push({ name: null, text: input.value });
    last = P.analyze(parts);
    render(last);
  }
  function readFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    var pending = files.length;
    files.forEach(function (f) {
      if (f.size > 4 * 1024 * 1024) { pending--; return; }
      var fr = new FileReader();
      fr.onload = function () {
        dropped = dropped.filter(function (d) { return d.name !== (f.webkitRelativePath || f.name); });
        dropped.push({ name: f.webkitRelativePath || f.name, text: String(fr.result) });
        if (--pending === 0) { showLoaded(); go(); }
      };
      fr.onerror = function () { if (--pending === 0) { showLoaded(); go(); } };
      fr.readAsText(f);
    });
  }

  $('go').addEventListener('click', go);
  $('clear').addEventListener('click', function () { dropped = []; input.value = ''; $('file').value = ''; showLoaded(); $('out').hidden = true; last = null; input.focus(); });
  $('file').addEventListener('change', function (e) { readFiles(e.target.files); });
  ['dragenter', 'dragover'].forEach(function (ev) { input.addEventListener(ev, function (e) { e.preventDefault(); input.classList.add('drag'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { input.addEventListener(ev, function () { input.classList.remove('drag'); }); });
  input.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); readFiles(e.dataTransfer.files); } });
  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { dropped = []; showLoaded(); input.value = P.DEMOS[b.getAttribute('data-demo')]; go(); });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') go(); });
  setLang(lang);
})();
