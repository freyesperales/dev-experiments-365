#!/usr/bin/env node
/* Piloto 1.0.0 — do your WordPress automatic updates really run? MIT. No dependencies, no network.
   The rules follow WP_Automatic_Updater, Core_Upgrader::should_update_to_version and WP_Debug_Data in WordPress 7.2. */
(function (root) {
  'use strict';
  var V = typeof module === 'object' && module.exports ? require('./versions.js') : root.PilotoVersions;
  var VERSION = '1.0.0', MAX = 3e6;
  var CONSTS = ['DISALLOW_FILE_MODS', 'AUTOMATIC_UPDATER_DISABLED', 'WP_AUTO_UPDATE_CORE', 'DISABLE_WP_CRON', 'FS_METHOD', 'DISALLOW_FILE_EDIT'];
  var HOOKS = ['file_mod_allowed', 'automatic_updater_disabled', 'automatic_updates_is_vcs_checkout', 'auto_update_core', 'auto_update_plugin', 'auto_update_theme',
    'allow_minor_auto_core_updates', 'allow_major_auto_core_updates', 'plugins_auto_update_enabled', 'themes_auto_update_enabled'];

  function cmp(a, b) {
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d < 0 ? -1 : 1; }
    return 0;
  }
  function branch(v) { return v.split('.').slice(0, 2).join('.'); }

  /* ---------- PHP: only the lines that matter. Values of any other constant are never kept. ---------- */
  function tokens(src) {
    var out = [], i = 0, line = 1, n = src.length, m;
    var open = src.search(/<\?(php|=)/i);
    if (open >= 0) { line += (src.slice(0, open).match(/\n/g) || []).length; i = open + (/^<\?php/i.test(src.slice(open)) ? 5 : 3); }
    var word = /[A-Za-z_\\\x80-\uffff][\w\\\x80-\uffff]*|\d[\w.]*/y;
    while (i < n) {
      var c = src[i], two = src.substr(i, 2);
      if (c === '\n') { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (two === '//' || (c === '#' && two !== '#[')) { while (i < n && src[i] !== '\n') { if (src.substr(i, 2) === '?>') break; i++; } continue; }
      if (two === '/*') { var e = src.indexOf('*/', i + 2); if (e < 0) e = n; line += (src.slice(i, e).match(/\n/g) || []).length; i = e + 2; continue; }
      if (two === '?>') { var p = src.slice(i).search(/<\?(php|=)/i); if (p < 0) break; line += (src.slice(i, i + p).match(/\n/g) || []).length; i += p + 5; out.push({ t: 'op', v: ';', line: line }); continue; }
      if (c === '"' || c === "'" || c === '\u2018' || c === '\u2019' || c === '\u201c' || c === '\u201d') {
        var curly = c > '\u2000', end = curly ? (c < '\u201a' ? /[\u2018\u2019]/ : /[\u201c\u201d]/) : null, s = '', start = line; i++;
        while (i < n && (curly ? !end.test(src[i]) : src[i] !== c)) { if (src[i] === '\\' && !curly) { s += src[i + 1] || ''; i += 2; continue; } if (src[i] === '\n') line++; s += src[i++]; }
        i++; out.push({ t: 'str', v: s, line: start, curly: curly, vars: c === '"' && /\$|\{\$/.test(s) }); continue;
      }
      word.lastIndex = i; m = word.exec(src);
      if (m) { out.push({ t: 'word', v: m[0], line: line }); i += m[0].length; continue; }
      if (/^(\|\||&&|::|->|=>|\?\?|\?:|===|!==|==|!=)/.test(src.substr(i, 3))) { m = /^(\|\||&&|::|->|=>|\?\?|\?:|===|!==|==|!=)/.exec(src.substr(i, 3)); out.push({ t: 'op', v: m[0], line: line }); i += m[0].length; continue; }
      out.push({ t: 'op', v: c, line: line }); i++;
    }
    return out;
  }
  // PHP value of a short literal expression: {known, v}
  function literal(tk) {
    while (tk.length > 2 && tk[0].v === '(' && tk[0].t === 'op' && tk[tk.length - 1].v === ')') tk = tk.slice(1, -1);
    if (tk.length === 2 && tk[0].t === 'op' && tk[0].v === '!') { var r = literal(tk.slice(1)); return r.known ? { known: true, v: !truthy(r.v) } : r; }
    if (tk.length === 1) {
      var t = tk[0], w = String(t.v).toLowerCase().replace(/^\\/, '');
      if (t.t === 'str') return t.vars || t.curly ? { known: false, curly: t.curly } : { known: true, v: t.v };
      if (w === 'true') return { known: true, v: true };
      if (w === 'false') return { known: true, v: false };
      if (w === 'null') return { known: true, v: null };
      if (/^\d+(\.\d+)?$/.test(w)) return { known: true, v: Number(w) };
    }
    return { known: false };
  }
  function truthy(v) { return !(v === false || v === null || v === 0 || v === '' || v === '0'); }
  function show(v) { return typeof v === 'string' ? "'" + v.slice(0, 30) + "'" : String(v); }

  function parsePhp(src) {
    var tk = tokens(src), consts = {}, hooks = {}, notes = [], stack = [], stmt = 0, late = false, i;
    function txt(a, b) { return tk.slice(a, b).map(function (t) { return t.t === 'str' ? "'" + t.v + "'" : t.v; }).join(' '); }
    // true when the condition around a define only checks that the constant is not defined yet
    function onlyGuard(cond, name) { return new RegExp("^if \\( ! \\\\?defined \\( '" + name + "' \\) \\)$").test(cond) || new RegExp("^\\\\?defined \\( '" + name + "' \\) (\\|\\||or)$", 'i').test(cond); }
    function args(at) { // at = index of "("; returns [[tokens], ...] and end index
      var d = 0, list = [[]], j;
      for (j = at; j < tk.length && j < at + 300; j++) { // no real define is longer
        var o = tk[j].t === 'op' ? tk[j].v : '';
        if (o === '(' || o === '[' || o === '{') { d++; if (d === 1) continue; }
        if (o === ')' || o === ']' || o === '}') { d--; if (d === 0) return { list: list, end: j }; }
        if (o === ';' && d === 1) return null;
        if (o === ',' && d === 1) list.push([]); else list[list.length - 1].push(tk[j]);
      }
      return null;
    }
    function maybe(before, name) {
      var conds = stack.concat(before ? [before] : []).filter(Boolean);
      return conds.some(function (c) { return !onlyGuard(c, name); });
    }
    function setConst(name, val, line, before) {
      if (CONSTS.indexOf(name) < 0) return;
      var rec = { name: name, line: line, known: val.known, v: val.v, curly: val.curly, conditional: maybe(before, name), late: late };
      if (consts[name]) { // PHP keeps the first definition
        if (!consts[name].conditional) { notes.push({ id: 'twice', name: name, line: line, first: consts[name].line }); return; }
        consts[name].known = false; return;
      }
      consts[name] = rec;
    }
    for (i = 0; i < tk.length; i++) {
      var t = tk[i], low = t.t === 'word' ? t.v.toLowerCase().replace(/^\\/, '') : '';
      if (t.t === 'op' && t.v === '{') { stack.push(txt(stmt, i) || 'block'); stmt = i + 1; continue; }
      if (t.t === 'op' && t.v === '}') { stack.pop(); stmt = i + 1; continue; }
      if (t.t === 'op' && t.v === ':' && /^(if|elseif|else)\b/i.test(txt(stmt, i)) && !/\?/.test(txt(stmt, i))) { if (/^else/i.test(txt(stmt, i))) stack.pop(); stack.push(txt(stmt, i)); stmt = i + 1; continue; }
      if (low === 'endif') { stack.pop(); continue; }
      if (t.t === 'op' && t.v === ';') { if (/wp-settings\.php/.test(txt(stmt, i)) && /^(require|include)/i.test(txt(stmt, i))) late = true; stmt = i + 1; continue; }
      var next = tk[i + 1] && tk[i + 1].t === 'op' ? tk[i + 1].v : '';
      if (low === 'define' && next === '(') {
        var a = args(i + 1); if (!a) continue;
        var nm = a.list[0], pre = i; if (tk[i - 1] && tk[i - 1].v === '::') pre = i - 2;
        if (nm.length === 1 && nm[0].t === 'str' && a.list[1]) {
          if (nm[0].curly) notes.push({ id: 'curly', name: CONSTS.indexOf(nm[0].v) >= 0 ? nm[0].v : '', line: t.line });
          else setConst(nm[0].v, literal(a.list[1]), t.line, txt(stmt, pre));
        }
        i = a.end; continue;
      }
      if (low === 'const' && tk[i + 1] && tk[i + 2] && tk[i + 2].v === '=') { var j = i + 3, ex = []; while (tk[j] && tk[j].v !== ';') ex.push(tk[j++]); setConst(tk[i + 1].v, literal(ex), t.line, ''); i = j - 1; continue; }
      if (low === 'add_filter' && next === '(') {
        var f = args(i + 1); if (!f) continue;
        var h = f.list[0].length === 1 && f.list[0][0].t === 'str' ? f.list[0][0].v : '';
        if (HOOKS.indexOf(h) >= 0) {
          var cb = f.list[1] && f.list[1].length === 1 && f.list[1][0].t === 'str' ? f.list[1][0].v.replace(/^\\/, '') : '';
          var val = cb === '__return_true' ? true : cb === '__return_false' ? false : null;
          var cond = maybe(txt(stmt, i), h);
          if (cond) val = null;
          hooks[h] = hooks[h] && hooks[h].v !== val ? { v: null, line: t.line } : { v: val, line: t.line };
        }
        i = f.end;
      }
    }
    return { consts: consts, hooks: hooks, notes: notes };
  }

  /* ---------- Site Health info, screen messages and WP-CLI output ---------- */
  function hours(txt) {
    var m = /(\d+)\s*([a-zñáéí]+)/i.exec(txt); if (!m) return null;
    var u = m[2].toLowerCase(), k = /^(sec|seg)/.test(u) ? 1 / 3600 : /^min/.test(u) ? 1 / 60 : /^(hour|hora|hr)/.test(u) ? 1 : /^(day|d[ií]a)/.test(u) ? 24 : /^(week|sem)/.test(u) ? 168 : /^(month|mes)/.test(u) ? 720 : /^(year|año)/.test(u) ? 8760 : null;
    return k === null ? null : m[1] * k;
  }
  var MSG = [ // [id, state, English, Spanish] — literal strings of WordPress 7.2 and its Spanish translation
    ['ftp', 'block', /needs FTP credentials to update files|prompts for FTP credentials to perform updates/i, /necesita credenciales FTP para actualizar|solicita las credenciales de FTP/i],
    ['ftp', 'ok', /does not require FTP credentials to perform updates/i, /no necesita credenciales de FTP/i],
    ['vcs', 'ok', /No version control systems were detected|filter is allowing updates/i, /No se han detectado sistemas de control de versiones|est[aá] permitiendo las actualizaciones/i],
    ['vcs', 'block', /appears to be under version control|was detected as being under version control \([^)]*\)\.?(?!,)/i, /est[aá] bajo control de versiones|ha sido detectada bajo control de versiones \([^)]*\)\.?(?!,)/i],
    ['files', 'block', /Some files are not writable by WordPress/i, /Algunos archivos no son editables por WordPress/i],
    ['hook', 'block', /A plugin has prevented updates by disabling/i, /Un plugin ha impedido las actualizaciones al desactivar/i],
    ['off', 'block', /All automatic updates are disabled|automatic_updater_disabled filter is enabled/i, /Todas las actualizaciones autom[aá]ticas est[aá]n desactivadas|filtro automatic_updater_disabled est[aá] activado/i],
    ['critical', 'block', /ended with a critical failure, so updates are now disabled/i, /termin[oó] con un fallo cr[ií]tico, as[ií] que ahora est[aá]n desactivadas/i],
    ['major', 'on', /kept up to date with each new version of WordPress/i, /actualizado autom[aá]ticamente con cada nueva versi[oó]n/i],
    ['major', 'off', /kept up to date with maintenance and security releases of WordPress only/i, /al d[ií]a autom[aá]ticamente solo con las versiones de mantenimiento/i],
    ['minor', 'off', /security and maintenance releases are blocked by/i, /de seguridad y mantenimiento de WordPress est[aá]n bloqueadas por|versiones de seguridad y mantenimiento de WordPress est[aá]n bloqueadas/i],
    ['neither', 'off', /will not receive automatic updates for new versions of WordPress/i, /no recibir[aá] actualizaciones autom[aá]ticas de nuevas versiones de WordPress/i],
    ['working', 'ok', /Background updates are working/i, /actualizaciones en segundo plano est[aá]n funcionando/i],
    ['cron', 'block', /Automatic update (check )?not scheduled/i, /Actualizaci[oó]n autom[aá]tica no programada/i],
    ['scheduled', 'on', /Automatic update (check )?scheduled in/i, /Actualizaci[oó]n autom[aá]tica programada (en|para)/i]
  ];
  function parseSite(src, now) {
    var s = { msg: {}, plugins: [], hasPluginSection: false, theme: null, themeSection: false, cron: null, options: {} }, sec = '', lines = src.split(/\r\n|\r|\n/), plain = src.replace(/<[^>]*>/g, ''), m;
    MSG.forEach(function (x) {
      if (!(x[2].test(plain) || x[3].test(plain))) return;
      if (s.msg[x[0]] && s.msg[x[0]] !== x[1]) s.msg[x[0]] = x[1] === 'block' || s.msg[x[0]] === 'block' ? 'block' : 'mixed'; else s.msg[x[0]] = x[1];
    });
    m = /(?:Automatic update (?:check )?overdue by|Actualizaci[oó]n autom[aá]tica con un retraso de) ([^.\n]{1,30})/i.exec(plain);
    if (m) { s.overdue = m[1].trim(); s.overdueHours = hours(m[1]); }
    lines.forEach(function (raw) {
      var l = raw.trim(), h = /^`?\s*#{2,3}\s*([a-z][\w-]*)(?:\s*\((\d+)\))?\s*#{2,3}$/.exec(l), kv;
      if (h) { sec = h[1]; if (/^wp-plugins-(active|inactive)$/.test(sec)) s.hasPluginSection = true; if (sec === 'wp-active-theme') s.themeSection = true; return; }
      if (/^wp-plugins-(active|inactive)$/.test(sec) && (m = /^(.{1,200}?): version: ([^,]*), author: (.*)$/.exec(l))) {
        var rest = m[3], up = /\(latest version: ([^)]+)\)/i.exec(rest);
        s.plugins.push({ name: m[1], version: m[2], latest: up ? up[1] : null, active: sec === 'wp-plugins-active',
          auto: /(Auto-updates enabled|Actualizaciones autom[aá]ticas activadas)$/i.test(rest) ? true : /(Auto-updates disabled|Actualizaciones autom[aá]ticas desactivadas)$/i.test(rest) ? false : null });
        return;
      }
      if ((kv = /^([a-z_]+):\s*(.*)$/.exec(l)) && sec) {
        if (sec === 'wp-core' && kv[1] === 'version') { m = /^\d+\.\d+(\.\d+)?(-[\w.-]+)?/.exec(kv[2]); if (m) s.wp = m[0]; }
        if (sec === 'wp-core' && kv[1] === 'user_language') s.lang = kv[2];
        if (sec === 'wp-core' && kv[1] === 'multisite') s.multisite = kv[2] === 'true';
        if (sec === 'wp-server' && kv[1] === 'php_version') { m = /^\d+\.\d+(\.\d+)?/.exec(kv[2]); if (m) s.php = m[0]; }
        if (sec === 'wp-database' && kv[1] === 'server_version') { m = /\d+\.\d+(\.\d+)?/.exec(kv[2].replace(/^5\.5\.5-(?=\d+\.\d+\.\d+-MariaDB)/, '')); if (m) s.db = m[0]; }
        if (sec === 'wp-active-theme' && kv[1] === 'auto_update') s.theme = /^(enabled|activad)/i.test(kv[2]) ? true : /^(disabled|desactivad)/i.test(kv[2]) ? false : 'unread';
        if (sec === 'wp-filesystem' && /^(wordpress|plugins|themes|wp-content)$/.test(kv[1]) && kv[2] === 'not writable') (s.unwritable = s.unwritable || []).push(kv[1]);
      }
      if (!sec) {
        if ((kv = /^(?:php(?: version)?|versi[oó]n de php)\s*[:=]?\s*(\d+\.\d+(?:\.\d+)?)/i.exec(l))) s.php = kv[1];
        else if ((kv = /^(?:wordpress(?: version)?|versi[oó]n de wordpress|wp)\s*[:=]?\s*(\d+\.\d+(?:\.\d+)?(?:-[\w.-]+)?)$/i.exec(l)) || (kv = /^(\d\.\d+(?:\.\d+)?)$/.exec(l))) s.wp = kv[1];
      }
      if ((kv = /^"?(auto_update_core_(?:minor|major)|auto_core_update_failed|auto_update_plugins|auto_update_themes)"?\s*[:=]\s*(.+)$/.exec(l))) {
        var v = kv[2].trim(); try { v = JSON.parse(v); } catch (e) { /* plain text value */ } s.options[kv[1]] = v;
      }
    });
    // wp cron event list: table, CSV or JSON
    var rows = [], from = src.search(/\[\s*\{\s*"/), to = src.lastIndexOf(']');
    if (from >= 0 && to > from && src.indexOf('"hook"', from) > 0) try { rows = JSON.parse(src.slice(from, to + 1)); } catch (e) { rows = []; }
    if (!Array.isArray(rows)) rows = [];
    if (!rows.length) lines.forEach(function (l) {
      var c = l.indexOf('|') >= 0 ? l.split('|') : l.indexOf('\t') >= 0 ? l.split('\t') : l.split(',');
      c = c.map(function (x) { return x.trim().replace(/^"|"$/g, ''); }).filter(Boolean);
      if (c.length >= 2 && /^[\w/.-]+$/.test(c[0]) && c.slice(1).some(function (x) { return /^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?$/.test(x); }))
        rows.push({ hook: c[0], next_run_gmt: c.filter(function (x) { return /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(x); })[0], next_run_relative: c[2] });
    });
    rows = rows.filter(function (r) { return r && typeof r.hook === 'string'; });
    if (rows.length) {
      var core = rows.filter(function (r) { return r.hook === 'wp_version_check'; })[0];
      s.cron = { total: rows.length, found: !!core };
      if (core) {
        var at = Date.parse(String(core.next_run_gmt || core.next_run || '').replace(' ', 'T') + 'Z');
        s.cron.now = core.next_run_relative === 'now'; s.cron.lateHours = isNaN(at) ? null : (now - at) / 36e5;
      }
    }
    return s;
  }

  function isPhp(t) { return /<\?php|\bdefine\s*\(|\badd_filter\s*\(|^\s*const\s+[A-Z_]+\s*=/im.test(t); }

  /* ---------- The decision ---------- */
  function analyze(input) {
    input = input || {};
    var now = input.now || Date.now(), ans = input.answers || {}, php = '', site = '';
    [input.config, input.site].concat(input.files || []).forEach(function (t) { t = String(t || '').replace(/^\ufeff/, '').slice(0, MAX); if (!t.trim()) return; if (isPhp(t)) php += t + '\n'; else site += t + '\n'; });
    var P = parsePhp(php), S = parseSite(site, now), C = P.consts, H = P.hooks, notes = P.notes.slice(), gates = [];
    var out = { version: VERSION, wp: S.wp || null, php: S.php || null, plugins: S.plugins, notes: notes, multisite: !!S.multisite };
    if (!php.trim() && !site.trim()) { out.verdict = 'empty'; return out; }
    function hook(n) { return H[n] ? (H[n].v === null ? 'unknown' : H[n].v) : undefined; }
    // state of a constant that switches something off when truthy: true, false or 'unknown'
    function on(n) { var c = C[n]; if (!c) return false; if (!c.known || c.conditional) return 'unknown'; return truthy(c.v); }
    function gate(id, state, why, data) { gates.push(Object.assign({ id: id, state: state, why: why }, data || {})); }
    Object.keys(C).forEach(function (n) {
      var c = C[n];
      if (c.late) notes.push({ id: 'late', name: n, line: c.line });
      if (c.known && typeof c.v === 'string' && /^(false|true|no|off)$/i.test(c.v) && n !== 'FS_METHOD') notes.push({ id: 'quoted', name: n, line: c.line, value: show(c.v), effect: n === 'WP_AUTO_UPDATE_CORE' ? 'ignored' : 'on' });
    });
    if (C.DISALLOW_FILE_EDIT && !C.DISALLOW_FILE_MODS) notes.push({ id: 'edit', name: 'DISALLOW_FILE_EDIT', line: C.DISALLOW_FILE_EDIT.line });

    // What Site Health proves about the updater itself: the auto-update column disappears when the updater is disabled.
    var seen = S.plugins.some(function (p) { return p.auto !== null; }) || S.theme !== null;
    var readable = !S.lang || /^(en|es)/.test(S.lang);
    var hidden = S.themeSection && S.theme === null && S.plugins.length > 0 && !S.plugins.some(function (p) { return p.auto !== null; }) && (!S.wp || cmp(S.wp, '5.5') >= 0);

    // "Background updates are working" means Site Health found no repository and no FTP prompt
    if (S.msg.working) { S.msg.ftp = S.msg.ftp || 'ok'; S.msg.vcs = S.msg.vcs || 'ok'; }

    // 1. File changes and the updater switch
    var mods = on('DISALLOW_FILE_MODS'), fm = hook('file_mod_allowed');
    if (fm !== undefined) mods = fm === 'unknown' ? 'unknown' : !fm;
    var dis = on('AUTOMATIC_UPDATER_DISABLED'), fd = hook('automatic_updater_disabled');
    if (fd !== undefined) dis = fd;
    function line(n, h) { return { line: H[h] ? H[h].line : C[n] ? C[n].line : null, by: H[h] ? h : n }; }
    var contradiction = seen && (mods === true || dis === true);
    if (contradiction) notes.push({ id: 'contradiction' });
    if (mods) gate('mods', mods === true && !contradiction ? 'block' : 'unknown', fm !== undefined ? 'filter' : 'const', line('DISALLOW_FILE_MODS', 'file_mod_allowed'));
    if (dis) gate('updater', dis === true && !contradiction ? 'block' : 'unknown', fd !== undefined ? 'filter' : 'const', line('AUTOMATIC_UPDATER_DISABLED', 'automatic_updater_disabled'));
    if (mods !== true && dis !== true && (hidden || S.msg.off)) gate('updater', 'block', 'health');

    // 2. Writing files
    var ftp = S.msg.ftp || (ans.ftp === 'yes' ? 'block' : ans.ftp === 'no' ? 'ok' : null), fs = C.FS_METHOD;
    if (!ftp && fs && fs.known && !fs.conditional) ftp = fs.v === 'direct' ? 'ok' : /^(ftpext|ftpsockets|ssh2)$/.test(fs.v) ? 'remote' : null;
    if (ftp === 'block') gate('ftp', 'block', S.msg.ftp ? 'health' : 'answer');
    else if (ftp === 'remote') gate('ftp', 'unknown', 'const', { line: fs.line, by: 'FS_METHOD', value: show(fs.v) });
    else if (!ftp) gate('ftp', 'ask', '');
    if (S.msg.files || S.unwritable) gate('files', S.msg.files ? 'block' : 'unknown', 'health', { list: S.unwritable || [] });

    // 3. Version control
    var hv = hook('automatic_updates_is_vcs_checkout'), vcs = S.msg.vcs || (ans.git === 'yes' ? 'block' : ans.git === 'no' ? 'ok' : null);
    if (hv === false) vcs = 'ok'; else if (hv === true) vcs = 'block';
    if (vcs === 'block') gate('vcs', 'block', hv === true ? 'filter' : S.msg.vcs ? 'health' : 'answer');
    else if (hv === 'unknown') gate('vcs', 'unknown', 'filter', line('', 'automatic_updates_is_vcs_checkout'));
    else if (!vcs) gate('vcs', 'ask', '');

    // 4. The clock
    var noCron = on('DISABLE_WP_CRON'), cr = S.cron, clock = null;
    if (S.msg.hook) gate('hook', 'block', 'health');
    if (S.msg.cron || (cr && !cr.found && cr.total >= 3)) clock = ['block', 'missing'];
    else if (S.overdue && S.overdueHours !== null && S.overdueHours >= 24) clock = ['block', 'overdue', { late: S.overdue }];
    else if (cr && cr.found && cr.lateHours !== null && cr.lateHours >= 24) clock = ['block', 'overdue', { days: Math.floor(cr.lateHours / 24) }];
    else if ((cr && cr.found && cr.lateHours !== null && cr.lateHours < 1 && !cr.now) || S.msg.scheduled) clock = ['ok', ''];
    else if (noCron && ans.serverCron === 'yes') clock = ['ok', ''];
    else if (noCron === true && ans.serverCron === 'no') clock = ['block', 'nocron'];
    else if (noCron) clock = ['ask', 'nocron'];
    else if (S.overdue || (cr && cr.found)) clock = ['unknown', 'late'];
    if (clock && clock[0] !== 'ok') gate('cron', clock[0], clock[1], Object.assign(clock[1] === 'nocron' ? line('DISABLE_WP_CRON', '') : {}, clock[2] || {}));

    var blocked = gates.filter(function (g) { return g.state === 'block'; }), doubt = gates.filter(function (g) { return g.state === 'unknown' || (g.state === 'ask' && g.id === 'cron'); });

    // 5. WordPress itself
    var O = S.options, k = C.WP_AUTO_UPDATE_CORE, minor = true, major = null, coreWhy = {};
    if (O.auto_update_core_minor !== undefined) { minor = O.auto_update_core_minor === 'enabled'; if (!minor) coreWhy.minor = { why: 'option' }; }
    if (O.auto_update_core_major !== undefined) { major = O.auto_update_core_major === 'enabled'; coreWhy.major = { why: major ? 'optionOn' : 'option' }; }
    if (S.msg.major === 'on') { major = true; coreWhy.major = { why: 'optionOn' }; } else if (S.msg.major === 'off') { major = false; coreWhy.major = { why: 'option' }; }
    if (S.msg.neither) { minor = major = false; coreWhy = { minor: { why: 'health' }, major: { why: 'health' } }; }
    if (S.msg.minor === 'off') { minor = false; coreWhy.minor = { why: 'health' }; }
    if (k) {
      var w = { why: 'const', line: k.line, value: k.known ? show(k.v) : null };
      if (!k.known || k.conditional) { minor = 'unknown'; major = 'unknown'; coreWhy = { minor: w, major: w }; }
      else if (k.v === true || ['beta', 'rc', 'development', 'branch-development'].indexOf(k.v) >= 0) { minor = major = true; coreWhy = { major: w }; }
      else if (k.v === 'minor') { minor = true; major = false; coreWhy = { major: w }; }
      else if (k.v === false) { minor = major = false; coreWhy = { minor: w, major: w }; }
      else if (!notes.some(function (n) { return n.id === 'quoted' && n.name === 'WP_AUTO_UPDATE_CORE'; })) notes.push({ id: 'quoted', name: 'WP_AUTO_UPDATE_CORE', line: k.line, value: show(k.v), effect: 'ignored' });
    }
    [['allow_minor_auto_core_updates', 'minor'], ['allow_major_auto_core_updates', 'major'], ['auto_update_core', 'both']].forEach(function (x) {
      var v = hook(x[0]); if (v === undefined) return;
      var why = { why: 'filter', by: x[0], line: H[x[0]].line };
      if (x[1] !== 'major') { minor = v; coreWhy.minor = why; }
      if (x[1] !== 'minor') { major = v; coreWhy.major = why; }
    });
    // The Site Health info does not show WP_AUTO_UPDATE_CORE: without the file or the dashboard's own sentence, "on by default" is only a guess
    if (minor === true && !k && hook('allow_minor_auto_core_updates') === undefined && hook('auto_update_core') === undefined && !php.trim() && !S.msg.major && !S.msg.working) minor = null;
    function lane(id, setting, why, extra) {
      var state = blocked.length ? 'blocked' : setting === false ? 'off' : setting === 'unknown' || setting === null || doubt.length ? 'unknown' : 'runs';
      return Object.assign({ id: id, state: state, setting: setting }, why || {}, extra || {});
    }
    var L = [lane('minor', minor, coreWhy.minor), lane('major', major, coreWhy.major)], fail = O.auto_core_update_failed, my = S.wp ? branch(S.wp) : null, b = my && V.branches[my];
    if (S.msg.critical || (fail && typeof fail === 'object' && fail.critical)) L.forEach(function (l) { l.state = 'blocked'; l.critical = true; });
    else if (fail && typeof fail === 'object' && fail.attempted) notes.push({ id: 'failed', attempted: String(fail.attempted).slice(0, 12), retry: !!fail.retry });
    var dev = S.wp && /-/.test(S.wp);
    if (S.wp && !dev) {
      out.current = b ? cmp(S.wp, b[0]) >= 0 : cmp(my, branch(V.latest)) > 0;
      if (b && !out.current) L[0].behind = b[0];
      if (!b && !out.current) { L[0].ended = true; L[0].state = 'blocked'; }
      L[1].newest = cmp(my, branch(V.latest)) >= 0;
      if (!L[1].newest) L[1].behind = V.latest;
      // The update is skipped when the server does not meet the new version's minimum
      var top = V.branches[branch(V.latest)];
      if (!L[1].newest && L[1].setting !== false) {
        if (S.php && cmp(S.php, top[1]) < 0) { L[1].state = 'blocked'; L[1].needs = 'PHP ' + top[1]; }
        else if (S.db && cmp(S.db, top[2]) < 0) { L[1].state = 'blocked'; L[1].needs = 'MySQL ' + top[2]; }
      }
    }
    if (dev) notes.push({ id: 'dev' });
    if (L[0].state === 'runs' && L[0].behind) L[0].state = 'unknown', L[0].shouldHave = true;

    // 6. Plugins and themes
    var list = Array.isArray(O.auto_update_plugins) ? O.auto_update_plugins.length : null, ons = S.plugins.filter(function (p) { return p.auto === true; }), offs = S.plugins.filter(function (p) { return p.auto === false; });
    var ps = ons.length || list ? true : offs.length || list === 0 ? false : null, pw = {}, pf = hook('auto_update_plugin'), pe = hook('plugins_auto_update_enabled');
    if (pe === false) { ps = false; pw = { why: 'filter', by: 'plugins_auto_update_enabled', line: H.plugins_auto_update_enabled.line }; }
    if (pf !== undefined) { ps = pf; pw = { why: 'filter', by: 'auto_update_plugin', line: H.auto_update_plugin.line }; }
    if (S.wp && cmp(S.wp, '5.5') < 0 && pf === undefined) { ps = false; pw = { why: 'old' }; }
    L.push(lane('plugins', ps, pw, { on: ons.length || list || 0, off: offs.length, total: S.plugins.length, waiting: ons.filter(function (p) { return p.latest; }).map(function (p) { return p.name; }), manual: offs.filter(function (p) { return p.latest; }).map(function (p) { return p.name; }) }));
    var ts = S.theme === 'unread' ? null : S.theme, tw = {}, tf = hook('auto_update_theme'), te = hook('themes_auto_update_enabled');
    if (te === false) { ts = false; tw = { why: 'filter', by: 'themes_auto_update_enabled', line: H.themes_auto_update_enabled.line }; }
    if (tf !== undefined) { ts = tf; tw = { why: 'filter', by: 'auto_update_theme', line: H.auto_update_theme.line }; }
    if (S.wp && cmp(S.wp, '5.5') < 0 && tf === undefined) { ts = false; tw = { why: 'old' }; }
    L.push(lane('themes', ts, tw));
    if (S.plugins.length && !seen && !hidden && !readable) notes.push({ id: 'language' });
    if (blocked.some(function (g) { return g.id === 'ftp' || g.id === 'vcs'; }) && S.wp && cmp(S.wp, '7.2') < 0) notes.push({ id: 'screen' });

    out.gates = gates; out.lanes = L; out.blocked = blocked.length > 0;
    out.stale = (now - Date.parse(V.date)) / 864e5 > 45 ? V.date : null; out.snapshot = V.date;
    out.verdict = L[0].ended ? 'ended' : blocked.length ? 'nothing' : L[0].critical || L[0].state === 'off' ? 'security' : doubt.length || L[0].state === 'unknown' ? 'check' : L[2].state === 'off' || L[2].off ? 'plugins' : L[2].setting === null || L[2].state === 'unknown' ? 'coreonly' : 'ok';
    out.bad = /^(ended|nothing|security)$/.test(out.verdict);
    return out;
  }

  /* ---------- Words ---------- */
  var T = {
    en: {
      verdict: {
        nothing: ['The autopilot is off: nothing updates by itself', 'Not WordPress, not the plugins, not the themes. Any label that says "auto-updates enabled" has no effect until this is fixed.'],
        security: ['WordPress security releases do not install by themselves', 'Someone has to press "Update now" each time.'],
        ended: ['Your WordPress version no longer gets security releases', 'WordPress.org has no automatic release for it. Move to a current version, with a backup first.'],
        check: ['Not confirmed yet: something needs checking', 'See the open points below.'],
        plugins: ['WordPress should update itself, but not all your plugins do', 'Plugins only update by themselves if someone turned it on, one by one.'],
        coreonly: ['WordPress security releases should install by themselves', 'What you pasted does not say what happens with the plugins. Add the Site Health info to see them.'],
        ok: ['The autopilot should be on', 'Nothing in what you pasted blocks the updates.'],
        empty: ['Nothing to read', 'Paste lines from wp-config.php, the Site Health info, or a message from your dashboard.']
      },
      lane: { minor: 'WordPress security releases', major: 'New WordPress versions', plugins: 'Plugins', themes: 'Active theme' },
      state: { runs: 'SHOULD RUN', blocked: 'DOES NOT RUN', off: 'OFF', unknown: 'NOT CONFIRMED' },
      gate: {
        mods: ['File changes are forbidden', 'DISALLOW_FILE_MODS stops every automatic update, not only the buttons in the dashboard.', 'Ask whoever set this line who updates the site, and how often. If nobody does, delete the line. To close only the code editor, use DISALLOW_FILE_EDIT: it does not affect updates.'],
        updater: ['The updater is switched off', 'AUTOMATIC_UPDATER_DISABLED (or its filter) turns off everything: WordPress, plugins, themes and translations, and the notification emails too.', 'If your hosting company updates the site for you, ask them to confirm it in writing, plugins included. If not, delete the line, or disable the plugin that does it.'],
        updaterHealth: ['The updater is switched off', 'Site Health does not show the auto-update state of any plugin or theme. WordPress hides it when the whole updater is disabled.', 'Look in wp-config.php for AUTOMATIC_UPDATER_DISABLED and DISALLOW_FILE_MODS. If neither is there, a plugin is doing it: look for one that says it disables or manages updates, or your hosting company\'s own.'],
        ftp: ['WordPress cannot write its own files', 'It asks for an FTP user and password to update. An automatic update has nobody to type them, so it is skipped.', 'Ask your hosting company to make the files belong to the same user that runs PHP. Do not solve it with 777 permissions.'],
        ftpConst: ['Updates go through FTP or SSH', 'FS_METHOD is set. It works only if the connection details are also saved in wp-config.php.', 'In Dashboard > Updates, update one plugin. If it asks for a user and password, automatic updates do not run.'],
        files: ['Some files cannot be written', 'WordPress will not be able to replace them.', 'Ask your hosting company to correct the owner and permissions of the site files.'],
        vcs: ['The site is inside a code repository', 'WordPress found .git, .svn, .hg or .bzr in its folder or in any folder above it, and stops every automatic update. Since 7.2 a .git file counts too, not only the folder.', 'If a developer publishes the site from that repository, updates have to come from there: agree on how often. If the folder is a leftover, ask for it to be removed after a backup. It should not be reachable from the web either.'],
        hook: ['A plugin removed the update check', 'Without it WordPress never finds out that there is something to install.', 'Disable the plugins that manage or hide updates, one at a time, and look at Site Health again.'],
        cron: { missing: ['The update check is not scheduled', 'WordPress looks for updates twice a day through a scheduled task. That task is missing.', 'It should come back when a page loads. If it does not, a plugin or your hosting company is removing it: ask them.'],
          overdue: ['The clock has stopped', 'The update check is overdue by {late}. It should run twice a day.', 'Ask your hosting company to run the WordPress scheduled tasks (wp-cron.php) every 15 minutes, and to check that nothing blocks them.'],
          nocron: ['The WordPress clock is switched off', 'DISABLE_WP_CRON is set. This is fine only if the server runs wp-cron.php by itself.', 'Ask your hosting company, or look in the "Cron jobs" section of your panel for a task with wp-cron.php or "wp cron event run". If there is none, create it every 15 minutes, or delete the line.'],
          late: ['The clock may be running late', 'The update check was already due. On a site with few visits this is normal for some hours.', 'Visit the site and look again tomorrow. If it is still due, ask your hosting company to run wp-cron.php every 15 minutes.'] }
      },
      askGate: { ftp: 'When you update a plugin by hand, does WordPress ask for an FTP user and password?', vcs: 'Is there a .git, .svn, .hg or .bzr in the site folder or in a folder above it?', cron: 'Does your server run wp-cron.php by itself?' },
      how: 'Quickest way to answer: Tools > Site Health, open "Background updates", and paste what it says here.',
      open: 'Still to check', blocks: 'What stops it', lanes: 'What updates by itself', notes: 'Also',
      line: 'line {n}', doubt: 'Not certain: the value depends on a condition or on code that is not here.', byFilter: 'Set by the filter {by}.',
      why: { option: 'Set that way in Dashboard > Updates.', optionOn: 'Turned on in Dashboard > Updates.', const: 'Decided by WP_AUTO_UPDATE_CORE = {value} ({line}).', constUnknown: 'WP_AUTO_UPDATE_CORE ({line}) depends on a condition or on another file.', filter: 'Decided by the filter {by} ({line}).', health: 'Your dashboard says they are blocked.', old: 'WordPress before 5.5 has no switch for this.' },
      behind: 'You have {have}; {want} is out.', critical: 'An earlier update failed halfway. WordPress will not try again until you update by hand once: back up, then Dashboard > Updates.', should: 'You have {have} and {want} is out. If that is still so tomorrow, something not shown here is stopping it.',
      needs: 'Your server is below the minimum ({needs}), so WordPress skips it. Change it in your hosting panel, after a backup.', newest: 'You are already on the newest one.', askMajor: 'Not shown in what you pasted. Look at the sentence under the version in Dashboard > Updates.',
      majorOff: 'This is a choice, not a fault: your current line may still get security releases, but WordPress only actively supports the newest one.', minorDefault: 'On by default.', askMinor: 'On by default, but one line in wp-config.php (WP_AUTO_UPDATE_CORE) can turn it off and the Site Health info does not show it. Paste the define lines, or the sentence under the version in Dashboard > Updates.',
      pl: { on: '{n} of {t} have it on', none: 'None of {t} has it on. Each one is turned on in Plugins > "Enable auto-updates".', unknown: 'Not shown in what you pasted.', useless: '{n} say "enabled", but it has no effect while the block lasts.', waiting: 'On, and with an update waiting: {list}. If they are still there tomorrow, it is not running.', manual: 'Off, and with an update waiting now: {list}.', count: '{n} with it on.' },
      note: { twice: '{name} appears twice. PHP uses the first one (line {first}) and ignores line {line}.', curly: 'Line {line} uses curly quotes (\u201c \u201d). PHP does not accept them as quotes: type them again as \'.', late: '{name} (line {line}) comes after WordPress has loaded. Move it above the "stop editing" comment.', quotedOn: '{name} is {value}, with quotes. For PHP that is text, and text counts as yes: it switches the block ON. Write it without quotes.', quotedIgnored: 'WP_AUTO_UPDATE_CORE is {value}, which WordPress does not recognise, so it ignores it. Valid: true, false (without quotes) or \'minor\'.',
        edit: 'DISALLOW_FILE_EDIT only closes the code editor. It does not affect updates.', contradiction: 'The file says updates are off and Site Health shows them working. Either they are from different days or sites, or a plugin overrides the file.', failed: 'The last automatic attempt, to {attempted}, failed. WordPress waits for the next release to try again: update by hand.', failedRetry: 'The last automatic attempt, to {attempted}, failed on download. WordPress will try again.', dev: 'This is a test version of WordPress. This tool only checks final versions.', language: 'Your dashboard is in a language this tool does not read. Switch your user to English or Spanish and copy the info again.', screen: 'Do not trust the plugin screen: before 7.2 it said "Automatic update scheduled in…" even when this block made it impossible.' },
      msgTitle: 'Message for whoever looks after the site', msgHi: 'Hi. I checked the automatic updates of our WordPress and they are not running. What I found:', msgEnd: 'Can you tell me: 1) whether this was done on purpose, 2) who installs the updates today and how often, and 3) when it will be fixed? Please make a backup before changing anything.',
      after: 'After fixing it: Tools > Site Health should have no warning about background updates. Automatic updates are not a backup: keep one that you have tried to restore.', stale: 'The list of WordPress versions is from {d}. Run node update-versions.js for the current one.', multisite: 'This is a network of sites: automatic updates run only from the main site.', close: ' and ', plus: 'and {n} more'
    },
    es: {
      verdict: {
        nothing: ['El piloto automático está apagado: nada se actualiza solo', 'Ni WordPress, ni los plugins, ni los temas. Aunque veas «Actualizaciones automáticas activadas», no tiene efecto hasta que se arregle esto.'],
        security: ['Las versiones de seguridad de WordPress no se instalan solas', 'Alguien tiene que pulsar «Actualizar ahora» cada vez.'],
        ended: ['Tu versión de WordPress ya no recibe versiones de seguridad', 'WordPress.org no tiene una versión automática para ella. Pasa a una versión actual, con una copia de seguridad antes.'],
        check: ['Sin confirmar todavía: falta revisar algo', 'Mira los puntos abiertos más abajo.'],
        plugins: ['WordPress debería actualizarse solo, pero no todos tus plugins', 'Los plugins solo se actualizan solos si alguien lo activó, uno por uno.'],
        coreonly: ['Las versiones de seguridad de WordPress deberían instalarse solas', 'Lo que pegaste no dice qué pasa con los plugins. Agrega la información de Salud del sitio para verlos.'],
        ok: ['El piloto automático debería estar encendido', 'Nada de lo que pegaste bloquea las actualizaciones.'],
        empty: ['No hay nada que leer', 'Pega líneas de wp-config.php, la información de Salud del sitio o un mensaje de tu escritorio.']
      },
      lane: { minor: 'Versiones de seguridad de WordPress', major: 'Versiones nuevas de WordPress', plugins: 'Plugins', themes: 'Tema activo' },
      state: { runs: 'DEBERÍA CORRER', blocked: 'NO CORRE', off: 'APAGADO', unknown: 'SIN CONFIRMAR' },
      gate: {
        mods: ['Los cambios en los archivos están prohibidos', 'DISALLOW_FILE_MODS detiene todas las actualizaciones automáticas, no solo los botones del escritorio.', 'Pregunta a quien puso esa línea quién actualiza el sitio y cada cuánto. Si no lo hace nadie, borra la línea. Para cerrar solo el editor de código usa DISALLOW_FILE_EDIT: no afecta a las actualizaciones.'],
        updater: ['El actualizador está apagado', 'AUTOMATIC_UPDATER_DISABLED (o su filtro) apaga todo: WordPress, plugins, temas y traducciones, y también los correos de aviso.', 'Si tu hosting actualiza el sitio por ti, pide que lo confirme por escrito, plugins incluidos. Si no, borra la línea o desactiva el plugin que lo hace.'],
        updaterHealth: ['El actualizador está apagado', 'Salud del sitio no muestra el estado de actualización automática de ningún plugin ni tema. WordPress lo oculta cuando todo el actualizador está desactivado.', 'Busca en wp-config.php AUTOMATIC_UPDATER_DISABLED y DISALLOW_FILE_MODS. Si no están, lo hace un plugin: busca uno que diga que desactiva o gestiona actualizaciones, o el propio de tu hosting.'],
        ftp: ['WordPress no puede escribir sus propios archivos', 'Pide un usuario y una contraseña de FTP para actualizar. En una actualización automática no hay nadie que los escriba, así que se la salta.', 'Pide a tu hosting que los archivos pertenezcan al mismo usuario que ejecuta PHP. No lo resuelvas con permisos 777.'],
        ftpConst: ['Las actualizaciones van por FTP o SSH', 'FS_METHOD está definido. Solo funciona si los datos de conexión también están guardados en wp-config.php.', 'En Escritorio > Actualizaciones, actualiza un plugin. Si pide usuario y contraseña, las automáticas no corren.'],
        files: ['Hay archivos que no se pueden escribir', 'WordPress no podrá reemplazarlos.', 'Pide a tu hosting que corrija el propietario y los permisos de los archivos del sitio.'],
        vcs: ['El sitio está dentro de un repositorio de código', 'WordPress encontró .git, .svn, .hg o .bzr en su carpeta o en alguna superior, y detiene todas las actualizaciones automáticas. Desde la 7.2 también cuenta un archivo .git, no solo la carpeta.', 'Si un desarrollador publica el sitio desde ese repositorio, las actualizaciones tienen que salir de ahí: acuerden cada cuánto. Si la carpeta es un resto, pide que la quiten después de una copia de seguridad. Tampoco debería poder abrirse desde la web.'],
        hook: ['Un plugin quitó la búsqueda de actualizaciones', 'Sin ella WordPress nunca se entera de que hay algo que instalar.', 'Desactiva los plugins que gestionan u ocultan actualizaciones, de uno en uno, y vuelve a mirar Salud del sitio.'],
        cron: { missing: ['La búsqueda de actualizaciones no está programada', 'WordPress busca actualizaciones dos veces al día con una tarea programada. Esa tarea no está.', 'Debería volver al cargarse una página. Si no vuelve, la quita un plugin o tu hosting: pregúntales.'],
          overdue: ['El reloj está parado', 'La búsqueda de actualizaciones tiene un retraso de {late}. Debería correr dos veces al día.', 'Pide a tu hosting que ejecute las tareas programadas de WordPress (wp-cron.php) cada 15 minutos y que revise que nada las bloquee.'],
          nocron: ['El reloj de WordPress está apagado', 'DISABLE_WP_CRON está definido. Eso está bien solo si el servidor ejecuta wp-cron.php por su cuenta.', 'Pregunta a tu hosting, o busca en la sección «Tareas cron» de tu panel una tarea con wp-cron.php o «wp cron event run». Si no hay ninguna, créala cada 15 minutos o borra la línea.'],
          late: ['El reloj puede ir atrasado', 'La búsqueda de actualizaciones ya debía haber corrido. En un sitio con pocas visitas es normal durante unas horas.', 'Visita el sitio y vuelve a mirar mañana. Si sigue pendiente, pide a tu hosting que ejecute wp-cron.php cada 15 minutos.'] }
      },
      askGate: { ftp: 'Cuando actualizas un plugin a mano, ¿WordPress pide usuario y contraseña de FTP?', vcs: '¿Hay un .git, .svn, .hg o .bzr en la carpeta del sitio o en una carpeta superior?', cron: '¿Tu servidor ejecuta wp-cron.php por su cuenta?' },
      how: 'La forma más rápida de responder: Herramientas > Salud del sitio, abre «Actualizaciones en segundo plano» y pega aquí lo que dice.',
      open: 'Falta revisar', blocks: 'Qué lo detiene', lanes: 'Qué se actualiza solo', notes: 'Además',
      line: 'línea {n}', doubt: 'No es seguro: el valor depende de una condición o de código que no está aquí.', byFilter: 'Lo define el filtro {by}.',
      why: { option: 'Está así en Escritorio > Actualizaciones.', optionOn: 'Activado en Escritorio > Actualizaciones.', const: 'Lo decide WP_AUTO_UPDATE_CORE = {value} ({line}).', constUnknown: 'WP_AUTO_UPDATE_CORE ({line}) depende de una condición o de otro archivo.', filter: 'Lo decide el filtro {by} ({line}).', health: 'Tu escritorio dice que están bloqueadas.', old: 'WordPress anterior a la 5.5 no tiene interruptor para esto.' },
      behind: 'Tienes la {have}; ya salió la {want}.', critical: 'Una actualización anterior falló a medias. WordPress no lo intentará de nuevo hasta que actualices una vez a mano: haz una copia y ve a Escritorio > Actualizaciones.', should: 'Tienes la {have} y ya salió la {want}. Si mañana sigue igual, la detiene algo que no aparece aquí.',
      needs: 'Tu servidor está por debajo del mínimo ({needs}), así que WordPress se la salta. Cámbialo en el panel de tu hosting, después de una copia de seguridad.', newest: 'Ya tienes la más nueva.', askMajor: 'No aparece en lo que pegaste. Mira la frase bajo la versión en Escritorio > Actualizaciones.',
      majorOff: 'Es una elección, no una falla: tu línea actual puede seguir recibiendo versiones de seguridad, pero WordPress solo mantiene activamente la más nueva.', minorDefault: 'Activadas de fábrica.', askMinor: 'Activadas de fábrica, pero una línea de wp-config.php (WP_AUTO_UPDATE_CORE) puede apagarlas y la información de Salud del sitio no la muestra. Pega las líneas define, o la frase bajo la versión en Escritorio > Actualizaciones.',
      pl: { on: '{n} de {t} la tienen activada', none: 'Ninguno de {t} la tiene activada. Se activa en cada uno, en Plugins > «Activar las actualizaciones automáticas».', unknown: 'No aparece en lo que pegaste.', useless: '{n} dicen «activadas», pero no tiene efecto mientras dure el bloqueo.', waiting: 'Activados y con una actualización en espera: {list}. Si mañana siguen ahí, no está corriendo.', manual: 'Apagados y con una actualización en espera ahora: {list}.', count: '{n} con ella activada.' },
      note: { twice: '{name} aparece dos veces. PHP usa la primera (línea {first}) e ignora la línea {line}.', curly: 'La línea {line} usa comillas tipográficas (\u201c \u201d). PHP no las acepta como comillas: escríbelas de nuevo como \'.', late: '{name} (línea {line}) está después de que WordPress ya cargó. Súbela por encima del comentario «stop editing» («deja de editar»).', quotedOn: '{name} vale {value}, con comillas. Para PHP eso es un texto, y un texto cuenta como sí: ENCIENDE el bloqueo. Escríbelo sin comillas.', quotedIgnored: 'WP_AUTO_UPDATE_CORE vale {value}, que WordPress no reconoce, así que lo ignora. Válidos: true, false (sin comillas) o \'minor\'.',
        edit: 'DISALLOW_FILE_EDIT solo cierra el editor de código. No afecta a las actualizaciones.', contradiction: 'El archivo dice que las actualizaciones están apagadas y Salud del sitio las muestra funcionando. O son de días o sitios distintos, o un plugin manda sobre el archivo.', failed: 'El último intento automático, a la {attempted}, falló. WordPress espera a la próxima versión para volver a intentarlo: actualiza a mano.', failedRetry: 'El último intento automático, a la {attempted}, falló en la descarga. WordPress volverá a intentarlo.', dev: 'Es una versión de prueba de WordPress. Esta herramienta solo revisa versiones finales.', language: 'Tu escritorio está en un idioma que esta herramienta no lee. Cambia tu usuario a inglés o español y vuelve a copiar la información.', screen: 'No te fíes de la pantalla de plugins: antes de la 7.2 anunciaba una actualización automática programada aunque este bloqueo la hiciera imposible.' },
      msgTitle: 'Mensaje para quien cuida el sitio', msgHi: 'Hola. Revisé las actualizaciones automáticas de nuestro WordPress y no están corriendo. Esto encontré:', msgEnd: '¿Me puedes decir: 1) si se hizo a propósito, 2) quién instala hoy las actualizaciones y cada cuánto, y 3) cuándo quedará arreglado? Haz una copia de seguridad antes de cambiar algo, por favor.',
      after: 'Después de arreglarlo: Herramientas > Salud del sitio no debería avisar nada sobre las actualizaciones en segundo plano. Las actualizaciones automáticas no son una copia de seguridad: ten una que hayas probado restaurar.', stale: 'La lista de versiones de WordPress es del {d}. Ejecuta node update-versions.js para tener la actual.', multisite: 'Es una red de sitios: las actualizaciones automáticas corren solo desde el sitio principal.', close: ' y ', plus: 'y {n} más'
    }
  };
  function fill(s, d) { return s.replace(/\{(\w+)\}/g, function (m, k) { return d[k] === undefined || d[k] === null ? '?' : d[k]; }); }
  function names(l, t) { return l.slice(0, 6).join(', ') + (l.length > 6 ? ' ' + fill(t.plus, { n: l.length - 6 }) : ''); }
  function gateText(g, lang) {
    var t = T[lang], x = g.id === 'cron' ? t.gate.cron[g.why] : g.id === 'updater' && g.why === 'health' ? t.gate.updaterHealth : g.id === 'ftp' && g.why === 'const' ? t.gate.ftpConst : t.gate[g.id];
    var late = g.late || (g.days ? g.days + (lang === 'es' ? ' días' : ' days') : ''), extra = [];
    if (g.line) extra.push(g.why === 'filter' ? fill(t.byFilter, { by: g.by }) + ' (' + fill(t.line, { n: g.line }) + ')' : 'wp-config.php, ' + fill(t.line, { n: g.line }));
    if (g.state === 'unknown' && (g.why === 'const' || g.why === 'filter') && g.id !== 'ftp') extra.push(t.doubt);
    if (g.list && g.list.length) extra.push(g.list.join(', '));
    return { title: x[0], text: fill(x[1], { late: late }), fix: x[2], where: extra.join('. ') };
  }
  function laneText(l, r, lang) {
    var t = T[lang], a = [], ln = l.line ? fill(t.line, { n: l.line }) : '', why = l.why && (l.why === 'const' && !l.value ? t.why.constUnknown : t.why[l.why]);
    if (l.critical) a.push(t.critical);
    if (l.id === 'minor' || l.id === 'major') {
      if (l.ended) return [T[lang].verdict.ended[1]];
      if (why) a.push(fill(why, { value: l.value, line: ln, by: l.by })); else if (l.id === 'minor' && !r.blocked) a.push(l.setting === null ? t.askMinor : t.minorDefault);
      if (l.shouldHave) a.push(fill(t.should, { have: r.wp, want: l.behind })); else if (l.behind) a.push(fill(t.behind, { have: r.wp, want: l.behind }));
      if (l.id === 'major') { if (l.needs) a.push(fill(t.needs, { needs: l.needs })); if (l.newest) a.push(t.newest); if (l.setting === null) a.push(t.askMajor); if (l.state === 'off') a.push(t.majorOff); }
    } else {
      if (why) a.push(fill(why, { line: ln, by: l.by }));
      if (l.id === 'plugins') {
        if (r.blocked && l.on) a.push(fill(t.pl.useless, { n: l.on }));
        else if (l.total && (l.on || l.off) && !why) a.push(l.on ? fill(t.pl.on, { n: l.on, t: l.total }) + '.' : fill(t.pl.none, { t: l.total }));
        else if (l.on && !why) a.push(fill(t.pl.count, { n: l.on }));
        else if (l.setting === null && !r.blocked) a.push(t.pl.unknown);
        if (l.waiting.length && !r.blocked) a.push(fill(t.pl.waiting, { list: names(l.waiting, t) }));
        if (l.manual.length) a.push(fill(t.pl.manual, { list: names(l.manual, t) }));
      } else if (l.setting === null && !r.blocked) a.push(t.pl.unknown);
    }
    return a;
  }
  function noteText(n, lang) { var t = T[lang].note, k = n.id === 'quoted' ? (n.effect === 'on' ? 'quotedOn' : 'quotedIgnored') : n.id === 'failed' && n.retry ? 'failedRetry' : n.id; return fill(t[k], n); }
  function message(r, lang) {
    var t = T[lang], b = r.gates.filter(function (g) { return g.state === 'block'; }).map(function (g) { var x = gateText(g, lang); return '- ' + x.title + (x.where ? ' (' + x.where + ')' : '') + '. ' + x.text; });
    r.lanes.slice(0, 2).forEach(function (l) { if (!r.blocked && (l.critical || l.needs || (l.id === 'minor' && l.state === 'off'))) b.push('- ' + t.lane[l.id] + ': ' + laneText(l, r, lang).join(' ')); });
    return b.length ? t.msgHi + '\n' + b.join('\n') + '\n\n' + t.msgEnd : '';
  }
  function report(r, lang) {
    var t = T[lang], v = t.verdict[r.verdict], o = ['Piloto ' + VERSION, '', '>> ' + v[0], '   ' + v[1]];
    if (r.verdict === 'empty') return o.join('\n');
    var bl = r.gates.filter(function (g) { return g.state === 'block' || g.state === 'unknown'; }), ask = r.gates.filter(function (g) { return g.state === 'ask'; });
    if (bl.length) { o.push('', t.blocks); bl.forEach(function (g) { var x = gateText(g, lang); o.push('  [' + (g.state === 'block' ? '!' : '?') + '] ' + x.title + (x.where ? ' (' + x.where + ')' : ''), '      ' + x.text, '      -> ' + x.fix); }); }
    o.push('', t.lanes); r.lanes.forEach(function (l) { o.push('  ' + t.lane[l.id] + ': ' + t.state[l.state]); laneText(l, r, lang).forEach(function (x) { o.push('      ' + x); }); });
    if (ask.length) { o.push('', t.open); ask.forEach(function (g) { o.push('  ? ' + t.askGate[g.id]); if (g.id === 'cron') o.push('      ' + gateText(g, lang).text, '      -> ' + gateText(g, lang).fix); }); o.push('  ' + t.how); }
    var ns = r.notes.map(function (n) { return noteText(n, lang); }); if (r.multisite) ns.push(t.multisite); if (r.stale) ns.push(fill(t.stale, { d: r.stale }));
    if (ns.length) { o.push('', t.notes); ns.forEach(function (n) { o.push('  - ' + n); }); }
    o.push('', t.after); var m = message(r, lang); if (m) o.push('', t.msgTitle, m.replace(/^/gm, '  | '));
    return o.join('\n');
  }

  var HEALTH = '### wp-core ###\n\nversion: {wp}\nsite_language: en_US\nuser_language: en_US\nmultisite: false\n\n### wp-active-theme ###\n\nname: Storefront (storefront)\nversion: 4.6.2\n{theme}\n### wp-plugins-active (3) ###\n\nWooCommerce: version: 11.3.1, author: Automattic (latest version: 11.4.0){on}\nExample Forms: version: 2.4, author: Example Studio{on}\nExample Gallery: version: 1.0.3, author: Example Studio (latest version: 1.2){off}\n\n### wp-server ###\n\nphp_version: {php} 64bit\n\n### wp-database ###\n\nserver_version: 10.6.18-MariaDB\n';
  function health(wp, php, shown) { return fill(HEALTH, { wp: wp, php: php, theme: shown ? 'auto_update: Disabled\n' : '', on: shown ? ', Auto-updates enabled' : '', off: shown ? ', Auto-updates disabled' : '' }); }
  function samples() {
    return {
      agency: { config: "<?php\n// Added when the site was delivered\ndefine( 'DISALLOW_FILE_EDIT', true );\ndefine( 'AUTOMATIC_UPDATER_DISABLED', 'false' );\ndefine( 'WP_AUTO_UPDATE_CORE', 'minor' );\n\n/* That's all, stop editing! */\nrequire_once ABSPATH . 'wp-settings.php';\n", site: health('7.1.2', '8.3.14', false), answers: {} },
      git: { config: '', site: health('7.1.5', '8.2.20', true) + '\nThe folder /home/example/public_html/ was detected as being under version control (.git).\nYour installation of WordPress does not require FTP credentials to perform updates.\n', answers: {} },
      healthy: { config: "<?php\ndefine( 'WP_AUTO_UPDATE_CORE', true );\ndefine( 'DISABLE_WP_CRON', true );\n", site: health('7.2', '8.4.2', true).replace('Auto-updates disabled', 'Auto-updates enabled').replace(/ \(latest version: [^)]*\)/g, ''), answers: { ftp: 'no', git: 'no', serverCron: 'yes' } }
    };
  }

  var api = { VERSION: VERSION, analyze: analyze, parsePhp: parsePhp, parseSite: parseSite, gateText: gateText, laneText: laneText, noteText: noteText, message: message, report: report, samples: samples, fill: fill, isPhp: isPhp, T: T, versions: V };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Piloto = api;

  /* ---------- CLI ---------- */
  if (typeof require === 'function' && typeof module === 'object' && require.main === module) {
    var fsx = require('fs'), argv = process.argv.slice(2), opt = { files: [], answers: {} }, lang = 'en', json = false, used = false;
    var die = function (m) { console.error(m); process.exit(2); };
    var usage = 'Usage: node piloto.js <file...> [--git yes|no] [--ftp yes|no] [--server-cron yes|no] [--lang en|es] [--json]\n       node piloto.js --demo agency|git|healthy      ("-" reads standard input)\nFiles: wp-config.php (or some of its lines), the Site Health info, wp cron event list output. Any mix.';
    for (var i = 0; i < argv.length; i++) {
      var a = argv[i], q = { '--git': 'git', '--ftp': 'ftp', '--server-cron': 'serverCron' }[a];
      if (a === '--help' || a === '-h') { console.log(usage); process.exit(0); }
      else if (q) { if (!/^(yes|no)$/.test(argv[i + 1] || '')) die(a + ' needs yes or no'); opt.answers[q] = argv[++i]; }
      else if (a === '--lang') { lang = argv[++i]; if (!T[lang]) die('--lang needs en or es'); }
      else if (a === '--json') json = true;
      else if (a === '--demo') { var d = samples()[argv[++i]]; if (!d) die('--demo needs agency, git or healthy'); opt.config = d.config; opt.site = d.site; opt.answers = Object.assign({}, d.answers, opt.answers); used = true; }
      else if (a[0] === '-' && a !== '-') die('Unknown option ' + a + '\n' + usage);
      else { try { opt.files.push(fsx.readFileSync(a === '-' ? 0 : a, 'utf8')); used = true; } catch (e) { die('Cannot read ' + a + ': ' + e.code); } }
    }
    if (!used) die(usage);
    var r = analyze(opt);
    if (r.verdict === 'empty') die(T[lang].verdict.empty.join('. '));
    console.log(json ? JSON.stringify(r, null, 2) : report(r, lang));
    process.exitCode = r.bad ? 1 : r.verdict === 'check' || r.verdict === 'plugins' ? 1 : 0;
  }
})(this);
