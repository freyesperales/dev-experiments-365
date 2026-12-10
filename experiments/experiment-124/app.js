'use strict';
// Browser front end for Vencido. Everything is rendered with textContent: the
// pasted file is never interpreted as HTML. Network access happens only when
// "Check online" is pressed, and the page's CSP allows only npm, PyPI and OSV.
(function () {
  var V = window.Vencido;
  var UI = {
    en: {
      hook: 'Your AI assistant starts small programs called MCP servers, often downloading the newest version each time. Paste its configuration: Vencido says what each one downloads and runs, and which are archived, deprecated, vulnerable, made up or free to change by themselves.',
      label: 'Your MCP configuration', how: 'Where is that file?',
      how1: 'Claude Desktop: Settings, Developer, "Edit Config" (claude_desktop_config.json).',
      how2: 'Claude Code: .mcp.json in your project, or run claude mcp list and paste the commands.',
      how3: 'Cursor: .cursor/mcp.json in the project or in your user folder. VS Code: .vscode/mcp.json. Windsurf: mcp_config.json.',
      how4: 'Codex: ~/.codex/config.toml. Or paste launch commands, one per line (npx -y …, uvx …, docker run …).',
      go: 'Check this configuration', clear: 'Clear', drop: 'or drop the file here', try: 'Try an example:',
      d1: 'Claude Desktop, old servers', d2: 'Cursor, a small shop', d3: 'Codex config.toml', d4: 'VS Code, done right',
      private: 'Your file never leaves your browser. The first check works with no network at all. "Check online" asks npm, PyPI and OSV about each package by name and version only: never the file, your keys, paths or addresses. The page\'s own security policy blocks every other address.',
      live: 'Check online (npm, PyPI, OSV)', liveBusy: 'Checking…', liveDone: function (n) { return 'Checked online: ' + n + ' requests, package names and versions only.'; },
      liveNone: 'Nothing to check online: no npm or PyPI packages here.', liveOffer: function (n) { return n + ' package(s) can be checked online.'; },
      found: 'Server by server', steps: 'What to do', empty: 'Paste a configuration first.',
      badJson: function (d) { return 'This does not read as JSON: ' + d; },
      servers: function (n, fmt) { return n + ' server(s) · read as ' + fmt; },
      foot1: 'Reads mcpServers (Claude, Cursor, Windsurf), servers (VS Code), context_servers, Codex [mcp_servers.*] tables and plain launch commands, including Windows cmd /c wrappers. Knows the 12 archived reference servers npm marks deprecated, the archived Python ones, @stripe/mcp and mcp-remote\'s CVE-2025-6514. Online, it reads each package\'s npm or PyPI record (deprecation notice, yanked release, missing name or version, last release, first release) and asks OSV for known vulnerabilities in the version that would run. It does not read the servers\' code, and a clean result is today\'s answer, not a guarantee.'
    },
    es: {
      hook: 'Tu asistente de IA arranca pequeños programas llamados servidores MCP, y muchas veces descarga la versión más nueva cada vez. Pega su configuración: Vencido te dice qué descarga y ejecuta cada uno, y cuáles están archivados, obsoletos, tienen fallos conocidos, no existen o pueden cambiar solos.',
      label: 'Tu configuración MCP', how: '¿Dónde está ese archivo?',
      how1: 'Claude Desktop: Configuración, Desarrollador, «Editar configuración» (claude_desktop_config.json).',
      how2: 'Claude Code: .mcp.json en tu proyecto, o ejecuta claude mcp list y pega los comandos.',
      how3: 'Cursor: .cursor/mcp.json en el proyecto o en tu carpeta de usuario. VS Code: .vscode/mcp.json. Windsurf: mcp_config.json.',
      how4: 'Codex: ~/.codex/config.toml. O pega los comandos de arranque, uno por línea (npx -y …, uvx …, docker run …).',
      go: 'Revisar esta configuración', clear: 'Borrar', drop: 'o suelta aquí el archivo', try: 'Prueba un ejemplo:',
      d1: 'Claude Desktop, servidores viejos', d2: 'Cursor, una tienda pequeña', d3: 'config.toml de Codex', d4: 'VS Code, bien hecho',
      private: 'Tu archivo nunca sale de tu navegador. La primera revisión funciona sin red. «Revisar en línea» pregunta a npm, PyPI y OSV por cada paquete, solo con su nombre y versión: nunca el archivo, tus claves, rutas ni direcciones. La política de seguridad de la propia página bloquea cualquier otra dirección.',
      live: 'Revisar en línea (npm, PyPI, OSV)', liveBusy: 'Revisando…', liveDone: function (n) { return 'Revisado en línea: ' + n + ' consultas, solo nombres y versiones de paquetes.'; },
      liveNone: 'No hay nada que revisar en línea: no hay paquetes de npm ni de PyPI.', liveOffer: function (n) { return n + ' paquete(s) se pueden revisar en línea.'; },
      found: 'Servidor por servidor', steps: 'Qué hacer', empty: 'Primero pega una configuración.',
      badJson: function (d) { return 'Esto no se lee como JSON: ' + d; },
      servers: function (n, fmt) { return n + ' servidor(es) · leído como ' + fmt; },
      foot1: 'Lee mcpServers (Claude, Cursor, Windsurf), servers (VS Code), context_servers, las tablas [mcp_servers.*] de Codex y comandos de arranque sueltos, incluido cmd /c de Windows. Conoce los 12 servidores de referencia archivados que npm marca como obsoletos, los de Python archivados, @stripe/mcp y el CVE-2025-6514 de mcp-remote. En línea, lee el registro de cada paquete en npm o PyPI (aviso de obsolescencia, versión retirada, nombre o versión inexistente, última y primera publicación) y le pregunta a OSV por vulnerabilidades conocidas en la versión que se ejecutaría. No lee el código de los servidores, y un resultado limpio es la respuesta de hoy, no una garantía.'
    }
  };
  var FMT = { json: 'JSON', vscode: 'VS Code JSON', toml: 'Codex TOML', commands: 'commands' };
  var lang = /(?:^|[?&])lang=es\b/.test(location.search) || (!/(?:^|[?&])lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var last = null, busy = false;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function livePackages(r) { return r.servers.filter(function (s) { return s.launch.kind === 'npm' || s.launch.kind === 'pypi'; }).length; }

  function applyLang() {
    document.documentElement.lang = lang;
    var L = UI[lang];
    document.querySelectorAll('[data-t]').forEach(function (n) { var k = n.getAttribute('data-t'); if (typeof L[k] === 'string') n.textContent = L[k]; });
    $('btn-en').setAttribute('aria-pressed', String(lang === 'en'));
    $('btn-es').setAttribute('aria-pressed', String(lang === 'es'));
    if (last) render(last);
  }

  function render(r) {
    var L = UI[lang], lv = V.T[lang].level;
    $('out').hidden = false;
    var v = V.verdictText(r, lang);
    $('verdict').className = 'verdict ' + (r.verdict === 'none' ? '' : r.verdict);
    $('vtext').textContent = v.title;
    $('vdetail').textContent = v.detail;
    $('meta').textContent = r.servers.length ? L.servers(r.servers.length, FMT[r.format] || r.format) : '';
    var n = livePackages(r);
    $('live').hidden = !n || !!r.live;
    $('live').disabled = busy;
    $('live').textContent = busy ? L.liveBusy : L.live;
    $('livenote').textContent = r.live ? L.liveDone(r.live.asked.length) : n ? L.liveOffer(n) : (r.servers.length ? L.liveNone : '');
    var box = $('servers'); box.textContent = '';
    r.servers.forEach(function (s) {
      var h = el('h3', null, s.name + ' ');
      h.appendChild(el('span', 'via', V.launchLabel(s.launch)));
      box.appendChild(h);
      s.findings.forEach(function (f) {
        var w = V.words(f, lang), g = el('div', 'group ' + f.level), top = el('div', 'top');
        top.appendChild(el('span', 'chip ' + f.level, lv[f.level]));
        top.appendChild(el('span', 'title2', w.title));
        g.appendChild(top);
        if (w.detail) g.appendChild(el('p', null, w.detail));
        if (w.fix) g.appendChild(el('p', 'fixline', w.fix));
        box.appendChild(g);
      });
    });
    $('secrets').hidden = !r.secrets.length;
    $('secrets').textContent = r.secrets.length ? V.T[lang].secrets(r.secrets) : '';
    var ol = $('steps'); ol.textContent = '';
    V.steps(r, lang).forEach(function (s) { ol.appendChild(el('li', null, s)); });
  }

  function check() {
    var t = $('cfg').value;
    if (!t.trim()) { $('msg').textContent = UI[lang].empty; return; }
    var r = V.analyze(t);
    if (r.error) { $('msg').textContent = UI[lang].badJson(r.errorDetail); $('out').hidden = true; last = null; return; }
    $('msg').textContent = '';
    last = r;
    render(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function live() {
    if (!last || busy) return;
    busy = true; render(last);
    V.liveCheck(last).then(function (r) { busy = false; last = r; render(r); }, function (e) { busy = false; $('msg').textContent = String(e && e.message || e); render(last); });
  }

  $('go').addEventListener('click', check);
  $('live').addEventListener('click', live);
  $('clear').addEventListener('click', function () { $('cfg').value = ''; $('out').hidden = true; last = null; $('cfg').focus(); });
  $('btn-en').addEventListener('click', function () { lang = 'en'; applyLang(); });
  $('btn-es').addEventListener('click', function () { lang = 'es'; applyLang(); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { $('cfg').value = V.DEMOS[b.getAttribute('data-demo')]; check(); });
  });
  var ta = $('cfg');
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
