/* Precinto — browser demo. Everything runs here; the page forbids itself any network request (CSP connect-src 'none'). */
(function () {
  'use strict';
  var P = window.Precinto;
  var UI = {
    en: {
      hook: 'Emails from Google, Microsoft or other providers with a .json.gz attached and "Report Domain" in the subject are TLS reports. Drop them here: see whether mail to your domain arrives encrypted, what breaks it, and whether MTA-STS can go from testing to enforce.',
      dropTitle: 'Drop the TLS report files here', dropHelp: 'The .json or .json.gz attachments, a .zip of them, or the saved emails (.eml). Two weeks of reports from two providers or more give a real answer.',
      pick: 'Choose files', private: 'Nothing leaves this page. It makes no network request (the page forbids them to itself); files and text are read in your browser.',
      policyLabel: 'Your mta-sts.txt (optional)', policyHelp: 'Open https://mta-sts.YOURDOMAIN/.well-known/mta-sts.txt and paste what you see. Checked line by line and against the reports.',
      mxLabel: 'Your MX records (optional)', mxHelp: 'One per line, or the output of: nslookup -type=mx yourdomain (Windows) or dig MX yourdomain +short. Checked against the policy.',
      try: 'Or try invented reports:', sFetch: 'Policy cannot be downloaded', sMoved: 'Moved to a new mail provider', sReady: 'Ready for enforce', sEnforce: 'Enforced, certificate expired', clear: 'Clear',
      reading: 'Reading…', what: 'What we found', files: 'Files', read: '{n} report(s) read.', policyOnly: 'Policy and MX checked (no reports dropped).',
      limits: 'Limits: a TLS report counts connections between mail servers, not messages, and only senders that support TLS-RPT send one (Google and Microsoft do; many small providers do not). The "ready" verdict needs 14 days and two senders by default: that number is this tool\'s choice, not a standard. It does not look up your DNS or download your policy: paste them. DANE failures are explained but the enforce verdict is about MTA-STS. Some causes in the explanations are reported by users and are labelled so.'
    },
    es: {
      hook: 'Los correos de Google, Microsoft u otros proveedores con un .json.gz adjunto y «Report Domain» en el asunto son informes TLS. Suéltalos aquí: verás si el correo que llega a tu dominio viaja cifrado, qué lo rompe y si MTA-STS ya puede pasar de testing a enforce.',
      dropTitle: 'Suelta aquí los archivos de los informes TLS', dropHelp: 'Los adjuntos .json o .json.gz, un .zip con ellos o los correos guardados (.eml). Con dos semanas de informes de dos proveedores o más la respuesta es real.',
      pick: 'Elegir archivos', private: 'Nada sale de esta página. No hace ninguna petición de red (la página se lo prohíbe a sí misma); los archivos y el texto se leen en tu navegador.',
      policyLabel: 'Tu mta-sts.txt (opcional)', policyHelp: 'Abre https://mta-sts.TUDOMINIO/.well-known/mta-sts.txt y pega lo que veas. Se revisa línea por línea y contra los informes.',
      mxLabel: 'Tus registros MX (opcional)', mxHelp: 'Uno por línea, o el resultado de: nslookup -type=mx tudominio (Windows) o dig MX tudominio +short. Se comparan con la política.',
      try: 'O prueba con informes inventados:', sFetch: 'No se puede descargar la política', sMoved: 'Cambio de proveedor de correo', sReady: 'Listo para enforce', sEnforce: 'En enforce, certificado vencido', clear: 'Limpiar',
      reading: 'Leyendo…', what: 'Lo que encontramos', files: 'Archivos', read: '{n} informe(s) leído(s).', policyOnly: 'Política y MX revisados (no se soltaron informes).',
      limits: 'Límites: un informe TLS cuenta conexiones entre servidores de correo, no mensajes, y solo lo envían los remitentes que admiten TLS-RPT (Google y Microsoft sí; muchos proveedores pequeños no). El veredicto «listo» pide 14 días y dos remitentes por defecto: ese número es una decisión de esta herramienta, no una norma. No consulta tu DNS ni descarga tu política: pégalos. Los fallos de DANE se explican, pero el veredicto sobre enforce es sobre MTA-STS. Algunas causas de las explicaciones vienen de usuarios y así se indica.'
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var inputs = [], last = null, timer = null;
  var VCLASS = { ready: 'ok', enforced: 'ok', wait: 'check', 'check-first': 'check', 'fix-first': 'fix', refusing: 'fix', 'not-seen': 'check', off: 'check', 'dane-only': 'check', 'no-reports': 'check' };

  function chrome() {
    var u = UI[lang];
    document.documentElement.lang = lang;
    ['hook', 'drop-title', 'drop-help', 'pick', 'private', 'try', 'clear', 'limits', 'policy-label', 'policy-help', 'mx-label', 'mx-help', 's-fetch', 's-moved', 's-ready', 's-enforce'].forEach(function (id) {
      var k = id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); });
      $(id).textContent = u[k];
    });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en'));
    $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
  }

  function fill(s, p) { return s.replace(/\{(\w+)\}/g, function (m, k) { return p[k] != null ? p[k] : m; }); }

  function draw() {
    chrome();
    var out = $('out'); out.textContent = '';
    if (!last) { out.classList.add('hidden'); return; }
    out.classList.remove('hidden');
    var t = P.T[lang], u = UI[lang], res = last;
    if (!res.domains.length) {
      var none = el('div', 'verdict check'), vv = t.verdict['no-reports'];
      none.appendChild(el('strong', null, vv[0])); none.appendChild(el('p', null, vv[1])); out.appendChild(none);
    }
    res.domains.forEach(function (d) {
      out.appendChild(el('h2', 'domain', d.domain));
      var vw = P.verdictWords(d, lang), v = el('div', 'verdict ' + VCLASS[d.verdict]);
      v.appendChild(el('strong', null, vw.title)); v.appendChild(el('p', null, vw.text));
      out.appendChild(v);
      if (d.total || Object.keys(d.reporters).length) {
        out.appendChild(el('p', 'facts', t.period + ': ' + P.day(d.start) + ' → ' + P.day(d.end) + ' (' + d.days + ' ' + t.days + ') · ' + t.mode + ': ' + (d.mode || '?')));
        out.appendChild(el('p', 'facts', t.sessions + ': ' + P.num(d.ok, lang) + ' ' + t.okw + ', ' + P.num(d.bad, lang) + ' ' + t.badw + ' (' + P.pct(d.bad, d.total) + ')'));
        if (d.total) {
          var bar = el('div', 'bar'); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', P.pct(d.ok, d.total) + ' ' + t.okw);
          [['ok', d.ok], ['fix', d.bad]].forEach(function (s) { if (s[1]) { var seg = el('span', s[0]); seg.style.width = (100 * s[1] / d.total) + '%'; bar.appendChild(seg); } });
          out.appendChild(bar);
        }
        out.appendChild(el('p', 'facts', t.reporters + ': ' + Object.keys(d.reporters).map(function (o) { var r = d.reporters[o]; return o + ' (' + P.num(r.ok + r.bad, lang) + (r.bad ? ', ' + P.num(r.bad, lang) + ' ' + t.badw : '') + ')'; }).join(' · ')));
      }
      out.appendChild(el('h2', null, u.what));
      if (!d.findings.some(function (f) { return f.level === 'fix' || f.level === 'check'; })) {
        var okc = el('div', 'group ok'), top0 = el('div', 'top');
        top0.appendChild(el('span', 'chip ok', 'OK')); top0.appendChild(el('span', 'title', t.nothing)); okc.appendChild(top0); out.appendChild(okc);
      }
      d.findings.forEach(function (f) {
        var w = P.words(f, lang, d.domain), card = el('div', 'group ' + f.level), top = el('div', 'top');
        top.appendChild(el('span', 'chip ' + f.level, t.level[f.level]));
        top.appendChild(el('span', 'title', w.title));
        if (f.key === 'failure') top.appendChild(el('span', 'count', f.p.mx + ' · ' + P.num(f.p.count, lang) + ' · ' + P.pct(f.p.count, d.total)));
        card.appendChild(top);
        if (w.why) card.appendChild(el('p', null, w.why));
        if (w.fix) card.appendChild(el('p', null, t.fix + ': ' + w.fix));
        if (f.key === 'failure') {
          card.appendChild(el('p', 'detail', t.by + ' ' + Object.keys(f.p.reporters).map(function (o) { return o + ' (' + P.num(f.p.reporters[o], lang) + ')'; }).join(', ') +
            (f.p.ipCount ? ' · ' + t.ips + ' ' + f.p.ips.join(', ') + (f.p.ipCount > f.p.ips.length ? ' +' + (f.p.ipCount - f.p.ips.length) : '') : '')));
          if (f.p.demoted) card.appendChild(el('p', 'detail', t.demoted));
        }
        out.appendChild(card);
      });
    });
    out.appendChild(el('h2', null, u.files));
    out.appendChild(el('p', 'facts', res.reportCount ? fill(u.read, { n: res.reportCount }) : u.policyOnly));
    var ul = el('ul', 'files');
    if (res.duplicates) ul.appendChild(el('li', null, fill(t.dup, { n: res.duplicates })));
    Object.keys(res.quirks || {}).forEach(function (k) { ul.appendChild(el('li', null, t.quirkHead + ': ' + (t.quirk[k] || k) + ' — ' + res.quirks[k].filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', '))); });
    (res.skipped || []).forEach(function (s) { ul.appendChild(el('li', null, s.name + ': ' + (t.skip[s.reason] || s.reason))); });
    if (ul.children.length) out.appendChild(ul);
  }

  function analyze() {
    var policy = $('policy').value, mx = $('mx').value;
    last = inputs.length || policy.trim() || mx.trim() ? P.read(inputs, { policy: policy, mx: mx }) : null;
    draw();
  }
  function later() { clearTimeout(timer); timer = setTimeout(analyze, 250); }

  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    $('drop-title').textContent = UI[lang].reading;
    Promise.all(files.map(function (f) {
      return f.arrayBuffer().then(function (buf) { return { name: f.name, data: new Uint8Array(buf) }; }, function () { return { name: f.name, data: new Uint8Array(0) }; });
    })).then(function (read) { inputs = inputs.concat(read); analyze(); });
  }

  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { addFiles(e.dataTransfer && e.dataTransfer.files); });
  drop.addEventListener('keydown', function (e) { if (e.target === drop && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('file').click(); } });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
  $('file').addEventListener('change', function () { addFiles(this.files); this.value = ''; });
  $('policy').addEventListener('input', later);
  $('mx').addEventListener('input', later);
  // A report pasted as text (outside the two boxes) is read too.
  document.addEventListener('paste', function (e) {
    if (e.target && e.target.tagName === 'TEXTAREA') return;
    var cd = e.clipboardData; if (!cd) return;
    if (cd.files && cd.files.length) { addFiles(cd.files); return; }
    var text = cd.getData('text');
    if (text && /^\s*\{/.test(text) && /"policies"\s*:/.test(text)) { inputs.push({ name: 'pasted.json', data: text }); analyze(); }
  });
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); });
  $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  $('clear').addEventListener('click', function () { inputs = []; $('policy').value = ''; $('mx').value = ''; analyze(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-sample]'), function (b) {
    b.addEventListener('click', function () {
      var s = P.samples()[b.getAttribute('data-sample')];
      inputs = s.files; $('policy').value = s.policy; $('mx').value = s.mx; analyze();
    });
  });
  draw();
})();
