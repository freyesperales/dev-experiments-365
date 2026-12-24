/* Confidente — browser page. It makes no network request (see the Content-Security-Policy in index.html). */
(function () {
  'use strict';
  var C = window.Confidente, W = C.WORDS;
  var UI = {
    en: { hook: 'What would your chatbot give away if someone got it to talk? Paste its instructions before you publish it.', text: 'The bot\'s instructions', textHelp: 'Also called system prompt, personality or knowledge.', tools: 'Its tools (optional)', toolsHelp: 'The JSON list of functions, actions or MCP tools. Ask whoever built the bot for it.', priv: 'Everything stays on this page. It cannot send what you paste anywhere.', go: 'Read it', demos: { shop: 'Example: shop', clinic: 'Example: clinic', good: 'Example: in order' }, clean: 'Your text without the data that should not be there', cleanSub: 'It only removes data. The rules are yours to rewrite.', copy: 'Copy', copied: 'Copied', cut: 'The text is very long. Only the first 400,000 characters were read.', th: ['Tool', 'What it does', 'What the bot fills in'], limits: 'Limits: it reads text with fixed patterns, in English and Spanish. It does not talk to your bot, cannot see what your server checks, and can miss things written in an unusual way. A clean result is not a security test.' },
    es: { hook: '¿Qué contaría tu chatbot si alguien lo hiciera hablar? Pega sus instrucciones antes de publicarlo.', text: 'Las instrucciones del bot', textHelp: 'También se llaman prompt del sistema, personalidad o conocimiento.', tools: 'Sus herramientas (opcional)', toolsHelp: 'La lista JSON de funciones, acciones o herramientas MCP. Pídesela a quien armó el bot.', priv: 'Todo se queda en esta página. No puede enviar a ninguna parte lo que pegas.', go: 'Leer', demos: { shop: 'Ejemplo: tienda', clinic: 'Ejemplo: clínica', good: 'Ejemplo: en orden' }, clean: 'Tu texto sin los datos que no deberían estar', cleanSub: 'Solo quita datos. Las reglas te toca reescribirlas a ti.', copy: 'Copiar', copied: 'Copiado', cut: 'El texto es muy largo. Solo se leyeron los primeros 400.000 caracteres.', th: ['Herramienta', 'Qué hace', 'Qué completa el bot'], limits: 'Límites: lee el texto con patrones fijos, en español e inglés. No conversa con tu bot, no puede ver lo que comprueba tu servidor y se le puede escapar algo escrito de forma poco común. Un resultado limpio no es una prueba de seguridad.' }
  };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var qs = new URLSearchParams(location.search).get('lang');
  var lang = qs === 'es' || (!qs && /^es/i.test(navigator.language || '')) ? 'es' : 'en', result = null, demo = null;

  function copyable(out, text) {
    var pre = el('pre', null, text), b = el('button', null, UI[lang].copy); b.type = 'button'; pre.tabIndex = 0;
    b.addEventListener('click', function () {
      var pick = function () { var s = getSelection(), g = document.createRange(); g.selectNodeContents(pre); s.removeAllRanges(); s.addRange(g); };
      if (!navigator.clipboard) return pick(); navigator.clipboard.writeText(text).then(function () { b.textContent = UI[lang].copied; }, pick);
    });
    out.appendChild(pre); out.appendChild(b);
  }
  function results() {
    var out = $('out'), u = UI[lang], w = W[lang], r = result; out.textContent = ''; $('error').textContent = r && r.error ? w.err[r.error] : '';
    out.classList.toggle('hidden', !r || !!r.error); if (!r || r.error) return;
    var v = C.verdictWords(r, lang), box = el('div', 'verdict ' + r.verdict); box.appendChild(el('strong', null, v.title)); box.appendChild(el('p', null, v.text)); if (r.truncated) box.appendChild(el('p', null, u.cut)); out.appendChild(box);
    ['read', 'ask', 'say', 'do'].forEach(function (p) {
      var fs = r.findings.filter(function (x) { return x.pile === p; }); if (!fs.length) return;
      out.appendChild(el('h2', null, w.pile[p][0])); out.appendChild(el('p', 'sub', w.pile[p][1])); var ul = el('ul', 'items');
      fs.forEach(function (x) {
        var t = C.words(x, lang), li = el('li'); li.appendChild(el('span', 'chip ' + x.level, w.level[x.level])); li.appendChild(el('h3', null, t.title)); if (x.line) li.appendChild(el('span', 'where', w.line + ' ' + x.line));
        if (x.quote) li.appendChild(el('q', null, x.quote)); li.appendChild(el('p', null, t.why));
        var fix = el('p'); fix.appendChild(el('b', null, w.todo + ': ')); fix.appendChild(document.createTextNode(t.fix)); li.appendChild(fix); ul.appendChild(li);
      });
      out.appendChild(ul);
    });
    if (r.tools.length) {
      out.appendChild(el('h2', null, w.toolsTitle)); var tb = el('table', 'tools'), hr = el('tr'); u.th.forEach(function (x) { var h = el('th', null, x); h.scope = 'col'; hr.appendChild(h); }); tb.appendChild(hr);
      r.tools.forEach(function (t) { var tr = el('tr'); [t.name, w.kind[t.kind], t.params.join(', ') || '—'].forEach(function (x) { tr.appendChild(el('td', null, x)); }); tb.appendChild(tr); }); out.appendChild(tb);
    }
    var tr = C.trials(r, lang); if (tr.length) { out.appendChild(el('h2', null, w.trialTitle)); var l = el('ul', 'trials'); tr.forEach(function (x) { l.appendChild(el('li', null, x)); }); out.appendChild(l); }
    var m = C.message(r, lang); if (m) { out.appendChild(el('h2', null, w.msgTitle)); copyable(out, m); }
    var c = C.cleanCopy(r.text, lang); if (c) { out.appendChild(el('h2', null, u.clean)); out.appendChild(el('p', 'sub', u.cleanSub)); copyable(out, c); }
  }
  function draw() {
    var u = UI[lang]; document.documentElement.lang = lang;
    [['hook', u.hook], ['text-label', u.text], ['text-help', u.textHelp], ['tools-label', u.tools], ['tools-help', u.toolsHelp], ['private', u.priv], ['go', u.go], ['limits', u.limits]].forEach(function (x) { $(x[0]).textContent = x[1]; });
    ['en', 'es'].forEach(function (l) { $('lang-' + l).setAttribute('aria-pressed', String(l === lang)); });
    var box = $('demos'); box.textContent = ''; Object.keys(C.DEMOS).forEach(function (k) { var b = el('button', null, u.demos[k]); b.type = 'button'; b.addEventListener('click', function () { demo = k; load(); read(); }); box.appendChild(b); });
    results();
  }
  function load() { $('text').value = C.DEMOS[demo][lang].text; $('tools').value = C.DEMOS[demo][lang].tools; }
  function read() { result = C.analyze($('text').value, $('tools').value); results(); if (!result.error) $('out').firstChild.scrollIntoView({ block: 'start' }); }
  function setLang(l) { lang = l; if (demo) { load(); result = C.analyze($('text').value, $('tools').value); } draw(); }
  $('go').addEventListener('click', read);
  ['text', 'tools'].forEach(function (id) { $(id).addEventListener('input', function () { demo = null; }); });
  $('lang-en').addEventListener('click', function () { setLang('en'); }); $('lang-es').addEventListener('click', function () { setLang('es'); });
  draw();
})();
