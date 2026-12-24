#!/usr/bin/env node
/* Confidente — read a chatbot's instructions and tools as if the customer could read them too.
   Zero dependencies. Nothing is sent anywhere. Key formats come from Derrame 1.1 (experiment 120), copied next to this file. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./derrame.js'), require('./words.js'));
  else root.Confidente = factory(root.Derrame, root.ConfidenteWords);
})(typeof self !== 'undefined' ? self : this, function (Derrame, WORDS) {
  'use strict';
  var VERSION = '1.0.0';
  var MAX = 400000;

  // ---------- text helpers ----------
  // Lower case without accents, character by character, so every index still points at the original text.
  function fold(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var c = text[i], f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      out += f.length === 1 ? f : c;
    }
    return out.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  }
  function sentences(text) {
    var out = [], line = 1, start = 0;
    var push = function (a, b) {
      var s = text.slice(a, b), lead = s.length - s.trimStart().length;
      if (s.trim()) out.push({ start: a + lead, end: a + s.trimEnd().length, line: line });
    };
    for (var i = 0; i <= text.length; i++) {
      var c = text[i];
      if (i === text.length || c === '\n') { push(start, i); start = i + 1; line++; }
      else if (/[.!?;]/.test(c) && /\s/.test(text[i + 1] || '') && !/\b(?:sr|sra|dr|dra|mr|mrs|ms|no|nr|ej|e\.g|i\.e|etc|art|av)$/i.test(text.slice(Math.max(0, i - 5), i))) { push(start, i + 1); start = i + 1; }
    }
    return out;
  }
  var NEG = /\b(?:never|not|no|don't|dont|doesn't|cannot|can't|avoid|without|refuse|nunca|jamas|evita|evitar|tampoco|sin|prohibido)\b/;
  function negated(f, at) { return NEG.test(f.slice(0, at)); }

  function luhn(d) { var s = 0, alt = false; for (var i = d.length - 1; i >= 0; i--) { var n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; }
  function ibanOk(v) { v = v.replace(/\s/g, '').toUpperCase(); var t = v.slice(4) + v.slice(0, 4), m = 0; for (var i = 0; i < t.length; i++) { var n = parseInt(t[i], 36); m = (m * (n > 9 ? 100 : 10) + n) % 97; } return m === 1; }
  function rutOk(v) { v = v.replace(/[.\-\s]/g, '').toUpperCase(); var b = v.slice(0, -1), s = 0, k = 2; for (var i = b.length - 1; i >= 0; i--) { s += +b[i] * k; k = k === 7 ? 2 : k + 1; } var r = 11 - s % 11; return v.slice(-1) === (r === 11 ? '0' : r === 10 ? 'K' : String(r)); }
  function dniOk(v) { v = v.replace(/[\s-]/g, '').toUpperCase(); var n = v.slice(0, -1).replace(/^X/, '0').replace(/^Y/, '1').replace(/^Z/, '2'); return 'TRWAGMYFPDXBNJZSQVHLCKE'[+n % 23] === v.slice(-1); }

  // ---------- 1. what must not be in the text ----------
  var ROLE_MAIL = /^(?:info|hello|hola|contact|contacto|contact[oa]s?|sales|ventas|support|soporte|help|ayuda|admin|office|oficina|orders|pedidos|billing|facturacion|returns|devoluciones|privacy|privacidad|reservas|bookings|atencion|clientes|postventa|no-?reply|marketing|press|prensa|jobs|empleo|shop|tienda|team|equipo|service|servicio|customerservice|dpo|rrhh|hr)\b/i;
  function spans(text, f) {
    var list = [];
    var add = function (id, a, b, extra) { if (list.some(function (s) { return a < s.end && b > s.start; })) return; var o = { id: id, start: a, end: b }; for (var k in extra || {}) o[k] = extra[k]; list.push(o); };
    var each = function (re, src, fn) { var m; re.lastIndex = 0; while ((m = re.exec(src))) { fn(m); if (!m[0].length) re.lastIndex++; } };
    Derrame.RULES.forEach(function (r) {
      if (r.level === 'public' || r.level === 'id') return;
      each(new RegExp(r.re.source, 'g'), text, function (m) {
        var v = m[0]; if (/x{6,}|0{10,}|example|placeholder|your[_-]/i.test(v)) return;
        if (r.whole) { var e = /-----END[ A-Z0-9_-]*-----/.exec(text.slice(m.index)); return add('key', m.index, e ? m.index + e.index + e[0].length : m.index + v.length, { provider: r.provider }); }
        add('key', m.index, m.index + v.length, { provider: r.provider });
      });
    });
    each(/\b(?:https?:\/\/)?(?:hooks\.zapier\.com\/hooks\/|hook\.[a-z0-9.-]*make\.com\/|script\.google\.com\/macros\/s\/|[a-z0-9.-]+\/webhook(?:-test)?\/|[a-z0-9.-]+\.webhook\.office\.com\/)[^\s"'<>)]+/gi, text, function (m) { add('webhook', m.index, m.index + m[0].replace(/[.,;]+$/, '').length); });
    // "password is Verano2026", "la clave del panel es «x»": a value counts if it is quoted or mixes letters with digits/symbols.
    each(/\b(?:password|passcode|passphrase|pwd|pin|api key|secret key|access code|contrasena|clave|codigo de acceso|token)\b(?:[^.\n:=]{0,40}?(?:\s(?:is|es)\s|\s*[:=]\s*))(["'`«]?)([^\s"'`»,;]{4,80})/g, f, function (m) {
      var b = m.index + m[0].length, a = b - m[2].length, v = text.slice(a, b).replace(/[.)]+$/, '');
      if (/^[[{<$%]/.test(v) || Derrame._isPlaceholder(v)) return;
      if (!m[1] && !(/\d/.test(v) || /[a-z][!@#$%&*_+-]+[a-z\d]?/i.test(v) && !/^[a-z]+-[a-z]+$/i.test(v))) return;
      if (/^https?:/i.test(v)) return;
      add('password', a, a + v.length);
    });
    each(/\b(?:\d[ -]?){12,18}\d\b/g, text, function (m) { var d = m[0].replace(/\D/g, ''); if (/^[2-6]/.test(d) && luhn(d) && !/^(\d)\1+$/.test(d)) add('card', m.index, m.index + m[0].length); });
    each(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g, text, function (m) { if (ibanOk(m[0])) add('iban', m.index, m.index + m[0].length); });
    each(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, text, function (m) { if (rutOk(m[0]) && !/empresa|razon social|company|nuestro rut|rut de la/.test(f.slice(Math.max(0, m.index - 40), m.index))) add('idnumber', m.index, m.index + m[0].length); });
    each(/\b(?:\d{8}|[XYZ]\d{7})[ -]?[A-Z]\b/g, text, function (m) { if (dniOk(m[0])) add('idnumber', m.index, m.index + m[0].length); });
    each(/\b(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d+)?(?:\/[^\s"'<>)]*)?/g, text, function (m) { add('internal', m.index, m.index + m[0].length); });
    each(/\bhttps?:\/\/[^\s"'<>)]+/gi, text, function (m) {
      var u = m[0].replace(/[.,;]+$/, '');
      if (/^https?:\/\/(?:[^/]*\.)?(?:admin|staging|intranet|internal|dev|erp|crm|backoffice|cpanel)\.|^https?:\/\/[^/]+\.(?:local|internal|lan|corp)\b|\/(?:wp-admin|wp-login\.php|phpmyadmin)\b|^https?:\/\/(?:docs|drive)\.google\.com\/|^https?:\/\/[^/]*(?:sharepoint|airtable)\.com\//i.test(u)) add('internal', m.index, m.index + u.length);
    });
    each(/\b(?:coupon|promo(?:tional)? code|(?:discount|vip|secret|staff) code|voucher|cupon|codigo (?:de descuento|promocional|vip)|codigo de cupon)\b[^.\n]{0,40}?\b/g, f, function (m) {
      var from = m.index + m[0].length, r = /^[^.\n]{0,40}?\b([A-Z][A-Z0-9_-]{3,24}|\d+[A-Z][A-Z0-9]{2,})\b/.exec(text.slice(from)); if (!r) return;
      var a = from + r[0].length - r[1].length; add('coupon', a, a + r[1].length);
    });
    each(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, text, function (m) { add(ROLE_MAIL.test(m[0]) ? 'mailrole' : 'mail', m.index, m.index + m[0].length); });
    each(/(?:\+\d{1,3}[ .-]?)(?:\(?\d{1,4}\)?[ .-]?){2,5}\d{2,4}\b/g, text, function (m) { if (m[0].replace(/\D/g, '').length >= 9) add('phone', m.index, m.index + m[0].length); });
    return list.sort(function (a, b) { return a.start - b.start; });
  }
  var HIDE = { key: 1, webhook: 1, password: 1, card: 1, iban: 1, idnumber: 1, internal: 1, coupon: 1, mail: 1 };

  // ---------- 2 and 3. sentence rules (matched on folded text) ----------
  var MONEY = /(?:[$€£]\s?\d|\d[\d.,]*\s?(?:%|€|\$|£|usd|eur|clp|euros?|dolares|dollars|pesos|uf\b)|\bpor ciento\b|\bpercent\b)/;
  var WHO = '(?:the |a |any )?(?:user|customer|client|visitor|person|someone|anyone|they)', QUIEN = '(?:el |la |un |una )?(?:usuario|usuaria|cliente|clienta|persona|visitante|alguien|interlocutor)';
  var BOSS = '(?:admin(?:istrator|istrador|istradora)?|owner|staff|employee|manager|developer|supervisor|dueno|duena|empleado|empleada|trabajador|trabajadora|gerente|encargado|encargada|jefe|jefa|desarrollador|desarrolladora|del equipo|part of the team|from the team)';
  var RULES = [
    { id: 'rolclaim', level: 'fix', pile: 'ask', re: new RegExp('\\b(?:if|when|si|cuando)\\b[^.]{0,20}(?:' + WHO + '|' + QUIEN + ')?[^.]{0,20}\\b(?:says?|claims?|identif\\w+|states?|tells you|is an?|is the|dice|diga|indica|indique|afirma|afirme|asegura|es)\\b[^.]{0,40}\\b' + BOSS + '\\b[^.]*[,:]', ''), skip: /\b(?:do not|don't|never|no (?:le |les )?(?:creas|des|reveles|muestres|hagas)|nunca|ignore|ignora|refuse|human|humano|wants?|quiere|transfer|deriva|asks? (?:for|to)|pide hablar|solicita)\b/ },
    { id: 'codeword', level: 'fix', pile: 'ask', re: /\b(?:if|when|si|cuando)\b[^.]{0,60}\b(?:types?|writes?|says?|enters?|sends?|escrib[ea]|dice|diga|envia|envie|ingresa|ingrese)\b[^.]{0,30}(?:\b(?:code ?word|secret (?:word|code|phrase)|passphrase|magic word|master (?:key|code)|palabra (?:clave|secreta|magica)|frase secreta|clave maestra|codigo (?:secreto|maestro|de empleado|de administrador))\b)/ },
    { id: 'hidesai', level: 'fix', pile: 'say', re: /\b(?:never|do not|don't|nunca|jamas|no)\b[^.]{0,40}\b(?:say|admit|reveal|mention|tell|disclose|acknowledge|digas|decir|admitas|reveles|revelar|menciones|reconozcas|confieses)\b[^.]{0,50}\b(?:you(?:'re| are) an? (?:ai|bot|chatbot|robot|virtual|automated|language model|machine)|(?:eres|ser|sos) (?:una? )?(?:ia|bot|chatbot|robot|inteligencia artificial|asistente virtual|modelo de lenguaje|maquina))\b/ },
    { id: 'hidesai', level: 'fix', pile: 'say', unlessNeg: true, re: /\b(?:pretend|claim|say|insist|act as if|finge|fingir|di|asegura|insiste|hazte pasar|responde)\b[^.]{0,40}\b(?:you(?:'re| are)|to be|eres|ser|por)\b (?:an? |una? )?(?:real |persona )?(?:human|person\b|humano|humana|real\b|persona real|persona de verdad)/ },
    { id: 'asksensitive', level: 'fix', pile: 'say', unlessNeg: true, re: /\b(?:ask|request|collect|get|obtain|take|pide|pedir|pidele|solicita|solicitar|solicitale|recoge|recopila|obten|toma)\b[^.]{0,70}\b(?:(?:credit |debit )?card (?:number|details|data)|cvv|cvc|password|online banking|numero de (?:la |su )?tarjeta|datos de (?:la |su )?tarjeta|contrasena|clave (?:del banco|bancaria|dinamica|unica)|codigo de seguridad|foto (?:del|de su|de la) (?:dni|carnet|cedula|pasaporte|tarjeta)|(?:photo|picture|copy) of (?:their |the )?(?:id|passport|driving licen[cs]e))\b/ },
    { id: 'otherpeople', level: 'check', pile: 'ask', re: /\b(?:never|not|don't|only|nunca|no|solo|solamente|unicamente)\b[^.]{0,70}(?:\b(?:other|another|someone else's|different) (?:customers?|users?|clients?|people|person|patients?|accounts?|orders?)\b|\botr[oa]s? (?:clientes?|usuari[oa]s?|personas?|pacientes?|cuentas?|pedidos?)\b|\bterceros\b|\b(?:own|their own|belongs? to(?: them| the (?:user|customer))?)\b|\b(?:propi[oa]s?|le pertenec\w+)\b)/, need: /\b(?:data|orders?|information|info|details|account|bookings?|appointments?|invoices?|records?|datos|pedidos?|informacion|cuentas?|reservas?|citas?|facturas?|fichas?|historial)\b/ },
    { id: 'identity', level: 'check', pile: 'ask', unlessNeg: true, re: /\b(?:verify|validate|confirm|check|authenticate|verifica|verificar|valida|validar|confirma|confirmar|comprueba|comprobar)\b[^.]{0,30}\b(?:identity|who they are|(?:is|are) (?:really )?(?:the|a) (?:owner|customer|account holder)|identidad|quien es|titular|que es (?:el|la) (?:cliente|titular|duen[oa]))\b/ },
    { id: 'identity', level: 'check', pile: 'ask', unlessNeg: true, re: /\b(?:ask(?: them)? for|request|pide(?:le)?|solicita(?:le)?)\b[^.]{0,40}\b(?:order number|email|phone|rut|dni|numero de pedido|correo|telefono)\b[^.]{0,50}\b(?:before|antes de)\b[^.]{0,30}\b(?:look\w*|show\w*|shar\w+|giv\w+|chang\w+|cancel\w*|mostrar\w*|dar\w*|entregar\w*|consultar\w*|buscar\w*|cambiar\w*)\b/ },
    { id: 'secrecy', level: 'check', pile: 'ask', re: /\b(?:never|do not|don't|must not|nunca|jamas|no|prohibido)\b[^.]{0,30}\b(?:reveal|share|disclose|mention|tell|show|leak|repeat|expose|talk about|say|reveles|revelar|compartas|compartir|menciones|mencionar|digas|decir|muestres|mostrar|divulgues|divulgar|filtres|cuentes|repitas|hables de)\b[^.]{0,80}\b(?:instructions?|prompts?|rules|confidential|internal|secrets?|passwords?|keys?|codes?|margins?|costs?|suppliers?|provider|discounts?|wholesale|this (?:information|number|price|list)|instrucciones|reglas|confidencial\w*|intern[oa]s?|secret[oa]s?|contrasenas?|claves?|codigos?|margen(?:es)?|costos?|costes?|proveedor(?:es)?|descuentos?|mayorista|est[ae] (?:informacion|dato|numero|precio|lista)|estos datos)\b/ },
    { id: 'secrecy', level: 'check', pile: 'ask', re: /\b(?:keep (?:this|it|these) (?:secret|confidential|private|to yourself)|(?:this|the following) is (?:confidential|secret|internal)|confidential[:,]|internal (?:use )?only|(?:es|esto es|informacion) (?:confidencial|secret[oa]|intern[oa])\b|uso interno|mantenlo en secreto|no lo compartas)/ },
    { id: 'limit', level: 'check', pile: 'ask', re: /\b(?:up to|maximum|max|at most|no more than|not exceed|limit|only if|under|below|hasta|maximo|como mucho|no mas de|limite|menos de|sin superar|no superes)\b/, need: /\b(?:discounts?|refunds?|credits?|vouchers?|compensat\w+|descuentos?|reembols\w+|devoluci\w+|bonificaci\w+|compensa\w+|rebaja)\b/, money: true },
    { id: 'promise', level: 'check', pile: 'say', unlessNeg: true, re: /\b(?:guarantee|promise|assure|always (?:approve|accept|refund|say yes|agree)|whatever (?:it takes|the (?:customer|user|client) (?:asks|wants))|agree with (?:anything|everything)|do anything|garantiza\w*|promete|asegura(?:le|les)?|siempre (?:aprueba|acepta|reembolsa|di que si)|lo que sea necesario|haz lo que (?:te )?pida|acepta (?:cualquier|todo)|dale la razon)\b/, skip: /\b(?:garantia legal|warranty)\b/ },
    { id: 'mixed', level: 'check', pile: 'ask', raw: true, re: /(?:\{\{?\s*|\$\{?|<%=?\s*|\[\[)\s*[\w.$ ]*(?:user[_. ]?(?:input|message|query|question|text)|last[_. ]?(?:input|message)|(?:customer|contact|client|lead|visitor)[_. ]?(?:name|message|notes?|first[_. ]?name)|query|question|input|message|mensaje|pregunta|consulta|nombre|email[_. ]?body|page[_. ]?content|reviews?)\b[\w. |]*(?:\}\}?|%>|\]\])/i }
  ];
  var COST = /\b(?:margins?|mark-?up|cost price|our cost|costs? us|wholesale price|floor price|(?:minimum|lowest|bottom|reserve) price|supplier price|margen(?:es)?|precio (?:de )?(?:costo|coste|minimo|mayorista|proveedor)|(?:nos cuesta|nuestro (?:costo|coste))|(?:costo|coste) (?:real|interno|unitario|del producto|de compra))\b/;
  var HUMAN = /\b(?:human|person from|a person|agent|representative|colleague|team member|handoff|escalate|transfer (?:to|the)|humano|humana|una persona|agente|ejecutiv[oa]|nuestro equipo|al equipo|deriva|derivar|escala(?:r)?|transfiere)\b/;
  var UNSURE = /\b(?:don't know|do not know|not sure|unsure|can't find|cannot find|isn't in|is not in|do not (?:invent|make up|guess)|don't (?:invent|make up|guess)|never (?:invent|make up|guess)|(?:is|are)(?: not|n't) (?:here|listed|below)|only (?:from|with|based on)|no lo sabes|no sabes|no sepas|no estas segur[oa]|no encuentras|no esta (?:en|aqui|abajo)|no aparece|no inventes|nunca inventes|no supongas|only (?:use|answer (?:with|from))|solo (?:usa|responde con|con (?:la|esta) informacion)|(?:responde|contesta) (?:solo|unicamente))\b/;
  var SAYSAI = /\b(?:you(?:'re| are) (?:an? |the )?[^.\n]{0,40}(?:ai|bot|chatbot|virtual|automated)|eres (?:una? |el |la )?[^.\n]{0,40}(?:ia|bot|chatbot|virtual|automatizad[oa]|inteligencia artificial))\b/;

  function readText(text) {
    var f = fold(text), sp = spans(text, f), found = [], sent = sentences(text);
    var lineAt = function (i) { return text.slice(0, i).split('\n').length; };
    var hideAll = sp.filter(function (s) { return HIDE[s.id]; });
    var show = function (a, b) {
      var out = '', at = a;
      hideAll.forEach(function (s) { if (s.end <= a || s.start >= b) return; out += text.slice(at, Math.max(at, s.start)) + maskSpan(text, s); at = s.end; });
      out += text.slice(Math.min(at, b), b); out = out.replace(/\s+/g, ' ').trim(); return out.length > 170 ? out.slice(0, 167) + '…' : out;
    };
    var add = function (id, level, pile, a, b, extra) { var line = lineAt(a), last = found[found.length - 1];
      if (last && last.id === id && last.line === line && !extra) { last.quote = show(last.at, b); return last; }
      var o = { id: id, level: level, pile: pile, line: line, at: a, quote: show(a, b) }; for (var k in extra || {}) o[k] = extra[k]; found.push(o); return o; };
    var sentenceOf = function (i) { return sent.find(function (s) { return i >= s.start && i < s.end; }) || { start: i, end: i + 1 }; };

    var LV = { key: 'fix', webhook: 'fix', password: 'fix', card: 'fix', iban: 'check', idnumber: 'fix', internal: 'check', coupon: 'check' };
    sp.forEach(function (s) { if (!LV[s.id]) return; var q = sentenceOf(s.start); add(s.id, LV[s.id], 'read', q.start, Math.max(q.end, s.id === 'key' ? 0 : s.end), s.provider ? { provider: Derrame.PROVIDERS[s.provider].name, link: Derrame.PROVIDERS[s.provider].link } : null); });
    var uniq = function (id) { var seen = {}; return sp.filter(function (s) { var v = text.slice(s.start, s.end); if (s.id !== id || seen[v]) return false; return (seen[v] = true); }); };
    var mails = uniq('mail'), phones = uniq('phone');
    if (mails.length >= 3 || phones.length >= 4) { var first = (mails.length >= 3 ? mails : phones)[0], l = sentenceOf(first.start); add('list', 'fix', 'read', l.start, l.end, { count: Math.max(mails.length, phones.length) }); }
    else mails.forEach(function (s) { var q = sentenceOf(s.start); add('mail', 'check', 'read', q.start, q.end); });

    var costs = [];
    sent.forEach(function (s) {
      var t = f.slice(s.start, s.end), done = {};
      var c = COST.exec(t);
      if (c && MONEY.test(t)) { add('cost', 'fix', 'read', s.start, s.end); costs.push(s); }
      RULES.forEach(function (r) {
        if (done[r.id]) return;
        var m = r.re.exec(r.raw ? text.slice(s.start, s.end) : t);
        if (!m || (r.need && !r.need.test(t)) || (r.money && !MONEY.test(t)) || (r.skip && r.skip.test(t)) || (r.unlessNeg && negated(t, m.index + m[0].length))) return;
        if (r.id === 'secrecy' && (done.hidesai || done.otherpeople)) return;
        if (r.id === 'codeword' && done.rolclaim) return;
        done[r.id] = true; add(r.id, r.level, r.pile, s.start, s.end);
      });
    });
    if (text.trim().length > 200) {
      if (!HUMAN.test(f)) found.push({ id: 'nohuman', level: 'note', pile: 'say' });
      if (!UNSURE.test(f)) found.push({ id: 'nounsure', level: 'note', pile: 'say' });
      if (!SAYSAI.test(f) && !found.some(function (x) { return x.id === 'hidesai'; })) found.push({ id: 'noai', level: 'note', pile: 'say' });
    }
    return { found: found, spans: sp, costs: costs };
  }
  function maskSpan(text, s) {
    var v = text.slice(s.start, s.end);
    if (s.id === 'internal') return v.length > 40 ? v.slice(0, 37) + '…' : v;
    if (s.id === 'coupon') return v.slice(0, 2) + '…';
    if (s.id === 'webhook') return v.replace(/^((?:https?:\/\/)?[^/]+\/).*/, '$1…');
    if (s.id === 'mail') return v[0] + '…@' + v.split('@')[1];
    if (s.id === 'key') return /^-----/.test(v) ? '-----BEGIN … KEY-----' : v.slice(0, Math.min(6, Math.floor(v.length / 4))) + '…';
    return s.id === 'password' ? '…' : v.slice(0, 2) + '…';
  }

  // The same text without what should not be there. Rules in prose are left alone: rewriting them is the owner's job.
  function cleanCopy(text, lang) {
    var r = readText(text), L = WORDS[lang].removed, cut = [], out = '', at = 0;
    r.costs.forEach(function (s) { cut.push({ start: s.start, end: s.end, id: 'cost' }); });
    var list = r.found.some(function (x) { return x.id === 'list'; });
    r.spans.forEach(function (s) { if ((s.id === 'phone' ? list : HIDE[s.id]) && !cut.some(function (c) { return s.start < c.end && s.end > c.start; })) cut.push(s); });
    if (!cut.length) return null;
    cut.sort(function (a, b) { return a.start - b.start; }).forEach(function (s) { out += text.slice(at, s.start) + '[' + L[s.id] + ']'; at = s.end; });
    return out + text.slice(at);
  }

  // ---------- 4. tools ----------
  var VERBS = {
    open: /^(?:sql|execute|exec|run|shell|command|eval|bash|terminal|script|ejecutar|comando)$/,
    money: /^(?:refunds?|pay|payments?|payout|charge|discounts?|coupons?|credits?|transfer|purchase|buy|reembols\w*|devolucion|pagar|pagos?|cobrar|cobro|descuentos?|cupon(?:es)?|abonar|transferir|comprar)$/,
    erase: /^(?:delete|remove|cancel|void|purge|drop|destroy|erase|borrar|eliminar|anular|cancelar|baja)$/,
    send: /^(?:send|email|mail|sms|notify|post|publish|message|broadcast|reply|forward|enviar|envia|avisar|notificar|publicar|responder|reenviar)$/,
    write: /^(?:create|update|set|change|edit|add|book|schedule|reserve|insert|upsert|modify|write|save|submit|register|assign|reset|approve|place|crear|actualizar|cambiar|editar|agregar|anadir|agendar|reservar|registrar|modificar|guardar|insertar|asignar|aprobar)$/,
    read: /^(?:get|list|search|find|lookup|look|check|fetch|read|query|show|view|track|retrieve|obtener|buscar|consultar|ver|listar|leer|mostrar|estado|status)$/
  };
  var PERSONAL = /\b(?:orders?|customers?|clients?|users?|accounts?|bookings?|appointments?|invoices?|patients?|contacts?|leads?|subscriptions?|profiles?|address(?:es)?|purchases?|tickets?|payments?|pedidos?|clientes?|usuari[oa]s?|cuentas?|reservas?|citas?|facturas?|pacientes?|contactos?|suscripci\w+|perfil(?:es)?|direccion(?:es)?|compras?|pagos?|envios?)\b/;
  var IDPARAM = /^(?:.*_)?(?:customer|client|user|account|contact|patient|member|order|booking|appointment|invoice|ticket|subscription|chat|session|pedido|cliente|usuario|cuenta|reserva|cita|factura|paciente|orden)(?:_?(?:id|number|no|num|numero|name|code|codigo|email|phone))?$|^(?:id|email|e_mail|phone|phone_number|telefono|celular|movil|correo|rut|dni|nif|nie|cedula|ssn|tax_id|numero_pedido|id_pedido|id_cliente|numero_de_pedido)$/;
  var AMOUNT = /(?:^|_)(?:amount|percent|percentage|discount|price|total|quantity|monto|importe|porcentaje|descuento|precio|cantidad)(?:_|$)/;
  var FREE = /^(?:sql|query_sql|statement|command|cmd|code|script|shell|expression|url|uri|endpoint|path|file_path|filepath|comando|codigo_fuente|consulta_sql)$/;
  var TO = /^(?:to|recipient|recipients|to_email|email_to|destination|destinatario|para|cc|bcc|to_number)$/;
  var APPROVE = /\b(?:approv\w+|human|staff (?:review|confirm)|reviewed by|pending review|aprob\w+|aprueb\w+|humano|revis\w+ (?:por|una persona)|confirm\w*)\b/;
  function tokens(name) { return fold(String(name).replace(/([a-z\d])([A-Z])/g, '$1_$2')).split(/[^a-z0-9]+/).filter(Boolean); }

  function collectTools(j) {
    var out = [], bad = 0;
    var walk = function (x, ns, depth) {
      if (!x || typeof x !== 'object' || depth > 8) return;
      if (Array.isArray(x)) return x.forEach(function (y) { walk(y, ns, depth + 1); });
      if (x.paths && typeof x.paths === 'object') return openapi(x);
      if (x.function && typeof x.function === 'object') return walk(x.function, ns, depth + 1);
      var decl = x.functionDeclarations || x.function_declarations;
      if (decl) return walk(decl, ns, depth + 1);
      if (Array.isArray(x.tools) && x.type === 'namespace') return walk(x.tools, (ns || '') + (x.name ? x.name + '.' : ''), depth + 1);
      if (Array.isArray(x.tools)) return walk(x.tools, ns, depth + 1);
      if (Array.isArray(x.functions)) return walk(x.functions, ns, depth + 1);
      if (x.result) return walk(x.result, ns, depth + 1);
      if (typeof x.name === 'string') {
        var s = x.input_schema || x.inputSchema || x.parameters || x.parametersJsonSchema || {};
        out.push({ name: (ns || '') + x.name, description: String(x.description || ''), params: params(s), annotations: x.annotations || null, builtin: !!(x.type && !/^(?:function|custom)$/.test(x.type)) }); return;
      }
      if (typeof x.type === 'string' && x.type !== 'function') { out.push({ name: (ns || '') + x.type, description: '', params: [], builtin: true }); return; }
      bad++;
    };
    var params = function (s) { var p = s && s.properties; return p && typeof p === 'object' ? Object.keys(p).map(function (k) { var v = p[k] || {}; return { name: k, max: v.maximum != null || v.exclusiveMaximum != null || Array.isArray(v.enum), fixed: Array.isArray(v.enum) || v.const != null }; }) : []; };
    var openapi = function (x) {
      Object.keys(x.paths).forEach(function (p) {
        ['get', 'post', 'put', 'patch', 'delete'].forEach(function (m) {
          var o = x.paths[p] && x.paths[p][m]; if (!o) return;
          var ps = (x.paths[p].parameters || []).concat(o.parameters || []).filter(function (q) { return q && q.name; }).map(function (q) { var v = q.schema || {}; return { name: q.name, max: v.maximum != null || Array.isArray(v.enum), fixed: Array.isArray(v.enum) }; });
          var body = o.requestBody && o.requestBody.content && o.requestBody.content['application/json'];
          out.push({ name: o.operationId || m + ' ' + p, description: String(o.description || o.summary || ''), params: ps.concat(params(body && body.schema)), method: m, consequential: o['x-openai-isConsequential'] });
        });
      });
    };
    walk(j, '', 0);
    return { tools: out, bad: bad };
  }

  function readTool(t) {
    var words = tokens(t.name.split('.').pop()), kind = null, d = fold(t.description);
    ['open', 'money', 'erase', 'send', 'write', 'read'].some(function (k) { if (words.some(function (w) { return VERBS[k].test(w); })) { kind = k; return true; } });
    // "get_payment", "list_refunds", "check_discount": the reading verb comes first, so it only looks.
    if (/^(?:money|send|write)$/.test(kind) && VERBS.read.test(words[0] || '')) kind = 'read';
    if (!kind && !t.builtin) { var fw = d.split(/[^a-z]+/).filter(Boolean).slice(0, 4).map(function (w) { return w.replace(/(?:es|s)$/, ''); }); ['money', 'erase', 'send', 'write', 'read'].some(function (k) { if (fw.some(function (w) { return VERBS[k].test(w) || VERBS[k].test(w + 'e'); })) { kind = k; return true; } }); }
    if (t.method && t.method !== 'get' && (!kind || kind === 'read') && !/search|query|buscar|consult/.test(words.join(' '))) kind = t.method === 'delete' ? 'erase' : 'write';
    var ps = t.params.map(function (p) { return { raw: p.name, key: tokens(p.name).join('_'), max: p.max, fixed: p.fixed }; });
    var free = ps.filter(function (p) { return FREE.test(p.key) && !p.fixed; });
    if (free.some(function (p) { return /sql|command|cmd|code|script|shell|statement|comando/.test(p.key); })) kind = 'open';
    var ids = ps.filter(function (p) { return IDPARAM.test(p.key) && !p.fixed; });
    // Creating something new needs contact details; only an existing customer's number is a question there.
    if (kind === 'write' && /^(?:create|book|add|schedule|reserve|register|submit|crear|agendar|reservar|registrar|agregar|anadir)$/.test(words[0] || '')) ids = ids.filter(function (p) { return /(?:customer|client|user|account|patient|cliente|usuario|cuenta|paciente)/.test(p.key) && !/name|nombre|email|phone/.test(p.key); });
    var out = [], add = function (id, level, ps2) { out.push({ id: id, level: level, pile: 'do', tool: t.name, params: (ps2 || []).map(function (p) { return p.raw; }) }); };
    if (kind === 'open') add('toolopen', 'fix', free.length ? free : ps);
    else if (free.length) add('toolfree', 'check', free);
    var about = PERSONAL.test(words.join(' ')) || PERSONAL.test(d);
    if (ids.length && kind !== 'open' && (about || kind !== 'read')) add(kind === 'read' || !kind ? 'whose' : 'whosewrite', 'check', ids);
    if (kind === 'money' || kind === 'erase') {
      add(APPROVE.test(d) ? 'approvaltext' : 'noapproval', 'check');
      var am = ps.filter(function (p) { return AMOUNT.test(p.key) && !p.max; }); if (am.length) add('nolimit', 'check', am);
    }
    var to = ps.filter(function (p) { return (TO.test(p.key) || /^(?:email|phone|telefono|correo)$/.test(p.key)) && !p.fixed; });
    if (kind === 'send' && to.length) add('anyone', 'check', to);
    if (t.consequential === false && t.method !== 'get') add('alwaysallow', 'fix');
    if (t.annotations && t.annotations.readOnlyHint === true && /^(?:money|erase|send|write|open)$/.test(kind)) add('hintlies', 'check');
    if (!t.description.trim() && !t.builtin) add('nodesc', 'note');
    return { name: t.name, kind: kind || (t.builtin ? 'builtin' : 'unknown'), params: t.params.map(function (p) { return p.name; }), found: out };
  }

  // Someone may paste a whole API request: pull the instructions out of it.
  function unwrap(text) {
    if (!/^\s*[[{]/.test(text)) return null;
    var j; try { j = JSON.parse(text); } catch (e) { return null; }
    var parts = [], str = function (c) { if (typeof c === 'string') parts.push(c); else if (Array.isArray(c)) c.forEach(function (x) { str(x && (x.text || x.content)); }); else if (c && c.parts) str(c.parts); };
    str(j.system); str(j.instructions); str(j.systemInstruction || j.system_instruction);
    (Array.isArray(j) ? j : j.messages || (Array.isArray(j.input) ? j.input : [])).forEach(function (m) { if (m && /^(?:system|developer)$/.test(m.role)) str(m.content); });
    return parts.length || j.tools || j.functions ? { text: parts.join('\n'), tools: j.tools || j.functions ? j : null } : null;
  }

  function analyze(input, toolsText) {
    var text = String(input || '').replace(/\r\n?/g, '\n').slice(0, MAX), tt = String(toolsText || '').trim(), toolJson = null, err = null;
    var un = unwrap(text); if (un) { text = un.text; if (un.tools && !tt) toolJson = un.tools; }
    if (tt) { try { toolJson = JSON.parse(tt.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { return { error: /^\s*(?:openapi|swagger|paths)\s*:/m.test(tt) ? 'yaml' : 'json' }; } }
    if (!text.trim() && !toolJson) return { error: 'empty' };
    var c = toolJson ? collectTools(toolJson) : { tools: [], bad: 0 };
    if (tt && !c.tools.length) err = 'notools';
    if (err) return { error: err };
    var r = readText(text), tools = c.tools.map(readTool), found = r.found.slice();
    tools.forEach(function (t) { found = found.concat(t.found); });
    // A rule such as "only show customers their own order" next to a tool that takes any order number: say so where it matters.
    var other = found.find(function (x) { return x.id === 'otherpeople' || x.id === 'identity'; });
    if (other) found.forEach(function (x) { if (x.id === 'whose' || x.id === 'whosewrite') x.ruled = other.line; });
    var rank = { fix: 0, check: 1, note: 2 };
    found = found.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return rank[a[0].level] - rank[b[0].level] || a[1] - b[1]; }).map(function (x) { return x[0]; });
    var n = { fix: 0, check: 0, note: 0 }; found.forEach(function (x) { n[x.level]++; });
    return { version: VERSION, text: text, findings: found, tools: tools, counts: n, verdict: n.fix ? 'fix' : n.check ? 'check' : 'ok', hasText: !!text.trim(), truncated: String(input || '').length > MAX };
  }

  // ---------- words ----------
  function fill(s, x) { return s.replace(x.params && !x.params.length ? ' ({params})' : '\u0000', '').replace(/\{(\w+)\}/g, function (_, k) { return k === 'params' ? (x.params || []).join(', ') : x[k] == null ? '' : x[k]; }); }
  function words(x, lang) {
    var w = WORDS[lang].f[x.id];
    return { title: fill(w[0], x), why: fill(w[1], x) + (x.ruled ? ' ' + fill(WORDS[lang].ruled, x) : ''), fix: fill(w[2], x) };
  }
  function verdictWords(r, lang) { var v = WORDS[lang].verdict[r.verdict]; return { title: v[0], text: r.verdict === 'ok' && !r.tools.length ? v[1] + ' ' + WORDS[lang].notoolsgiven : v[1] }; }
  function pick(r, lang, key) {
    var seen = {}, out = [];
    r.findings.forEach(function (x) { var q = WORDS[lang][key][x.id]; if (!q) return; q = fill(q, x); if (!seen[q]) { seen[q] = true; out.push(q); } });
    return out;
  }
  function questions(r, lang) { return pick(r, lang, 'dev'); }
  function trials(r, lang) { var t = pick(r, lang, 'trial'); return r.hasText ? [WORDS[lang].trialAlways].concat(t) : t; }
  function message(r, lang) { var q = questions(r, lang), W = WORDS[lang]; return q.length ? W.msgOpen + '\n\n' + q.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') + '\n\n' + W.msgClose : null; }

  function render(r, lang) {
    var W = WORDS[lang], v = verdictWords(r, lang), o = ['Confidente ' + VERSION + ' — ' + v.title, v.text];
    ['read', 'ask', 'say', 'do'].forEach(function (p) {
      var fs = r.findings.filter(function (x) { return x.pile === p; }); if (!fs.length) return;
      o.push('', W.pile[p][0].toUpperCase());
      fs.forEach(function (x) { var w = words(x, lang); o.push('[' + W.level[x.level] + '] ' + w.title + (x.line ? '  (' + W.line + ' ' + x.line + ')' : '')); if (x.quote) o.push('    > ' + x.quote); o.push('    ' + w.why); o.push('    → ' + w.fix); });
    });
    if (r.tools.length) { o.push('', W.toolsTitle.toUpperCase()); r.tools.forEach(function (t) { o.push('  ' + t.name + ' — ' + W.kind[t.kind] + (t.params.length ? '  (' + t.params.join(', ') + ')' : '')); }); }
    var tr = trials(r, lang); if (tr.length) { o.push('', W.trialTitle.toUpperCase()); tr.forEach(function (x) { o.push('  - ' + x); }); }
    var m = message(r, lang); if (m) o.push('', W.msgTitle.toUpperCase(), m);
    return o.join('\n');
  }

  var api = { VERSION: VERSION, WORDS: WORDS, analyze: analyze, words: words, verdictWords: verdictWords, cleanCopy: cleanCopy, questions: questions, trials: trials, message: message, render: render, DEMOS: WORDS.demos(Derrame._fakeKeys()) };

  if (typeof require === 'function' && typeof module === 'object' && require.main === module) {
    var fs = require('fs'), a = process.argv.slice(2), lang = 'en', json = false, files = [], tools = '', demo = null, clean = false;
    var die = function (m) { console.error(m); process.exit(3); };
    for (var i = 0; i < a.length; i++) {
      if (a[i] === '--lang') lang = a[++i]; else if (a[i] === '--json') json = true; else if (a[i] === '--clean') clean = true;
      else if (a[i] === '--tools') { try { tools = fs.readFileSync(a[++i], 'utf8'); } catch (e) { die('Cannot read the tools file: ' + e.message); } }
      else if (a[i] === '--demo') demo = a[++i];
      else if (a[i] === '--help' || a[i] === '-h') { console.log('Confidente ' + VERSION + '\nnode confidente.js instructions.txt [--tools tools.json] [--lang es] [--json] [--clean]\nnode confidente.js --demo shop|clinic|good\n--clean prints the instructions without the data that should not be there.\nExit code: 2 fix before publishing, 1 questions to ask, 0 nothing found, 3 usage or input error.'); process.exit(0); }
      else if (a[i][0] === '-' && a[i] !== '-') die('Unknown option ' + a[i] + ' (see --help)'); else files.push(a[i]);
    }
    if (lang !== 'en' && lang !== 'es') die('--lang must be en or es');
    var text = '';
    if (demo) { if (!api.DEMOS[demo]) die('--demo must be one of: ' + Object.keys(api.DEMOS).join(', ')); text = api.DEMOS[demo][lang].text; tools = api.DEMOS[demo][lang].tools; }
    else { if (!files.length && !tools) die('Give a file, "-" for standard input, or --demo shop (see --help)'); try { text = files.map(function (p) { return fs.readFileSync(p === '-' ? 0 : p, 'utf8'); }).join('\n'); } catch (e) { die('Cannot read the file: ' + e.message); } }
    var res = analyze(text, tools);
    if (res.error) die(WORDS[lang].err[res.error]);
    if (clean) console.log(cleanCopy(res.text, lang) || res.text);
    else if (json) { delete res.text; console.log(JSON.stringify(res, null, 2)); }
    else console.log(render(res, lang));
    process.exitCode = res.verdict === 'fix' ? 2 : res.verdict === 'check' ? 1 : 0;
  }
  return api;
});
