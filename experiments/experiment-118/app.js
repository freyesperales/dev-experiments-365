'use strict';
// Browser front end for Cuarentena. Everything is rendered with textContent:
// the pasted files are never parsed as HTML and never sent anywhere.
(function () {
  var C = window.Cuarentena;
  var UI = {
    en: {
      hook: 'A bad version of a package is usually pulled within hours or days. If your project waits before it takes a new version, you are not there when it happens. Paste your config files and see how long each tool really waits: npm counts in days, pnpm in minutes, Bun in seconds, and a number copied from one to another changes meaning.',
      s1: '1. Paste your config files, or open them',
      how: 'Which files, and where are they?',
      how1: 'In the folder of your project: .npmrc, package.json, pnpm-workspace.yaml, .yarnrc.yml, bunfig.toml, uv.toml, pyproject.toml, pip.conf, composer.json, renovate.json and .github/dependabot.yml. Open the ones you have; files that begin with a dot may be hidden in your file explorer.',
      how2: 'To paste several, put a line with the name before each one: === .npmrc ===. A single file is recognised without it.',
      how3: 'From a terminal: node cuarentena.js --dir . reads the files it knows in that folder.',
      open: 'Open files', dayslabel: 'Days you want to wait:',
      go: 'Read the files', clear: 'Clear', try: 'Try an example:',
      d1: 'npm with a line copied from pnpm', d2: 'Units mixed up', d3: 'PHP and Python', d4: 'A careful project',
      private: 'Runs only in your browser. This page blocks its own network access, so what you paste never leaves your computer. Keys are shown shortened.',
      samenote: 'Choose the days above; each line is written in the unit that tool expects.',
      copy: 'Copy', copied: 'Copied', read: 'Files read', unitword: 'unit',
      foot1: 'Cuarentena reads the text you give it. It cannot see your user-level config (~/.npmrc, the global pnpm config.yaml), environment variables, command-line flags or the version you actually run, and any of those can change the result. Setting names, units and defaults were read from the documentation or source code of npm 12.2.3, pnpm, Yarn 4.19.0, Bun, uv, pip 26.3, Composer, Renovate and Dependabot on 2026-12-04; they change between versions. A waiting period lowers the risk of installing a version that is later pulled; it does not make a package safe. A clean result here is not a security audit.'
    },
    es: {
      hook: 'Una versión mala de un paquete suele retirarse a las horas o días de publicarse. Si tu proyecto espera antes de aceptar una versión nueva, no estás ahí cuando ocurre. Pega tus archivos de configuración y mira cuánto espera de verdad cada herramienta: npm cuenta en días, pnpm en minutos, Bun en segundos, y un número copiado de una a otra cambia de significado.',
      s1: '1. Pega tus archivos de configuración o ábrelos',
      how: '¿Qué archivos son y dónde están?',
      how1: 'En la carpeta de tu proyecto: .npmrc, package.json, pnpm-workspace.yaml, .yarnrc.yml, bunfig.toml, uv.toml, pyproject.toml, pip.conf, composer.json, renovate.json y .github/dependabot.yml. Abre los que tengas; los que empiezan con punto pueden estar ocultos en tu explorador de archivos.',
      how2: 'Para pegar varios, pon una línea con el nombre antes de cada uno: === .npmrc ===. Un archivo solo se reconoce sin eso.',
      how3: 'Desde una terminal: node cuarentena.js --dir . lee los archivos que conoce en esa carpeta.',
      open: 'Abrir archivos', dayslabel: 'Días que quieres esperar:',
      go: 'Leer los archivos', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'npm con una línea copiada de pnpm', d2: 'Unidades mezcladas', d3: 'PHP y Python', d4: 'Un proyecto cuidadoso',
      private: 'Funciona solo en tu navegador. Esta página se bloquea a sí misma el acceso a la red, así que lo que pegas nunca sale de tu computador. Las claves se muestran recortadas.',
      samenote: 'Elige los días arriba; cada línea va escrita en la unidad que espera esa herramienta.',
      copy: 'Copiar', copied: 'Copiado', read: 'Archivos leídos', unitword: 'unidad',
      foot1: 'Cuarentena lee el texto que le das. No puede ver tu configuración de usuario (~/.npmrc, el config.yaml global de pnpm), las variables de entorno, las opciones de la línea de comandos ni la versión que usas de verdad, y cualquiera de ellas puede cambiar el resultado. Los nombres de los ajustes, las unidades y los valores por defecto se leyeron en la documentación o el código de npm 12.2.3, pnpm, Yarn 4.19.0, Bun, uv, pip 26.3, Composer, Renovate y Dependabot el 04-12-2026; cambian entre versiones. Un periodo de espera baja el riesgo de instalar una versión que después se retira; no vuelve seguro a un paquete. Un resultado limpio aquí no es una auditoría de seguridad.'
    }
  };
  var UNITS = { en: { days: 'days', minutes: 'minutes', seconds: 'seconds', duration: 'duration with unit', 'ISO 8601': 'ISO 8601 (P7D)' }, es: { days: 'días', minutes: 'minutos', seconds: 'segundos', duration: 'duración con unidad', 'ISO 8601': 'ISO 8601 (P7D)' } };
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'es' ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var input = $('input'), last = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function days() { return parseInt($('days').value, 10) || 7; }

  function copyButton(text) {
    var b = el('button', null, UI[lang].copy); b.type = 'button';
    b.addEventListener('click', function () {
      var done = function () { b.textContent = UI[lang].copied; setTimeout(function () { b.textContent = UI[lang].copy; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    });
    return b;
  }

  function renderSame() {
    var w = C.words(lang), box = $('same');
    $('sametitle').textContent = w.same + ' (' + C.human(days(), lang) + ')';
    box.textContent = '';
    C.lines(days()).forEach(function (l) {
      var row = el('div', 'linebox'), who = el('div', 'who', C.NAME[l.tool]);
      who.appendChild(el('small', null, l.file + (l.note ? ' · ' + l.note : '')));
      var mid = el('div'); mid.appendChild(el('pre', null, l.text)); mid.appendChild(el('div', 'unit', UI[lang].unitword + ': ' + (UNITS[lang][l.unit] || l.unit)));
      row.appendChild(who); row.appendChild(mid); row.appendChild(copyButton(l.text));
      box.appendChild(row);
    });
  }

  function render(r) {
    var w = C.words(lang);
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + (r.verdict === 'empty' ? '' : r.verdict);
    $('vtext').textContent = C.verdictText(r, lang);
    var has = !r.error;
    $('filesread').hidden = $('tabletitle').hidden = $('findtitle').hidden = !has;
    $('wait').parentNode.hidden = !has || !r.layers.length;
    $('tabletitle').hidden = !has || !r.layers.length;
    var body = $('wait').querySelector('tbody'), box = $('results');
    body.textContent = ''; box.textContent = '';
    if (!has) return;
    $('filesread').textContent = UI[lang].read + ': ' + r.files.map(function (f) { return f.name + (f.read ? '' : ' (' + w.notread + ')'); }).join(', ');
    $('tabletitle').textContent = w.table; $('findtitle').textContent = w.findings;
    $('th1').textContent = w.tool; $('th2').textContent = w.setting; $('th3').textContent = w.written; $('th4').textContent = w.means;
    r.layers.forEach(function (L) {
      var tr = el('tr'), trap = r.findings.some(function (f) { return f.id === 'unit_trap' && f.tool === L.tool && f.file === L.file; });
      var short = r.findings.some(function (f) { return f.id === 'wait_short' && f.tool === L.tool && f.file === L.file; });
      tr.appendChild(el('td', null, C.NAME[L.tool]));
      tr.appendChild(el('td', 'm', L.setting));
      tr.appendChild(el('td', 'm', L.raw === null || L.raw === undefined ? '—' : String(L.raw)));
      tr.appendChild(el('td', 'means ' + (trap ? 'trap' : short ? 'short' : L.state), C.layerMeans(L, lang)));
      body.appendChild(tr);
    });
    r.findings.forEach(function (f) {
      var tx = C.finding(f, lang, days()), g = el('div', 'group ' + f.level), top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level]));
      top.appendChild(el('span', 'title', tx.title));
      if (f.file) top.appendChild(el('span', 'src', f.file));
      g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (tx.items.length) { var ul = el('ul', 'items'); tx.items.slice(0, 20).forEach(function (i) { ul.appendChild(el('li', null, i)); }); g.appendChild(ul); }
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      box.appendChild(g);
    });
  }

  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en')); $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t; });
    renderSame();
    if (last) render(last);
  }
  function run() {
    last = C.analyze(input.value, { days: days() });
    render(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function readFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    var parts = new Array(files.length), left = files.length;
    files.forEach(function (file, i) {
      var fr = new FileReader();
      fr.onload = function () { parts[i] = '=== ' + file.name + ' ===\n' + String(fr.result || '') + '\n'; if (--left === 0) { input.value = (input.value.trim() ? input.value.replace(/\s*$/, '\n\n') : '') + parts.join('\n'); run(); } };
      fr.onerror = function () { parts[i] = ''; if (--left === 0) run(); };
      fr.readAsText(file);
    });
  }

  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  $('go').addEventListener('click', run);
  $('clear').addEventListener('click', function () { input.value = ''; last = null; $('out').hidden = true; input.focus(); });
  $('file').addEventListener('change', function (e) { readFiles(e.target.files); e.target.value = ''; });
  $('days').addEventListener('change', function () { renderSame(); if (last) { last.days = days(); render(last); } });
  input.addEventListener('dragover', function (e) { e.preventDefault(); input.classList.add('drag'); });
  input.addEventListener('dragleave', function () { input.classList.remove('drag'); });
  input.addEventListener('drop', function (e) { e.preventDefault(); input.classList.remove('drag'); if (e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = C.DEMOS[b.getAttribute('data-demo')]; run(); });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run(); });

  setLang(lang);
})();
