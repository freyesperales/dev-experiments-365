/* Piloto — browser demo. Everything runs here; the page forbids itself any network request (CSP connect-src 'none'). */
(function () {
  'use strict';
  var P = window.Piloto;
  var UI = {
    en: {
      hook: 'Your WordPress says "auto-updates enabled". Is anything really being updated? Paste what your site says and see what updates by itself, what stops it and how to fix it.',
      siteLabel: 'What your site says', siteHelp: 'Tools > Site Health > Info > "Copy site info to clipboard". You can also add, below it, what the Status tab says about background updates, or the output of "wp cron event list".',
      configLabel: 'Lines from wp-config.php (optional)', configHelp: 'Only the define lines about updates and cron. Never paste the passwords: they are not needed.',
      try: 'Or try invented data:', sAgency: 'A site from an agency', sGit: 'A leftover .git', sHealthy: 'All in order', clear: 'Clear',
      private: 'Nothing leaves this page: it forbids itself any network request. Nothing is stored.',
      copy: 'Copy', copied: 'Copied', failed: 'Select and copy by hand', yes: 'Yes', no: 'No', dunno: "I don't know",
      limits: 'Limits: the tool only knows what you paste. A plugin, your hosting company or a remote management service may update the site another way, or block it without leaving a trace here. Rules read from the code of WordPress 7.2; versions as of '
    },
    es: {
      hook: 'Tu WordPress dice «Actualizaciones automáticas activadas». ¿De verdad se actualiza algo? Pega lo que dice tu sitio y mira qué se actualiza solo, qué lo detiene y cómo arreglarlo.',
      siteLabel: 'Lo que dice tu sitio', siteHelp: 'Herramientas > Salud del sitio > Información > «Copiar la información del sitio al portapapeles». Debajo puedes agregar lo que dice la pestaña Estado sobre las actualizaciones en segundo plano, o la salida de «wp cron event list».',
      configLabel: 'Líneas de wp-config.php (opcional)', configHelp: 'Solo las líneas define sobre actualizaciones y cron. No pegues nunca las contraseñas: no hacen falta.',
      try: 'O prueba con datos inventados:', sAgency: 'Un sitio de agencia', sGit: 'Un .git olvidado', sHealthy: 'Todo en orden', clear: 'Limpiar',
      private: 'Nada sale de esta página: se prohíbe a sí misma cualquier petición de red. No se guarda nada.',
      copy: 'Copiar', copied: 'Copiado', failed: 'Selecciónalo y cópialo a mano', yes: 'Sí', no: 'No', dunno: 'No lo sé',
      limits: 'Límites: la herramienta solo sabe lo que pegas. Un plugin, tu hosting o un servicio de gestión remota pueden actualizar el sitio por otra vía, o bloquearlo sin dejar rastro aquí. Reglas leídas del código de WordPress 7.2; versiones al '
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var answers = {}, asked = {}, timer = null;
  var KEY = { ftp: 'ftp', vcs: 'git', cron: 'serverCron' };

  function copyBox(text) {
    var u = UI[lang], box = el('div', 'batch'), pre = el('pre', null, text), b = el('button', null, u.copy); b.type = 'button';
    b.addEventListener('click', function () {
      var ok = function () { b.textContent = u.copied; }, no = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = u.failed; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, no); else no();
    });
    box.appendChild(pre); box.appendChild(b); return box;
  }
  function question(id) {
    var u = UI[lang], l = el('label', null, P.T[lang].askGate[id]), sel = el('select'), k = KEY[id]; sel.id = 'q-' + k;
    [['', u.dunno], ['yes', u.yes], ['no', u.no]].forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
    sel.value = answers[k] || '';
    sel.addEventListener('change', function () { answers[k] = sel.value; draw(sel.id); });
    l.appendChild(sel); return l;
  }
  function item(cls, title, state) {
    var c = el('article', 'item ' + cls), top = el('div', 'top'), sw = el('span', 'switch'); sw.setAttribute('aria-hidden', 'true');
    top.appendChild(sw); top.appendChild(el('span', 'name', title)); if (state) top.appendChild(el('span', 'state', state)); c.appendChild(top); return c;
  }

  function draw(focusId) {
    var u = UI[lang], t = P.T[lang], out = $('out');
    document.documentElement.lang = lang;
    ['hook', 'site-label', 'site-help', 'config-label', 'config-help', 'try', 's-agency', 's-git', 's-healthy', 'clear', 'private'].forEach(function (id) { $(id).textContent = u[id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); })]; });
    $('limits').textContent = u.limits + P.versions.date + '.';
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en')); $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    out.textContent = '';
    var r = P.analyze({ config: $('config').value, site: $('site').value, answers: answers });
    out.classList.toggle('hidden', r.verdict === 'empty');
    if (r.verdict === 'empty') return;
    var vt = t.verdict[r.verdict], v = el('div', 'verdict ' + (r.bad ? 'off' : /^(check|plugins)$/.test(r.verdict) ? 'check' : 'on'));
    v.setAttribute('role', 'status'); v.appendChild(el('strong', null, vt[0])); v.appendChild(el('p', null, vt[1])); out.appendChild(v);

    var stops = r.gates.filter(function (g) { return g.state !== 'ask'; }), open = r.gates.filter(function (g) { return g.state === 'ask'; });
    if (stops.length) {
      out.appendChild(el('h2', null, t.blocks));
      stops.forEach(function (g) {
        var x = P.gateText(g, lang), c = item(g.state === 'block' ? 'off' : 'check', x.title);
        if (x.where) c.appendChild(el('p', 'facts', x.where)); c.appendChild(el('p', null, x.text)); c.appendChild(el('p', 'fix', x.fix)); out.appendChild(c);
      });
    }
    // A question stays on screen after it is answered, so the answer can be changed
    open.forEach(function (g) { asked[g.id] = true; });
    var qs = ['ftp', 'vcs', 'cron'].filter(function (id) { return asked[id] && (answers[KEY[id]] || open.some(function (g) { return g.id === id; })); });
    if (qs.length) {
      out.appendChild(el('h2', null, t.open)); var q = el('div', 'q'); q.style.background = 'var(--card)'; qs.forEach(function (id) { q.appendChild(question(id)); }); out.appendChild(q);
      open.filter(function (g) { return g.id === 'cron'; }).forEach(function (g) { var x = P.gateText(g, lang); out.appendChild(el('p', null, x.text + ' ' + x.fix)); });
      if (open.length) out.appendChild(el('p', 'facts', t.how));
    }
    out.appendChild(el('h2', null, t.lanes)); var grid = el('div', 'grid');
    r.lanes.forEach(function (l) { var c = item({ runs: 'on', blocked: 'off', off: 'check', unknown: 'check' }[l.state], t.lane[l.id], t.state[l.state]); P.laneText(l, r, lang).forEach(function (x) { c.appendChild(el('p', null, x)); }); grid.appendChild(c); });
    out.appendChild(grid);
    var ns = r.notes.map(function (n) { return P.noteText(n, lang); }); if (r.multisite) ns.push(t.multisite); if (r.stale) ns.push(P.fill(t.stale, { d: r.stale }));
    if (ns.length) { out.appendChild(el('h2', null, t.notes)); var ul = el('ul', 'notes'); ns.forEach(function (n) { ul.appendChild(el('li', null, n)); }); out.appendChild(ul); }
    var m = P.message(r, lang); if (m) { out.appendChild(el('h2', null, t.msgTitle)); out.appendChild(copyBox(m)); }
    out.appendChild(el('p', 'facts', t.after));
    if (typeof focusId === 'string') { var f = $(focusId); if (f) f.focus(); }
  }
  function later() { clearTimeout(timer); timer = setTimeout(draw, 250); }
  $('site').addEventListener('input', later); $('config').addEventListener('input', later);
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); }); $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  $('clear').addEventListener('click', function () { $('site').value = ''; $('config').value = ''; answers = {}; asked = {}; draw(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-sample]'), function (b) {
    b.addEventListener('click', function () { var s = P.samples()[b.getAttribute('data-sample')]; $('site').value = s.site; $('config').value = s.config; answers = Object.assign({}, s.answers); asked = {}; draw(); });
  });
  draw();
})();
