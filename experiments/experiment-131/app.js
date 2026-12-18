'use strict';
// Browser front end for Delator. Everything is rendered with textContent: the log is never
// parsed as HTML, never executed and never sent anywhere (the page's CSP blocks the network).
(function () {
  var D = window.Delator;
  var UI = {
    en: {
      hook: 'Does your CI log give your secrets away? Paste a GitHub Actions run log (or any build log): Delator finds the keys it prints, also in disguise (hex, base64, gzip+base64, reversed, a dot after every character), and the traces of the secret-stealing workflows of November and December 2026.',
      drop: 'Drop the log here: a .txt or .log file, several job logs, or the .zip from "Download log archive" on the run page.', pick: 'Choose files or a .zip',
      pastehow: 'Or paste the log', pastenote: 'In the run page: the job → ⋯ → View raw logs, select all and paste. Or with the GitHub CLI:',
      go: 'Check this log', clear: 'Clear', try: 'Try an invented example:',
      d1: 'Secrets in gzip+base64 (like bex, 15 Dec)', d2: 'Hex and reversed (like HashiCorp, 5 Dec)', d3: 'A normal build',
      private: 'Runs only in your browser. This page blocks its own network access, so the log never leaves your computer. Delator only reads it, and shows each key cut short, never whole.',
      sec: 'Secrets in the log', tr: 'Attack traces', du: 'Encoded environment dumps', pl: 'What to do, in this order',
      foot1: 'Delator reads text. It recognises about 20 key formats and the encodings and markers seen in the campaigns; a key of another format printed in a way it does not know will pass. Sources: StepSecurity\'s reports on HashiCorp (5 December 2026), bex-co/bex (15 December 2026) and WFX Phantom (November 2026); GitHub Docs, "Secure use reference" and "Using workflow run logs"; GitHub changelog of 8 December 2026 (log scanning only on Enterprise Cloud). A clean result here is not a security audit.',
      chip: { fix: 'FIX', check: 'CHECK' }, none: 'None found.', reading: 'Reading…', skipped: 'Skipped: ', empty: 'Paste or drop a log first.',
      printed: 'printed as', line: 'line', step: 'step', more: 'more times', rotate: 'Rotate at: '
    },
    es: {
      hook: '¿Tu log de CI regala tus secretos? Pega el log de un run de GitHub Actions (o de cualquier compilación): Delator encuentra las claves que imprime, también disfrazadas (hex, base64, gzip+base64, invertidas, con un punto tras cada carácter), y los rastros de los workflows que robaron secretos en noviembre y diciembre de 2026.',
      drop: 'Arrastra aquí el log: un archivo .txt o .log, varios logs de jobs, o el .zip de «Download log archive» en la página del run.', pick: 'Elegir archivos o un .zip',
      pastehow: 'O pega el log', pastenote: 'En la página del run: el job → ⋯ → View raw logs, selecciona todo y pega. O con la CLI de GitHub:',
      go: 'Revisar este log', clear: 'Borrar', try: 'Prueba un ejemplo inventado:',
      d1: 'Secretos en gzip+base64 (como bex, 15-12)', d2: 'Hex e invertidos (como HashiCorp, 05-12)', d3: 'Una compilación normal',
      private: 'Funciona solo en tu navegador. Esta página bloquea su propio acceso a la red, así que el log nunca sale de tu equipo. Delator solo lo lee y muestra cada clave recortada, nunca entera.',
      sec: 'Secretos en el log', tr: 'Rastros de ataque', du: 'Volcados del entorno codificados', pl: 'Qué hacer, en este orden',
      foot1: 'Delator lee texto. Reconoce unos 20 formatos de clave y las codificaciones y marcas vistas en las campañas; una clave de otro formato impresa de una forma que no conoce pasará. Fuentes: informes de StepSecurity sobre HashiCorp (5 de diciembre de 2026), bex-co/bex (15 de diciembre de 2026) y WFX Phantom (noviembre de 2026); GitHub Docs, «Secure use reference» y «Using workflow run logs»; changelog de GitHub del 8 de diciembre de 2026 (el escaneo de logs es solo para Enterprise Cloud). Un resultado limpio aquí no es una auditoría de seguridad.',
      chip: { fix: 'ARREGLAR', check: 'REVISAR' }, none: 'No encontré ninguno.', reading: 'Leyendo…', skipped: 'Omitidos: ', empty: 'Primero pega o arrastra un log.',
      printed: 'impreso como', line: 'línea', step: 'paso', more: 'veces más', rotate: 'Se rota en: '
    }
  };
  var lang = /[?&]lang=es\b/.test(location.search) || (!/[?&]lang=en\b/.test(location.search) && /^es\b/i.test(navigator.language || '')) ? 'es' : 'en';
  var last = null;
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
  }

  function where(x) {
    var bits = [u().line + ' ' + x.line + (x.count > 1 ? ' (+' + (x.count - 1) + ' ' + u().more + ')' : '')];
    if (x.step) bits.push(u().step + ' "' + x.step + '"');
    if (x.file) bits.push(x.file);
    return bits.join(' · ');
  }

  function show(r) {
    last = r;
    var t = D.T[lang];
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + r.verdict;
    $('vtext').textContent = t.v[r.verdict];
    $('vsub').textContent = t.read(r);

    var box = $('secrets'); box.textContent = '';
    if (!r.secrets.length) box.appendChild(el('p', 'empty', u().none));
    r.secrets.forEach(function (s) {
      var f = el('div', 'finding ' + s.level);
      var p = el('p'); p.appendChild(el('span', 'chip ' + s.level, u().chip[s.level])); p.appendChild(el('strong', null, s.name));
      f.appendChild(p);
      f.appendChild(el('div', 'detail', s.preview));
      f.appendChild(el('p', null, u().printed + ' ' + s.how.map(function (h) { return D.howText(h, lang); }).join(', ')));
      f.appendChild(el('div', 'file', where(s)));
      f.appendChild(el('p', null, u().rotate + D.whoText(s, lang)));
      box.appendChild(f);
    });

    var tb = $('traces'); tb.textContent = '';
    if (!r.traces.length) tb.appendChild(el('p', 'empty', u().none));
    r.traces.forEach(function (x) {
      var f = el('div', 'finding ' + x.level);
      var p = el('p'); p.appendChild(el('span', 'chip ' + x.level, u().chip[x.level])); p.appendChild(document.createTextNode(D.whatText(x, lang)));
      f.appendChild(p);
      f.appendChild(el('div', 'detail', x.sample));
      f.appendChild(el('div', 'file', where(x)));
      tb.appendChild(f);
    });

    $('dumpbox').hidden = !r.dumps.length;
    var db = $('dumps'); db.textContent = '';
    r.dumps.forEach(function (d) { var f = el('div', 'finding fix'); f.appendChild(el('p', null, t.dump(Object.assign({}, d, { how: D.howText(d.how, lang) })))); db.appendChild(f); });

    var ol = $('plan'); ol.textContent = '';
    r.plan.forEach(function (p) {
      var li = el('li', null, t.p[p.id]);
      if (p.id === 'rotate') {
        var ul = el('ul');
        r.secrets.filter(function (s) { return s.level === 'fix'; }).forEach(function (s) { ul.appendChild(el('li', null, s.name + ' ' + s.preview + ' → ' + D.whoText(s, lang))); });
        if (ul.childNodes.length) li.appendChild(ul);
      }
      ol.appendChild(li);
    });
    $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function check(files) {
    $('status').textContent = u().reading;
    return D.analyze(files).then(function (r) { $('status').textContent = ''; show(r); }, function (e) { $('status').textContent = String(e && e.message || e); });
  }

  function readFiles(list) {
    var arr = Array.prototype.slice.call(list || []);
    if (!arr.length) return;
    $('status').textContent = u().reading;
    Promise.all(arr.map(function (f) {
      return f.arrayBuffer().then(function (buf) {
        var b = new Uint8Array(buf);
        if (b[0] === 0x50 && b[1] === 0x4b) return D.readZip(b);
        return [{ name: f.webkitRelativePath || f.name, text: new TextDecoder().decode(b) }];
      });
    })).then(function (lists) {
      var all = [].concat.apply([], lists);
      var skipped = all.filter(function (f) { return f.skipped; });
      var files = all.filter(function (f) { return !f.skipped; });
      return check(files).then(function () { if (skipped.length) $('status').textContent = u().skipped + skipped.map(function (s) { return s.name + ' (' + s.skipped + ')'; }).join(', '); });
    }).catch(function (e) { $('status').textContent = String(e && e.message || e); });
  }

  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  $('go').addEventListener('click', function () {
    var v = $('input').value;
    if (!v.trim()) { $('status').textContent = u().empty; return; }
    check([{ name: '', text: v }]);
  });
  $('clear').addEventListener('click', function () { $('input').value = ''; $('out').hidden = true; last = null; $('status').textContent = ''; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-demo]'), function (b) {
    b.addEventListener('click', function () {
      D.demo(b.getAttribute('data-demo')).then(function (text) { $('input').value = text; return check([{ name: '', text: text }]); });
    });
  });
  $('pick').addEventListener('change', function (e) { readFiles(e.target.files); });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { readFiles(e.dataTransfer && e.dataTransfer.files); });
  setLang(lang);
})();
