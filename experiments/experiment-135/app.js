/* Preaviso — browser page. Everything runs here; the page forbids itself any network request (CSP connect-src 'none'). */
(function () {
  'use strict';
  var P = window.Preaviso;
  var UI = {
    en: {
      hook: 'Shopify is removing apps that do not protect the keys to your store. The first removal is on 15 January 2027. List your apps to see which ones stop working, when, and what to save before.',
      how: 'In your Shopify admin open Settings > Apps and choose each app: since November 2026 it shows whether the app restricts access by IP and whether its access tokens expire. Copy the answers here. If you do not know one, leave "I don\'t know".',
      add: 'Add an app', sample: 'Try an invented store', open: 'Open a saved list', save: 'Save the list (CSV)', clear: 'Clear', private: 'Nothing leaves this page and nothing is stored: save the list if you want to come back to it.',
      name: 'App name', type: 'Who made it', types: { '?': 'I don\'t know', store: 'Shopify App Store', agency: 'Agency or developer', own: 'Created in my store' },
      ip: 'Restricts access by IP?', tokens: 'Do its tokens expire?', notice: 'Shopify shows a removal notice?', scripttag: 'Uses script tags?', activity: 'Latest activity', created: 'Created on (custom apps)', scopes: 'Permissions, if you have the technical list (read_orders, write_themes…)', essential: 'My store needs it to sell',
      yn: { '?': 'I don\'t know', yes: 'Yes', no: 'No' }, remove: 'Remove', apps: 'App by app', ics: 'Save the dates to my calendar', copy: 'Copy the message', copied: 'Copied', asOf: 'Calculated for', none: 'Nothing to do for the dates this tool knows.',
      tagHelp: 'To find script tags, paste your store\'s page source into Trastienda (experiment 108).',
      limits: 'Limits: this page works from your answers; it does not connect to your store. It knows the dates Shopify had published by 22 December 2026, and Shopify has changed them before: check the notice in your admin. The list of delicate permissions is this tool\'s choice.'
    },
    es: {
      hook: 'Shopify está retirando las apps que no protegen las llaves de tu tienda. El primer retiro es el 15 de enero de 2027. Anota tus apps y verás cuáles dejan de funcionar, cuándo y qué guardar antes.',
      how: 'En tu panel de Shopify abre Configuración > Apps y elige cada app: desde noviembre de 2026 muestra si restringe el acceso por IP y si sus tokens de acceso vencen. Copia aquí las respuestas. Si no sabes una, deja «No lo sé».',
      add: 'Agregar una app', sample: 'Probar con una tienda inventada', open: 'Abrir una lista guardada', save: 'Guardar la lista (CSV)', clear: 'Limpiar', private: 'Nada sale de esta página y nada queda guardado: guarda la lista si quieres retomarla después.',
      name: 'Nombre de la app', type: 'Quién la hizo', types: { '?': 'No lo sé', store: 'Shopify App Store', agency: 'Agencia o desarrollador', own: 'Creada en mi tienda' },
      ip: '¿Restringe el acceso por IP?', tokens: '¿Vencen sus tokens?', notice: '¿Shopify muestra un aviso de retiro?', scripttag: '¿Usa script tags?', activity: 'Última actividad', created: 'Fecha de creación (apps a medida)', scopes: 'Permisos, si tienes la lista técnica (read_orders, write_themes…)', essential: 'Mi tienda la necesita para vender',
      yn: { '?': 'No lo sé', yes: 'Sí', no: 'No' }, remove: 'Quitar', apps: 'App por app', ics: 'Guardar las fechas en mi calendario', copy: 'Copiar el mensaje', copied: 'Copiado', asOf: 'Calculado para el', none: 'Nada que hacer por las fechas que conoce esta herramienta.',
      tagHelp: 'Para encontrar script tags, pega el código de página de tu tienda en Trastienda (experimento 108).',
      limits: 'Límites: esta página trabaja con tus respuestas; no se conecta a tu tienda. Conoce las fechas que Shopify había publicado al 22 de diciembre de 2026, y Shopify ya las ha cambiado antes: comprueba el aviso en tu panel. La lista de permisos delicados es una elección de esta herramienta.'
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var blank = function () { return { name: '', type: '?', ip: '?', tokens: '?', notice: '?', scripttag: '?', activity: '', created: '', essential: '', scopes: '' }; };
  var apps = [blank()], pinned = null, last = null;

  function select(a, key, options) {
    var s = el('select');
    Object.keys(options).forEach(function (k) { var o = el('option', null, options[k]); o.value = k; s.appendChild(o); });
    s.value = options[a[key]] ? a[key] : '?';
    s.addEventListener('change', function () { a[key] = s.value; results(); });
    return s;
  }
  function input(a, key, type) {
    var i = el('input'); i.type = type; i.value = a[key] || '';
    i.addEventListener('input', function () { a[key] = i.value; results(); });
    return i;
  }
  function field(label, control, cls) { var l = el('label', cls, label); l.appendChild(control); return l; }

  function form() {
    var u = UI[lang], box = $('apps'); box.textContent = '';
    apps.forEach(function (a) {
      var card = el('div', 'app'), g = el('div', 'grid');
      g.appendChild(field(u.name, input(a, 'name', 'text')));
      g.appendChild(field(u.type, select(a, 'type', u.types)));
      ['ip', 'tokens', 'notice'].forEach(function (k) { g.appendChild(field(u[k], select(a, k, u.yn))); });
      var tag = field(u.scripttag, select(a, 'scripttag', u.yn)); tag.title = u.tagHelp; g.appendChild(tag);
      g.appendChild(field(u.activity, input(a, 'activity', 'date')));
      g.appendChild(field(u.created, input(a, 'created', 'date')));
      g.appendChild(field(u.scopes, input(a, 'scopes', 'text'), 'wide'));
      card.appendChild(g);
      var bar = el('div', 'bar2'), ess = el('label', 'ess'), c = el('input'); c.type = 'checkbox'; c.checked = a.essential === 'yes';
      c.addEventListener('change', function () { a.essential = c.checked ? 'yes' : ''; results(); });
      ess.appendChild(c); ess.appendChild(document.createTextNode(u.essential)); bar.appendChild(ess);
      var rm = el('button', null, u.remove); rm.type = 'button';
      rm.addEventListener('click', function () { apps.splice(apps.indexOf(a), 1); if (!apps.length) apps.push(blank()); draw(); });
      bar.appendChild(rm); card.appendChild(bar); box.appendChild(card);
    });
  }
  function download(name, type, text) {
    var url = URL.createObjectURL(new Blob([text], { type: type })), a = el('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function named() { return apps.filter(function (a) { return a.name.trim(); }); }

  function results() {
    var out = $('out'), u = UI[lang], t = P.T[lang]; out.textContent = '';
    if (!named().length) { last = null; out.classList.add('hidden'); return; }
    out.classList.remove('hidden');
    var res = last = P.analyze(named(), pinned ? { today: pinned } : {}), w = P.verdictWords(res, lang);
    var v = el('div', 'verdict ' + { stops: 'fix', ask: 'check', clear: 'ok' }[res.verdict]);
    v.appendChild(el('strong', null, w.title)); v.appendChild(el('p', null, w.text)); out.appendChild(v);
    out.appendChild(el('p', 'facts', u.asOf + ' ' + P.longDate(res.today, lang)));
    if (res.calendar.length) {
      out.appendChild(el('h2', null, t.calendar));
      var ul = el('ul', 'cal');
      res.calendar.forEach(function (c) {
        var li = el('li'), d = el('b', null, P.longDate(c.date, lang)); d.appendChild(el('small', null, c.past ? t.passed : t.left(c.left)));
        li.appendChild(d); li.appendChild(el('span', null, c.apps.join(', ') + ': ' + t.cal[c.key])); ul.appendChild(li);
      });
      out.appendChild(ul);
      if (P.ics(res, lang)) {
        var row = el('div', 'row'), b = el('button', null, u.ics); b.type = 'button';
        b.addEventListener('click', function () { download('shopify-apps.ics', 'text/calendar', P.ics(last, lang)); }); row.appendChild(b); out.appendChild(row);
      }
    }
    out.appendChild(el('h2', null, u.apps));
    res.apps.forEach(function (a) {
      var card = el('div', 'group ' + a.level), top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + a.level, t.level[a.level])); top.appendChild(el('span', 'title', a.name));
      top.appendChild(el('span', 'count', t.type[a.type] + (a.essential ? ' · ' + t.essential : ''))); card.appendChild(top);
      if (a.level === 'ok') card.appendChild(el('p', null, u.none));
      a.findings.forEach(function (f) {
        var x = P.words(f, lang), d = P.when(f, lang), box = el('div', 'finding'), h = el('div', 'top');
        h.appendChild(el('span', 'chip ' + f.level, t.level[f.level])); h.appendChild(el('span', 'title', x.title)); if (d) h.appendChild(el('span', 'count', d));
        box.appendChild(h); box.appendChild(el('p', null, x.why)); box.appendChild(el('p', null, t.what + ': ' + x.fix)); card.appendChild(box);
      });
      var m = P.message(a, lang);
      if (m) {
        var det = el('details'), pre = el('pre', null, m), cp = el('button', null, u.copy); cp.type = 'button';
        cp.addEventListener('click', function () {
          var pick = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); };
          if (!navigator.clipboard) return pick();
          navigator.clipboard.writeText(m).then(function () { cp.textContent = u.copied; }, pick);
        });
        det.appendChild(el('summary', null, t.message)); det.appendChild(pre); det.appendChild(cp); card.appendChild(det);
      }
      out.appendChild(card);
    });
  }
  function draw() {
    var u = UI[lang]; document.documentElement.lang = lang;
    ['hook', 'how', 'add', 'sample', 'open', 'save', 'clear', 'private', 'limits'].forEach(function (k) { $(k).textContent = u[k]; });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en')); $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    form(); results();
  }

  $('add').addEventListener('click', function () { apps.push(blank()); draw(); $('apps').lastChild.querySelector('input').focus(); });
  $('sample').addEventListener('click', function () { apps = P.demo().map(function (a) { return Object.assign(blank(), a); }); pinned = P.AS_OF; $('error').textContent = ''; draw(); $('out').scrollIntoView(); });
  $('clear').addEventListener('click', function () { apps = [blank()]; pinned = null; $('error').textContent = ''; draw(); });
  $('save').addEventListener('click', function () { download('shopify-apps.csv', 'text/csv', P.toCsv(named())); });
  $('file').addEventListener('change', function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    f.text().then(function (text) {
      var r = P.readList(text); if (!r.error && !r.apps.length) r.error = 'empty';
      $('error').textContent = r.error ? P.T[lang].err[r.error] : ''; if (r.error) return;
      pinned = null; // reads what the CSV says, including Spanish yes/no words, then fills the form with it
      apps = P.analyze(r.apps).apps.map(function (a) { return { name: a.name, type: a.type, ip: a.ip, tokens: a.tokens, notice: a.notice, scripttag: a.scripttag, activity: a.activity || '', created: a.created || '', essential: a.essential ? 'yes' : '', scopes: a.scopes.join(' ') }; });
      draw();
    });
  });
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); });
  $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  draw();
})();
