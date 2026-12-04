#!/usr/bin/env node
'use strict';
/*
 * Cuarentena — how long does your project wait before it installs a version published a minute ago?
 * Reads package-manager and update-bot config files (text only), converts every waiting period to days
 * (each tool counts in a different unit), and lists the protections that are switched off.
 * Zero dependencies. It never opens a connection and never runs a package manager.
 * Setting names, units and defaults were read from each tool's own documentation or source on 2026-12-04
 * (see RESEARCH.md).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Cuarentena = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var DAY = 86400;

  // ---------- small parsers (subset: enough for these config files) ----------
  function stripComment(line, marks) {
    var q = null;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) { if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (marks.indexOf(c) >= 0 && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
    }
    return line;
  }
  function unq(s) {
    s = String(s).trim();
    if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) return s.slice(1, -1);
    return s;
  }
  function splitTop(s, sep) {
    var out = [], depth = 0, q = null, cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) { cur += c; if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === '[' || c === '{') depth++;
      if (c === ']' || c === '}') depth--;
      if (c === sep && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim() !== '') out.push(cur);
    return out;
  }
  function scalar(v) {
    v = String(v).trim();
    if (v === '') return null;
    if (v[0] === '[' && v[v.length - 1] === ']') return splitTop(v.slice(1, -1), ',').map(scalar);
    if (v[0] === '{' && v[v.length - 1] === '}') {
      var o = {};
      splitTop(v.slice(1, -1), ',').forEach(function (p) {
        var m = /^\s*("[^"]*"|'[^']*'|[^:=]+?)\s*[:=]\s*([\s\S]*)$/.exec(p);
        if (m) o[unq(m[1])] = scalar(m[2]);
      });
      return o;
    }
    if (/^["']/.test(v)) return unq(v);
    if (/^(true|yes|on)$/i.test(v)) return true;
    if (/^(false|no|off)$/i.test(v)) return false;
    if (/^(null|~)$/i.test(v)) return null;
    if (/^[+-]?\d[\d_]*(\.\d+)?$/.test(v)) return Number(v.replace(/_/g, ''));
    return v;
  }

  function parseIni(text) {
    var out = { '': {} }, sec = '';
    String(text).split(/\r?\n/).forEach(function (raw) {
      var l = raw.trim();
      if (!l || l[0] === ';' || l[0] === '#') return;
      var s = /^\[([^\]]+)\]$/.exec(l);
      if (s) { sec = s[1].trim().toLowerCase(); out[sec] = out[sec] || {}; return; }
      var m = /^([^=]+?)\s*=\s*(.*)$/.exec(l);
      if (!m) return;
      var k = m[1].trim(), v = unq(stripComment(m[2], ';#').trim());
      if (/\[\]$/.test(k)) { k = k.slice(0, -2); (out[sec][k] = out[sec][k] || []).push(v); } else out[sec][k] = v;
    });
    return out;
  }

  function parseToml(text) {
    var rootObj = {}, cur = rootObj, lines = String(text).split(/\r?\n/);
    function dig(path, asList) {
      var o = rootObj;
      path.forEach(function (k, i) {
        if (asList && i === path.length - 1) { if (!Array.isArray(o[k])) o[k] = []; var n = {}; o[k].push(n); o = n; return; }
        if (Array.isArray(o[k])) o = o[k][o[k].length - 1];
        else { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; }
      });
      return o;
    }
    for (var i = 0; i < lines.length; i++) {
      var l = stripComment(lines[i], '#').trim();
      if (!l) continue;
      var t = /^\[\[([^\]]+)\]\]$/.exec(l) || null, s = t ? null : /^\[([^\]]+)\]$/.exec(l);
      if (t || s) { cur = dig(splitTop((t || s)[1], '.').map(unq), !!t); continue; }
      var m = /^("[^"]*"|'[^']*'|[A-Za-z0-9_.\-]+)\s*=\s*([\s\S]*)$/.exec(l);
      if (!m) continue;
      var v = m[2];
      while ((count(v, '[') > count(v, ']') || count(v, '{') > count(v, '}')) && i + 1 < lines.length) v += ' ' + stripComment(lines[++i], '#').trim();
      var keys = splitTop(m[1], '.').map(unq), o = cur;
      for (var k = 0; k < keys.length - 1; k++) { if (typeof o[keys[k]] !== 'object' || o[keys[k]] === null) o[keys[k]] = {}; o = o[keys[k]]; }
      o[keys[keys.length - 1]] = scalar(v.replace(/,\s*\]$/, ']'));
    }
    return rootObj;
  }
  function count(s, ch) { var n = 0, q = null; for (var i = 0; i < s.length; i++) { var c = s[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === ch) n++; } return n; }

  function parseYaml(text) {
    var lines = [];
    String(text).replace(/\t/g, '  ').split(/\r?\n/).forEach(function (raw) {
      var l = stripComment(raw, '#');
      if (!l.trim() || /^(---|\.\.\.)\s*$/.test(l)) return;
      lines.push({ indent: /^ */.exec(l)[0].length, text: l.trim() });
    });
    var i = 0, KEY = /^("[^"]*"|'[^']*'|[^\s:][^:]*?)\s*:(?:\s+([\s\S]*))?$/;
    function isItem(t) { return t === '-' || /^-\s/.test(t); }
    function block(ind) { return isItem(lines[i].text) ? seq(ind) : map(ind); }
    function map(ind) {
      var o = {};
      while (i < lines.length && lines[i].indent === ind && !isItem(lines[i].text)) {
        var m = KEY.exec(lines[i].text);
        if (!m) { i++; continue; }
        var k = unq(m[1]), v = m[2];
        i++;
        if (v === undefined || v === '' || v === '|' || v === '>') {
          if (i < lines.length && (lines[i].indent > ind || (lines[i].indent === ind && isItem(lines[i].text)))) o[k] = block(lines[i].indent);
          else o[k] = null;
        } else o[k] = scalar(v);
      }
      while (i < lines.length && lines[i].indent > ind) i++; // skip what this subset cannot read
      return o;
    }
    function seq(ind) {
      var a = [];
      while (i < lines.length && lines[i].indent === ind && isItem(lines[i].text)) {
        var rest = lines[i].text.replace(/^-\s*/, '');
        if (rest === '') { i++; a.push(i < lines.length && lines[i].indent > ind ? block(lines[i].indent) : null); }
        else if (KEY.test(rest) && !/^["'][\s\S]*["']$/.test(rest) && rest[0] !== '[' && rest[0] !== '{') {
          var child = ind + (lines[i].text.length - rest.length);
          lines[i] = { indent: child, text: rest };
          a.push(map(child));
        } else { a.push(scalar(rest)); i++; }
      }
      return a;
    }
    if (!lines.length) return {};
    var top = block(lines[0].indent);
    return top;
  }

  function parseJson(text) {
    var t = String(text).replace(/^﻿/, '');
    try { return JSON.parse(t); } catch (e) { /* try again without comments and trailing commas (renovate.json5, tsconfig style) */ }
    var out = '', q = null;
    for (var i = 0; i < t.length; i++) {
      var c = t[i], n = t[i + 1];
      if (q) { out += c; if (c === '\\') { out += n; i++; } else if (c === q) q = null; continue; }
      if (c === '"') { q = c; out += c; continue; }
      if (c === '/' && n === '/') { while (i < t.length && t[i] !== '\n') i++; out += '\n'; continue; }
      if (c === '/' && n === '*') { i += 2; while (i < t.length && !(t[i] === '*' && t[i + 1] === '/')) i++; i++; continue; }
      out += c;
    }
    out = out.replace(/,(\s*[}\]])/g, '$1');
    try { return JSON.parse(out); } catch (e2) { return undefined; }
  }

  // ---------- durations ----------
  var UNIT = { ms: 0.001, s: 1, sec: 1, secs: 1, second: 1, seconds: 1, m: 60, min: 60, mins: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, d: DAY, day: DAY, days: DAY, w: 7 * DAY, week: 7 * DAY, weeks: 7 * DAY };
  // returns {sec, kind:'number'|'unit'|'iso'|'date'} or null
  function duration(v, bareUnitSeconds) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) && v >= 0 ? { sec: v * bareUnitSeconds, kind: 'number' } : null;
    var s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) return { sec: Number(s) * bareUnitSeconds, kind: 'number' };
    var m = /^(\d+(?:\.\d+)?)\s*([a-z]+)$/i.exec(s);
    if (m && UNIT[m[2].toLowerCase()] !== undefined) return { sec: Number(m[1]) * UNIT[m[2].toLowerCase()], kind: 'unit' };
    var iso = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(s);
    if (iso && /\d/.test(s)) return { sec: (+iso[1] || 0) * 7 * DAY + (+iso[2] || 0) * DAY + (+iso[3] || 0) * 3600 + (+iso[4] || 0) * 60 + (+iso[5] || 0), kind: 'iso' };
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { sec: null, kind: 'date' };
    return null;
  }

  // ---------- which file is this? ----------
  var NAMES = [
    [/^\.?npmrc$/i, 'npmrc'], [/^package\.json$/i, 'packagejson'], [/^pnpm-workspace\.ya?ml$/i, 'pnpm'], [/^\.yarnrc\.ya?ml$/i, 'yarn'],
    [/^\.?bunfig\.toml$/i, 'bun'], [/^uv\.toml$/i, 'uv'], [/^pyproject\.toml$/i, 'pyproject'], [/^pip\.(conf|ini)$/i, 'pip'],
    [/^composer\.json$/i, 'composer'], [/^(\.?renovaterc(\.json5?)?|renovate\.json5?)$/i, 'renovate'], [/^dependabot\.ya?ml$/i, 'dependabot']
  ];
  var DEFAULT_NAME = { npmrc: '.npmrc', packagejson: 'package.json', pnpm: 'pnpm-workspace.yaml', yarn: '.yarnrc.yml', bun: 'bunfig.toml', uv: 'uv.toml', pyproject: 'pyproject.toml', pip: 'pip.conf', composer: 'composer.json', renovate: 'renovate.json', dependabot: '.github/dependabot.yml' };
  function typeByName(name) {
    var base = String(name).replace(/\\/g, '/').split('/').pop();
    for (var i = 0; i < NAMES.length; i++) if (NAMES[i][0].test(base)) return NAMES[i][1];
    return null;
  }
  function typeByContent(text) {
    var t = text.trim();
    if (!t) return null;
    if (t[0] === '{') {
      var j = parseJson(t);
      if (!j || typeof j !== 'object') return null;
      if (j.packageRules || j.extends || j.minimumReleaseAge !== undefined || /renovate/i.test(String(j.$schema || ''))) return (j.dependencies || j.scripts || j.require) ? (j.require ? 'composer' : 'packagejson') : 'renovate';
      if (j.require || j['require-dev'] || j.autoload || (j.config && (j.config.policy !== undefined || j.config['allow-plugins'] !== undefined || j.config.audit !== undefined))) return 'composer';
      return 'packagejson';
    }
    if (/^\s*\[tool\.[\w-]+\]|^\s*\[project\]|^\s*\[build-system\]/m.test(t)) return 'pyproject';
    if (/^\s*\[install(\.[\w.]+)?\]/m.test(t) && /^\s*(minimumReleaseAge|registry|frozenLockfile|exact|saveTextLockfile|linker|optional|dev|peer|production|auto|cache|lockfile|scopes)\b|^\s*\[install\.(scopes|cache|lockfile)\]/m.test(t) && !/^\s*(index-url|uploaded-prior-to|trusted-host|extra-index-url)\s*=/m.test(t)) return 'bun';
    if (/^\s*\[(global|install|list|freeze|download|wheel)\]/m.test(t) && /^\s*[\w-]+\s*=\s*[^"'\[{\s]/m.test(t)) return 'pip';
    if (/^\s*(exclude-newer|index-strategy|allow-insecure-host|exclude-newer-package|python-preference|native-tls)\s*=|^\s*\[\[index\]\]/m.test(t)) return 'uv';
    if (/^\s*(minimumReleaseAge|install\.minimumReleaseAge)\s*=/m.test(t)) return 'bun';
    if (/^\s*updates\s*:/m.test(t) && /package-ecosystem\s*:/.test(t)) return 'dependabot';
    if (/^(npmMinimalAgeGate|yarnPath|nodeLinker|enableScripts|npmRegistryServer|npmScopes|npmAuthToken|enableTelemetry|enableImmutableInstalls|npmPreapprovedPackages|enableStrictSsl|checksumBehavior|unsafeHttpWhitelist|plugins|packageExtensions)\s*:/m.test(t)) return 'yarn';
    if (/^(packages|minimumReleaseAge\w*|allowBuilds|onlyBuiltDependencies|catalogs?|overrides|trustPolicy\w*|blockExoticSubdeps|strictDepBuilds|dangerouslyAllowAllBuilds|trustLockfile|ignoreScripts|min-release-age|minReleaseAge|patchedDependencies|nodeLinker|shamefullyHoist)\s*:/m.test(t)) return 'pnpm';
    if (/^\s*[@\/\w.:\-]+\s*=/m.test(t)) return 'npmrc';
    return null;
  }
  var HEAD = /^\s*(?:[=\-#>*]{2,}|\/\/|#|;)?\s*(?:file\s*:\s*)?[`"']?([\w.\-\/\\@]+)[`"']?\s*:?\s*(?:[=\-*]{2,})?\s*$/i;
  function split(text) {
    var files = [], cur = null, pre = [];
    String(text).split(/\r?\n/).forEach(function (line) {
      var m = HEAD.exec(line), ty = m ? typeByName(m[1]) : null;
      if (ty && /[=\-#>*]{2,}|file\s*:|^\s*(\/\/|#|;)/i.test(line)) { cur = { name: m[1], type: ty, lines: [] }; files.push(cur); return; }
      (cur ? cur.lines : pre).push(line);
    });
    var out = [];
    if (pre.join('\n').trim()) { var ty0 = typeByContent(pre.join('\n')); out.push({ name: ty0 ? DEFAULT_NAME[ty0] : '?', type: ty0, text: pre.join('\n'), guessed: true }); }
    files.forEach(function (f) { out.push({ name: f.name, type: f.type, text: f.lines.join('\n'), guessed: false }); });
    return out;
  }

  // ---------- helpers ----------
  function short(v) { v = String(v); return v.length <= 8 ? v.slice(0, 2) + '…' : v.slice(0, 4) + '…(' + v.length + ')'; }
  function isEnvRef(v) { return /^\s*(\$\{[A-Za-z_][\w]*([:?\-][^}]*)?\}|\$[A-Za-z_]\w*|%[A-Za-z_]\w*%)\s*$/.test(String(v)); }
  function cmpVer(a, b) { var x = String(a).split(/[.\-+]/), y = String(b).split('.'); for (var i = 0; i < 3; i++) { var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d; } return 0; }
  function broad(list) { return (list || []).filter(function (e) { e = String(e); return e === '*' || /^\*+$/.test(e) || /^@?\*/.test(e) || /\/\*$/.test(e) || /^[\w\-]*\*$/.test(e); }); }
  function asList(v) { if (v === null || v === undefined || v === '') return []; if (Array.isArray(v)) return v.map(String); return String(v).split(/[,\s]+/).filter(Boolean); }

  // ---------- analysis ----------
  function analyze(text, opts) {
    opts = opts || {};
    var files = split(text || ''), findings = [], layers = [], seen = {};
    var R = { files: [], layers: layers, findings: findings, verdict: 'empty', error: null, days: opts.days || 7 };
    if (!String(text || '').trim()) { R.error = 'empty'; return R; }
    function add(level, id, tool, file, data) { findings.push({ level: level, id: id, tool: tool, file: file, data: data || {} }); }
    function layer(tool, file, setting, raw, d, scope, extra) {
      var L = { tool: tool, file: file, setting: setting, raw: raw === undefined ? null : raw, days: d && d.sec !== null && d.sec !== undefined ? d.sec / DAY : null, state: 'set', scope: scope, kind: d ? d.kind : null };
      for (var k in (extra || {})) L[k] = extra[k];
      layers.push(L); return L;
    }
    // generic waiting-period verdicts for one layer
    function judgeWait(L, o) {
      // o: {raw, bareUnit:'days'|'minutes'|'seconds', trap:function(n)->bool, defaultDays, defaultNote}
      var raw = o.raw;
      if (raw === undefined || raw === null || raw === '' || raw === 'null' || raw === 'None') {
        if (o.defaultDays) { L.state = 'default'; L.days = o.defaultDays; add(o.defaultUnsure ? 'check' : 'ok', o.defaultUnsure ? 'wait_default_unsure' : 'wait_default', L.tool, L.file, { setting: L.setting, days: o.defaultDays, since: o.since || '', version: o.version || '' }); }
        else { L.state = 'none'; L.days = 0; add('fix', 'wait_none', L.tool, L.file, { setting: L.setting, why: o.whyNone || '' }); }
        return;
      }
      if (raw === false && o.falseDisables) { L.state = 'zero'; L.days = 0; add('fix', 'wait_zero', L.tool, L.file, { setting: L.setting, raw: String(raw) }); return; }
      if (L.kind === 'date') { L.state = 'date'; add('info', 'wait_date', L.tool, L.file, { setting: L.setting, raw: String(raw) }); return; }
      if (L.days === null) { L.state = 'unreadable'; add('check', 'wait_unreadable', L.tool, L.file, { setting: L.setting, raw: String(raw), unit: o.bareUnit }); return; }
      if (L.days === 0) { L.state = 'zero'; add('fix', 'wait_zero', L.tool, L.file, { setting: L.setting, raw: String(raw) }); return; }
      if (L.kind === 'number' && o.trap && o.trap(Number(raw))) { add('fix', 'unit_trap', L.tool, L.file, { setting: L.setting, raw: String(raw), unit: o.bareUnit, days: L.days }); return; }
      if (L.days < 1) { add('check', 'wait_short', L.tool, L.file, { setting: L.setting, raw: String(raw), days: L.days, unit: L.kind === 'number' ? o.bareUnit : '' }); return; }
      add('ok', 'wait_set', L.tool, L.file, { setting: L.setting, raw: String(raw), days: L.days, unit: L.kind === 'number' ? o.bareUnit : '' });
    }
    function excl(list, tool, file, setting) {
      list = asList(list); if (!list.length) return;
      var b = broad(list);
      if (b.length || list.length > 15) add('check', 'exclude_broad', tool, file, { setting: setting, items: b.length ? b : list.slice(0, 15), n: list.length });
      else add('info', 'exclude_some', tool, file, { setting: setting, items: list });
    }
    function secret(tool, file, key, v) {
      if (v === null || v === undefined || v === '' || typeof v === 'object') return;
      if (isEnvRef(v)) add('ok', 'token_env', tool, file, { key: key });
      else add('fix', 'token_literal', tool, file, { key: key, shown: short(v) });
    }

    var pm = null; // {name, version} from package.json "packageManager"
    var parsed = files.map(function (f) {
      var data = null;
      try {
        if (f.type === 'npmrc' || f.type === 'pip') data = parseIni(f.text);
        else if (f.type === 'packagejson' || f.type === 'composer' || f.type === 'renovate') data = parseJson(f.text);
        else if (f.type === 'pnpm' || f.type === 'yarn' || f.type === 'dependabot') data = parseYaml(f.text);
        else if (f.type === 'bun' || f.type === 'uv' || f.type === 'pyproject') data = parseToml(f.text);
      } catch (e) { data = undefined; }
      var ok = f.type && data !== undefined && data !== null && typeof data === 'object';
      R.files.push({ name: f.name, type: f.type, read: !!ok, guessed: f.guessed });
      if (f.type && !ok) add('check', 'unparsed', f.type, f.name, {});
      if (!f.type && f.text.trim()) add('info', 'unknown_file', '', f.name, {});
      if (ok) seen[f.type] = f.name;
      return { f: f, data: ok ? data : null };
    });
    parsed.forEach(function (p) {
      if (p.f.type !== 'packagejson' || !p.data) return;
      var s = p.data.packageManager || (p.data.devEngines && p.data.devEngines.packageManager && p.data.devEngines.packageManager.name ? p.data.devEngines.packageManager.name + '@' + String(p.data.devEngines.packageManager.version || '').replace(/^[^\d]*/, '') : '');
      var m = /^(npm|pnpm|yarn|bun)@(\d+\.\d+\.\d+)/.exec(String(s || ''));
      if (m) pm = { name: m[1], version: m[2] };
    });
    R.packageManager = pm;

    parsed.forEach(function (p) {
      var d = p.data, file = p.f.name, ty = p.f.type;
      if (!d) return;

      if (ty === 'npmrc') {
        var c = d[''];
        var npmVer = pm && pm.name === 'npm' ? pm.version : null;
        var usesPnpm = seen.pnpm || (pm && pm.name === 'pnpm'), usesOther = usesPnpm || seen.yarn || seen.bun || (pm && pm.name !== 'npm');
        var hasNpmKeys = c['min-release-age'] !== undefined || c['ignore-scripts'] !== undefined || c['allow-git'] !== undefined;
        if (!usesOther || hasNpmKeys) {
          var L = layer('npm', file, 'min-release-age', c['min-release-age'], duration(c['min-release-age'], DAY), 'install');
          judgeWait(L, { raw: c['min-release-age'], bareUnit: 'days', trap: function (n) { return n >= 365; } });
          if (npmVer && cmpVer(npmVer, '11.10.0') < 0) add('fix', 'npm_too_old', 'npm', file, { version: npmVer });
          excl(c['min-release-age-exclude'], 'npm', file, 'min-release-age-exclude');
          if (c.before) add('info', 'wait_date', 'npm', file, { setting: 'before', raw: c.before });
          if (String(c['dangerously-allow-all-scripts']) === 'true') add('fix', 'scripts_all', 'npm', file, { setting: 'dangerously-allow-all-scripts=true' });
          if (String(c['ignore-scripts']) === 'true') add('ok', 'ignore_scripts_on', 'npm', file, {});
          else if (npmVer && cmpVer(npmVer, '12.0.0') < 0) add('check', 'scripts_default_old_npm', 'npm', file, { version: npmVer });
          else if (!npmVer) add('info', 'scripts_npm_version', 'npm', file, {});
          ['allow-git', 'allow-remote'].forEach(function (k) { if (c[k] === 'all') add('check', 'git_open', 'npm', file, { setting: k + '=all' }); });
          if (c['allow-scripts']) add('info', 'scripts_allowed', 'npm', file, { setting: 'allow-scripts', items: asList(c['allow-scripts']) });
        }
        ['minimum-release-age', 'minimumReleaseAge', 'minimum_release_age'].forEach(function (k) { if (c[k] !== undefined) add('fix', 'wrong_key', 'npm', file, { key: k, raw: String(c[k]), owner: 'pnpm', right: 'min-release-age', where: 'pnpm-workspace.yaml: minimumReleaseAge' }); });
        if (String(c['strict-ssl']) === 'false') add('fix', 'tls_off', 'npm', file, { setting: 'strict-ssl=false' });
        Object.keys(c).forEach(function (k) {
          var v = c[k];
          if (/(^|:)registry$/.test(k) && /^http:\/\//i.test(v)) add('fix', 'http_registry', 'npm', file, { setting: k + '=' + v });
          if (/(^|:)(_authToken|_auth|_password)$/.test(k)) {
            secret('npm', file, k.replace(/^\/\/[^:]*\/:/, '//…/:'), v);
            if (k.indexOf(':') < 0) add('info', 'token_unscoped', 'npm', file, { key: k });
          }
        });
      }

      if (ty === 'packagejson') {
        var as = d.allowScripts;
        if (as && typeof as === 'object') {
          var yes = Object.keys(as).filter(function (k) { return as[k] === true; });
          if (yes.length) add('info', 'scripts_allowed', 'npm', file, { setting: 'allowScripts', items: yes });
          var unpinned = yes.filter(function (k) { return k.lastIndexOf('@') <= 0; });
          if (unpinned.length) add('info', 'scripts_unpinned', 'npm', file, { items: unpinned });
        }
        if (Array.isArray(d.trustedDependencies) && d.trustedDependencies.length) add('info', 'scripts_allowed', 'bun', file, { setting: 'trustedDependencies', items: d.trustedDependencies.map(String) });
        var loose = [], exotic = [];
        ['dependencies', 'devDependencies', 'optionalDependencies'].forEach(function (g) {
          var o = d[g]; if (!o || typeof o !== 'object') return;
          Object.keys(o).forEach(function (k) {
            var v = String(o[k]).trim();
            if (v === '*' || v === '' || v === 'latest' || /^x(\.x)*$/i.test(v) || /^>=?\s*\d[\d.]*$/.test(v)) loose.push(k + ': "' + v + '"');
            else if (/^(git\+|git:|github:|gitlab:|bitbucket:|https?:\/\/)/i.test(v) || /^[\w.-]+\/[\w.-]+(#.*)?$/.test(v)) exotic.push(k + ': "' + v + '"');
          });
        });
        if (loose.length) add('check', 'loose_ranges', pm ? pm.name : 'npm', file, { items: loose });
        if (exotic.length) add('info', 'exotic_deps', pm ? pm.name : 'npm', file, { items: exotic });
      }

      if (ty === 'pnpm') {
        var pv = pm && pm.name === 'pnpm' ? pm.version : null, old = pv && cmpVer(pv, '11.0.0') < 0;
        var Lp = layer('pnpm', file, 'minimumReleaseAge', d.minimumReleaseAge, duration(d.minimumReleaseAge, 60), 'install');
        judgeWait(Lp, { raw: d.minimumReleaseAge, bareUnit: 'minutes', trap: function (n) { return n < 60; }, defaultDays: old ? 0 : 1, since: 'pnpm 11', version: pv || '', whyNone: old ? 'pnpm ' + pv : '' });
        ['min-release-age', 'minReleaseAge', 'minimum-release-age', 'npmMinimalAgeGate'].forEach(function (k) { if (d[k] !== undefined) add('fix', 'wrong_key', 'pnpm', file, { key: k, raw: String(d[k]), owner: k === 'npmMinimalAgeGate' ? 'Yarn' : (k === 'minimum-release-age' ? 'pnpm 10 (.npmrc)' : 'npm'), right: 'minimumReleaseAge', where: '' }); });
        excl(d.minimumReleaseAgeExclude, 'pnpm', file, 'minimumReleaseAgeExclude');
        if (d.minimumReleaseAgeStrict === false) add('check', 'not_strict', 'pnpm', file, { setting: 'minimumReleaseAgeStrict: false' });
        if (d.minimumReleaseAgeIgnoreMissingTime === false) add('ok', 'missing_time_strict', 'pnpm', file, {});
        if (d.dangerouslyAllowAllBuilds === true) add('fix', 'scripts_all', 'pnpm', file, { setting: 'dangerouslyAllowAllBuilds: true' });
        if (d.strictDepBuilds === false) add('check', 'strict_builds_off', 'pnpm', file, {});
        if (d.blockExoticSubdeps === false) add('check', 'git_open', 'pnpm', file, { setting: 'blockExoticSubdeps: false' });
        if (d.trustLockfile === true) add('check', 'trust_lockfile', 'pnpm', file, {});
        if (d.trustPolicy === 'no-downgrade') add('ok', 'trust_policy_on', 'pnpm', file, {}); else add('info', 'trust_policy_off', 'pnpm', file, {});
        if (d.allowBuilds && typeof d.allowBuilds === 'object') { var ab = Object.keys(d.allowBuilds).filter(function (k) { return d.allowBuilds[k] === true; }); if (ab.length) add('info', 'scripts_allowed', 'pnpm', file, { setting: 'allowBuilds', items: ab }); }
        if (Array.isArray(d.onlyBuiltDependencies) && d.onlyBuiltDependencies.length) add('info', 'scripts_allowed', 'pnpm', file, { setting: 'onlyBuiltDependencies', items: d.onlyBuiltDependencies.map(String) });
      }

      if (ty === 'yarn') {
        var yv = pm && pm.name === 'yarn' ? pm.version : null;
        var Ly = layer('yarn', file, 'npmMinimalAgeGate', d.npmMinimalAgeGate, duration(d.npmMinimalAgeGate, 60), 'install');
        judgeWait(Ly, { raw: d.npmMinimalAgeGate, bareUnit: 'minutes', trap: function (n) { return n < 60; }, defaultDays: 1, since: 'Yarn 4.19.0', version: yv || '', defaultUnsure: !!(yv && cmpVer(yv, '4.19.0') < 0) });
        excl(d.npmPreapprovedPackages, 'yarn', file, 'npmPreapprovedPackages');
        if (d.enableScripts === true) add('check', 'scripts_all', 'yarn', file, { setting: 'enableScripts: true' });
        if (d.enableStrictSsl === false) add('fix', 'tls_off', 'yarn', file, { setting: 'enableStrictSsl: false' });
        if (asList(d.unsafeHttpWhitelist).length) add('check', 'http_registry', 'yarn', file, { setting: 'unsafeHttpWhitelist: ' + asList(d.unsafeHttpWhitelist).join(', ') });
        if (/^http:\/\//i.test(String(d.npmRegistryServer || ''))) add('fix', 'http_registry', 'yarn', file, { setting: 'npmRegistryServer: ' + d.npmRegistryServer });
        if (d.checksumBehavior === 'ignore' || d.checksumBehavior === 'update') add('check', 'checksum_off', 'yarn', file, { setting: 'checksumBehavior: ' + d.checksumBehavior });
        secret('yarn', file, 'npmAuthToken', d.npmAuthToken); secret('yarn', file, 'npmAuthIdent', d.npmAuthIdent);
        [d.npmScopes, d.npmRegistries].forEach(function (grp) { if (grp && typeof grp === 'object') Object.keys(grp).forEach(function (k) { var e = grp[k] || {}; secret('yarn', file, k + ' → npmAuthToken', e.npmAuthToken); secret('yarn', file, k + ' → npmAuthIdent', e.npmAuthIdent); }); });
      }

      if (ty === 'bun') {
        var ins = d.install || {};
        var Lb = layer('bun', file, '[install] minimumReleaseAge', ins.minimumReleaseAge, duration(ins.minimumReleaseAge, 1), 'install');
        judgeWait(Lb, { raw: ins.minimumReleaseAge, bareUnit: 'seconds', trap: function (n) { return n < 3600; } });
        if (d.minimumReleaseAge !== undefined) add('fix', 'wrong_key', 'bun', file, { key: 'minimumReleaseAge', raw: String(d.minimumReleaseAge), owner: '', right: '[install] minimumReleaseAge', where: 'section' });
        excl(ins.minimumReleaseAgeExcludes, 'bun', file, 'minimumReleaseAgeExcludes');
        if (/^http:\/\//i.test(String(typeof ins.registry === 'object' && ins.registry ? ins.registry.url : ins.registry || ''))) add('fix', 'http_registry', 'bun', file, { setting: 'registry' });
        if (ins.registry && typeof ins.registry === 'object') secret('bun', file, 'install.registry.token', ins.registry.token);
        if (ins.scopes && typeof ins.scopes === 'object') Object.keys(ins.scopes).forEach(function (k) { var e = ins.scopes[k]; if (e && typeof e === 'object') { secret('bun', file, 'install.scopes.' + k + '.token', e.token); secret('bun', file, 'install.scopes.' + k + '.password', e.password); } });
      }

      if (ty === 'uv' || ty === 'pyproject') {
        var u = ty === 'uv' ? d : (d.tool && d.tool.uv) || null;
        if (ty === 'pyproject' && !u) { add('info', 'pyproject_no_uv', 'uv', file, {}); return; }
        var en = u['exclude-newer'];
        var Lu = layer('uv', file, ty === 'uv' ? 'exclude-newer' : '[tool.uv] exclude-newer', en, duration(en, DAY), 'install');
        if (typeof en === 'number' || /^\d+$/.test(String(en))) { Lu.days = null; Lu.kind = null; }
        judgeWait(Lu, { raw: en, bareUnit: 'days', falseDisables: true });
        var enp = u['exclude-newer-package'];
        if (enp && typeof enp === 'object') { var off = Object.keys(enp).filter(function (k) { return enp[k] === false; }); if (off.length) add('info', 'exclude_some', 'uv', file, { setting: 'exclude-newer-package', items: off }); }
        if (asList(u['allow-insecure-host']).length) add('fix', 'tls_off', 'uv', file, { setting: 'allow-insecure-host: ' + asList(u['allow-insecure-host']).join(', ') });
        if (/^unsafe-/.test(String(u['index-strategy'] || ''))) add('check', 'extra_index', 'uv', file, { setting: 'index-strategy = "' + u['index-strategy'] + '"' });
        [u['index-url']].concat(asList(u['extra-index-url'])).forEach(function (x) { if (/^https?:\/\/[^\/@\s:]+:[^\/@\s]+@/.test(String(x || ''))) add('fix', 'token_literal', 'uv', file, { key: 'index URL', shown: 'user:…@' }); });
      }

      if (ty === 'pip') {
        var g = {}; ['global', 'install'].forEach(function (s) { for (var k in (d[s] || {})) g[k.toLowerCase().replace(/_/g, '-')] = d[s][k]; });
        var up = g['uploaded-prior-to'];
        var Lpi = layer('pip', file, 'uploaded-prior-to', up, duration(up, DAY), 'install');
        // pip accepts an ISO 8601 date or P<n>D in whole days, nothing else (pip source, cmdoptions.py)
        if (up !== undefined && !/^P\d+D$/i.test(String(up)) && !/^\d{4}-\d{2}-\d{2}/.test(String(up))) { Lpi.days = null; Lpi.kind = null; }
        judgeWait(Lpi, { raw: up, bareUnit: 'days' });
        if (g['extra-index-url']) add('check', 'extra_index', 'pip', file, { setting: 'extra-index-url' });
        if (g['trusted-host']) add('fix', 'tls_off', 'pip', file, { setting: 'trusted-host = ' + g['trusted-host'] });
        ['index-url', 'extra-index-url'].forEach(function (k) {
          if (/^http:\/\//i.test(String(g[k] || ''))) add('fix', 'http_registry', 'pip', file, { setting: k });
          if (/^https?:\/\/[^\/@\s:]+:[^\/@\s]+@/.test(String(g[k] || '')) && !/:\$\{?\w+\}?@/.test(g[k])) add('fix', 'token_literal', 'pip', file, { key: k, shown: 'user:…@' });
        });
      }

      if (ty === 'composer') {
        var cfg = (d.config && typeof d.config === 'object') ? d.config : {}, pol = cfg.policy;
        var period = pol && typeof pol === 'object' && pol.cooldown && typeof pol.cooldown === 'object' ? pol.cooldown.period : undefined;
        var Lc = layer('composer', file, 'config.policy.cooldown.period', period, duration(period, 1), 'install');
        if (pol === false) { Lc.state = 'zero'; Lc.days = 0; add('fix', 'policy_off', 'composer', file, { setting: '"policy": false' }); }
        else {
          if (pol && pol.cooldown === false) period = 0, Lc.days = 0, Lc.kind = 'number';
          judgeWait(Lc, { raw: period, bareUnit: 'seconds', trap: function (n) { return n < 3600; } });
          if (pol && typeof pol === 'object') {
            if (pol.cooldown && pol.cooldown.block === false) add('check', 'not_strict', 'composer', file, { setting: '"cooldown": { "block": false }' });
            if (pol.cooldown && pol.cooldown.ignore) excl(Array.isArray(pol.cooldown.ignore) ? pol.cooldown.ignore : Object.keys(pol.cooldown.ignore), 'composer', file, 'policy.cooldown.ignore');
            if (pol.malware === false || (pol.malware && pol.malware.block === false)) add('fix', 'policy_off', 'composer', file, { setting: 'policy.malware' });
            if (pol.advisories === false || (pol.advisories && pol.advisories.block === false)) add('check', 'policy_off', 'composer', file, { setting: 'policy.advisories' });
          }
        }
        if (cfg.audit !== undefined) add('info', 'audit_deprecated', 'composer', file, {});
        var ap = cfg['allow-plugins'];
        if (ap === true) add('fix', 'scripts_all', 'composer', file, { setting: '"allow-plugins": true' });
        else if (ap && typeof ap === 'object') {
          var on = Object.keys(ap).filter(function (k) { return ap[k] === true; });
          if (broad(on).length) add('check', 'exclude_broad', 'composer', file, { setting: 'allow-plugins', items: broad(on), n: on.length });
          if (on.length) add('info', 'scripts_allowed', 'composer', file, { setting: 'allow-plugins', items: on });
        }
        if (cfg['secure-http'] === false) add('fix', 'http_registry', 'composer', file, { setting: '"secure-http": false' });
        if (cfg['disable-tls'] === true) add('fix', 'tls_off', 'composer', file, { setting: '"disable-tls": true' });
        ['http-basic', 'github-oauth', 'gitlab-oauth', 'gitlab-token', 'bearer', 'bitbucket-oauth'].forEach(function (k) { if (cfg[k] && typeof cfg[k] === 'object' && Object.keys(cfg[k]).length) add('fix', 'token_literal', 'composer', file, { key: 'config.' + k, shown: Object.keys(cfg[k]).length + ' host(s)' }); });
      }

      if (ty === 'renovate') {
        var ra = d.minimumReleaseAge, presets = asList(d.extends).filter(function (e) { return /minimumReleaseAge/i.test(e); });
        var Lr = layer('renovate', file, 'minimumReleaseAge', ra, duration(ra, DAY), 'bot');
        if (typeof ra === 'number') { Lr.days = null; Lr.kind = null; }
        if ((ra === undefined || ra === null) && presets.length) { Lr.state = 'preset'; Lr.days = null; add('info', 'renovate_preset', 'renovate', file, { items: presets }); }
        else if (ra === undefined || ra === null) { Lr.state = 'none'; Lr.days = 0; add('check', 'wait_none_bot', 'renovate', file, { setting: 'minimumReleaseAge' }); }
        else judgeWait(Lr, { raw: ra, bareUnit: 'days' });
        var rules = (Array.isArray(d.packageRules) ? d.packageRules : []).filter(function (r) { return r && r.minimumReleaseAge !== undefined; });
        var zero = rules.filter(function (r) { var x = duration(r.minimumReleaseAge, DAY); return r.minimumReleaseAge === null || (x && x.sec === 0); });
        if (zero.length) add('check', 'bot_rule_zero', 'renovate', file, { n: zero.length });
        add('info', 'bot_scope_renovate', 'renovate', file, {});
      }

      if (ty === 'dependabot') {
        var ups = Array.isArray(d.updates) ? d.updates : [];
        if (!ups.length) add('check', 'unparsed', 'dependabot', file, {});
        ups.forEach(function (uEntry) {
          if (!uEntry || typeof uEntry !== 'object') return;
          var eco = String(uEntry['package-ecosystem'] || '?'), cd = uEntry.cooldown, dd = cd && typeof cd === 'object' ? cd['default-days'] : undefined;
          var Ld = layer('dependabot', file, 'cooldown.default-days (' + eco + ')', dd, duration(dd, DAY), 'bot', { eco: eco });
          judgeWait(Ld, { raw: dd, bareUnit: 'days', defaultDays: 3, since: 'GitHub.com', trap: function (n) { return n > 90; } });
          if (cd && typeof cd === 'object') {
            excl(cd.exclude, 'dependabot', file, 'cooldown.exclude (' + eco + ')');
            ['semver-patch-days', 'semver-minor-days', 'semver-major-days'].forEach(function (k) { if (cd[k] === 0) add('check', 'bot_rule_zero', 'dependabot', file, { n: 1, setting: k + ': 0 (' + eco + ')' }); });
          }
        });
        if (ups.length) add('info', 'bot_scope_dependabot', 'dependabot', file, {});
      }
    });

    // package.json alone: say what the default is for the manager it names
    if (seen.packagejson) {
      var hasInstall = function (t) { return layers.some(function (l) { return l.tool === t && l.scope === 'install'; }); };
      var name = pm ? pm.name : (!seen.pnpm && !seen.yarn && !seen.bun ? 'npm' : null), f0 = seen.packagejson;
      if (name === 'npm' && !hasInstall('npm')) { var Ln = layer('npm', '.npmrc', 'min-release-age', null, null, 'install', { state: 'none', assumed: true }); Ln.days = 0; add('fix', 'wait_none', 'npm', f0, { setting: 'min-release-age', why: 'no-npmrc' }); if (pm && cmpVer(pm.version, '12.0.0') < 0) add('check', 'scripts_default_old_npm', 'npm', f0, { version: pm.version }); if (pm && cmpVer(pm.version, '11.10.0') < 0) add('fix', 'npm_too_old', 'npm', f0, { version: pm.version }); }
      if (name === 'pnpm' && !hasInstall('pnpm')) { var oldp = cmpVer(pm.version, '11.0.0') < 0; var Lq = layer('pnpm', 'pnpm-workspace.yaml', 'minimumReleaseAge', null, null, 'install', { assumed: true }); Lq.state = oldp ? 'none' : 'default'; Lq.days = oldp ? 0 : 1; add(oldp ? 'fix' : 'ok', oldp ? 'wait_none' : 'wait_default', 'pnpm', f0, { setting: 'minimumReleaseAge', days: 1, since: 'pnpm 11', version: pm.version, why: oldp ? 'pnpm ' + pm.version : '' }); }
      if (name === 'bun' && !hasInstall('bun')) { var Lz = layer('bun', 'bunfig.toml', '[install] minimumReleaseAge', null, null, 'install', { state: 'none', assumed: true }); Lz.days = 0; add('fix', 'wait_none', 'bun', f0, { setting: '[install] minimumReleaseAge', why: 'no-bunfig' }); }
      if (name === 'yarn' && !hasInstall('yarn')) { var uns = cmpVer(pm.version, '4.19.0') < 0; var Lw = layer('yarn', '.yarnrc.yml', 'npmMinimalAgeGate', null, null, 'install', { state: 'default', assumed: true }); Lw.days = 1; add(uns ? 'check' : 'ok', uns ? 'wait_default_unsure' : 'wait_default', 'yarn', f0, { setting: 'npmMinimalAgeGate', days: 1, since: 'Yarn 4.19.0', version: pm.version }); }
    }

    // ignore-scripts=true cancels the allowScripts approvals (npm config docs: --ignore-scripts overrides them)
    if (findings.some(function (f) { return f.id === 'ignore_scripts_on'; }) && findings.some(function (f) { return f.id === 'scripts_allowed' && f.tool === 'npm'; })) add('info', 'ignore_scripts_conflict', 'npm', seen.npmrc || '', {});

    // layers that do not cover each other
    var inst = layers.filter(function (l) { return l.scope === 'install'; }), bots = layers.filter(function (l) { return l.scope === 'bot' && l.days > 0; });
    var ECO = { npm: ['npm', 'pnpm', 'yarn', 'bun'], bun: ['bun'], pip: ['pip', 'uv'], uv: ['uv', 'pip'], composer: ['composer'] };
    bots.forEach(function (b) {
      var mine = b.tool === 'dependabot' ? inst.filter(function (l) { return (ECO[b.eco] || []).indexOf(l.tool) >= 0; }) : inst;
      mine.forEach(function (l) {
        var key = b.tool + '|' + l.tool;
        if (l.days === 0 && !seen['gap' + key]) { seen['gap' + key] = 1; add('check', 'bot_gap', b.tool, b.file, { manager: l.tool, botDays: b.days }); }
        if (l.days > 0 && l.days > b.days && !seen['short' + key]) { seen['short' + key] = 1; add('check', 'bot_shorter', b.tool, b.file, { manager: l.tool, botDays: b.days, days: l.days }); }
      });
    });

    if (!R.files.some(function (f) { return f.read; })) { R.error = 'nofile'; R.verdict = 'empty'; return R; }
    var order = { fix: 0, check: 1, info: 2, ok: 3 };
    findings.sort(function (a, b) { return order[a.level] - order[b.level]; });
    R.verdict = findings.some(function (f) { return f.level === 'fix'; }) ? 'fix' : findings.some(function (f) { return f.level === 'check'; }) ? 'check' : 'ok';
    R.tools = layers.map(function (l) { return l.tool; }).filter(function (t, i, a) { return a.indexOf(t) === i; });
    return R;
  }

  // ---------- the same wait written for every tool ----------
  function lines(days) {
    days = Math.max(1, Math.round(Number(days) || 7));
    return [
      { tool: 'npm', file: '.npmrc', unit: 'days', text: 'min-release-age=' + days, note: 'npm 11.10.0+' },
      { tool: 'pnpm', file: 'pnpm-workspace.yaml', unit: 'minutes', text: 'minimumReleaseAge: ' + days * 1440, note: '' },
      { tool: 'yarn', file: '.yarnrc.yml', unit: 'duration', text: 'npmMinimalAgeGate: "' + days + 'd"', note: '' },
      { tool: 'bun', file: 'bunfig.toml', unit: 'seconds', text: '[install]\nminimumReleaseAge = ' + days * DAY, note: '' },
      { tool: 'uv', file: 'uv.toml', unit: 'duration', text: 'exclude-newer = "' + days + ' days"', note: 'pyproject.toml: [tool.uv]' },
      { tool: 'pip', file: 'pip.conf', unit: 'ISO 8601', text: '[install]\nuploaded-prior-to = P' + days + 'D', note: 'pip 26.1+' },
      { tool: 'composer', file: 'composer.json', unit: 'duration', text: '"config": { "policy": { "cooldown": { "period": "' + days + ' days" } } }', note: '' },
      { tool: 'renovate', file: 'renovate.json', unit: 'duration', text: '"minimumReleaseAge": "' + days + ' days"', note: '' },
      { tool: 'dependabot', file: '.github/dependabot.yml', unit: 'days', text: 'cooldown:\n  default-days: ' + days, note: '' }
    ];
  }

  // ---------- words ----------
  var NAME = { npm: 'npm', pnpm: 'pnpm', yarn: 'Yarn', bun: 'Bun', uv: 'uv', pip: 'pip', composer: 'Composer', renovate: 'Renovate', dependabot: 'Dependabot' };
  var W = {
    en: {
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.ok': 'OK', 'lv.info': 'NOTE', fixlabel: 'What to do',
      table: 'How long each tool waits before it takes a new version', tool: 'Tool', setting: 'Setting', written: 'Written', means: 'Means',
      st_none: 'no wait', st_zero: 'switched off', st_default: 'default', st_date: 'fixed date, not a rolling wait', st_unreadable: 'cannot be read', st_preset: 'set by a preset (value not in this file)', assumed: 'file not pasted',
      findings: 'What was found', same: 'The same wait, written for each tool', files: 'Files read', notread: 'not recognised',
      v_fix: 'Something here lets a brand-new version straight in, or switches a protection off. Start with the lines marked FIX.',
      v_check: 'The basics are there. A few settings deserve a look.',
      v_ok: 'Every tool pasted here waits before it installs a new version, and no protection is switched off.',
      v_empty: 'Paste at least one config file: .npmrc, package.json, pnpm-workspace.yaml, .yarnrc.yml, bunfig.toml, uv.toml, pyproject.toml, pip.conf, composer.json, renovate.json or dependabot.yml.',
      v_nofile: 'None of the pasted text looks like a config file this tool knows. Put a line with the file name before each file, for example: === .npmrc ===',
      day: 'day', days: 'days', hour: 'hour', hours: 'hours', minute: 'minute', minutes: 'minutes', second: 'second', seconds: 'seconds', years: 'years'
    },
    es: {
      'lv.fix': 'CORREGIR', 'lv.check': 'REVISAR', 'lv.ok': 'BIEN', 'lv.info': 'NOTA', fixlabel: 'Qué hacer',
      table: 'Cuánto espera cada herramienta antes de aceptar una versión nueva', tool: 'Herramienta', setting: 'Ajuste', written: 'Escrito', means: 'Significa',
      st_none: 'sin espera', st_zero: 'desactivado', st_default: 'valor por defecto', st_date: 'fecha fija, no una espera móvil', st_unreadable: 'no se puede leer', st_preset: 'lo fija un preset (el valor no está en este archivo)', assumed: 'archivo no pegado',
      findings: 'Lo que se encontró', same: 'La misma espera, escrita para cada herramienta', files: 'Archivos leídos', notread: 'no reconocido',
      v_fix: 'Algo aquí deja entrar de inmediato una versión recién publicada, o apaga una protección. Empieza por las líneas marcadas CORREGIR.',
      v_check: 'Lo básico está. Hay algunos ajustes que conviene mirar.',
      v_ok: 'Todas las herramientas pegadas aquí esperan antes de instalar una versión nueva y no hay protecciones apagadas.',
      v_empty: 'Pega al menos un archivo de configuración: .npmrc, package.json, pnpm-workspace.yaml, .yarnrc.yml, bunfig.toml, uv.toml, pyproject.toml, pip.conf, composer.json, renovate.json o dependabot.yml.',
      v_nofile: 'Nada de lo pegado parece un archivo de configuración que esta herramienta conozca. Pon una línea con el nombre antes de cada archivo, por ejemplo: === .npmrc ===',
      day: 'día', days: 'días', hour: 'hora', hours: 'horas', minute: 'minuto', minutes: 'minutos', second: 'segundo', seconds: 'segundos', years: 'años'
    }
  };
  function words(lang) { return W[lang === 'es' ? 'es' : 'en']; }
  function num(n) { return String(Math.round(n * 10) / 10); }
  function human(days, lang) {
    var w = words(lang);
    if (days === null || days === undefined) return '—';
    if (days >= 730) return num(days / 365) + ' ' + w.years;
    if (days >= 1) return num(days) + ' ' + (num(days) === '1' ? w.day : w.days);
    var h = days * 24; if (h >= 1) return num(h) + ' ' + (num(h) === '1' ? w.hour : w.hours);
    var m = h * 60; if (m >= 1) return num(m) + ' ' + (num(m) === '1' ? w.minute : w.minutes);
    return num(m * 60) + ' ' + w.seconds;
  }
  function layerMeans(L, lang) {
    var w = words(lang), s;
    if (L.state === 'none') s = w.st_none; else if (L.state === 'zero') s = w.st_zero; else if (L.state === 'date') s = w.st_date; else if (L.state === 'unreadable') s = w.st_unreadable; else if (L.state === 'preset') s = w.st_preset;
    else s = human(L.days, lang) + (L.state === 'default' ? ' (' + w.st_default + ')' : '');
    return s + (L.assumed ? ' · ' + w.assumed : '');
  }
  function fixLine(tool, days) { var l = lines(days).filter(function (x) { return x.tool === tool; })[0]; return l ? l.file + ' → ' + l.text.replace(/\n\s*/g, ' / ') + (l.note ? '  (' + l.note + ')' : '') : ''; }

  var UNITW = { en: { days: 'days', minutes: 'minutes', seconds: 'seconds' }, es: { days: 'días', minutes: 'minutos', seconds: 'segundos' } };
  function finding(f, lang, days) {
    var es = lang === 'es', d = f.data, n = NAME[f.tool] || f.tool, D = days || 7, t = '', b = '', x = '';
    var unit = d.unit ? UNITW[es ? 'es' : 'en'][d.unit] || d.unit : '';
    var hd = d.days !== undefined ? human(d.days, lang) : '';
    switch (f.id) {
      case 'wait_none':
        t = es ? n + ' instala una versión en el minuto en que se publica' : n + ' installs a version the minute it is published';
        b = es ? 'No hay periodo de espera (' + d.setting + ' no está' + (d.why === 'no-npmrc' || d.why === 'no-bunfig' ? '; no se pegó el archivo donde iría, y sin él el valor por defecto es ninguno' : '') + (/^pnpm \d/.test(d.why || '') ? '; el valor por defecto de 1 día empieza en pnpm 11 y este proyecto declara ' + d.why : '') + '). Las versiones con código malicioso suelen retirarse a las horas o días de publicarse: esperar es lo que te deja fuera de esa ventana.'
          : 'There is no waiting period (' + d.setting + ' is not set' + (d.why === 'no-npmrc' || d.why === 'no-bunfig' ? '; the file where it would go was not pasted, and without it the default is none' : '') + (/^pnpm \d/.test(d.why || '') ? '; the 1-day default starts in pnpm 11 and this project declares ' + d.why : '') + '). Versions carrying malicious code are usually pulled within hours or days of being published: waiting is what keeps you out of that window.';
        x = fixLine(f.tool, D); break;
      case 'wait_zero':
        t = es ? n + ': la espera está apagada a propósito (' + d.setting + ' = ' + d.raw + ')' : n + ': the wait is switched off on purpose (' + d.setting + ' = ' + d.raw + ')';
        b = es ? 'Alguien la puso en cero, quizá para destrabar una instalación. Así toda versión recién publicada entra de inmediato.' : 'Someone set it to zero, perhaps to unblock an install. Every freshly published version now comes straight in.';
        x = fixLine(f.tool, D); break;
      case 'wait_none_bot':
        t = es ? n + ' propone versiones recién publicadas' : n + ' proposes versions that were just published';
        b = es ? 'No hay minimumReleaseAge en este archivo ni un preset que lo fije. El bot abrirá la actualización el mismo día en que sale la versión.' : 'There is no minimumReleaseAge in this file and no preset that sets it. The bot will open the update the day the version comes out.';
        x = fixLine(f.tool, D); break;
      case 'wait_default':
        t = es ? n + ' espera ' + hd + ' por defecto' : n + ' waits ' + hd + ' by default';
        b = es ? 'No escribiste ' + d.setting + ', así que vale el valor por defecto (' + d.since + ').' + (f.tool === 'pnpm' ? ' Con el valor por defecto, pnpm no falla si ninguna versión cumple la espera: usa una más nueva. Si lo escribes tú, pasa a ser estricto.' : '') + (f.tool === 'dependabot' ? ' Solo cuenta para las actualizaciones de versión, no para las de seguridad.' : '')
          : 'You did not write ' + d.setting + ', so the default applies (' + d.since + ').' + (f.tool === 'pnpm' ? ' With the built-in default pnpm does not fail when no version is old enough: it falls back to a newer one. Writing the setting yourself makes it strict.' : '') + (f.tool === 'dependabot' ? ' It only counts for version updates, not for security updates.' : '');
        x = es ? 'Escribirlo deja la decisión a la vista: ' + fixLine(f.tool, D) : 'Writing it down makes the choice visible: ' + fixLine(f.tool, D); break;
      case 'wait_default_unsure':
        t = es ? n + ': la espera por defecto depende de tu versión' : n + ': the default wait depends on your version';
        b = es ? 'El valor por defecto de ' + hd + ' se leyó en ' + d.since + '. Este proyecto declara la versión ' + d.version + ', anterior: puede que no espere nada.' : 'The ' + hd + ' default was read in ' + d.since + '. This project declares version ' + d.version + ', which is older: it may not wait at all.';
        x = (es ? 'Compruébalo con "yarn config get npmMinimalAgeGate" y escríbelo: ' : 'Check with "yarn config get npmMinimalAgeGate" and write it down: ') + fixLine(f.tool, D); break;
      case 'wait_set':
        t = es ? n + ' espera ' + hd : n + ' waits ' + hd;
        b = (es ? d.setting + ' = ' + d.raw + (unit ? ' (' + n + ' cuenta en ' + unit + ')' : '') + '.' : d.setting + ' = ' + d.raw + (unit ? ' (' + n + ' counts in ' + unit + ')' : '') + '.'); break;
      case 'wait_short':
        t = es ? n + ' espera solo ' + hd : n + ' waits only ' + hd;
        b = es ? d.setting + ' = ' + d.raw + (unit ? ' (' + n + ' cuenta en ' + unit + ')' : '') + '. Menos de un día deja poco margen para que alguien detecte y retire una versión mala.' : d.setting + ' = ' + d.raw + (unit ? ' (' + n + ' counts in ' + unit + ')' : '') + '. Less than a day leaves little room for someone to notice and pull a bad version.';
        x = fixLine(f.tool, D); break;
      case 'unit_trap':
        t = es ? n + ': "' + d.raw + '" son ' + hd + ', porque ' + n + ' cuenta en ' + unit : n + ': "' + d.raw + '" means ' + hd + ', because ' + n + ' counts in ' + unit;
        b = es ? 'Cada herramienta usa otra unidad: npm días, pnpm minutos, Bun y Composer segundos, Yarn minutos si no pones unidad. Un número copiado de una a otra cambia de significado sin avisar.' : 'Each tool uses a different unit: npm days, pnpm minutes, Bun and Composer seconds, Yarn minutes when you give no unit. A number copied from one to another changes meaning silently.';
        x = fixLine(f.tool, D); break;
      case 'wait_date':
        t = es ? n + ': ' + d.setting + ' es una fecha fija (' + d.raw + ')' : n + ': ' + d.setting + ' is a fixed date (' + d.raw + ')';
        b = es ? 'Nada publicado después de esa fecha se instala. Protege, pero también congela las actualizaciones, incluidos los parches de seguridad, hasta que alguien mueva la fecha.' : 'Nothing published after that date installs. It protects, but it also freezes updates, security patches included, until someone moves the date.';
        x = es ? 'Para una espera que avanza sola usa una duración: ' + fixLine(f.tool, D) : 'For a wait that moves by itself use a duration: ' + fixLine(f.tool, D); break;
      case 'wait_unreadable':
        t = es ? n + ': no se entiende el valor de ' + d.setting + ' ("' + d.raw + '")' : n + ': the value of ' + d.setting + ' cannot be understood ("' + d.raw + '")';
        b = es ? 'No tiene el formato que la documentación de ' + n + ' describe. Puede que la herramienta lo ignore o dé error.' : 'It is not in the format the ' + n + ' documentation describes. The tool may ignore it or stop with an error.';
        x = fixLine(f.tool, D); break;
      case 'wrong_key':
        t = es ? '"' + d.key + '" no es un ajuste de ' + n + (d.where === 'section' ? ' en ese lugar' : '') : n + ' has no setting called "' + d.key + '"' + (d.where === 'section' ? ' in that place' : '');
        b = d.where === 'section' ? (es ? 'En bunfig.toml va dentro de la sección [install]. Fuera de ella no hace nada.' : 'In bunfig.toml it belongs inside the [install] section. Outside it does nothing.')
          : (es ? 'Ese nombre es de ' + d.owner + '. ' + n + ' no lo lee' + (f.tool === 'npm' ? ' (avisa de clave desconocida y sigue), y pnpm 11 o posterior solo lee de .npmrc la autenticación, el registro, TLS y el proxy.' : '.') + ' El valor escrito (' + d.raw + ') no protege nada.'
            : 'That name belongs to ' + d.owner + '. ' + n + ' does not read it' + (f.tool === 'npm' ? ' (it warns about an unknown key and carries on), and pnpm 11 or later reads only authentication, registry, TLS and proxy settings from .npmrc.' : '.') + ' The value written (' + d.raw + ') protects nothing.');
        x = (es ? 'El nombre correcto aquí es ' + d.right + '. ' : 'The right name here is ' + d.right + '. ') + (d.where && d.where !== 'section' ? (es ? 'Para pnpm: ' : 'For pnpm: ') + d.where + '. ' : '') + fixLine(f.tool, D); break;
      case 'npm_too_old':
        t = es ? 'npm ' + d.version + ' no conoce min-release-age' : 'npm ' + d.version + ' does not know min-release-age';
        b = es ? 'El ajuste existe desde npm 11.10.0 (febrero de 2026). El proyecto declara npm ' + d.version + ' en packageManager: ahí la línea no hace nada.' : 'The setting exists since npm 11.10.0 (February 2026). The project declares npm ' + d.version + ' in packageManager: there the line does nothing.';
        x = es ? 'Actualiza npm (npm install -g npm@latest) y el campo packageManager.' : 'Update npm (npm install -g npm@latest) and the packageManager field.'; break;
      case 'exclude_broad':
        t = es ? n + ': la lista de excepciones ' + d.setting + ' es muy amplia' : n + ': the exception list ' + d.setting + ' is very wide';
        b = es ? 'Lo que está en esa lista se salta la protección. Un comodín o un ámbito entero deja fuera a muchos paquetes (' + d.n + ' entradas).' : 'Whatever is on that list skips the protection. A wildcard or a whole scope leaves many packages out (' + d.n + ' entries).';
        x = es ? 'Deja solo los paquetes que publicas tú, y con nombre completo.' : 'Keep only the packages you publish yourself, by full name.'; break;
      case 'exclude_some':
        t = es ? n + ': ' + d.items.length + ' paquete(s) se saltan la espera (' + d.setting + ')' : n + ': ' + d.items.length + ' package(s) skip the wait (' + d.setting + ')';
        b = es ? 'Es normal para paquetes propios. Revisa que cada uno siga haciendo falta.' : 'Normal for your own packages. Check that each one is still needed.'; break;
      case 'not_strict':
        t = es ? n + ': la espera no es obligatoria (' + d.setting + ')' : n + ': the wait is not enforced (' + d.setting + ')';
        b = es ? 'Si ninguna versión cumple la espera, se instala igual una más nueva. La protección cede justo cuando hace falta.' : 'When no version is old enough, a newer one is installed anyway. The protection gives way exactly when it matters.';
        x = es ? 'Quita esa línea y usa la lista de excepciones para los casos puntuales.' : 'Remove that line and use the exception list for the odd case.'; break;
      case 'missing_time_strict': t = es ? 'pnpm rechaza paquetes sin fecha de publicación' : 'pnpm refuses packages with no publish date'; b = 'minimumReleaseAgeIgnoreMissingTime: false'; break;
      case 'scripts_all':
        t = es ? n + ': cualquier paquete puede ejecutar código al instalarse (' + d.setting + ')' : n + ': any package may run code while it installs (' + d.setting + ')';
        b = f.tool === 'composer' ? (es ? 'Un plugin de Composer ejecuta código en cada comando de Composer. Con true se carga cualquiera que llegue como dependencia, sin preguntar.' : 'A Composer plugin runs code on every Composer command. With true, any plugin that arrives as a dependency is loaded without asking.')
          : (es ? 'Los scripts de instalación son la vía que más han usado los paquetes comprometidos. Este ajuste los deja pasar a todos sin revisión.' : 'Install scripts are the route compromised packages have used most. This setting lets all of them through unreviewed.');
        x = f.tool === 'npm' ? (es ? 'Quita la línea y aprueba uno a uno: npm approve-scripts --allow-scripts-pending' : 'Remove the line and approve one by one: npm approve-scripts --allow-scripts-pending')
          : f.tool === 'pnpm' ? (es ? 'Quita la línea y lista en allowBuilds solo lo necesario (pnpm approve-builds).' : 'Remove the line and list only what is needed in allowBuilds (pnpm approve-builds).')
          : f.tool === 'composer' ? (es ? 'Cambia true por un objeto con cada plugin que uses: "allow-plugins": { "proveedor/plugin": true }' : 'Replace true with an object naming each plugin you use: "allow-plugins": { "vendor/plugin": true }')
          : (es ? 'Deja enableScripts en false y permite paquetes concretos con dependenciesMeta.' : 'Leave enableScripts false and allow specific packages with dependenciesMeta.'); break;
      case 'scripts_default_old_npm':
        t = es ? 'npm ' + d.version + ' ejecuta los scripts de instalación de todas las dependencias' : 'npm ' + d.version + ' runs the install scripts of every dependency';
        b = es ? 'El bloqueo por defecto empieza en npm 12 (julio de 2026). En esta versión cada paquete puede ejecutar código al instalarse.' : 'Blocking by default starts in npm 12 (July 2026). On this version every package may run code while it installs.';
        x = es ? 'Actualiza a npm 12 y aprueba lo necesario con npm approve-scripts. Mientras tanto: ignore-scripts=true en .npmrc (algunos paquetes con binarios dejarán de funcionar hasta recompilarlos).' : 'Move to npm 12 and approve what you need with npm approve-scripts. Meanwhile: ignore-scripts=true in .npmrc (some packages with binaries stop working until rebuilt).'; break;
      case 'scripts_npm_version':
        t = es ? 'Scripts de instalación: depende de tu versión de npm' : 'Install scripts: it depends on your npm version';
        b = es ? 'npm 12 los bloquea salvo los aprobados en allowScripts de package.json; npm 11 y anteriores los ejecutan todos. Este archivo no dice qué versión usas: mira npm -v.' : 'npm 12 blocks them except those approved in allowScripts in package.json; npm 11 and older run them all. This file does not say which version you use: run npm -v.'; break;
      case 'ignore_scripts_on': t = es ? 'npm no ejecuta scripts de instalación (ignore-scripts=true)' : 'npm runs no install scripts (ignore-scripts=true)'; break;
      case 'ignore_scripts_conflict':
        t = es ? 'ignore-scripts=true deja sin efecto la lista de scripts aprobados' : 'ignore-scripts=true cancels the list of approved scripts';
        b = es ? 'La documentación de npm dice que ignore-scripts manda sobre allowScripts. Los paquetes que aprobaste tampoco ejecutan su script; si alguno lo necesita (binarios), no funcionará.' : 'The npm documentation says ignore-scripts overrides allowScripts. The packages you approved do not run their script either; one that needs it (binaries) will not work.';
        x = es ? 'En npm 12 puedes quitar ignore-scripts y dejar que allowScripts decida.' : 'On npm 12 you can drop ignore-scripts and let allowScripts decide.'; break;
      case 'scripts_allowed':
        t = es ? n + ': ' + d.items.length + ' paquete(s) con permiso para ejecutar código al instalarse (' + d.setting + ')' : n + ': ' + d.items.length + ' package(s) allowed to run code at install time (' + d.setting + ')';
        b = es ? 'Es la lista corta que debe existir. Cada nombre es confianza que diste: quita los que ya no uses.' : 'This is the short list that should exist. Each name is trust you granted: remove the ones you no longer use.'; break;
      case 'scripts_unpinned':
        t = es ? 'Aprobaciones sin versión en allowScripts' : 'Approvals without a version in allowScripts';
        b = es ? 'Una entrada con solo el nombre vale para cualquier versión futura del paquete. npm approve-scripts escribe por defecto nombre@versión.' : 'An entry with only the name covers any future version of the package. npm approve-scripts writes name@version by default.'; break;
      case 'strict_builds_off':
        t = es ? 'pnpm no avisa de scripts sin revisar (strictDepBuilds: false)' : 'pnpm does not stop on unreviewed scripts (strictDepBuilds: false)';
        b = es ? 'Con el valor por defecto (true) la instalación falla cuando una dependencia trae un script que nadie aprobó. Apagado, se omite en silencio y nadie se entera de que apareció.' : 'With the default (true) the install fails when a dependency brings a script nobody approved. Switched off, it is skipped silently and nobody learns it appeared.';
        x = es ? 'Quita la línea.' : 'Remove the line.'; break;
      case 'git_open':
        t = es ? n + ': se aceptan dependencias desde repositorios Git o direcciones sueltas (' + d.setting + ')' : n + ': dependencies from Git repositories or loose URLs are accepted (' + d.setting + ')';
        b = es ? 'Eso no pasa por el registro: no tiene fecha de publicación, así que el periodo de espera no lo cubre, y el contenido puede cambiar sin que cambie la versión.' : 'That does not go through the registry: it has no publish date, so the waiting period does not cover it, and the content can change without the version changing.';
        x = f.tool === 'npm' ? (es ? 'Si solo tú las declaras, usa "root" en vez de "all"; si no las usas, quita la línea (en npm 12 el valor por defecto es none).' : 'If only your own package.json declares them, use "root" instead of "all"; if you do not use them, remove the line (the npm 12 default is none).') : (es ? 'Quita la línea (el valor por defecto es true).' : 'Remove the line (the default is true).'); break;
      case 'trust_lockfile':
        t = es ? 'pnpm no vuelve a comprobar el lockfile (trustLockfile: true)' : 'pnpm does not re-check the lockfile (trustLockfile: true)';
        b = es ? 'Se salta la pasada que reaplica la espera, la política de confianza y el bloqueo de fuentes externas a cada entrada del lockfile. Un lockfile cambiado en un pull request entra tal cual.' : 'It skips the pass that re-applies the wait, the trust policy and the outside-source block to every lockfile entry. A lockfile changed in a pull request goes in as is.';
        x = es ? 'Quita la línea.' : 'Remove the line.'; break;
      case 'trust_policy_on': t = es ? 'pnpm rechaza versiones que pierden su firma de origen (trustPolicy: no-downgrade)' : 'pnpm refuses versions that lose their provenance (trustPolicy: no-downgrade)'; break;
      case 'trust_policy_off':
        t = es ? 'pnpm: trustPolicy está apagado (valor por defecto)' : 'pnpm: trustPolicy is off (the default)';
        b = es ? 'Con no-downgrade, pnpm falla si un paquete que antes se publicaba con origen verificado aparece sin él, que es lo que pasa cuando roban la cuenta de quien publica.' : 'With no-downgrade, pnpm fails when a package that used to be published with verified provenance shows up without it, which is what happens when a publisher account is stolen.';
        x = 'pnpm-workspace.yaml → trustPolicy: no-downgrade'; break;
      case 'tls_off':
        t = es ? n + ': la comprobación del certificado está apagada (' + d.setting + ')' : n + ': certificate checking is switched off (' + d.setting + ')';
        b = es ? 'Quien esté en medio de la conexión puede entregar otro paquete. Suele quedar de un día en que un proxy o un antivirus daba error.' : 'Anyone in the middle of the connection can hand over a different package. It is usually left over from a day when a proxy or antivirus gave an error.';
        x = es ? 'Quita la línea. Si el error vuelve, instala el certificado de tu proxy (cafile) en vez de apagar la comprobación.' : 'Remove the line. If the error returns, install your proxy certificate (cafile) instead of switching the check off.'; break;
      case 'http_registry':
        t = es ? n + ': se descargan paquetes por HTTP sin cifrar (' + d.setting + ')' : n + ': packages are downloaded over unencrypted HTTP (' + d.setting + ')';
        b = es ? 'Lo que viaja sin cifrar se puede cambiar por el camino.' : 'What travels unencrypted can be swapped on the way.';
        x = f.tool === 'composer' ? (es ? 'Quita la línea (el valor por defecto es true).' : 'Remove the line (the default is true).') : (es ? 'Usa la dirección https:// del registro.' : 'Use the https:// address of the registry.'); break;
      case 'checksum_off':
        t = es ? 'Yarn no se detiene cuando un paquete no coincide con su huella (' + d.setting + ')' : 'Yarn does not stop when a package does not match its checksum (' + d.setting + ')';
        x = es ? 'Quita la línea (el valor por defecto es throw).' : 'Remove the line (the default is throw).'; break;
      case 'extra_index':
        t = es ? n + ': se busca cada paquete en más de un índice (' + d.setting + ')' : n + ': every package is looked up in more than one index (' + d.setting + ')';
        b = es ? 'Si tienes un paquete privado, cualquiera puede publicar uno con el mismo nombre en el índice público y puede ganar ese. La documentación de pip lo llama confusión de dependencias y dice que el uso es inseguro.' : 'If you have a private package, anyone can publish one with the same name on the public index and that one may win. The pip documentation calls it dependency confusion and says this use is unsafe.';
        x = f.tool === 'uv' ? (es ? 'Quita index-strategy (el valor por defecto first-index lo evita) y fija cada paquete privado a su índice con [tool.uv.sources].' : 'Remove index-strategy (the default first-index prevents it) and pin each private package to its index with [tool.uv.sources].') : (es ? 'Usa un solo index-url que sirva tanto lo público como lo privado (un proxy de tu registro), o pasa a uv, que por defecto se queda con el primer índice.' : 'Use a single index-url that serves both public and private packages (a proxy in front of your registry), or move to uv, which stays with the first index by default.'); break;
      case 'policy_off':
        t = es ? 'Composer: protección apagada (' + d.setting + ')' : 'Composer: protection switched off (' + d.setting + ')';
        b = es ? '"policy": false apaga todo: avisos de seguridad, bloqueo de versiones marcadas como malware y el periodo de espera. composer audit tampoco revisa nada.' : '"policy": false turns everything off: security advisories, blocking of versions flagged as malware, and the waiting period. composer audit checks nothing either.';
        x = es ? 'Quita esa clave; los bloqueos de avisos y de malware vienen activos por defecto.' : 'Remove that key; advisory and malware blocking are on by default.'; break;
      case 'audit_deprecated':
        t = es ? 'Composer: config.audit está obsoleto' : 'Composer: config.audit is deprecated';
        b = es ? 'Lo reemplaza config.policy. Las claves antiguas solo se leen si falta la sección equivalente en policy, y no se pueden mezclar.' : 'config.policy replaces it. The old keys are read only when the matching policy section is absent, and the two cannot be mixed.'; break;
      case 'loose_ranges':
        t = es ? 'Dependencias que siempre piden la versión más nueva' : 'Dependencies that always ask for the newest version';
        b = es ? 'Con "*", "latest" o ">=" sin tope, cada instalación sin lockfile toma lo último publicado.' : 'With "*", "latest" or an open ">=" every install without a lockfile takes whatever was published last.';
        x = es ? 'Usa un rango con tope (^1.2.3), sube el lockfile al repositorio e instala con npm ci en el servidor.' : 'Use a bounded range (^1.2.3), commit the lockfile and install with npm ci on the server.'; break;
      case 'exotic_deps':
        t = es ? 'Dependencias que no vienen del registro' : 'Dependencies that do not come from the registry';
        b = es ? 'Vienen de Git o de una dirección. No tienen fecha de publicación: ningún periodo de espera las cubre. npm 12 las rechaza salvo que lo permitas con allow-git o allow-remote.' : 'They come from Git or a URL. They have no publish date: no waiting period covers them. npm 12 refuses them unless you allow it with allow-git or allow-remote.'; break;
      case 'token_literal':
        t = es ? 'Hay una clave escrita en ' + f.file + ' (' + d.key + ' = ' + d.shown + ')' : 'A key is written in ' + f.file + ' (' + d.key + ' = ' + d.shown + ')';
        b = es ? 'Si este archivo está en el repositorio, la clave ya la tiene cualquiera que lo clone. Con una clave de publicación, un extraño publica versiones en tu nombre.' : 'If this file is in the repository, everyone who clones it already has the key. With a publishing key, a stranger releases versions under your name.';
        x = f.tool === 'composer' ? (es ? 'Cambia la clave en su proveedor y guárdala en auth.json fuera del repositorio o en la variable COMPOSER_AUTH.' : 'Change the key at its provider and keep it in auth.json outside the repository or in the COMPOSER_AUTH variable.') : (es ? 'Cambia la clave en su proveedor y pon una variable de entorno en su lugar, por ejemplo ${NPM_TOKEN}.' : 'Change the key at its provider and put an environment variable in its place, for example ${NPM_TOKEN}.'); break;
      case 'token_env': t = es ? 'La clave viene de una variable de entorno (' + d.key + ')' : 'The key comes from an environment variable (' + d.key + ')'; break;
      case 'token_unscoped':
        t = es ? '.npmrc: ' + d.key + ' no está atado a un registro' : '.npmrc: ' + d.key + ' is not tied to a registry';
        b = es ? 'npm exige que las claves lleven delante la dirección del registro, para no enviarlas a otro servidor.' : 'npm requires keys to be prefixed with the registry address, so they are never sent to another server.';
        x = '//registry.npmjs.org/:_authToken=${NPM_TOKEN}'; break;
      case 'bot_gap':
        t = es ? NAME[f.tool] + ' espera ' + human(d.botDays, lang) + ', pero ' + NAME[d.manager] + ' no espera nada' : NAME[f.tool] + ' waits ' + human(d.botDays, lang) + ', but ' + NAME[d.manager] + ' waits for nothing';
        b = es ? 'La espera del bot solo retrasa sus propias propuestas. Una instalación en tu computador o en el servidor, y las dependencias de tus dependencias, siguen tomando lo recién publicado.' : 'The bot wait only delays its own proposals. An install on your computer or on the server, and the dependencies of your dependencies, still take what was just published.';
        x = fixLine(d.manager, D); break;
      case 'bot_shorter':
        t = es ? NAME[f.tool] + ' espera menos (' + human(d.botDays, lang) + ') que ' + NAME[d.manager] + ' (' + human(d.days, lang) + ')' : NAME[f.tool] + ' waits less (' + human(d.botDays, lang) + ') than ' + NAME[d.manager] + ' (' + human(d.days, lang) + ')';
        b = es ? 'El bot puede proponer una versión que el gestor de paquetes todavía rechaza, y la instalación del servidor falla.' : 'The bot can propose a version the package manager still refuses, and the server install fails.';
        x = (es ? 'Iguala los dos: ' : 'Make the two match: ') + fixLine(f.tool, Math.ceil(d.days)); break;
      case 'bot_rule_zero':
        t = es ? NAME[f.tool] + ': ' + (d.setting || d.n + ' regla(s)') + ' sin espera' : NAME[f.tool] + ': ' + (d.setting || d.n + ' rule(s)') + ' with no wait';
        b = es ? 'Esas actualizaciones se proponen el día en que se publican.' : 'Those updates are proposed the day they are published.'; break;
      case 'renovate_preset':
        t = es ? 'Renovate: la espera viene de un preset (' + d.items.join(', ') + ')' : 'Renovate: the wait comes from a preset (' + d.items.join(', ') + ')';
        b = es ? 'El valor no está en este archivo, así que no se puede convertir a días aquí.' : 'The value is not in this file, so it cannot be converted to days here.'; break;
      case 'bot_scope_renovate':
        t = es ? 'Qué cubre la espera de Renovate' : 'What the Renovate wait covers';
        b = es ? 'Según su documentación, solo retrasa lo que Renovate mismo propone; una dependencia indirecta puede entrar sin esa comprobación, y las actualizaciones de seguridad no esperan salvo que lo configures.' : 'According to its documentation it only delays what Renovate itself proposes; an indirect dependency can come in without that check, and security updates do not wait unless you configure it.'; break;
      case 'bot_scope_dependabot':
        t = es ? 'Qué cubre la espera de Dependabot' : 'What the Dependabot wait covers';
        b = es ? 'Solo las actualizaciones de versión. Las de seguridad no esperan. Tampoco afecta a lo que instala tu gestor de paquetes.' : 'Version updates only. Security updates do not wait. It does not affect what your package manager installs either.'; break;
      case 'pyproject_no_uv': t = es ? 'pyproject.toml sin sección [tool.uv]' : 'pyproject.toml without a [tool.uv] section'; b = es ? 'No hay ajustes de uv que leer. Si instalas con pip, pega pip.conf.' : 'There are no uv settings to read. If you install with pip, paste pip.conf.'; break;
      case 'unparsed': t = es ? 'No se pudo leer ' + f.file : f.file + ' could not be read'; b = es ? 'El texto no tiene la forma esperada (JSON, YAML o TOML incompleto).' : 'The text is not in the expected shape (incomplete JSON, YAML or TOML).'; break;
      case 'unknown_file': t = es ? 'Texto no reconocido' : 'Text not recognised'; b = es ? 'Pon una línea con el nombre del archivo antes, por ejemplo: === .npmrc ===' : 'Put a line with the file name before it, for example: === .npmrc ==='; break;
      default: t = f.id;
    }
    return { title: t, body: b, fix: x, items: (d.items || []).map(String) };
  }
  function verdictText(r, lang) { var w = words(lang); return r.error === 'empty' ? w.v_empty : r.error === 'nofile' ? w.v_nofile : w['v_' + r.verdict]; }

  function report(r, lang) {
    var w = words(lang), out = ['Cuarentena — ' + verdictText(r, lang), ''];
    if (r.error) return out.join('\n');
    out.push(w.files + ': ' + r.files.map(function (f) { return f.name + (f.read ? '' : ' (' + w.notread + ')'); }).join(', '), '');
    out.push(w.table);
    r.layers.forEach(function (L) { out.push('  ' + pad(NAME[L.tool], 11) + pad(L.setting, 34) + pad(L.raw === null || L.raw === undefined ? '—' : String(L.raw), 12) + layerMeans(L, lang)); });
    out.push('');
    r.findings.forEach(function (f) {
      var t = finding(f, lang, r.days);
      out.push('[' + w['lv.' + f.level] + '] ' + t.title);
      if (t.body) out.push('    ' + t.body);
      t.items.slice(0, 12).forEach(function (i) { out.push('      - ' + i); });
      if (t.fix) out.push('    ' + w.fixlabel + ': ' + t.fix);
    });
    out.push('', w.same + ' (' + human(r.days, lang) + ')');
    lines(r.days).forEach(function (l) { out.push('  ' + pad(NAME[l.tool], 11) + pad(l.file, 24) + l.text.replace(/\n\s*/g, ' / ') + (l.note ? '   (' + l.note + ')' : '')); });
    return out.join('\n');
  }
  function pad(s, n) { s = String(s); return s.length >= n ? s + ' ' : s + new Array(n - s.length + 1).join(' '); }

  var DEMOS = {
    mixed: '=== .npmrc ===\n; copied from a blog post about pnpm\nminimum-release-age=10080\nignore-scripts=true\n//registry.npmjs.org/:_authToken=npm_EXAMPLEnotARealToken0000000000000000\n\n=== package.json ===\n{\n  "name": "tienda-web",\n  "packageManager": "npm@10.9.2",\n  "dependencies": { "next": "^15.1.0", "sharp": "latest", "left-pad": "*" },\n  "allowScripts": { "sharp@0.34.1": true }\n}\n\n=== .github/dependabot.yml ===\nversion: 2\nupdates:\n  - package-ecosystem: "npm"\n    directory: "/"\n    schedule:\n      interval: "weekly"\n    cooldown:\n      default-days: 7\n',
    units: '=== pnpm-workspace.yaml ===\npackages:\n  - "apps/*"\n# we wait a week before taking new versions\nminimumReleaseAge: 7\nminimumReleaseAgeExclude:\n  - "@acme/*"\n  - "*-plugin"\ndangerouslyAllowAllBuilds: true\n\n=== bunfig.toml ===\n[install]\nminimumReleaseAge = 7\n\n=== .yarnrc.yml ===\nnpmMinimalAgeGate: 3\nenableScripts: true\n',
    php: '=== composer.json ===\n{\n  "name": "acme/shop",\n  "require": { "php": ">=8.2", "laravel/framework": "^12.0" },\n  "config": {\n    "allow-plugins": true,\n    "secure-http": false,\n    "audit": { "abandoned": "report" }\n  }\n}\n\n=== pip.conf ===\n[global]\nindex-url = https://pypi.org/simple\nextra-index-url = https://packages.example.internal/simple\ntrusted-host = packages.example.internal\n',
    clean: '=== pnpm-workspace.yaml ===\npackages:\n  - "apps/*"\nminimumReleaseAge: 10080\ntrustPolicy: no-downgrade\nallowBuilds:\n  esbuild: true\n  sharp: true\n\n=== package.json ===\n{ "name": "panel", "packageManager": "pnpm@12.4.0", "dependencies": { "astro": "^6.2.0" } }\n\n=== renovate.json ===\n{ "extends": ["config:recommended"], "minimumReleaseAge": "7 days" }\n'
  };

  return { analyze: analyze, lines: lines, finding: finding, verdictText: verdictText, words: words, human: human, layerMeans: layerMeans, report: report, NAME: NAME, DEMOS: DEMOS, split: split, duration: duration, parseYaml: parseYaml, parseToml: parseToml, parseIni: parseIni, typeByContent: typeByContent };
});

// ---------- command line ----------
if (typeof module === 'object' && module.exports && typeof require === 'function' && require.main === module) {
  (function () {
    var fs = require('fs'), path = require('path'), C = module.exports;
    var args = process.argv.slice(2), lang = 'en', json = false, days = 7, files = [], demo = null, dir = null;
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (a === '--lang') lang = args[++i] === 'es' ? 'es' : 'en';
      else if (a === '--json') json = true;
      else if (a === '--days') days = parseInt(args[++i], 10) || 7;
      else if (a === '--demo') demo = args[++i];
      else if (a === '--dir') dir = args[++i];
      else if (a === '--help' || a === '-h') { console.log('Usage: node cuarentena.js [files...] [--dir .] [--days 7] [--lang es] [--json] [--demo mixed|units|php|clean]\n       cat .npmrc | node cuarentena.js\nReads config files only. It never runs a package manager and never opens a connection.'); process.exit(0); }
      else files.push(a);
    }
    var text = '';
    if (demo) { if (!C.DEMOS[demo]) { console.error('Unknown demo. Use: ' + Object.keys(C.DEMOS).join(', ')); process.exit(2); } text = C.DEMOS[demo]; }
    if (dir) ['.npmrc', 'package.json', 'pnpm-workspace.yaml', '.yarnrc.yml', 'bunfig.toml', 'uv.toml', 'pyproject.toml', 'pip.conf', 'composer.json', 'renovate.json', '.renovaterc', '.renovaterc.json', '.github/renovate.json', '.github/dependabot.yml', '.github/dependabot.yaml'].forEach(function (n) { var p = path.join(dir, n); if (fs.existsSync(p) && fs.statSync(p).isFile()) files.push(p); });
    try { files.forEach(function (f) { text += '=== ' + path.basename(f) + ' ===\n' + fs.readFileSync(f, 'utf8') + '\n'; }); } catch (e) { console.error('Cannot read file: ' + e.message); process.exit(2); }
    if (!text && !process.stdin.isTTY) { try { text = fs.readFileSync(0, 'utf8'); } catch (e) { text = ''; } }
    var r = C.analyze(text, { days: days });
    console.log(json ? JSON.stringify(r, null, 2) : C.report(r, lang));
    process.exit(r.error ? 2 : r.verdict === 'fix' ? 1 : 0);
  })();
}
