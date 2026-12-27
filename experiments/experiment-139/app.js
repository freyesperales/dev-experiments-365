'use strict';
// Browser front end for Timbre. Everything is rendered with textContent:
// the pasted workflow is never parsed as HTML and never sent anywhere.
(function () {
  var T = window.Timbre;
  var UI = {
    en: {
      hook: 'Type your n8n version and see which published security flaws it has, which ones work without an account and which version to install. An n8n workflow also has doors: a webhook, a form, a chat, an MCP server, an inbox. Paste the workflow and see who can ring each one, and what a stranger can reach once inside: a command on your server, your data, an AI agent and its tools. Also the keys written in plain text, and what travels with the file when you share it.',
      s1: 'Paste the JSON of your workflow, or open the file. Only want to check your version? Leave this empty and type it below.',
      how: 'Where do I get the JSON?',
      how1: 'In n8n, open the workflow, click the three-dot menu at the top right and choose Download. Open the file here or paste its content.',
      how2: 'Or select all the nodes on the canvas (Ctrl + A), copy (Ctrl + C) and paste here.',
      how3: 'From a server: n8n export:workflow --all --output=all.json. A file with several workflows is read too.',
      open: 'Open a .json file', verlabel: 'Your n8n version (Help → About):',
      go: 'Check', clear: 'Clear', try: 'Try an example:',
      d1: 'Public chat with an AI agent', d2: 'Template with keys inside', d3: 'MCP server without password', d4: 'Webhook with a lock', d5: 'Only a version: 2.49.9',
      private: 'Runs only in your browser. This page blocks its own network access, so what you paste never leaves your computer. Keys are shown shortened.',
      cleantitle: 'A copy that is safer to share', copy: 'Copy', copied: 'Copied',
      cleannote: 'Test data, instance id, credential names and ids, webhook ids and the keys recognised above are removed. Keys in a format Timbre does not know stay in: read the copy before you publish it. Changing a leaked key at its provider is still needed.',
      foot1: 'Timbre reads one file. It cannot see your n8n settings, what is inside a sub-workflow or an external MCP server, or whether a reverse proxy protects the addresses. Node names, parameters and defaults were read from the n8n source code and documentation on 2026-12-03. The version check uses the {n} advisories published for n8n up to {date}; newer ones are not here. The official check for a running instance is the command n8n audit. A clean result here is not a security audit.'
    },
    es: {
      hook: 'Escribe tu versión de n8n y mira qué fallos de seguridad publicados tiene, cuáles se pueden usar sin cuenta y qué versión instalar. Un flujo de n8n también tiene puertas: un webhook, un formulario, un chat, un servidor MCP, una casilla de correo. Pega el flujo y mira quién puede tocar cada una, y hasta dónde llega un desconocido una vez dentro: un comando en tu servidor, tus datos, un agente de IA y sus herramientas. También las claves escritas en texto plano y lo que viaja con el archivo cuando lo compartes.',
      s1: 'Pega el JSON de tu flujo o abre el archivo. ¿Solo quieres revisar tu versión? Deja esto vacío y escríbela abajo.',
      how: '¿De dónde saco el JSON?',
      how1: 'En n8n, abre el flujo, haz clic en el menú de tres puntos de arriba a la derecha y elige Download. Abre el archivo aquí o pega su contenido.',
      how2: 'O selecciona todos los nodos del lienzo (Ctrl + A), copia (Ctrl + C) y pega aquí.',
      how3: 'Desde un servidor: n8n export:workflow --all --output=all.json. También se lee un archivo con varios flujos.',
      open: 'Abrir un archivo .json', verlabel: 'Tu versión de n8n (Help → About):',
      go: 'Revisar', clear: 'Borrar', try: 'Prueba un ejemplo:',
      d1: 'Chat público con agente de IA', d2: 'Plantilla con claves dentro', d3: 'Servidor MCP sin contraseña', d4: 'Webhook con cerradura', d5: 'Solo una versión: 2.49.9',
      private: 'Funciona solo en tu navegador. Esta página se bloquea a sí misma el acceso a la red, así que lo que pegas nunca sale de tu computador. Las claves se muestran recortadas.',
      cleantitle: 'Una copia más segura para compartir', copy: 'Copiar', copied: 'Copiado',
      cleannote: 'Se quitan los datos de prueba, el identificador de la instancia, los nombres e identificadores de credenciales, los identificadores de webhook y las claves reconocidas arriba. Las claves con un formato que Timbre no conoce se quedan: lee la copia antes de publicarla. Igual hay que cambiar en su proveedor cualquier clave que se haya filtrado.',
      foot1: 'Timbre lee un archivo. No puede ver la configuración de tu n8n, lo que hay dentro de un subflujo o de un servidor MCP externo, ni si un proxy inverso protege las direcciones. Los nombres de nodos, los parámetros y los valores por defecto se leyeron del código y la documentación de n8n el 03-12-2026. La revisión de la versión usa los {n} avisos publicados sobre n8n hasta el {date}; los más nuevos no están aquí. La revisión oficial de una instancia en marcha es el comando n8n audit. Un resultado limpio aquí no es una auditoría de seguridad.'
    }
  };
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'es' ? 'es' : 'en';
  var $ = function (id) { return document.getElementById(id); };
  var input = $('input'), last = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    $('l-en').setAttribute('aria-pressed', String(l === 'en')); $('l-es').setAttribute('aria-pressed', String(l === 'es'));
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t.replace('{n}', T.ADVISORIES.length).replace('{date}', T.ADVISORIES_DATE); });
    if (last) render(last);
  }

  function render(r) {
    var w = T.words(lang);
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + (r.verdict === 'empty' ? '' : r.verdict);
    $('vtext').textContent = T.verdictText(r, lang);
    var box = $('results'); box.textContent = '';
    function card(f) {
      var tx = T.finding(f, lang), g = el('div', 'group ' + f.level), top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level]));
      top.appendChild(el('span', 'title', tx.title));
      g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (tx.items.length) { var ul = el('ul', 'items'); tx.items.forEach(function (i) { ul.appendChild(el('li', null, i)); }); g.appendChild(ul); }
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      box.appendChild(g);
    }
    if (r.instance && r.instance.findings.length) {
      box.appendChild(el('h2', null, w.instance + (r.instance.version ? ': ' + r.instance.version : '')));
      r.instance.findings.forEach(card);
    }
    r.workflows.forEach(function (wf) {
      if (r.workflows.length > 1 || wf.name) box.appendChild(el('h2', 'wfname', w.workflow + ': ' + (wf.name || '—') + ' (' + wf.nodeCount + ' ' + w.nodes + ')'));
      box.appendChild(el('h2', null, w.doors));
      if (!wf.doors.length) box.appendChild(el('p', 'private', w.nodoors));
      wf.doors.forEach(function (d) {
        var g = el('div', 'door ' + d.level), top = el('div', 'top');
        top.appendChild(el('span', 'chip ' + d.level, w['lv.' + d.level]));
        top.appendChild(el('span', 'title', d.name));
        top.appendChild(el('span', 'src', w['k_' + d.kind]));
        g.appendChild(top);
        g.appendChild(el('p', 'who', T.doorWho(d, lang)));
        var reach = T.doorReach(d, lang);
        g.appendChild(el('p', 'reach', w.reaches + ': ' + (reach.length ? reach.join(' · ') : w.nothing)));
        box.appendChild(g);
      });
      wf.findings.forEach(card);
    });
    var needsClean = r.workflows.some(function (wf) { return wf.findings.some(function (f) { return f.id === 'secret_literal' || f.id === 'share_pindata' || f.id === 'share_meta'; }); });
    $('clean-s').hidden = !needsClean;
    $('cleanout').value = needsClean ? (T.clean(input.value) || '') : '';
  }

  function run() {
    last = T.analyze(input.value, { version: $('ver').value.trim() || null });
    render(last);
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function readFile(file) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () { input.value = String(fr.result || ''); run(); };
    fr.readAsText(file);
  }

  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  $('go').addEventListener('click', run);
  $('clear').addEventListener('click', function () { input.value = ''; $('ver').value = ''; last = null; $('out').hidden = true; input.focus(); });
  $('file').addEventListener('change', function (e) { readFile(e.target.files[0]); e.target.value = ''; });
  input.addEventListener('dragover', function (e) { e.preventDefault(); input.classList.add('drag'); });
  input.addEventListener('dragleave', function () { input.classList.remove('drag'); });
  input.addEventListener('drop', function (e) { e.preventDefault(); input.classList.remove('drag'); if (e.dataTransfer.files.length) readFile(e.dataTransfer.files[0]); });
  $('copyclean').addEventListener('click', function () {
    var b = $('copyclean'), text = $('cleanout').value;
    var done = function () { b.textContent = UI[lang].copied; setTimeout(function () { b.textContent = UI[lang].copy; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { $('cleanout').select(); });
    else $('cleanout').select();
  });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = T.DEMOS[b.getAttribute('data-demo')]; run(); });
  });
  document.querySelectorAll('[data-ver]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = ''; $('ver').value = b.getAttribute('data-ver'); run(); });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run(); });
  $('ver').addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); });

  setLang(lang);
})();
