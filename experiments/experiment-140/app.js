/* Apagón — browser demo. Everything runs here; the page forbids itself any network request (CSP connect-src 'none'). */
(function () {
  'use strict';
  var P = window.Apagon;
  var UI = {
    en: {
      hook: 'Does your scanner, billing program or website send email through Microsoft 365 with a user name and password? Microsoft starts switching that off at the end of January 2027. See what stops and the way out for each one.',
      reportLabel: 'The report, or a list of addresses', reportHelp: 'Exchange admin center > Reports > Mail flow > SMTP AUTH clients. Choose 90 days and Export. Or type the mailboxes your devices use, one per line.',
      settingsLabel: 'Mail settings (optional)', settingsHelp: 'The mail part of wp-config.php, .env, a program or the scanner\'s page. Delete the password before pasting if you like: only the server, port and user are needed.',
      pick: 'Open the CSV', try: 'Or try invented data:', sOffice: 'An office', sWebsite: 'A WordPress site', sReady: 'Already on OAuth', clear: 'Clear',
      private: 'Nothing leaves this page: it forbids itself any network request. Passwords in pasted settings are not shown or stored.',
      who: 'Who sends', other: 'Other servers in the settings', copy: 'Copy', copied: 'Copied', failed: 'Select and copy by hand',
      limits: 'Limits: dates and rules were read from Microsoft on 28 December 2026 and may change. The tool does not connect to your organisation: it only knows what you paste and answer. It is for Microsoft 365 for business; personal Outlook.com accounts and Gmail have other rules.'
    },
    es: {
      hook: '¿Tu escáner, tu programa de facturación o tu sitio web envían correo por Microsoft 365 con usuario y contraseña? Microsoft empieza a apagar eso a finales de enero de 2027. Mira qué deja de funcionar y qué salida tiene cada uno.',
      reportLabel: 'El informe, o una lista de direcciones', reportHelp: 'Centro de administración de Exchange > Informes > Flujo de correo > Clientes SMTP AUTH. Elige 90 días y Exportar. O escribe los buzones que usan tus equipos, uno por línea.',
      settingsLabel: 'Configuración de correo (opcional)', settingsHelp: 'La parte de correo de wp-config.php, .env, un programa o la página del escáner. Si quieres, borra la contraseña antes de pegar: solo hacen falta servidor, puerto y usuario.',
      pick: 'Abrir el CSV', try: 'O prueba con datos inventados:', sOffice: 'Una oficina', sWebsite: 'Un sitio en WordPress', sReady: 'Ya con OAuth', clear: 'Limpiar',
      private: 'Nada sale de esta página: se prohíbe a sí misma cualquier petición de red. Las contraseñas de la configuración pegada no se muestran ni se guardan.',
      who: 'Quién envía', other: 'Otros servidores en la configuración', copy: 'Copiar', copied: 'Copiado', failed: 'Selecciónalo y cópialo a mano',
      limits: 'Límites: las fechas y reglas se leyeron de Microsoft el 28 de diciembre de 2026 y pueden cambiar. La herramienta no se conecta a tu organización: solo sabe lo que pegas y respondes. Es para Microsoft 365 para empresas; las cuentas personales de Outlook.com y Gmail tienen otras reglas.'
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var answers = {}, timer = null;

  function copyBox(text) {
    var u = UI[lang], box = el('div', 'batch'), pre = el('pre', null, text), b = el('button', null, u.copy); b.type = 'button';
    b.addEventListener('click', function () {
      var ok = function () { b.textContent = u.copied; }, no = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = u.failed; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, no); else no();
    });
    box.appendChild(pre); box.appendChild(b); return box;
  }

  function question(s, key, options) {
    var t = P.T[lang], l = el('label', null, t.q[key]), sel = el('select', s.missing.indexOf(key) >= 0 && s.route === 'answer' ? 'need' : null);
    sel.id = key + '|' + s.id;
    options.forEach(function (o) { var op = el('option', null, (key === 'kind' ? t.kind : t.yn)[o] + (key === 'kind' && s.guessed && o === s.kind ? ' (' + t.guess + ')' : '')); op.value = o; sel.appendChild(op); });
    sel.value = s[key];
    sel.addEventListener('change', function () { (answers[s.id] = answers[s.id] || {})[key] = sel.value; draw(sel.id); });
    l.appendChild(sel); return l;
  }

  function card(s) {
    var t = P.T[lang], c = el('article', 'sender ' + s.state), top = el('div', 'top'), sw = el('span', 'switch'); sw.setAttribute('aria-hidden', 'true');
    top.appendChild(sw); top.appendChild(el('span', 'name', s.id)); top.appendChild(el('span', 'state', t.state[s.state]));
    if (s.messages != null) top.appendChild(el('span', 'facts', s.messages.toLocaleString(lang) + ' ' + t.msgs));
    c.appendChild(top);
    s.notes.forEach(function (n) { c.appendChild(el('p', 'warn', P.noteText(s, n, lang))); });
    if (s.state === 'keeps') return c;
    var q = el('div', 'q');
    q.appendChild(question(s, 'kind', P.KINDS));
    if (s.kind !== 'person') ['outside', 'oauth', 'ip'].forEach(function (k) { if (k !== 'ip' || (s.kind !== 'website' && s.kind !== 'service')) q.appendChild(question(s, k, P.YN)); });
    c.appendChild(q);
    if (s.askFirst && s.route !== 'answer') c.appendChild(el('p', 'out', t.planB));
    var w = el('div', 'way'); w.appendChild(el('b', null, t.route[s.route][0])); w.appendChild(el('p', null, t.route[s.route][1])); c.appendChild(w);
    var steps = P.stepsFor(s, lang);
    if (steps.length) { var ol = el('ol'); steps.forEach(function (x) { ol.appendChild(el('li', null, x)); }); c.appendChild(ol); }
    ['no', 'maybe'].forEach(function (fit) {
      var list = Object.keys(s.options).filter(function (k) { return k !== s.route && s.options[k][0] === fit && s.options[k][1]; });
      if (list.length) c.appendChild(el('p', 'out', (fit === 'no' ? t.rejected : t.maybe) + ': ' + list.map(function (k) { return t.opt[k] + ' (' + t.why[s.options[k][1]] + ')'; }).join('; ') + '.'));
    });
    return c;
  }

  function draw(focusId) {
    var u = UI[lang], t = P.T[lang], out = $('out');
    document.documentElement.lang = lang;
    ['hook', 'report-label', 'report-help', 'settings-label', 'settings-help', 'pick', 'try', 's-office', 's-website', 's-ready', 'clear', 'private', 'limits'].forEach(function (id) { $(id).textContent = u[id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); })]; });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en')); $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    out.textContent = '';
    var report = $('report').value, settings = $('settings').value;
    out.classList.toggle('hidden', !(report.trim() || settings.trim()));
    if (out.classList.contains('hidden')) return;
    var r = P.analyze({ report: report, settings: settings, answers: answers }), vt = P.verdictText(r, lang), v = el('div', 'verdict ' + r.verdict);
    v.setAttribute('role', 'status'); v.appendChild(el('strong', null, vt.title)); v.appendChild(el('p', null, vt.text));
    if (r.error && r.verdict !== 'error') v.appendChild(el('p', null, t.error[r.error]));
    out.appendChild(v);
    if (r.senders.length) { out.appendChild(el('h2', null, u.who)); r.senders.forEach(function (s) { out.appendChild(card(s)); }); out.appendChild(el('p', 'facts', t.silent)); }
    if (r.places.length) { out.appendChild(el('h2', null, u.other)); var ul = el('ul'); r.places.forEach(function (p) { ul.appendChild(el('li', null, p.host + ' (' + t.line + ' ' + p.line + '): ' + P.placeText(p, lang))); }); out.appendChild(ul); }
    if (r.stops + r.check) {
      out.appendChild(el('h2', null, t.exTitle));
      out.appendChild(el('p', null, r.daysLeft < 0 ? t.exOver : P.fill(t.ex, { d: r.daysLeft }))); out.appendChild(el('p', null, t.exTrap));
      r.batches.forEach(function (b) { out.appendChild(copyBox(b.join(', '))); });
      if (r.overflow.length) out.appendChild(el('p', 'warn', P.fill(t.overflow, { n: r.overflow.length }) + ': ' + r.overflow.join(', ')));
      out.appendChild(el('h2', null, t.askTitle)); out.appendChild(copyBox(t.ask)); out.appendChild(el('p', 'facts', t.error550));
    }
    if (typeof focusId === 'string') { var f = document.getElementById(focusId); if (f) f.focus(); }
  }
  function later() { clearTimeout(timer); timer = setTimeout(draw, 250); }
  function open(files) { var f = files && files[0]; if (f) f.arrayBuffer().then(function (b) { $('report').value = P.decode(new Uint8Array(b)); draw(); }); }

  $('report').addEventListener('input', later); $('settings').addEventListener('input', later);
  $('file').addEventListener('change', function () { open(this.files); this.value = ''; });
  $('report').addEventListener('dragover', function (e) { e.preventDefault(); this.classList.add('over'); });
  $('report').addEventListener('dragleave', function () { this.classList.remove('over'); });
  $('report').addEventListener('drop', function (e) { this.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); open(e.dataTransfer.files); } });
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); }); $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  $('clear').addEventListener('click', function () { $('report').value = ''; $('settings').value = ''; answers = {}; draw(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-sample]'), function (b) {
    b.addEventListener('click', function () { var s = P.samples()[b.getAttribute('data-sample')]; $('report').value = s.report; $('settings').value = s.settings; answers = s.answers; draw(); });
  });
  draw();
})();
