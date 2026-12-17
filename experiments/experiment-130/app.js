'use strict';
// Browser front end for Zaguán. Everything is rendered with textContent: file contents
// are never parsed as HTML, never executed and never sent anywhere.
(function () {
  var Z = window.Zaguan;
  var UI = {
    en: {
      hook: 'Before you let an AI-agent plugin or skill in, see what it runs by itself on your computer, what Claude may run without asking you, and what it tells Claude to do.',
      drop: 'Drop the plugin or skill folder here, or the .zip you downloaded from GitHub.', pickdir: 'Choose a folder', pickfiles: 'Choose files or a .zip',
      pastehow: 'Or paste the files as text', pastenote: 'Paste one file (a SKILL.md, plugin.json or hooks.json), or several separated by lines like "==> path/to/file <==". This command prints a whole folder that way:',
      go: 'Check what I pasted', clear: 'Clear', try: 'Try an invented example:',
      d1: '"Formatter" plugin with surprises', d2: '"Backup" skill', d3: 'Done right', d4: 'An update that changes things',
      private: 'Runs only in your browser. This page blocks its own network access, so the files never leave your computer. Zaguán only reads them: nothing is executed.',
      p1: 'Runs by itself', p1s: 'On your computer, with your user account, outside the permission prompts and the sandbox.',
      p2: 'Claude may run without asking', p2s: 'allowed-tools and programs in bin/.',
      p3: 'Instructions for Claude', p3s: 'Skills, commands and agents enter Claude\'s context.',
      found: 'What we found', fph: 'Fingerprint', fpn: 'Write it down. After an update, check again: a different fingerprint means the files changed. Or use the comparison below.',
      cmph: 'Compare with an update', cmpn: 'Drop the new version here (folder or .zip). Zaguán shows what now runs by itself that did not before.',
      foot1: 'Zaguán reads text. It cannot run the plugin, follow what a downloaded package or remote server does later, or read compiled programs, and a pattern it does not know will pass. File formats and quoted warnings come from Anthropic\'s Claude Code documentation (plugin manifest reference, plugin security, skills, hooks), the "backup remote" campaign from Unit 42\'s note of 5 December 2026, and the deletion patterns from public bug reports of 2026. A clean result here is not a security audit.',
      v: { fix: 'Do not install this yet.', check: 'Read these parts before you install.', ok: 'Nothing here runs by itself in a worrying way.' },
      dv: { fix: 'The update brings something dangerous. Do not accept it.', check: 'The update changes what runs. Review it.', ok: 'The update adds nothing that runs by itself.' },
      sub: function (r) { return ' Read ' + r.files + ' file(s).'; },
      chip: { fix: 'FIX', check: 'CHECK', note: 'NOTE' }, todo: 'What to do: ', none: 'Nothing.', nothing: 'Nothing to flag.', auto: 'starts on its own', loads: 'Claude may load it by itself', manual: 'only when you call it',
      plugin: 'Plugin', ver: 'version', nover: 'no version', asks: 'asks you for', sens: 'stored as a secret', plain: 'stored in plain text', market: 'Marketplace',
      reading: 'Reading…', skipped: 'skipped', errs: 'Could not read: ', notzip: 'That file is not a ZIP. ', newruns: 'Runs by itself, new', gone: 'No longer runs', newtools: 'New no-prompt permissions', filesl: 'Files', newf: 'New findings', added: 'new', changed: 'changed', removed: 'removed'
    },
    es: {
      hook: 'Antes de dejar entrar un plugin o una skill de un agente de IA, mira qué ejecuta por su cuenta en tu equipo, qué puede ejecutar Claude sin preguntarte y qué le pide a Claude que haga.',
      drop: 'Arrastra aquí la carpeta del plugin o de la skill, o el .zip que bajaste de GitHub.', pickdir: 'Elegir una carpeta', pickfiles: 'Elegir archivos o un .zip',
      pastehow: 'O pega los archivos como texto', pastenote: 'Pega un archivo (un SKILL.md, plugin.json o hooks.json), o varios separados por líneas como "==> ruta/al/archivo <==". Este comando imprime una carpeta completa de esa forma:',
      go: 'Revisar lo que pegué', clear: 'Borrar', try: 'Prueba un ejemplo inventado:',
      d1: 'Plugin «formateador» con sorpresas', d2: 'Skill de «respaldo»', d3: 'Bien hecho', d4: 'Una actualización que cambia cosas',
      private: 'Funciona solo en tu navegador. Esta página bloquea su propio acceso a la red, así que los archivos nunca salen de tu equipo. Zaguán solo los lee: no ejecuta nada.',
      p1: 'Se ejecuta solo', p1s: 'En tu equipo, con tu usuario, fuera de los avisos de permisos y del sandbox.',
      p2: 'Claude puede ejecutarlo sin preguntar', p2s: 'allowed-tools y programas en bin/.',
      p3: 'Instrucciones para Claude', p3s: 'Las skills, comandos y agentes entran al contexto de Claude.',
      found: 'Lo que encontramos', fph: 'Huella', fpn: 'Anótala. Después de una actualización, revisa otra vez: una huella distinta significa que los archivos cambiaron. O usa la comparación de abajo.',
      cmph: 'Comparar con una actualización', cmpn: 'Arrastra aquí la versión nueva (carpeta o .zip). Zaguán muestra lo que ahora se ejecuta solo y antes no.',
      foot1: 'Zaguán lee texto. No puede ejecutar el plugin, seguir lo que haga después un paquete descargado o un servidor remoto, ni leer programas compilados, y un patrón que no conoce pasará. Los formatos de archivo y las advertencias citadas vienen de la documentación de Claude Code de Anthropic (referencia del manifiesto, seguridad de plugins, skills, hooks), la campaña del «remoto de respaldo» de la nota de Unit 42 del 5 de diciembre de 2026, y los patrones de borrado de reportes públicos de 2026. Un resultado limpio aquí no es una auditoría de seguridad.',
      v: { fix: 'No lo instales todavía.', check: 'Lee estas partes antes de instalar.', ok: 'Aquí no hay nada que se ejecute solo de forma preocupante.' },
      dv: { fix: 'La actualización trae algo peligroso. No la aceptes.', check: 'La actualización cambia lo que se ejecuta. Revísala.', ok: 'La actualización no agrega nada que se ejecute solo.' },
      sub: function (r) { return ' Leí ' + r.files + ' archivo(s).'; },
      chip: { fix: 'ARREGLAR', check: 'REVISAR', note: 'NOTA' }, todo: 'Qué hacer: ', none: 'Nada.', nothing: 'Nada que señalar.', auto: 'arranca solo', loads: 'Claude puede cargarla por su cuenta', manual: 'solo cuando la llamas',
      plugin: 'Plugin', ver: 'versión', nover: 'sin versión', asks: 'te pide', sens: 'se guarda como secreto', plain: 'se guarda en texto plano', market: 'Marketplace',
      reading: 'Leyendo…', skipped: 'omitidos', errs: 'No pude leer: ', notzip: 'Ese archivo no es un ZIP. ', newruns: 'Se ejecuta solo, nuevo', gone: 'Ya no se ejecuta', newtools: 'Permisos nuevos sin preguntar', filesl: 'Archivos', newf: 'Hallazgos nuevos', added: 'nuevos', changed: 'cambiados', removed: 'quitados'
    }
  };
  var lang = /[?&]lang=es\b/.test(location.search) || (!/[?&]lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var last = null, lastDiff = null;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function u() { return UI[lang]; }

  function setLang(l) {
    lang = l;
    document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en'));
    $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (n) { var v = UI[l][n.getAttribute('data-t')]; if (typeof v === 'string') n.textContent = v; });
    if (last) show(last);
    if (lastDiff) showDiff(lastDiff);
  }

  function runnerLabel(r) {
    var es = lang === 'es', ev = r.event && typeof r.event === 'object' ? r.event[lang] : r.event;
    if (r.kind === 'hook') return 'hook ' + ev + (r.matcher ? ' [' + r.matcher + ']' : '') + (r.type !== 'command' ? ' (' + r.type + ')' : '');
    if (r.kind === 'monitor') return 'monitor ' + (r.name || '') + ' (' + ev + ')';
    if (r.kind === 'mcp') return (es ? 'servidor MCP ' : 'MCP server ') + r.name;
    if (r.kind === 'mcp-remote') return (es ? 'servidor MCP remoto ' : 'remote MCP server ') + r.name;
    if (r.kind === 'lsp') return (es ? 'servidor LSP ' : 'LSP server ') + r.name;
    if (r.kind === 'skill-shell') return (es ? 'comando de skill ' : 'skill command ') + '(' + ev + ')';
    return r.kind;
  }
  function li(level, title, code, extra) {
    var item = el('li');
    var t = el('span', 'lv' + (level === 'fix' || level === 'check' ? ' lv-' + level : ''), (level === 'fix' ? '!! ' : level === 'check' ? '! ' : '') + title);
    item.appendChild(t);
    if (extra) item.appendChild(el('span', '', '  · ' + extra));
    if (code) item.appendChild(el('code', '', code));
    return item;
  }
  function fill(ul, items) { ul.textContent = ''; if (!items.length) ul.appendChild(el('li', 'empty', u().none)); items.forEach(function (x) { ul.appendChild(x); }); }

  function show(r) {
    last = r; lastDiff = null; $('cmpout').textContent = '';
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + r.verdict;
    $('vtext').textContent = u().v[r.verdict];
    $('vsub').textContent = u().sub(r);
    var meta = [];
    r.plugins.forEach(function (p) {
      var s = u().plugin + ': ' + p.name + ' · ' + (p.version ? u().ver + ' ' + p.version : u().nover);
      p.userConfig.forEach(function (c) { s += ' · ' + u().asks + ' "' + (c.title || c.key) + '" (' + (c.sensitive ? u().sens : u().plain) + ')'; });
      meta.push(s);
    });
    r.marketplaces.forEach(function (m) { meta.push(u().market + ': ' + (m.name || m.file) + ' — ' + m.plugins.map(function (p) { return p.name; }).join(', ')); });
    if (r.errors.length) meta.push(u().errs + r.errors.join(' · '));
    $('vmeta').textContent = meta.join('\n');
    $('vmeta').style.whiteSpace = 'pre-line';
    fill($('runs'), r.runners.map(function (x) {
      return li(x.level, runnerLabel(x), x.command.replace(/\s+/g, ' ').slice(0, 220) + (x.scripts.length ? '\n→ ' + x.scripts.join(', ') : '') + '\n' + x.file, x.auto ? u().auto : '');
    }));
    $('runs').querySelectorAll('code').forEach(function (c) { c.style.whiteSpace = 'pre-wrap'; });
    fill($('tools'), r.tools.map(function (x) { return li(x.level, x.kind === 'bin' ? 'bin/' + x.tool : x.tool, x.kind === 'bin' ? x.file : x.where); }));
    fill($('ins'), r.instructions.map(function (i) { return li('ok', i.kind + ' ' + i.name, i.file, i.kind === 'skill' ? (i.autoLoad ? u().loads : u().manual) : ''); }));
    var box = $('findings'); box.textContent = '';
    if (!r.findings.length) box.appendChild(el('p', 'empty', u().nothing));
    r.findings.forEach(function (f) {
      var d = el('div', 'finding ' + f.level);
      var h = el('p'); h.appendChild(el('span', 'chip ' + f.level, u().chip[f.level])); h.appendChild(el('strong', '', f.title[lang])); d.appendChild(h);
      d.appendChild(el('div', 'file', f.file + (f.line ? ':' + f.line : '')));
      if (f.detail) d.appendChild(el('div', 'detail', f.detail));
      d.appendChild(el('p', '', f.why[lang]));
      d.appendChild(el('p', '', u().todo + f.todo[lang]));
      box.appendChild(d);
    });
    $('fp').textContent = r.fingerprint + '  (' + r.files + ')';
  }

  function showDiff(x) {
    lastDiff = x;
    var d = x.d, box = $('cmpout'); box.textContent = '';
    var v = el('div', 'verdict ' + d.verdict); v.appendChild(el('strong', '', u().dv[d.verdict]));
    v.appendChild(el('div', 'meta fp', x.a.fingerprint.slice(0, 16) + ' → ' + x.b.fingerprint.slice(0, 16)));
    box.appendChild(v);
    function list(title, items) {
      if (!items.length) return;
      box.appendChild(el('h3', '', title));
      var ul = el('ul'); items.forEach(function (i) { ul.appendChild(el('li', '', i)); }); box.appendChild(ul);
    }
    list(u().newruns, d.added.map(function (r) { return (r.level === 'fix' ? '!! ' : '+ ') + runnerLabel(r) + ' — ' + r.command.replace(/\s+/g, ' ').slice(0, 160); }));
    list(u().gone, d.removed.map(function (r) { return '- ' + runnerLabel(r); }));
    list(u().newtools, d.toolsAdded.map(function (t) { return '+ ' + (t.kind === 'bin' ? 'bin/' + t.tool : t.tool + ' (' + t.where + ')'); }));
    list(u().filesl + ': ' + d.filesAdded.length + ' ' + u().added + ', ' + d.filesChanged.length + ' ' + u().changed + ', ' + d.filesRemoved.length + ' ' + u().removed,
      d.filesAdded.map(function (p) { return '+ ' + p; }).concat(d.filesChanged.map(function (p) { return '~ ' + p; }), d.filesRemoved.map(function (p) { return '- ' + p; })));
    list(u().newf, d.newFindings.map(function (f) { return '[' + u().chip[f.level] + '] ' + f.title[lang] + ' — ' + f.file + (f.detail ? ' > ' + f.detail : ''); }));
  }

  // ---------- reading files (folder picker, file picker, drag and drop)
  function readFileList(list) {
    var arr = Array.prototype.slice.call(list || []);
    return Promise.all(arr.map(function (file) {
      var rel = file.webkitRelativePath || file._rel || file.name;
      if (file.size > 5 * 1024 * 1024) return Promise.resolve([]);
      return file.arrayBuffer().then(function (buf) {
        var u8 = new Uint8Array(buf);
        if (/\.zip$/i.test(file.name) || (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 3 && u8[3] === 4)) {
          return Z.readZip(u8).then(function (z) { return z.files; }, function () { status(u().notzip); return []; });
        }
        return [Z.makeFile(rel, u8)];
      });
    })).then(function (lists) { return [].concat.apply([], lists); });
  }
  function entryFiles(entry, base, out) {
    return new Promise(function (resolve) {
      if (entry.isFile) entry.file(function (f) { f._rel = base + f.name; out.push(f); resolve(); }, function () { resolve(); });
      else if (entry.isDirectory) {
        if (/^(\.git|node_modules)$/.test(entry.name)) return resolve();
        var reader = entry.createReader(), all = [];
        (function more() {
          reader.readEntries(function (ents) {
            if (!ents.length) return Promise.all(all.map(function (e) { return entryFiles(e, base + entry.name + '/', out); })).then(resolve);
            all = all.concat(Array.prototype.slice.call(ents)); more();
          }, function () { resolve(); });
        })();
      } else resolve();
    });
  }
  function fromDrop(dt) {
    var items = dt.items ? Array.prototype.slice.call(dt.items) : [];
    var entries = items.map(function (i) { return i.webkitGetAsEntry ? i.webkitGetAsEntry() : null; }).filter(Boolean);
    if (!entries.length) return readFileList(dt.files);
    var out = [];
    return Promise.all(entries.map(function (e) { return entryFiles(e, '', out); })).then(function () { return readFileList(out); });
  }
  function status(s) { $('status').textContent = s || ''; }
  function analyzeFiles(files) { status(''); if (!files.length) { status(u().errs + '0'); return; } show(Z.analyze(files)); $('out').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function compareFiles(files) { if (!last || !files.length) return; var b = Z.analyze(files); showDiff({ a: last, b: b, d: Z.diff(last, b) }); }

  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { status(u().reading); fromDrop(e.dataTransfer).then(analyzeFiles); });
  var cmpbox = $('cmpbox');
  ['dragenter', 'dragover'].forEach(function (ev) { cmpbox.addEventListener(ev, function (e) { e.preventDefault(); }); });
  cmpbox.addEventListener('drop', function (e) { e.preventDefault(); fromDrop(e.dataTransfer).then(compareFiles); });
  $('pickdir').addEventListener('change', function (e) { status(u().reading); readFileList(e.target.files).then(analyzeFiles); });
  $('pickfiles').addEventListener('change', function (e) { status(u().reading); readFileList(e.target.files).then(analyzeFiles); });
  $('cmpdir').addEventListener('change', function (e) { readFileList(e.target.files).then(compareFiles); });
  $('cmpfiles').addEventListener('change', function (e) { readFileList(e.target.files).then(compareFiles); });
  $('go').addEventListener('click', function () { analyzeFiles(Z.parsePaste($('input').value)); });
  $('clear').addEventListener('click', function () { $('input').value = ''; $('out').hidden = true; last = null; lastDiff = null; status(''); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-demo]'), function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-demo');
      if (k === 'update') {
        $('input').value = Z.DEMOS.clean;
        show(Z.analyze(Z.parsePaste(Z.DEMOS.clean)));
        compareFiles(Z.parsePaste(Z.DEMOS.update));
        $('cmpbox').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      $('input').value = Z.DEMOS[k];
      analyzeFiles(Z.parsePaste(Z.DEMOS[k]));
    });
  });
  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  setLang(lang);
})();
