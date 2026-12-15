'use strict';
// Browser front end for Pregonero. Everything is rendered with textContent:
// option values can hold attacker scripts, and none of it is ever put into the
// page as HTML. No network is used (the page's CSP has no connect-src).
(function () {
  var P = window.Pregonero;
  var UI = {
    en: {
      hook: 'Some WordPress plugins show messages from their vendor\'s server inside your dashboard. In December 2026 two of those feeds were poisoned (Kubio and seven other ExtendThemes plugins on 6 December, Popup Maker on 13 December): an administrator only had to open wp-admin. Paste your plugin list and the options table, and see whether you are exposed, whether the attack already ran, and the safe order to fix it.',
      alert: 'If you run Popup Maker before 1.25.0 or an ExtendThemes plugin (Kubio, Colibri, Mesmerize/Materialis/One Page Express Companion, SiteLeads, iConvert), do not open wp-admin to update it: opening the dashboard is what runs the attack. Use the commands here from your hosting terminal.',
      label: 'Plugin list and/or the wp_options table', how: 'Where do I get these? (read-only, from your hosting terminal or phpMyAdmin)',
      how1: 'The plugin list, without loading plugins or themes:',
      how2: 'The options table, straight from the database (the file can contain your plugins\' API keys: it stays on your computer, this page never uploads it):',
      how3: 'No terminal? phpMyAdmin → your database → the table ending in _options → Export → SQL. Or Tools → Site Health → Info → "Copy site info to clipboard" for the plugin list (only if your plugins are already safe to open the dashboard).',
      how4: 'Paste one or both, in any order, or drop the files. CSV, tab-separated, the WP-CLI table, JSON and SQL dumps are read.',
      pick: 'Choose files', drop: 'or drop plugins.csv, options.tsv or an .sql export here',
      go: 'Check', try: 'Try an example:', d1: 'Exposed plugins', d2: 'Already broken into', d3: 'phpMyAdmin export', d4: 'Clean site',
      private: 'Nothing leaves your browser: this page has no network access at all (its Content Security Policy forbids it).',
      found: 'What we found', plan: 'What to do, in order', copy: 'Copy', copied: 'Copied', download: 'Download the .php file',
      meta: 'Read {p} plugins and {o} options · data as of {d}',
      foot1: 'Checks the 9 plugins named in the ExtendThemes (CSA research note, InfoSec Monkey, WordPress.org closures) and Popup Maker (Wordfence, as reported) incidents, the published indicators (option names, strings, fake plugin folders), cached notices with scripts from any plugin, and active plugins hidden from your list. It is not an antivirus: a clean result means none of these traces, not a clean site.',
      foot2: 'Code, tests and sources:', sources: 'research (RESEARCH.md)'
    },
    es: {
      hook: 'Algunos plugins de WordPress muestran dentro de tu escritorio mensajes que descargan del servidor de su fabricante. En diciembre de 2026 envenenaron dos de esos canales (Kubio y otros siete plugins de ExtendThemes el 6 de diciembre, Popup Maker el 13 de diciembre): bastaba con que un administrador abriera wp-admin. Pega tu lista de plugins y la tabla de opciones y mira si estás expuesto, si el ataque ya ocurrió y el orden seguro para arreglarlo.',
      alert: 'Si usas Popup Maker anterior a la 1.25.0 o un plugin de ExtendThemes (Kubio, Colibri, Mesmerize/Materialis/One Page Express Companion, SiteLeads, iConvert), no abras wp-admin para actualizarlo: abrir el escritorio es lo que ejecuta el ataque. Usa los comandos de esta página desde la terminal de tu hosting.',
      label: 'Lista de plugins y/o la tabla wp_options', how: '¿De dónde saco esto? (solo lectura, desde la terminal del hosting o phpMyAdmin)',
      how1: 'La lista de plugins, sin cargar plugins ni temas:',
      how2: 'La tabla de opciones, directo de la base de datos (el archivo puede tener las claves de API de tus plugins: queda en tu computador, esta página nunca lo sube):',
      how3: '¿Sin terminal? phpMyAdmin → tu base de datos → la tabla que termina en _options → Exportar → SQL. O Herramientas → Salud del sitio → Información → «Copiar la información del sitio» para la lista de plugins (solo si tus plugins ya son seguros para abrir el escritorio).',
      how4: 'Pega una o las dos, en cualquier orden, o arrastra los archivos. Lee CSV, separado por tabulaciones, la tabla de WP-CLI, JSON y volcados SQL.',
      pick: 'Elegir archivos', drop: 'o arrastra aquí plugins.csv, options.tsv o una exportación .sql',
      go: 'Revisar', try: 'Prueba un ejemplo:', d1: 'Plugins expuestos', d2: 'Ya intervenido', d3: 'Exportación de phpMyAdmin', d4: 'Sitio limpio',
      private: 'Nada sale de tu navegador: esta página no tiene ningún acceso a la red (su política de seguridad de contenido lo prohíbe).',
      found: 'Qué encontramos', plan: 'Qué hacer, en orden', copy: 'Copiar', copied: 'Copiado', download: 'Descargar el archivo .php',
      meta: 'Leí {p} plugins y {o} opciones · datos al {d}',
      foot1: 'Revisa los 9 plugins nombrados en los incidentes de ExtendThemes (nota de investigación de CSA, InfoSec Monkey, cierres en WordPress.org) y de Popup Maker (Wordfence, según lo publicado), los indicadores publicados (nombres de opciones, cadenas, carpetas de plugins falsos), los avisos guardados con scripts de cualquier plugin y los plugins activos que no aparecen en tu lista. No es un antivirus: un resultado limpio significa que no hay estos rastros, no que el sitio esté limpio.',
      foot2: 'Código, pruebas y fuentes:', sources: 'investigación (RESEARCH.md)'
    }
  };
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'es' ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var input = $('input'), last = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function copyBtn(text) {
    var b = el('button', null, UI[lang].copy); b.type = 'button';
    b.addEventListener('click', function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(text).then(function () { b.textContent = UI[lang].copied; setTimeout(function () { b.textContent = UI[lang].copy; }, 1400); }, function () {});
    });
    return b;
  }
  function cmdBox(text) { var d = el('div', 'cmd'); d.appendChild(el('pre', 'code', text)); d.appendChild(copyBtn(text)); return d; }

  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en')); $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t; });
    input.placeholder = l === 'es' ? 'name,status,version\npopup-maker,active,1.21.5\n…\n\noption_name\toption_value\n_transient_pum_plugin_notices\t…' : 'name,status,version\npopup-maker,active,1.21.5\n…\n\noption_name\toption_value\n_transient_pum_plugin_notices\t…';
    if (last) render(last);
  }

  function render(r) {
    last = r;
    var M = P.MSG[lang];
    $('out').hidden = false;
    var v = $('verdict'); v.className = 'verdict ' + r.verdict;
    $('vtext').textContent = M.verdict[r.verdict];
    $('vmeta').textContent = UI[lang].meta.replace('{p}', r.counts.plugins).replace('{o}', r.counts.options).replace('{d}', r.snapshot);
    var box = $('findings'); box.textContent = '';
    r.findings.forEach(function (f) {
      var t = P.text(f, lang), g = el('div', 'group ' + f.level), top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, M.level[f.level]));
      top.appendChild(el('span', 'title2', t.title));
      g.appendChild(top);
      if (t.why) g.appendChild(el('p', null, t.why));
      if (t.fix && f.level !== 'ok') g.appendChild(el('p', 'fixline', '→ ' + t.fix));
      box.appendChild(g);
    });
    var steps = $('steps'); steps.textContent = '';
    r.steps.forEach(function (st) {
      var li = el('li', null); li.appendChild(el('span', null, P.stepText(st, lang)));
      (st.cmds || []).forEach(function (c) { li.appendChild(cmdBox(c)); });
      steps.appendChild(li);
    });
    $('planbox').hidden = !r.steps.length;
    $('mubox').hidden = !r.muPlugin;
    $('mucode').textContent = r.muPlugin || '';
  }

  function run() { render(P.analyze(input.value)); }

  function readFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    Promise.all(list.map(function (f) { return f.text(); })).then(function (texts) {
      input.value = texts.join('\n\n');
      run();
    });
  }

  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  $('go').addEventListener('click', run);
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = P.DEMOS[b.getAttribute('data-demo')]; run(); });
  });
  $('file').addEventListener('change', function (e) { readFiles(e.target.files); });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { readFiles(e.dataTransfer && e.dataTransfer.files); });
  $('mucopy').addEventListener('click', function () {
    var b = $('mucopy');
    if (last && last.muPlugin && navigator.clipboard) navigator.clipboard.writeText(last.muPlugin).then(function () { b.textContent = UI[lang].copied; setTimeout(function () { b.textContent = UI[lang].copy; }, 1400); }, function () {});
  });
  $('mudl').addEventListener('click', function () {
    if (!last || !last.muPlugin) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([last.muPlugin], { type: 'text/plain' }));
    a.download = 'block-notice-feeds.php';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });
  $('c1').textContent = P.COLLECT[0];
  $('c2').textContent = P.COLLECT[1];
  setLang(lang);
  if (params.get('demo') && P.DEMOS[params.get('demo')]) { input.value = P.DEMOS[params.get('demo')]; run(); }
})();
