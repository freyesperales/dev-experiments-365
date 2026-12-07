'use strict';
// Browser front end for Rebanada. Everything is rendered with textContent:
// pasted text and DNS answers are never interpreted as HTML.
(function () {
  var R = window.Rebanada;
  var UI = {
    en: {
      hook: 'Your DNS panel says the DKIM key is "too long (maximum 255 characters)"? Paste the key your email provider gave you. Rebanada checks it, slices it the way DNS expects, and compares it with what DNS really publishes.',
      label: 'DKIM value from your email provider', how: 'Where do I find it?',
      how1: 'Google Workspace: Admin console, Apps, Google Workspace, Gmail, Authenticate email, "Generate new record". Copy the "TXT record value".',
      how2: 'cPanel: Email, Email Deliverability, Manage, the DKIM "Value".',
      how3: 'Zoho, Brevo, Mailchimp and others show the same kind of value (it starts with v=DKIM1 or k=rsa).',
      how4: 'Microsoft 365 and SendGrid use CNAME records instead: nothing to slice, but you can still check what DNS publishes below.',
      go: 'Check and slice', try: 'Try an example:', d1: 'Google 2048', d2: 'Cut at 255', d3: '1024 bits', d4: 'Wrong order in DNS', d5: 'Ed25519',
      sel: 'Selector', dom: 'Your domain', ask: 'Ask DNS', asking: 'Asking…',
      askhint: 'Optional. Asks public DNS what is published at selector._domainkey.domain and compares it with the key above. With nothing pasted, it checks the published key itself.',
      private: 'The key you paste never leaves your browser: a public key is not secret, but there is no reason to send it anywhere. "Ask DNS" sends only the record name to Cloudflare\'s public DNS (or Google\'s if Cloudflare fails), as any mail server does when it checks your signature.',
      found: 'What we found', formats: 'Ready to paste',
      f1: 'One box, several quoted strings', f1d: 'The method Google documents: paste this whole line in the Value box, if your panel accepts several quoted strings.',
      f2: 'Pieces, in order', f2d: 'For panels with a separate box per string, or that refuse quotes. Keep this order inside ONE TXT record: separate records do not work.',
      f3: 'Zone file (BIND)', f3d: 'For whoever edits the zone file by hand, or imports one into a DNS provider.',
      copy: 'Copy', copied: 'Copied', piece: 'Piece', chars: 'characters', needsel: 'Write the selector (for example google) and your domain.',
      kindPaste: 'Key you pasted', kindDns: 'Key published in DNS',
      foot1: 'Reads the key record of RFC 6376 (DKIM), measures the key inside p= (RSA as SubjectPublicKeyInfo or RSAPublicKey, Ed25519 per RFC 8463), applies the key sizes of RFC 8301, slices at the 255-character limit of RFC 1035, and compares with DNS: cut short, pieces in the wrong order, quotes stored as text, the domain typed twice, several records at one selector, a CNAME to your provider. It cannot sign or verify a message.'
    },
    es: {
      hook: '¿Tu panel DNS dice que la clave DKIM es «demasiado larga (máximo 255 caracteres)»? Pega la clave que te dio tu proveedor de correo. Rebanada la revisa, la parte como la espera el DNS y la compara con lo que el DNS publica de verdad.',
      label: 'Valor DKIM de tu proveedor de correo', how: '¿Dónde lo encuentro?',
      how1: 'Google Workspace: Consola de administración, Aplicaciones, Google Workspace, Gmail, Autenticar correo, «Generar registro nuevo». Copia el «valor del registro TXT».',
      how2: 'cPanel: Correo electrónico, Email Deliverability, Administrar, el «Valor» de DKIM.',
      how3: 'Zoho, Brevo, Mailchimp y otros muestran el mismo tipo de valor (empieza con v=DKIM1 o k=rsa).',
      how4: 'Microsoft 365 y SendGrid usan registros CNAME: no hay nada que partir, pero igual puedes revisar abajo lo que publica el DNS.',
      go: 'Revisar y partir', try: 'Prueba un ejemplo:', d1: 'Google 2048', d2: 'Cortada en 255', d3: '1024 bits', d4: 'Desordenada en el DNS', d5: 'Ed25519',
      sel: 'Selector', dom: 'Tu dominio', ask: 'Consultar el DNS', asking: 'Consultando…',
      askhint: 'Opcional. Pregunta al DNS público qué hay en selector._domainkey.dominio y lo compara con la clave de arriba. Si no pegaste nada, revisa la clave publicada.',
      private: 'La clave que pegas no sale de tu navegador: una clave pública no es secreta, pero no hay motivo para enviarla a ninguna parte. «Consultar el DNS» envía solo el nombre del registro al DNS público de Cloudflare (o al de Google si Cloudflare falla), como hace cualquier servidor de correo al revisar tu firma.',
      found: 'Qué encontramos', formats: 'Listo para pegar',
      f1: 'Una casilla, varias cadenas entre comillas', f1d: 'El método que documenta Google: pega esta línea completa en la casilla Valor, si tu panel acepta varias cadenas entre comillas.',
      f2: 'Trozos, en orden', f2d: 'Para paneles con una casilla por cadena, o que rechazan las comillas. Mantén este orden dentro de UN registro TXT: registros separados no sirven.',
      f3: 'Archivo de zona (BIND)', f3d: 'Para quien edita el archivo de zona a mano o lo importa en un proveedor DNS.',
      copy: 'Copiar', copied: 'Copiado', piece: 'Trozo', chars: 'caracteres', needsel: 'Escribe el selector (por ejemplo google) y tu dominio.',
      kindPaste: 'Clave que pegaste', kindDns: 'Clave publicada en el DNS',
      foot1: 'Lee el registro de clave del RFC 6376 (DKIM), mide la clave dentro de p= (RSA como SubjectPublicKeyInfo o RSAPublicKey, Ed25519 según el RFC 8463), aplica los tamaños de clave del RFC 8301, parte en el límite de 255 caracteres del RFC 1035 y compara con el DNS: clave cortada, trozos en otro orden, comillas guardadas como texto, el dominio escrito dos veces, varios registros en un selector, un CNAME hacia tu proveedor. No puede firmar ni verificar un mensaje.'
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
  function copy(text, btn) {
    var done = function () { btn.textContent = UI[lang].copied; setTimeout(function () { btn.textContent = UI[lang].copy; }, 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
  }

  function render(state) {
    var a = state.analysis, dns = state.dns || [], w = R.words(lang);
    var all = (a ? a.findings : []).concat(dns);
    var v = R.verdictOf(all);
    $('out').hidden = false;
    $('verdict').className = 'verdict ' + v;
    $('vtext').textContent = w['verdict.' + v + (a && a.source === 'dns' && v === 'ok' ? 'dns' : '')];
    var kind = a ? (a.source === 'dns' ? UI[lang].kindDns : UI[lang].kindPaste) : '';
    if (a && a.key && a.key.bits) kind += ' · ' + a.key.type.toUpperCase() + ' ' + a.key.bits + ' bits';
    if (a && a.length) kind += ' · ' + a.length + ' ' + UI[lang].chars;
    $('vkind').textContent = kind;

    var box = $('findings'); box.textContent = '';
    var order = { fix: 0, check: 1, ok: 2, info: 3 };
    all.slice().sort(function (x, y) { return order[x.level] - order[y.level]; }).forEach(function (f) {
      var tx = R.finding(f, lang);
      var g = el('div', 'group ' + f.level);
      var top = el('div', 'top'); top.appendChild(el('span', 'chip ' + f.level, w['lv.' + f.level])); top.appendChild(el('span', 'title2', tx.title)); g.appendChild(top);
      if (tx.body) g.appendChild(el('p', null, tx.body));
      if (tx.fix) { var p = el('p', 'fixline'); p.appendChild(el('strong', null, w.fixlabel + ': ')); p.appendChild(document.createTextNode(tx.fix)); g.appendChild(p); }
      box.appendChild(g);
    });

    var showFmt = !!(a && a.source !== 'dns' && a.formats && a.length > R.MAX && !(a.key && a.key.error));
    $('fmts').hidden = !showFmt;
    if (showFmt) {
      $('f-split').textContent = a.formats.split;
      $('f-bind').textContent = a.formats.bind;
      var pieces = $('f-pieces'); pieces.textContent = '';
      a.formats.parts.forEach(function (part, i) {
        var row = el('div', 'piece');
        var pre = el('pre', null, part); row.appendChild(pre);
        var b = el('button', null, UI[lang].copy); b.type = 'button';
        b.setAttribute('aria-label', UI[lang].piece + ' ' + (i + 1) + ' (' + part.length + ' ' + UI[lang].chars + ')');
        b.addEventListener('click', function () { copy(part, b); });
        var lab = el('small', 'hint', UI[lang].piece + ' ' + (i + 1) + ' · ' + part.length);
        var side = el('div'); side.appendChild(lab); side.appendChild(el('br')); side.appendChild(b);
        row.insertBefore(side, pre);
        pieces.appendChild(row);
      });
    }
  }

  function check(extraDns) {
    var host = $('sel').value.trim() && $('dom').value.trim() ? $('sel').value.trim().toLowerCase() + '._domainkey.' + $('dom').value.trim().toLowerCase().replace(/\.$/, '') : null;
    var a = R.analyze(input.value, { host: host });
    last = { analysis: a, dns: extraDns || [] };
    render(last);
  }
  function ask() {
    var sel = $('sel').value.trim(), dom = $('dom').value.trim();
    if (!sel || !dom) { $('sel').focus(); last = { analysis: null, dns: [{ level: 'check', key: 'dns.error', vars: { name: '…', msg: UI[lang].needsel } }] }; render(last); return; }
    var btn = $('ask'); btn.disabled = true; btn.textContent = UI[lang].asking;
    R.lookup(sel, dom, window.fetch.bind(window)).then(function (pub) {
      if (input.value.trim()) {
        var a = R.analyze(input.value, { host: pub.name });
        last = { analysis: a, dns: R.compare(a.input.value, pub) };
      } else {
        var fp = R.fromPublished(pub);
        last = { analysis: fp.analysis, dns: fp.dns };
      }
      render(last);
    }).then(function () { btn.disabled = false; btn.textContent = UI[lang].ask; });
  }

  $('go').addEventListener('click', function () { check(); });
  $('ask').addEventListener('click', ask);
  $('l-en').addEventListener('click', function () { setLang('en'); });
  $('l-es').addEventListener('click', function () { setLang('es'); });
  document.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { copy($(b.getAttribute('data-copy')).textContent, b); }); });
  document.querySelectorAll('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () {
      var d = R.DEMOS[b.getAttribute('data-demo')];
      input.value = d.key;
      if (d.published) {
        $('sel').value = 'google'; $('dom').value = 'example.com';
        var a = R.analyze(d.key, { host: d.published.name });
        last = { analysis: a, dns: R.compare(a.input.value, d.published) }; render(last);
      } else check();
    });
  });
  input.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') check(); });
  ['sel', 'dom'].forEach(function (id) { $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') ask(); }); });
  setLang(lang);
})();
