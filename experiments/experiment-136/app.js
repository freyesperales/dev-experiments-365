/* Vigencia — browser page. The only request it makes is the lookup you ask for: the domain name, to the registry of its ending. */
(function () {
  'use strict';
  var V = window.Vigencia;
  var UI = {
    en: {
      hook: 'When does your domain expire, what happens the day after, and can someone move it to another company? Read its public record in plain words.',
      domainLabel: 'Your domain', go: 'Look it up', wait: 'Asking the registry…',
      private: 'Only the domain name is sent, to the registry of its ending. What you paste stays on this page.',
      pasteTitle: 'Paste the record instead (needed for .es, .cl and other country endings)', pasteLabel: 'Registration record', pasteHelp: 'The whole result of a WHOIS search, or RDAP JSON.',
      paste2Label: 'Your registrar\'s own record (optional)', paste2Help: 'The registry may show a date nobody has paid for. If you also paste the record from the company you pay, both dates are compared.',
      typedLabel: 'Expiry date in your account (optional)', typedHelp: 'For endings that do not publish it. With the domain typed above, the date alone is enough.', read: 'Read', search: function (d) { return 'Search ' + d + ' in the official lookup'; }, second: 'Open your registrar\'s own record to compare the dates',
      demos: { locked: 'Example: in order', soon: 'Example: expires soon', deleted: 'Example: deleted', cl: 'Example: .cl' },
      ics: 'Save reminders to my calendar', copy: 'Copy the message', copied: 'Copied', found: 'What to look at', asOf: 'Calculated for',
      limits: 'Limits: it reads what the registry publishes. It cannot see who controls the account, whether the renewal is paid or whether a card has expired. After-expiry dates for .com and similar endings are the earliest the rules allow; your registrar may give you more days. Endings of other countries have their own rules.'
    },
    es: {
      hook: '¿Cuándo vence tu dominio, qué pasa al día siguiente y puede alguien moverlo a otra empresa? Lee su ficha pública en palabras sencillas.',
      domainLabel: 'Tu dominio', go: 'Consultar', wait: 'Preguntando al registro…',
      private: 'Solo se envía el nombre del dominio, al registro de su terminación. Lo que pegues se queda en esta página.',
      pasteTitle: 'Pegar la ficha (necesario para .es, .cl y otras terminaciones de país)', pasteLabel: 'Ficha de registro', pasteHelp: 'El resultado completo de una búsqueda WHOIS, o el JSON de RDAP.',
      paste2Label: 'La ficha de tu registrador (opcional)', paste2Help: 'El registro puede mostrar una fecha que nadie ha pagado. Si pegas también la ficha de la empresa a la que le pagas, se comparan las dos fechas.',
      typedLabel: 'Vencimiento que muestra tu cuenta (opcional)', typedHelp: 'Para las terminaciones que no lo publican. Con el dominio escrito arriba, basta la fecha.', read: 'Leer', search: function (d) { return 'Buscar ' + d + ' en la consulta oficial'; }, second: 'Abrir la ficha de tu registrador para comparar las fechas',
      demos: { locked: 'Ejemplo: en orden', soon: 'Ejemplo: vence pronto', deleted: 'Ejemplo: eliminado', cl: 'Ejemplo: .cl' },
      ics: 'Guardar recordatorios en mi calendario', copy: 'Copiar el mensaje', copied: 'Copiado', found: 'En qué fijarte', asOf: 'Calculado para el',
      limits: 'Límites: lee lo que el registro publica. No puede ver quién controla la cuenta, si la renovación está pagada ni si una tarjeta venció. Las fechas posteriores al vencimiento en .com y similares son las más tempranas que permiten las reglas; tu registrador puede darte más días. Las terminaciones de otros países tienen sus propias reglas.'
    }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var button = function (text, fn) { var b = el('button', null, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; };
  var qs = new URLSearchParams(location.search);
  var lang = qs.get('lang') === 'es' || (!qs.get('lang') && /^es/i.test(navigator.language || '')) ? 'es' : 'en';
  var record = null, pinned = null, error = null, searchFor = null, turn = 0;

  function download(name, type, text) {
    var url = URL.createObjectURL(new Blob([text], { type: type })), a = el('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function show(res, today) { turn++; record = res.record || null; error = res.error || null; pinned = today || null; draw(); if (record) $('out').scrollIntoView({ block: 'start' }); }

  function results() {
    var out = $('out'), u = UI[lang], t = V.T[lang]; out.textContent = ''; out.classList.toggle('hidden', !record); if (!record) return;
    var r = V.analyze(record, pinned ? { now: pinned } : {}), w = V.verdictWords(r, lang);
    out.appendChild(el('h2', 'domain', r.domain));
    var v = el('div', 'verdict ' + r.verdict); v.appendChild(el('strong', null, w.title)); v.appendChild(el('p', null, w.text)); out.appendChild(v);
    out.appendChild(el('p', 'facts', u.asOf + ' ' + V.longDate(r.today, lang)));
    if (V.ics(r, lang)) { var row = el('div', 'row'); row.appendChild(button(u.ics, function () { download(r.domain + '.ics', 'text/calendar', V.ics(r, lang)); })); out.appendChild(row); }
    out.appendChild(el('h2', null, u.found));
    r.findings.forEach(function (f) {
      var x = V.words(f, lang), g = el('div', 'group ' + f.level), top = el('div', 'top');
      top.appendChild(el('span', 'chip ' + f.level, t.level[f.level])); top.appendChild(el('span', 'title', x.title)); g.appendChild(top); g.appendChild(el('p', null, x.why));
      if (x.fix) g.appendChild(el('p', null, t.todo + ': ' + x.fix)); out.appendChild(g);
    });
    if (r.timeline.length) {
      out.appendChild(el('h2', null, t.timeline)); var ul = el('ul', 'cal');
      r.timeline.forEach(function (x) { var li = el('li', x.date < r.today ? 'past' : null); li.appendChild(el('b', null, V.longDate(x.date, lang))); li.appendChild(el('span', null, V.TIME[lang][x.key])); ul.appendChild(li); });
      out.appendChild(ul);
    }
    out.appendChild(el('h2', null, t.facts)); var dl = el('dl', 'facts');
    V.facts(r, lang).forEach(function (x) { dl.appendChild(el('dt', null, x[0])); dl.appendChild(el('dd', null, x[1])); }); out.appendChild(dl);
    if (record.registrarUrl && !record.registrarExpires) { var p = el('p'), a = el('a', null, u.second); a.href = record.registrarUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.appendChild(a); out.appendChild(p); }
    out.appendChild(el('h2', null, t.byhand)); var by = el('ul', 'notes'); V.BYHAND[lang].forEach(function (x) { by.appendChild(el('li', null, x)); }); out.appendChild(by);
    var det = el('details'), m = V.message(r, lang), pre = el('pre', null, m); det.appendChild(el('summary', null, t.message)); det.appendChild(pre);
    det.appendChild(button(u.copy, function (b) {
      var pick = function () { var s = getSelection(), g = document.createRange(); g.selectNodeContents(pre); s.removeAllRanges(); s.addRange(g); };
      if (!navigator.clipboard) return pick(); navigator.clipboard.writeText(m).then(function () { b.textContent = u.copied; }, pick);
    }));
    out.appendChild(det);
  }
  function draw() {
    var u = UI[lang]; document.documentElement.lang = lang;
    [['hook', 'hook'], ['domain-label', 'domainLabel'], ['go', 'go'], ['private', 'private'], ['paste-title', 'pasteTitle'], ['paste-label', 'pasteLabel'], ['paste-help', 'pasteHelp'], ['paste2-label', 'paste2Label'], ['paste2-help', 'paste2Help'], ['typed-label', 'typedLabel'], ['typed-help', 'typedHelp'], ['read', 'read'], ['limits', 'limits']].forEach(function (x) { $(x[0]).textContent = u[x[1]]; });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en')); $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    $('error').textContent = error ? V.T[lang].err[error] : '';
    $('search').classList.toggle('hidden', !searchFor); if (searchFor) { $('search-link').textContent = u.search(searchFor); $('search-link').href = V.searchPage(searchFor); }
    var box = $('demos'); box.textContent = '';
    Object.keys(V.DEMOS).forEach(function (k) { box.appendChild(button(u.demos[k], function () { searchFor = null; show(V.read(V.DEMOS[k]), V.AS_OF); })); });
    results();
  }

  $('look').addEventListener('submit', function (e) {
    e.preventDefault(); var d = V.cleanDomain($('domain').value); searchFor = null;
    if (!d) return show({ error: $('domain').value.trim() ? 'domain' : 'empty' });
    record = null; error = null; draw(); $('go').disabled = true; $('go').textContent = UI[lang].wait; var mine = ++turn;
    V.lookup(d).then(function (res) {
      $('go').disabled = false; if (mine !== turn) { $('go').textContent = UI[lang].go; return; }
      if (res.error) { searchFor = d; $('paste-box').open = $('paste-box').open || res.error === 'nordap' || res.error === 'network'; }
      show(res);
    });
  });
  $('read').addEventListener('click', function () {
    searchFor = null; var typed = V.cleanDomain($('domain').value), date = $('typed').value, only = date && !$('paste').value.trim();
    var res = only ? (typed ? { record: V.typed(typed, date) } : { error: 'domain' }) : V.read($('paste').value);
    if (res.record && !res.record.domain) { if (typed) res.record.domain = typed; else res = { error: 'nodomain' }; }
    if (res.record && $('paste2').value.trim()) { var two = V.read($('paste2').value); if (two.error) res = { error: two.error }; else try { res = { record: V.merge(res.record, two.record) }; } catch (e) { res = { error: 'other' }; } }
    if (res.record && date && !only) res = { record: V.merge(res.record, V.typed(res.record.domain, date)) };
    show(res);
  });
  $('lang-en').addEventListener('click', function () { lang = 'en'; draw(); });
  $('lang-es').addEventListener('click', function () { lang = 'es'; draw(); });
  draw();
})();
