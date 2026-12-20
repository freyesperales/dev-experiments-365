'use strict';
// Browser front end for Matasellos. Everything is rendered with textContent:
// pasted headers are never interpreted as HTML.
(function () {
  var M = window.Matasellos;
  var UI = {
    en: {
      hook: 'Your email went to spam or bounced? Paste its headers, or the bounce you got, and see in plain words why it failed SPF, DKIM or DMARC, who really sent it, and what to fix.',
      label: 'Headers or bounce', how: 'How do I get the headers?',
      how1: 'Gmail: open the message, ⋮ menu, "Show original", copy everything.',
      how2: 'Outlook on the web: ... menu, View, "View message details".',
      how3: 'Outlook for Windows: open the message, File, Properties, "Internet headers".',
      how4: 'Apple Mail: View, Message, "All Headers".',
      how5: 'A bounce: open it and copy the whole text, including the original message part if there is one.',
      go: 'Explain it', try: 'Try an example:', d1: 'Newsletter to spam', d2: 'Mailing list', d3: 'Microsoft 365', d4: 'Gmail bounce', d6: 'Yahoo deferral', d7: 'Microsoft 365 bounce in Spanish', d5: 'All good',
      private: 'Runs only in your browser. This page blocks its own network access, so the headers you paste never leave your computer.',
      who: 'Who is who', found: 'What we found',
      foot1: 'Reads the receiver\'s own verdict (the top Authentication-Results line), bounce codes from Gmail, Microsoft 365, Outlook.com, Yahoo/AOL, iCloud and GMX (in English or Spanish bounces), Microsoft\'s compauth reasons and spam fields, ARC chains and DKIM signatures. It does not look anything up in DNS and cannot verify signatures itself: it explains what the receiving server already decided.',
      result: 'result', none: 'none'
    },
    es: {
      hook: '¿Tu correo llegó a spam o rebotó? Pega sus cabeceras, o el rebote que recibiste, y ve en palabras simples por qué falló SPF, DKIM o DMARC, quién lo envió de verdad y qué arreglar.',
      label: 'Cabeceras o rebote', how: '¿Cómo saco las cabeceras?',
      how1: 'Gmail: abre el mensaje, menú ⋮, «Mostrar original» y copia todo.',
      how2: 'Outlook en la web: menú ..., Ver, «Ver detalles del mensaje».',
      how3: 'Outlook para Windows: abre el mensaje, Archivo, Propiedades, «Encabezados de Internet».',
      how4: 'Apple Mail: Visualización, Mensaje, «Todas las cabeceras».',
      how5: 'Un rebote: ábrelo y copia todo el texto, incluida la parte del mensaje original si viene.',
      go: 'Explicar', try: 'Prueba un ejemplo:', d1: 'Boletín a spam', d2: 'Lista de correo', d3: 'Microsoft 365', d4: 'Rebote de Gmail', d6: 'Aplazamiento de Yahoo', d7: 'Rebote de Microsoft 365 en español', d5: 'Todo bien',
      private: 'Funciona solo en tu navegador. Esta página se bloquea a sí misma el acceso a la red, así que las cabeceras que pegas nunca salen de tu computador.',
      who: 'Quién es quién', found: 'Qué encontramos',
      foot1: 'Lee el veredicto del propio receptor (la línea Authentication-Results de arriba), los códigos de rebote de Gmail, Microsoft 365, Outlook.com, Yahoo/AOL, iCloud y GMX (en rebotes en inglés o en español), los motivos compauth y campos de spam de Microsoft, las cadenas ARC y las firmas DKIM. No consulta el DNS ni puede verificar firmas por su cuenta: explica lo que el servidor que recibió el correo ya decidió.',
      result: 'resultado', none: 'ninguno'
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
    document.querySelectorAll('[data-t]').forEach(function (n) { var t = UI[l][n.getAttribute('data-t')]; if (t) n.textContent = t; });
    if (last) render(last);
  }
  function tag(ok, yes, no) { return el('span', 'tag ' + (ok == null ? 'mid' : ok ? 'yes' : 'no'), ok == null ? '–' : ok ? yes : no); }
  function row(table, label, valueNode) { var tr = el('tr'); tr.appendChild(el('th', null, label)); var td = el('td'); td.appendChild(valueNode); tr.appendChild(td); table.appendChild(tr); }
  function frag() { var f = document.createElement('span'); for (var i = 0; i < arguments.length; i++) { var a = arguments[i]; f.appendChild(typeof a === 'string' ? document.createTextNode(a) : a); } return f; }

  function render(r) {
    var w = M.words(lang);
    $('out').hidden = false;
    var v = $('verdict'); v.className = 'verdict ' + (r.verdict.level === 'info' ? '' : r.verdict.level);
    $('vtext').textContent = M.verdictText(r, lang);
    $('vkind').textContent = w['kind.' + r.kind] + (r.from ? ' · ' + r.from : '');

    var t = $('who'); t.textContent = '';
    var showWho = !!(r.from || r.mailfrom || (r.alignment && r.alignment.dkim.length));
    t.hidden = $('who-h').hidden = !showWho;
    if (showWho) {
      if (r.from) row(t, w['who.from'], frag(el('span', 'mono', r.from)));
      if (r.alignment) {
        var a = r.alignment;
        if (a.mailfrom) row(t, w['who.mailfrom'], frag(el('span', 'mono', a.mailfrom), ' SPF=' + (a.spf || '–'), tag(a.spfSameOrg, w.aligned, w.notaligned)));
        a.dkim.forEach(function (d) { row(t, w['who.dkim'], frag(el('span', 'mono', (d.d || '?') + (d.s ? ' (s=' + d.s + ')' : '')), ' DKIM=' + (d.result === 'not-shown' ? '–' : d.result), tag(d.aligned, w.aligned, w.notaligned))); });
      }
      if (r.dmarc) row(t, 'DMARC', frag(el('span', 'mono', r.dmarc.result + (r.dmarc.policy ? ' · p=' + r.dmarc.policy : '') + (r.dmarc.action ? ' · action=' + r.dmarc.action : ''))));
      if (r.compauth) row(t, 'compauth (Microsoft)', frag(el('span', 'mono', r.compauth.result + (r.compauth.reason ? ' · reason=' + r.compauth.reason : ''))));
      if (r.trusted) row(t, w['who.receiver'], frag(el('span', 'mono', r.trusted.authservId || 'Microsoft 365')));
      if (r.arc && r.arc.length) row(t, w['who.arc'], frag(el('span', 'mono', r.arc.map(function (s) { return 'i=' + s.i + ' ' + (s.d || '?') + ' cv=' + (s.cv || '?'); }).join(' → '))));
    }

    var box = $('findings'); box.textContent = '';
    var order = { fix: 0, check: 1, ok: 2, info: 3 };
    r.findings.slice().sort(function (x, y) { return order[x.level] - order[y.level]; }).forEach(function (f) {
      var tx = M.finding(f, lang);
      var g = el('div', 'group ' + f.level);
      var top = el('div', 'top'); top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level])); top.appendChild(el('span', 'title', tx.title)); g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      box.appendChild(g);
    });
  }
  function go() { last = M.analyze(input.value); render(last); }

  $('go').addEventListener('click', go);
  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = M.DEMOS[b.getAttribute('data-demo')]; go(); });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') go(); });
  setLang(lang);
})();
