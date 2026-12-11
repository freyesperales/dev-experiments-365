'use strict';
// Browser front end for Rastro. Everything is rendered with textContent: the pasted
// history is never interpreted as HTML, and the page's CSP forbids any network request.
(function () {
  var R = window.Rastro;
  var UI = {
    en: {
      hook: 'You deleted the .env or the key from your repository. Git kept every earlier version. Paste your history: Rastro says which keys and sensitive files are still readable in it, since when, and what to do in order.',
      label: 'Your git history, with changes', how: 'How do I get it?',
      how1: 'In the project folder: git log --all -p --no-color > history.txt, then drop history.txt here.',
      how2: 'Only one file: git log --all -p --no-color -- .env (any path works).',
      how3: 'Windows PowerShell: git log --all -p --no-color | Out-File -Encoding utf8 history.txt',
      how4: 'From the terminal instead of the browser: node rastro.js --repo . (it runs the same command and reads it locally).',
      vis: 'The repository is', v0: 'not sure', v1: 'public', v2: 'private now, public before', v3: 'private, always',
      go: 'Check this history', clear: 'Clear', drop: 'or drop the file here', try: 'Try an example:',
      d1: 'A shop that deleted its .env', d2: 'wp-config.php in a theme repo', d3: 'Done right',
      private: 'Your history never leaves your browser: this page cannot open any network connection (its own security policy forbids it). Key values are masked everywhere. The examples use fake keys.',
      secrets: 'Keys found', files: 'Sensitive files', plan: 'What to do', empty: 'Paste a history first.',
      stPresent: 'in the current files', stHistory: 'only in history', tooBig: 'This file is large; reading it may take a few seconds.',
      foot1: 'Reads git log -p output (default, --decorate, --date=iso or short, --oneline, --reverse) and plain diffs. Keys are recognised by Derrame 1.1 (experiment 120): about 30 providers by format, plus passwords and secrets by variable name in configuration files. Files are flagged by name: .env, wp-config.php, private keys, cloud credentials, token files, database dumps and customer exports. The plan follows GitHub\'s "Removing sensitive data from a repository" and git-filter-repo\'s sensitive data removal mode.'
    },
    es: {
      hook: 'Borraste el .env o la clave de tu repositorio. Git guardó cada versión anterior. Pega tu historial: Rastro te dice qué claves y archivos sensibles se siguen leyendo en él, desde cuándo, y qué hacer en orden.',
      label: 'Tu historial de git, con los cambios', how: '¿Cómo lo obtengo?',
      how1: 'En la carpeta del proyecto: git log --all -p --no-color > historial.txt, y suelta historial.txt aquí.',
      how2: 'Solo un archivo: git log --all -p --no-color -- .env (sirve cualquier ruta).',
      how3: 'PowerShell de Windows: git log --all -p --no-color | Out-File -Encoding utf8 historial.txt',
      how4: 'Desde la terminal en vez del navegador: node rastro.js --repo . --lang es (ejecuta el mismo comando y lo lee en tu equipo).',
      vis: 'El repositorio es', v0: 'no lo sé', v1: 'público', v2: 'privado ahora, público antes', v3: 'privado, siempre',
      go: 'Revisar este historial', clear: 'Borrar', drop: 'o suelta aquí el archivo', try: 'Prueba un ejemplo:',
      d1: 'Una tienda que borró su .env', d2: 'wp-config.php en el repositorio de un tema', d3: 'Bien hecho',
      private: 'Tu historial nunca sale de tu navegador: esta página no puede abrir ninguna conexión (su propia política de seguridad lo prohíbe). Los valores de las claves van enmascarados en todas partes. Los ejemplos usan claves falsas.',
      secrets: 'Claves encontradas', files: 'Archivos sensibles', plan: 'Qué hacer', empty: 'Primero pega un historial.',
      stPresent: 'en los archivos actuales', stHistory: 'solo en el historial', tooBig: 'El archivo es grande; leerlo puede tardar unos segundos.',
      foot1: 'Lee la salida de git log -p (normal, --decorate, --date=iso o short, --oneline, --reverse) y diffs sueltos. Las claves las reconoce Derrame 1.1 (experimento 120): unos 30 proveedores por su formato, más contraseñas y secretos por el nombre de la variable en archivos de configuración. Los archivos se marcan por su nombre: .env, wp-config.php, llaves privadas, credenciales de la nube, archivos con tokens, volcados de base de datos y exportaciones de clientes. El plan sigue la guía «Removing sensitive data from a repository» de GitHub y el modo de eliminación de datos sensibles de git-filter-repo.'
    }
  };
  var lang = /(?:^|[?&])lang=es\b/.test(location.search) || (!/(?:^|[?&])lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var last = null;
  var CLS = { high: 'fix', medium: 'check', low: 'low', info: 'info' };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function applyLang() {
    document.documentElement.lang = lang;
    var L = UI[lang];
    document.querySelectorAll('[data-t]').forEach(function (n) { var k = n.getAttribute('data-t'); if (typeof L[k] === 'string') n.textContent = L[k]; });
    $('btn-en').setAttribute('aria-pressed', String(lang === 'en'));
    $('btn-es').setAttribute('aria-pressed', String(lang === 'es'));
    if (last) render(last);
  }

  function item(sev, title, stateText, lines) {
    var T = R.T[lang];
    var box = el('div', 'item ' + CLS[sev]);
    var top = el('div', 'top');
    top.appendChild(el('span', 'chip ' + CLS[sev], T.sev[sev]));
    top.appendChild(el('span', 'title2', title));
    top.appendChild(el('span', 'chip state', stateText));
    box.appendChild(top);
    lines.forEach(function (l) { if (l) box.appendChild(el('p', null, l)); });
    return box;
  }

  function render(r) {
    var T = R.T[lang], L = UI[lang];
    $('out').hidden = false;
    var v = $('verdict');
    v.className = 'verdict ' + (r.verdict === 'act' ? 'fix' : r.verdict === 'review' ? 'check' : r.verdict === 'clear' || r.verdict === 'minor' ? 'ok' : 'check');
    $('vtext').textContent = T.verdict[r.verdict];
    $('vdetail').textContent = r.verdict === 'noPatch' ? T.noPatchHelp : (r.exposedSince ? T.exposure[r.visibility](r.exposedSince) : '');
    $('meta').textContent = T.summary(r);

    var s = $('secrets'); s.textContent = '';
    r.secrets.forEach(function (x) {
      var d = window.Derrame.describe(x, lang);
      s.appendChild(item(x.severity, (x.name ? x.name + ' · ' : '') + x.providerName + ' · ' + x.masked, x.present ? L.stPresent : L.stHistory, [
        x.present ? T.state.present(x.stillIn) : T.state.history(x.removed),
        x.first ? T.since(x.first) : '',
        d && d.level, x.testOnly ? T.testOnly : ''
      ]));
    });
    $('h-secrets').hidden = !r.secrets.length;

    var f = $('files'); f.textContent = '';
    r.files.forEach(function (x) {
      f.appendChild(item(x.severity, x.paths.join(' → ') + ' · ' + x.label[lang] + (x.binary ? ' (' + T.binary + ')' : ''), x.present ? L.stPresent : L.stHistory, [
        x.present ? T.fileState.present : T.fileState.history(x.removed || {}),
        x.first ? T.since(x.first) : '',
        x.keysFound ? T.keysInside(x.keysFound) : '', x.testOnly ? T.testOnly : ''
      ]));
    });
    $('h-files').hidden = !r.files.length;

    var plan = R.planLines(r, lang);
    $('plan').textContent = plan.join('\n');
    $('plan').hidden = $('h-plan').hidden = !plan.length;
    $('limits').textContent = (r.placeholdersSkipped ? T.skipped(r.placeholdersSkipped) + ' ' : '') + T.limits + ' ' + T.masked;
  }

  function run() {
    var text = $('log').value;
    $('msg').textContent = '';
    if (!text.trim()) { $('msg').textContent = UI[lang].empty; return; }
    last = R.analyze(text, { visibility: $('vis').value });
    render(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('go').addEventListener('click', run);
  $('clear').addEventListener('click', function () { $('log').value = ''; $('out').hidden = true; last = null; $('msg').textContent = ''; });
  $('vis').addEventListener('change', function () { if (last) run(); });
  $('btn-en').addEventListener('click', function () { lang = 'en'; applyLang(); });
  $('btn-es').addEventListener('click', function () { lang = 'es'; applyLang(); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () {
      $('log').value = R.samples()[b.getAttribute('data-demo')];
      if (b.getAttribute('data-demo') === 'shop') $('vis').value = 'public';
      if (b.getAttribute('data-demo') === 'wordpress') $('vis').value = 'private';
      run();
    });
  });
  var ta = $('log');
  ta.addEventListener('dragover', function (e) { e.preventDefault(); ta.classList.add('over'); });
  ta.addEventListener('dragleave', function () { ta.classList.remove('over'); });
  ta.addEventListener('drop', function (e) {
    e.preventDefault(); ta.classList.remove('over');
    var file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) $('msg').textContent = UI[lang].tooBig;
    var rd = new FileReader();
    rd.onload = function () { ta.value = String(rd.result); run(); };
    rd.readAsText(file);
  });
  applyLang();
})();
