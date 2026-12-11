#!/usr/bin/env node
/*
 * Rastro 1.0.0 — you deleted the key from the repo. Is it gone?
 * Paste (or drop) the output of `git log --all -p` and Rastro says which secrets and
 * sensitive files are still readable in the history, since which commit and date,
 * whether they are still in the current files, and the plan in the order GitHub and
 * git-filter-repo give it: rotate first, check use, then purge only what must go.
 *
 * Offline. Zero dependencies besides Derrame (experiment 120 of this repo), which
 * recognises the keys. Nothing is sent anywhere. Key values are masked in every output.
 *
 * Daily Security Lab · Experiment 125 of dev-experiments-365 (MIT).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../experiment-120/derrame.js'));
  else root.Rastro = factory(root.Derrame);
})(typeof self !== 'undefined' ? self : this, function (Derrame) {
  'use strict';

  var VERSION = '1.0.0';
  var SEV_ORDER = { high: 3, medium: 2, low: 1, info: 0 };

  // ---------------------------------------------------------------------------
  // Files that are sensitive by their name, whatever their content.
  // kind 'secret': it holds keys or passwords (rotate them). kind 'data': it holds
  // data you cannot rotate (customer data, backups): only rewriting history removes it.
  // ---------------------------------------------------------------------------
  var SENSITIVE_FILES = [
    { id: 'dotenv', kind: 'secret', test: function (b) { return /^\.env(\..+)?$/i.test(b) && !/\.(example|sample|template|dist|defaults?)$/i.test(b); },
      en: 'environment file (.env)', es: 'archivo de entorno (.env)' },
    { id: 'wpconfig', kind: 'secret', test: function (b, p) { return /^(wp-config\.php|wp-config-backup\.php|wp-config\.php\.(bak|old|save|orig))$/i.test(b) || /(^|\/)app\/etc\/env\.php$/i.test(p) || /^(configuration\.php|settings\.local\.php)$/i.test(b); },
      en: 'CMS configuration with the database password', es: 'configuración del CMS con la contraseña de la base de datos' },
    { id: 'sshkey', kind: 'secret', test: function (b) { return /^id_(rsa|dsa|ecdsa|ed25519)$/i.test(b) || /\.(pem|key|p12|pfx|ppk|jks|keystore)$/i.test(b); },
      en: 'private key or certificate store', es: 'llave privada o almacén de certificados' },
    { id: 'cloud', kind: 'secret', test: function (b, p) { return /^(credentials|client_secret.*|service[-_]?account.*|.*-firebase-adminsdk-.*|gcp[-_]?key.*)\.json$/i.test(b) || /(^|\/)\.aws\/credentials$/i.test(p); },
      en: 'cloud service account or OAuth client secret', es: 'cuenta de servicio de la nube o secreto OAuth' },
    { id: 'tokens', kind: 'secret', test: function (b) { return /^(\.npmrc|\.pypirc|\.git-credentials|\.netrc|\.htpasswd|auth\.json|\.dockercfg)$/i.test(b) || /^\.docker\/config\.json$/i.test(b); },
      en: 'file that stores tokens or passwords', es: 'archivo que guarda tokens o contraseñas' },
    { id: 'dump', kind: 'data', test: function (b) { return /\.(sql|sql\.gz|sql\.zip|dump|bak|sqlite3?|db|mdb)$/i.test(b) || /^(backup|respaldo|dump).*\.(zip|tar|tgz|tar\.gz|gz|7z|rar)$/i.test(b); },
      en: 'database dump or backup (customer data cannot be rotated)', es: 'volcado de base de datos o respaldo (los datos de clientes no se pueden rotar)' },
    { id: 'export', kind: 'data', test: function (b) { return /^(customers?|clientes?|users?|usuarios|orders?|pedidos|leads|contact(o|s)?|suscriptores|subscribers)[-_ .\w]*\.(csv|xlsx?|json)$/i.test(b); },
      en: 'export of customers, users or orders (personal data)', es: 'exportación de clientes, usuarios o pedidos (datos personales)' }
  ];

  function baseName(p) { var s = String(p).split('/'); return s[s.length - 1]; }
  function classifyPath(p) {
    var b = baseName(p);
    for (var i = 0; i < SENSITIVE_FILES.length; i++) if (SENSITIVE_FILES[i].test(b, p)) return SENSITIVE_FILES[i];
    return null;
  }

  // ---------------------------------------------------------------------------
  // Parsing `git log -p` (default, --decorate, --date=*, --oneline) or a bare diff.
  // ---------------------------------------------------------------------------
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function parseDate(s) {
    var m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /\b([A-Z][a-z]{2})\s+([A-Z][a-z]{2})\s+(\d{1,2})\s+\d{1,2}:\d{2}:\d{2}\s+(\d{4})/.exec(s);
    if (m && MONTHS[m[2].toLowerCase()]) return m[4] + '-' + pad2(MONTHS[m[2].toLowerCase()]) + '-' + pad2(+m[3]);
    m = /\b(\d{1,2})\s+([A-Z][a-z]{2})\s+(\d{4})/.exec(s);
    if (m && MONTHS[m[2].toLowerCase()]) return m[3] + '-' + pad2(MONTHS[m[2].toLowerCase()]) + '-' + pad2(+m[1]);
    if (/^\d{9,11}(\s|$)/.test(s.trim())) { var d = new Date(parseInt(s, 10) * 1000); if (!isNaN(d)) return d.toISOString().slice(0, 10); }
    return null;
  }

  function stripPrefix(p) {
    p = String(p).replace(/\t.*$/, '').trim();
    if (/^".*"$/.test(p)) p = p.slice(1, -1);
    return p.replace(/^[ab]\//, '');
  }

  function parseLog(text) {
    var lines = String(text == null ? '' : text).replace(/^﻿/, '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
    var commits = [];
    var cur = null, file = null, inHunk = false, sawCommitHeader = false, expectSubject = false;

    function newCommit(sha, refs, subject) {
      cur = { sha: sha, refs: refs ? refs.split(/,\s*/).map(function (r) { return r.replace(/^HEAD -> /, '').trim(); }).filter(Boolean) : [], date: null, author: null, subject: subject || '', files: [] };
      commits.push(cur); file = null; inHunk = false; expectSubject = !subject;
    }
    function ensureCommit() { if (!cur) newCommit(null, null, ''); }
    function newFile(path) {
      ensureCommit();
      file = { path: path, oldPath: null, status: 'modify', binary: false, changes: [] };
      cur.files.push(file); inHunk = false;
    }

    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (inHunk) {
        var c = l.charAt(0);
        if (c === '+' || c === '-') { file.changes.push({ t: c, s: l.slice(1) }); continue; }
        if (c === ' ' || c === '\\' || l === '') continue;
        inHunk = false;
      }
      var m;
      if ((m = /^commit ([0-9a-f]{7,64})(?:\s+\((.*)\))?\s*$/.exec(l))) { sawCommitHeader = true; newCommit(m[1], m[2], ''); continue; }
      if ((m = /^([0-9a-f]{7,40}) (?:\((.*?)\) )?(\S.*)$/.exec(l))) {
        // --oneline: "abc1234 (HEAD -> main) message"
        sawCommitHeader = true; newCommit(m[1], m[2], m[3]); continue;
      }
      if ((m = /^diff --git (.+)$/.exec(l))) {
        var parts = /^"?a\/(.*?)"? "?b\/(.*?)"?$/.exec(m[1]);
        newFile(parts ? parts[2] : stripPrefix(m[1].split(' ').pop()));
        continue;
      }
      if (/^diff --(cc|combined) /.test(l)) { file = null; inHunk = false; continue; }
      if (cur && !file) {
        if ((m = /^Author:\s*(.*)$/.exec(l))) { cur.author = m[1].replace(/\s*<[^>]*>\s*$/, '').trim(); continue; }
        if ((m = /^(?:Date|AuthorDate|CommitDate):\s*(.*)$/.exec(l))) { if (!cur.date) cur.date = parseDate(m[1]); continue; }
        if (/^Merge:\s/.test(l)) { cur.merge = true; continue; }
        if (expectSubject && /^ {4}\S/.test(l)) { cur.subject = l.trim(); expectSubject = false; continue; }
        continue;
      }
      if (file) {
        if (/^new file mode/.test(l)) { file.status = 'add'; continue; }
        if (/^deleted file mode/.test(l)) { file.status = 'delete'; continue; }
        if ((m = /^rename from (.+)$/.exec(l))) { file.oldPath = stripPrefix(m[1]); file.status = 'rename'; continue; }
        if ((m = /^rename to (.+)$/.exec(l))) { file.path = stripPrefix(m[1]); continue; }
        if ((m = /^copy from (.+)$/.exec(l))) { file.oldPath = stripPrefix(m[1]); file.status = 'copy'; continue; }
        if (/^Binary files .* differ$/.test(l) || /^GIT binary patch/.test(l)) { file.binary = true; continue; }
        if ((m = /^--- (.+)$/.exec(l))) { if (m[1] !== '/dev/null' && file.status === 'delete') file.path = stripPrefix(m[1]); continue; }
        if ((m = /^\+\+\+ (.+)$/.exec(l))) { if (m[1] !== '/dev/null') file.path = stripPrefix(m[1]); continue; }
        if (/^@@/.test(l)) { inHunk = true; continue; }
      }
    }

    var hasDiff = commits.some(function (c) { return c.files.length; });
    var kind = !lines.join('').trim() ? 'empty' : hasDiff ? (sawCommitHeader ? 'log' : 'diff') : (sawCommitHeader ? 'log-no-patch' : 'text');

    // git log prints the newest commit first unless --reverse; detect it from the dates.
    var dated = commits.filter(function (c) { return c.date; });
    var order = 'newest-first';
    if (dated.length >= 2 && dated[0].date < dated[dated.length - 1].date) order = 'oldest-first';
    var chrono = order === 'newest-first' ? commits.slice().reverse() : commits.slice();
    chrono.forEach(function (c, idx) { c.seq = idx; });
    return { kind: kind, order: order, commits: commits, chrono: chrono };
  }

  // ---------------------------------------------------------------------------
  // Fingerprints stay inside this function: they are never printed or returned.
  // ---------------------------------------------------------------------------
  function fnv(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36) + ':' + s.length;
  }
  function valuePart(line) {
    var s = String(line).trim();
    var m = /^(?:export\s+)?["']?[A-Za-z_][\w.-]*["']?\s*(?::=|=>|=|:)\s*(.+)$/.exec(s) || /define\(\s*['"][\w]+['"]\s*,\s*(.+)\)\s*;?$/.exec(s);
    var v = m ? m[1] : s;
    return v.replace(/[\s'"`;,)]+$/, '').replace(/^[\s'"`(]+/, '');
  }

  // In source code, a variable called "password" is usually code, not a password. Findings that
  // come only from the variable name count in configuration files, or in code when the value is a
  // plain string literal ("password = 'x7Qp…'"), never when it is an expression.
  var NAME_RULES = ['named-secret', 'wordpress-db-password', 'wordpress-salt', 'aws-secret-access-key'];
  function isConfigPath(p) {
    var b = baseName(p);
    return !!classifyPath(p) || /^\.env/i.test(b) ||
      /\.(env|json|jsonc|ya?ml|ini|toml|properties|cfg|conf|config|xml|tfvars|plist|neon)$/i.test(b) ||
      /^(wp-config.*|config|settings|local_settings|secrets?|credentials?|parameters|database)\.(php|py|rb|js|cjs|mjs|ts)$/i.test(b);
  }
  function plainLiteral(line) {
    return /(?:=|:|=>|,)\s*(['"`])[^'"`\s+${}()]{6,}\1\s*[;,)]?\s*(?:\/\/.*|#.*)?$/.test(String(line).trim());
  }

  function shortSha(s) { return s ? s.slice(0, 8) : null; }

  // ---------------------------------------------------------------------------
  // Analysis
  // ---------------------------------------------------------------------------
  function analyze(input, opts) {
    opts = opts || {};
    var visibility = ['public', 'private', 'was-public'].indexOf(opts.visibility) !== -1 ? opts.visibility : 'unknown';
    var today = (opts.now ? new Date(opts.now) : new Date()).toISOString().slice(0, 10);
    var log = parseLog(input);
    var secrets = {};      // groupKey -> secret
    var files = {};        // path -> sensitive file record
    var refs = [];
    var linesScanned = 0, placeholders = 0, skippedCode = 0;

    log.commits.forEach(function (c) { c.refs.forEach(function (r) { if (refs.indexOf(r) === -1) refs.push(r); }); });

    function pointer(c) { return { sha: shortSha(c.sha), date: c.date, subject: c.subject || '' }; }

    log.chrono.forEach(function (c) {
      c.files.forEach(function (f) {
        // Sensitive files by name.
        var cls = classifyPath(f.path) || (f.oldPath && classifyPath(f.oldPath));
        if (f.status === 'rename' && f.oldPath && files[f.oldPath]) {
          var moved = files[f.oldPath];
          delete files[f.oldPath];
          moved.path = f.path; moved.paths.push(f.path); files[f.path] = moved;
        }
        if (cls) {
          var rec = files[f.path];
          if (!rec) {
            rec = files[f.path] = { path: f.path, paths: [f.path], id: cls.id, kind: cls.kind, label: { en: cls.en, es: cls.es }, first: pointer(c), removed: null, present: true, binary: f.binary, commits: 0 };
            if (f.status !== 'add' && f.status !== 'rename' && f.status !== 'copy') rec.preexisting = true;
          }
          rec.commits++;
          if (f.binary) rec.binary = true;
          if (f.status === 'delete') { rec.present = false; rec.removed = pointer(c); }
          else if (f.status === 'add' && !rec.present) { rec.present = true; rec.removed = null; }
        }

        // Secrets inside the changed lines (Derrame recognises them).
        if (f.status === 'rename' && f.oldPath) {
          Object.keys(secrets).forEach(function (k) {
            var s = secrets[k];
            if (s.where[f.oldPath] !== undefined) { s.where[f.path] = s.where[f.oldPath]; delete s.where[f.oldPath]; if (s.paths.indexOf(f.path) === -1) s.paths.push(f.path); }
          });
        }
        var isDelete = f.status === 'delete';
        f.changes.forEach(function (ch) {
          linesScanned++;
          if (!ch.s || ch.s.length < 8) return;
          var res = Derrame.analyze(ch.s);
          placeholders += res.placeholdersSkipped || 0;
          var config = isConfigPath(f.path);
          res.findings.forEach(function (fd, idx) {
            if (NAME_RULES.indexOf(fd.rule) !== -1 && !config && !plainLiteral(ch.s)) { skippedCode++; return; }
            var key = fd.rule + '|' + (fd.rule === 'private-key' ? fnv(f.path + '#pem') : fnv(res.findings.length > 1 ? ch.s.trim() + '#' + idx : valuePart(ch.s)));
            var s = secrets[key];
            if (!s) {
              s = secrets[key] = {
                rule: fd.rule, provider: fd.provider, providerName: fd.providerName, name: fd.name, masked: fd.masked,
                level: fd.level, severity: fd.severity, notes: fd.notes.slice(), publicPrefix: fd.publicPrefix || null,
                first: null, removed: null, where: {}, paths: [], adds: 0, removes: 0
              };
            }
            if (s.paths.indexOf(f.path) === -1) s.paths.push(f.path);
            if (ch.t === '+') {
              s.adds++;
              if (!s.first) s.first = Object.assign(pointer(c), { path: f.path });
              s.where[f.path] = (s.where[f.path] || 0) + 1;
            } else {
              s.removes++;
              if (!s.first) { s.first = Object.assign(pointer(c), { path: f.path, before: true }); }
              s.where[f.path] = Math.max(0, (s.where[f.path] || 1) - 1);
              s.removedIn = Object.assign(pointer(c), { path: f.path, fileDeleted: isDelete });
            }
          });
        });
      });
    });

    // Wrap up secrets.
    var list = Object.keys(secrets).map(function (k) {
      var s = secrets[k];
      s.present = Object.keys(s.where).some(function (p) { return s.where[p] > 0; });
      s.stillIn = Object.keys(s.where).filter(function (p) { return s.where[p] > 0; });
      if (!s.present && s.removedIn) s.removed = s.removedIn;
      delete s.removedIn; delete s.where;
      s.state = s.present ? 'present' : 'history';
      s.testOnly = s.paths.length > 0 && s.paths.every(isTestPath);
      s.severity = sevFor(s, visibility);
      return s;
    }).filter(function (s) { return s.level !== 'public' || s.publicPrefix; });

    var fileList = Object.keys(files).map(function (p) {
      var r = files[p];
      r.state = r.present ? 'present' : 'history';
      r.testOnly = r.paths.every(isTestPath);
      r.severity = r.testOnly ? 'low' : r.kind === 'data' ? 'high' : (r.present ? 'high' : 'medium');
      // A secret file whose keys we recognised already appears above; the file entry still matters for purging.
      r.keysFound = list.filter(function (s) { return s.paths.indexOf(r.path) !== -1 || r.paths.some(function (x) { return s.paths.indexOf(x) !== -1; }); }).length;
      return r;
    });

    list.sort(function (a, b) { return SEV_ORDER[b.severity] - SEV_ORDER[a.severity] || (a.first && b.first ? (a.first.date || '').localeCompare(b.first.date || '') : 0); });
    fileList.sort(function (a, b) { return SEV_ORDER[b.severity] - SEV_ORDER[a.severity] || a.path.localeCompare(b.path); });

    var counts = { high: 0, medium: 0, low: 0, info: 0 };
    list.forEach(function (s) { counts[s.severity]++; });
    fileList.forEach(function (f) { counts[f.severity]++; });
    var verdict = log.kind === 'empty' ? 'empty' : (log.kind === 'text' || log.kind === 'log-no-patch') ? 'noPatch' : counts.high ? 'act' : counts.medium ? 'review' : counts.low ? 'minor' : 'clear';

    var firstDates = list.map(function (s) { return s.first && s.first.date; }).concat(fileList.map(function (f) { return f.first && f.first.date; })).filter(Boolean).sort();

    return {
      tool: 'rastro', version: VERSION, kind: log.kind, order: log.order, visibility: visibility, today: today,
      commits: log.commits.length, dated: log.commits.filter(function (c) { return c.date; }).length,
      merges: log.commits.filter(function (c) { return c.merge; }).length,
      refs: refs, linesScanned: linesScanned, placeholdersSkipped: placeholders, codeNamesSkipped: skippedCode,
      verdict: verdict, counts: counts, secrets: list, files: fileList,
      exposedSince: firstDates[0] || null,
      plan: buildPlan(list, fileList, visibility, log)
    };
  }

  // Keys that only ever lived in test folders are usually fakes made for the tests.
  function isTestPath(p) { return /(^|\/)(tests?|__tests__|spec|fixtures?|samples?|examples?|mocks?|testdata|demo)(\/|$)/i.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/i.test(p); }

  function sevFor(s, visibility) {
    var base = s.severity || 'info';
    if (s.level === 'expired') return 'low';
    if (s.testOnly && base !== 'info') return 'low';
    if (s.state === 'history' && base === 'high' && visibility === 'private') return 'medium';
    return base;
  }

  function buildPlan(secrets, files, visibility, log) {
    var act = secrets.filter(function (s) { return s.severity !== 'info' && !s.testOnly; });
    var providers = [];
    act.forEach(function (s) {
      var p = providers.filter(function (x) { return x.id === s.provider; })[0];
      if (!p) { p = { id: s.provider, keys: [] }; providers.push(p); }
      p.keys.push(s);
    });
    // Paths to drop from history: sensitive files, and any file whose only purpose was to hold keys (.env-like).
    var purgePaths = [];
    files = files.filter(function (f) { return !f.testOnly; });
    files.forEach(function (f) { f.paths.forEach(function (p) { if (purgePaths.indexOf(p) === -1) purgePaths.push(p); }); });
    // Secrets that live in ordinary code files: replace the value in every commit instead of deleting the file.
    var replace = act.filter(function (s) { return s.level !== 'restrict' && s.level !== 'public' && s.paths.some(function (p) { return !classifyPath(p); }); });
    var dataFiles = files.filter(function (f) { return f.kind === 'data'; });
    var present = act.filter(function (s) { return s.present; }).length + files.filter(function (f) { return f.present; }).length;
    var firstShas = [];
    secrets.concat(files).forEach(function (x) { if (x.first && x.first.sha && firstShas.indexOf(x.first.sha) === -1) firstShas.push(x.first.sha); });
    return {
      needed: act.length > 0 || files.length > 0,
      providers: providers, purgePaths: purgePaths, replace: replace,
      rewrite: dataFiles.length ? 'required' : (act.length || files.length ? 'optional' : 'none'),
      dataFiles: dataFiles.length, present: present, firstShas: firstShas.slice(0, 5),
      host: visibility
    };
  }

  // ---------------------------------------------------------------------------
  // Text
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      sev: { high: 'FIX', medium: 'CHECK', low: 'LOW', info: 'INFO' },
      kind: { log: 'git log with patches', diff: 'a diff (no commit headers)', 'log-no-patch': 'git log without patches', text: 'not a git log', empty: 'empty' },
      vis: { public: 'public repository', private: 'private repository', 'was-public': 'private now, public before', unknown: 'visibility not given' },
      verdict: {
        act: 'Something here is still readable by anyone who can read this history',
        review: 'Some things deserve a look',
        minor: 'Only minor things found',
        clear: 'No secret and no sensitive file found in what you pasted',
        noPatch: 'This log has no patches: run it again with -p',
        empty: 'Nothing pasted'
      },
      noPatchHelp: 'Rastro needs the changes, not just the list of commits. Use: git log --all -p --no-color > history.txt',
      state: {
        present: function (x) { return 'still in the current files (' + x.join(', ') + ')'; },
        history: function (r) { return r ? 'removed on ' + (r.date || '?') + ' in ' + (r.sha || '?') + (r.fileDeleted ? ' (file deleted)' : '') + ', still in every earlier commit' : 'not in the current files, still in earlier commits'; }
      },
      fileState: {
        present: 'still tracked in the current files',
        history: function (r) { return 'deleted on ' + (r.date || '?') + ' in ' + (r.sha || '?') + ', still in every earlier commit'; }
      },
      since: function (p) { return 'in history since ' + (p.date || '?') + ' (' + (p.sha || 'pasted diff') + (p.subject ? ' "' + p.subject.slice(0, 60) + '"' : '') + ')' + (p.before ? ', added before the first commit you pasted' : ''); },
      line: 'line', binary: 'binary', keysInside: function (n) { return n + ' key' + (n === 1 ? '' : 's') + ' recognised inside'; },
      exposure: {
        public: function (d) { return 'The repository is public: treat every item as seen by others since ' + d + '. Clones and forks keep a copy that you cannot delete.'; },
        'was-public': function (d) { return 'The repository was public: anything committed before it went private could have been copied, from ' + d + '.'; },
        private: function () { return 'The repository is private: everyone who has or had read access, every clone and every CI cache has these values. Former contractors count.'; },
        unknown: function (d) { return 'Visibility not given. If the repository is or was public, treat every item as exposed since ' + d + '.'; }
      },
      planTitle: 'What to do, in this order',
      steps: {
        rotate: '1. Rotate first. Deleting the commit does not stop someone who already copied the key.',
        rotateNote: 'GitHub: "first revoke or rotate the secret". Rotation is the only step that ends the risk; the rest is cleanup.',
        generic: 'Change it at the service that issued it (database, panel, SMTP).',
        logs: function (d) { return '2. Check each provider\'s activity log from ' + d + ' until the moment you rotated: logins, API calls, charges, new users.'; },
        current: '3. Take them out of the current files and keep them out:',
        currentCmd: function (paths) { return paths.map(function (p) { return 'git rm --cached "' + p + '"   # keeps your local copy'; }); },
        gitignore: 'Add to .gitignore:',
        history: {
          required: '4. Rewrite the history: there is data here that cannot be rotated (customer data or a backup), so only removing it from every commit helps.',
          optional: '4. Rewriting history is optional once every key is rotated. GitHub recommends it for data you cannot revoke; do it anyway if the old values would reveal something (a password reused elsewhere, a client name).',
          none: ''
        },
        filterRepo: 'With git-filter-repo 2.47 or newer, on a fresh clone, after merging or closing open pull requests:',
        replaceHow: function (items) { return 'Create ../rastro-replace.txt with one line per value, nothing else (git-filter-repo replaces each with ***REMOVED***): ' + items + '.'; },
        verify: 'Verify: git cat-file -t <first changed commit> must now fail (git-filter-repo prints those commits).',
        others: '5. Clean the other copies:',
        othersList: function (v) {
          var a = ['Everyone with a clone: re-clone, or rebase onto the new history. Never merge the old branches back: that brings the secret back.'];
          if (v !== 'private') a.push('On GitHub, old commits stay reachable through forks, cached commit views and pull request refs. GitHub Support can remove cached views and PR refs: give them the owner and repository, the number of affected pull requests and the "First Changed Commit(s)" git-filter-repo printed. Do not send them the secret. Forks belong to their owners: GitHub cannot clean them.');
          a.push('CI caches, backups and deploy servers that cloned the repository keep the old commits too.');
          return a;
        },
        prevent: '6. Stop the next one:',
        preventList: [
          'Push protection for yourself on GitHub blocks pushes with recognised secrets to public repositories; it is on by default, check it in Settings → Code security.',
          'Run gitleaks (or another scanner) as a pre-commit hook so the key never reaches a commit.',
          'Keep a .env.example with empty values in the repo, and the real .env only on your machine and in your host\'s settings.'
        ],
        where: function (sha) { return 'Which branches and tags still contain it: git branch -a --contains ' + sha + '   and   git tag --contains ' + sha; }
      },
      warn: 'Watch out',
      testOnly: 'Only in test, fixture or example folders: confirm it is a fake. If it is real, it counts like any other.',
      masked: 'Values are masked. Nothing left your computer.',
      limits: 'Only what you pasted is read. Merge commits show no changes unless you add -m, a secret in a binary file or encoded (base64) is not recognised, and Rastro cannot tell whether a key still works.',
      summary: function (r) { return r.commits + ' commit' + (r.commits === 1 ? '' : 's') + ' · ' + r.linesScanned + ' changed lines · ' + T.en.kind[r.kind] + ' · ' + T.en.vis[r.visibility]; },
      secretsTitle: 'Secrets', filesTitle: 'Sensitive files', skipped: function (n) { return n + ' placeholder value' + (n === 1 ? '' : 's') + ' (changeme, xxx…) skipped.'; }
    },
    es: {
      sev: { high: 'CORREGIR', medium: 'REVISAR', low: 'BAJO', info: 'INFO' },
      kind: { log: 'git log con cambios', diff: 'un diff (sin cabeceras de commit)', 'log-no-patch': 'git log sin cambios', text: 'no es un git log', empty: 'vacío' },
      vis: { public: 'repositorio público', private: 'repositorio privado', 'was-public': 'privado ahora, público antes', unknown: 'visibilidad no indicada' },
      verdict: {
        act: 'Hay algo que sigue legible para cualquiera que pueda leer este historial',
        review: 'Hay cosas que conviene revisar',
        minor: 'Solo cosas menores',
        clear: 'No se encontró ningún secreto ni archivo sensible en lo que pegaste',
        noPatch: 'Este log no trae los cambios: vuelve a generarlo con -p',
        empty: 'No pegaste nada'
      },
      noPatchHelp: 'Rastro necesita los cambios, no solo la lista de commits. Usa: git log --all -p --no-color > historial.txt',
      state: {
        present: function (x) { return 'sigue en los archivos actuales (' + x.join(', ') + ')'; },
        history: function (r) { return r ? 'se quitó el ' + (r.date || '?') + ' en ' + (r.sha || '?') + (r.fileDeleted ? ' (se borró el archivo)' : '') + ', pero sigue en todos los commits anteriores' : 'no está en los archivos actuales, pero sigue en commits anteriores'; }
      },
      fileState: {
        present: 'sigue versionado en los archivos actuales',
        history: function (r) { return 'se borró el ' + (r.date || '?') + ' en ' + (r.sha || '?') + ', pero sigue en todos los commits anteriores'; }
      },
      since: function (p) { return 'en el historial desde el ' + (p.date || '?') + ' (' + (p.sha || 'diff pegado') + (p.subject ? ' «' + p.subject.slice(0, 60) + '»' : '') + ')' + (p.before ? ', agregado antes del primer commit que pegaste' : ''); },
      line: 'línea', binary: 'binario', keysInside: function (n) { return n + (n === 1 ? ' clave reconocida' : ' claves reconocidas') + ' dentro'; },
      exposure: {
        public: function (d) { return 'El repositorio es público: da por visto todo lo de esta lista desde el ' + d + '. Los clones y los forks guardan una copia que no puedes borrar.'; },
        'was-public': function (d) { return 'El repositorio fue público: lo que se subió antes de hacerlo privado pudo copiarse, desde el ' + d + '.'; },
        private: function () { return 'El repositorio es privado: tienen estos valores todas las personas que tienen o tuvieron acceso de lectura, cada clon y cada caché de CI. Cuentan también los proveedores que ya no trabajan contigo.'; },
        unknown: function (d) { return 'No indicaste la visibilidad. Si el repositorio es o fue público, da todo por expuesto desde el ' + d + '.'; }
      },
      planTitle: 'Qué hacer, en este orden',
      steps: {
        rotate: '1. Rota primero. Borrar el commit no detiene a quien ya copió la clave.',
        rotateNote: 'GitHub: «first revoke or rotate the secret». Rotar es lo único que termina el riesgo; lo demás es limpieza.',
        generic: 'Cámbiala en el servicio que la emitió (base de datos, panel, SMTP).',
        logs: function (d) { return '2. Revisa el registro de actividad de cada proveedor desde el ' + d + ' hasta que rotaste: accesos, llamadas a la API, cobros, usuarios nuevos.'; },
        current: '3. Sácalos de los archivos actuales y que no vuelvan:',
        currentCmd: function (paths) { return paths.map(function (p) { return 'git rm --cached "' + p + '"   # tu copia local se queda'; }); },
        gitignore: 'Agrega a .gitignore:',
        history: {
          required: '4. Reescribe el historial: aquí hay datos que no se pueden rotar (datos de clientes o un respaldo), y solo sacarlos de cada commit sirve.',
          optional: '4. Reescribir el historial es opcional cuando ya rotaste todas las claves. GitHub lo recomienda para lo que no se puede revocar; hazlo igual si los valores viejos revelan algo (una contraseña que usas en otro lado, el nombre de un cliente).',
          none: ''
        },
        filterRepo: 'Con git-filter-repo 2.47 o posterior, en un clon nuevo, después de fusionar o cerrar los pull requests abiertos:',
        replaceHow: function (items) { return 'Crea ../rastro-replace.txt con una línea por valor y nada más (git-filter-repo cambia cada uno por ***REMOVED***): ' + items + '.'; },
        verify: 'Comprueba: git cat-file -t <primer commit cambiado> ahora debe fallar (git-filter-repo imprime esos commits).',
        others: '5. Limpia las demás copias:',
        othersList: function (v) {
          var a = ['Quien tenga un clon: que vuelva a clonar o haga rebase sobre el historial nuevo. Nunca fusionar las ramas viejas: eso trae el secreto de vuelta.'];
          if (v !== 'private') a.push('En GitHub los commits viejos siguen accesibles por los forks, las vistas en caché de cada commit y las referencias de los pull requests. El soporte de GitHub puede quitar las vistas en caché y las referencias: dales el dueño y el repositorio, el número de pull requests afectados y los «First Changed Commit(s)» que imprimió git-filter-repo. No les mandes el secreto. Los forks son de sus dueños: GitHub no puede limpiarlos.');
          a.push('Las cachés de CI, los respaldos y los servidores de despliegue que clonaron el repositorio también guardan los commits viejos.');
          return a;
        },
        prevent: '6. Que no vuelva a pasar:',
        preventList: [
          'La protección de push para tu cuenta en GitHub bloquea los push con secretos reconocidos a repositorios públicos; viene activada, revísala en Settings → Code security.',
          'Usa gitleaks (u otro escáner) como gancho pre-commit para que la clave nunca llegue a un commit.',
          'Deja en el repositorio un .env.example con valores vacíos, y el .env real solo en tu equipo y en la configuración del hosting.'
        ],
        where: function (sha) { return 'Qué ramas y etiquetas lo contienen todavía: git branch -a --contains ' + sha + '   y   git tag --contains ' + sha; }
      },
      warn: 'Ojo',
      testOnly: 'Solo está en carpetas de pruebas, fixtures o ejemplos: confirma que es falsa. Si es real, cuenta como cualquier otra.',
      masked: 'Los valores van enmascarados. Nada salió de tu equipo.',
      limits: 'Solo se lee lo que pegaste. Los commits de fusión no muestran cambios si no agregas -m, un secreto dentro de un archivo binario o codificado (base64) no se reconoce, y Rastro no puede saber si una clave todavía funciona.',
      summary: function (r) { return r.commits + ' commit' + (r.commits === 1 ? '' : 's') + ' · ' + r.linesScanned + ' líneas cambiadas · ' + T.es.kind[r.kind] + ' · ' + T.es.vis[r.visibility]; },
      secretsTitle: 'Secretos', filesTitle: 'Archivos sensibles', skipped: function (n) { return n + (n === 1 ? ' valor de relleno' : ' valores de relleno') + ' (changeme, xxx…) omitidos.'; }
    }
  };

  function providerInfo(id, lang) {
    var P = Derrame.PROVIDERS[id];
    if (!P) return null;
    return { name: P.name, how: P.how ? (P.how[lang] || P.how.en) : null, link: P.link || null, warn: P.warn ? (P.warn[lang] || P.warn.en) : null };
  }

  function planLines(r, lang) {
    var t = T[lang] || T.en, st = t.steps, p = r.plan, out = [];
    if (!p.needed) return out;
    out.push(t.planTitle);
    out.push('');
    if (p.providers.length) {
      out.push(st.rotate);
      out.push('   ' + st.rotateNote);
      p.providers.forEach(function (pv) {
        var info = providerInfo(pv.id, lang) || { name: pv.id };
        out.push('   • ' + info.name + ' — ' + pv.keys.map(function (k) { return (k.name ? k.name + ' ' : '') + k.masked; }).join(', '));
        if (pv.id === 'generic' || !info.how) out.push('     ' + st.generic);
        else out.push('     ' + info.how);
        if (info.warn) out.push('     ' + t.warn + ': ' + info.warn);
        if (info.link && pv.id !== 'generic') out.push('     ' + info.link);
      });
      out.push(st.logs(r.exposedSince || '?'));
    }
    var presentPaths = [];
    r.secrets.forEach(function (s) { if (s.present) s.stillIn.forEach(function (x) { if (classifyPath(x) && presentPaths.indexOf(x) === -1) presentPaths.push(x); }); });
    r.files.forEach(function (f) { if (f.present && presentPaths.indexOf(f.path) === -1) presentPaths.push(f.path); });
    var codeWithKeys = [];
    r.secrets.forEach(function (s) { if (s.present) s.stillIn.forEach(function (x) { if (!classifyPath(x) && codeWithKeys.indexOf(x) === -1) codeWithKeys.push(x); }); });
    if (presentPaths.length || codeWithKeys.length) {
      out.push(st.current);
      st.currentCmd(presentPaths).forEach(function (c) { out.push('   ' + c); });
      if (codeWithKeys.length) out.push('   ' + (lang === 'es' ? 'Saca la clave del código y léela de una variable de entorno: ' : 'Move the key out of the code and read it from an environment variable: ') + codeWithKeys.join(', '));
      var ign = presentPaths.map(function (x) { return '/' + x; });
      if (ign.length) { out.push('   ' + st.gitignore); ign.forEach(function (x) { out.push('     ' + x); }); }
    }
    if (p.rewrite !== 'none') {
      out.push(st.history[p.rewrite]);
      out.push('   ' + st.filterRepo);
      out.push('     git clone <repository-url> repo-clean && cd repo-clean');
      if (p.purgePaths.length) out.push('     git-filter-repo --sensitive-data-removal --invert-paths ' + p.purgePaths.map(function (x) { return '--path "' + x + '"'; }).join(' '));
      if (p.replace.length) {
        out.push('     git-filter-repo --sensitive-data-removal --replace-text ../rastro-replace.txt');
        out.push('   ' + st.replaceHow(p.replace.map(function (s) { return (s.name || s.providerName) + ' (' + s.paths.filter(function (x) { return !classifyPath(x); }).join(', ') + ')'; }).join('; ')));
      }
      out.push('     git push --force --mirror origin');
      out.push('   ' + st.verify);
      if (p.firstShas.length) out.push('   ' + st.where(p.firstShas[0]));
      out.push(st.others);
      st.othersList(r.visibility).forEach(function (x) { out.push('   • ' + x); });
    }
    out.push(st.prevent);
    st.preventList.forEach(function (x) { out.push('   • ' + x); });
    return out;
  }

  function render(r, lang) {
    lang = T[lang] ? lang : 'en';
    var t = T[lang];
    var out = [];
    out.push('Rastro ' + VERSION);
    out.push(t.summary(r));
    out.push('');
    out.push('>> ' + t.verdict[r.verdict]);
    if (r.verdict === 'noPatch') { out.push('   ' + t.noPatchHelp); return out.join('\n'); }
    if (r.verdict === 'empty') return out.join('\n');
    if (r.exposedSince) out.push('   ' + t.exposure[r.visibility](r.exposedSince));
    if (r.secrets.length) {
      out.push('');
      out.push('## ' + t.secretsTitle);
      r.secrets.forEach(function (s) {
        var tag = ('[' + t.sev[s.severity] + ']           ').slice(0, 11);
        out.push(tag + (s.name ? s.name + '  ' : '') + s.providerName + '  ' + s.masked);
        out.push('           ' + (s.present ? t.state.present(s.stillIn) : t.state.history(s.removed)));
        if (s.first) out.push('           ' + t.since(s.first));
        var d = Derrame.describe(s, lang);
        if (d && d.level) out.push('           ' + d.level);
        if (s.testOnly) out.push('           ' + t.testOnly);
      });
    }
    if (r.files.length) {
      out.push('');
      out.push('## ' + t.filesTitle);
      r.files.forEach(function (f) {
        var tag = ('[' + t.sev[f.severity] + ']           ').slice(0, 11);
        out.push(tag + f.paths.join(' → ') + '  ' + f.label[lang] + (f.binary ? ' (' + t.binary + ')' : ''));
        out.push('           ' + (f.present ? t.fileState.present : t.fileState.history(f.removed || {})));
        if (f.first) out.push('           ' + t.since(f.first));
        if (f.keysFound) out.push('           ' + t.keysInside(f.keysFound));
        if (f.testOnly) out.push('           ' + t.testOnly);
      });
    }
    if (r.placeholdersSkipped) { out.push(''); out.push(t.skipped(r.placeholdersSkipped)); }
    var plan = planLines(r, lang);
    if (plan.length) { out.push(''); out = out.concat(plan); }
    out.push('');
    out.push(t.limits);
    out.push(t.masked);
    return out.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Demo history. The fake keys come from Derrame and are assembled at run time,
  // so this repository never contains a string in a real key format.
  // ---------------------------------------------------------------------------
  function samples() {
    var k = Derrame._fakeKeys();
    var shop = [
      'commit 9f2c4e1a7b3d5f60817293a4b5c6d7e8f9012345 (HEAD -> main, origin/main)',
      'Author: Demo Dev <dev@example.com>',
      'Date:   Thu Nov 26 18:02:11 2026 -0300',
      '',
      '    Read the payment key from the environment',
      '',
      'diff --git a/src/payments.js b/src/payments.js',
      'index 3a1b2c4..5d6e7f8 100644',
      '--- a/src/payments.js',
      '+++ b/src/payments.js',
      '@@ -1,4 +1,4 @@',
      ' const Stripe = require("stripe");',
      '-const stripe = Stripe("' + k.stripeLive + '");',
      '+const stripe = Stripe(process.env.STRIPE_SECRET_KEY);',
      ' module.exports = stripe;',
      '',
      'commit 4b8d2a6c0e1f3a5b7c9d1e2f3a4b5c6d7e8f9a0b',
      'Author: Demo Dev <dev@example.com>',
      'Date:   Mon Oct 19 10:15:42 2026 -0300',
      '',
      '    Oops, remove .env and the backup',
      '',
      'diff --git a/.env b/.env',
      'deleted file mode 100644',
      'index 7c8d9e0..0000000',
      '--- a/.env',
      '+++ /dev/null',
      '@@ -1,5 +0,0 @@',
      '-APP_URL=https://shop.example',
      '-DB_PASSWORD=' + k.dbPass,
      '-MAILCHIMP_API_KEY=' + k.mailchimp,
      '-GITHUB_TOKEN=' + k.github,
      '-SECRET_PLACEHOLDER=changeme',
      'diff --git a/backups/shop-2026-09-30.sql b/backups/shop-2026-09-30.sql',
      'deleted file mode 100644',
      'index 1a2b3c4..0000000',
      'Binary files a/backups/shop-2026-09-30.sql and /dev/null differ',
      '',
      'commit 1e3f5a7b9c0d2e4f6a8b0c1d3e5f7a9b0c2d4e6f',
      'Author: Demo Dev <dev@example.com>',
      'Date:   Wed Sep 30 21:40:03 2026 -0300',
      '',
      '    First version of the shop',
      '',
      'diff --git a/.env b/.env',
      'new file mode 100644',
      'index 0000000..7c8d9e0',
      '--- /dev/null',
      '+++ b/.env',
      '@@ -0,0 +1,5 @@',
      '+APP_URL=https://shop.example',
      '+DB_PASSWORD=' + k.dbPass,
      '+MAILCHIMP_API_KEY=' + k.mailchimp,
      '+GITHUB_TOKEN=' + k.github,
      '+SECRET_PLACEHOLDER=changeme',
      'diff --git a/src/payments.js b/src/payments.js',
      'new file mode 100644',
      'index 0000000..3a1b2c4',
      '--- /dev/null',
      '+++ b/src/payments.js',
      '@@ -0,0 +1,3 @@',
      '+const Stripe = require("stripe");',
      '+const stripe = Stripe("' + k.stripeLive + '");',
      '+module.exports = stripe;',
      'diff --git a/backups/shop-2026-09-30.sql b/backups/shop-2026-09-30.sql',
      'new file mode 100644',
      'index 0000000..1a2b3c4',
      'Binary files /dev/null and b/backups/shop-2026-09-30.sql differ',
      'diff --git a/public/config.js b/public/config.js',
      'new file mode 100644',
      'index 0000000..9a8b7c6',
      '--- /dev/null',
      '+++ b/public/config.js',
      '@@ -0,0 +1,2 @@',
      '+window.MAPS_KEY = "' + k.google + '";',
      '+window.SUPPORT_EMAIL = "help@shop.example";',
      ''
    ].join('\n');
    var wordpress = [
      'commit 77aa11bb22cc33dd44ee55ff66007788990011aa (HEAD -> main)',
      'Author: Demo Agency <agency@example.com>',
      'Date:   2026-12-01 09:00:00 +0100',
      '',
      '    Move wp-config out of the theme repo',
      '',
      'diff --git a/wp-config.php b/wp-config.php',
      'deleted file mode 100644',
      'index 4455667..0000000',
      '--- a/wp-config.php',
      '+++ /dev/null',
      '@@ -1,3 +0,0 @@',
      "-define( 'DB_NAME', 'shop' );",
      "-define( 'DB_PASSWORD', '" + k.dbPass + "' );",
      "-define( 'AUTH_KEY', '" + k.salt(1) + "' );",
      '',
      'commit 0011223344556677889900aabbccddeeff001122',
      'Author: Demo Agency <agency@example.com>',
      'Date:   2026-06-15 12:30:00 +0200',
      '',
      '    Initial import',
      '',
      'diff --git a/wp-config.php b/wp-config.php',
      'new file mode 100644',
      'index 0000000..4455667',
      '--- /dev/null',
      '+++ b/wp-config.php',
      '@@ -0,0 +1,3 @@',
      "+define( 'DB_NAME', 'shop' );",
      "+define( 'DB_PASSWORD', '" + k.dbPass + "' );",
      "+define( 'AUTH_KEY', '" + k.salt(1) + "' );",
      ''
    ].join('\n');
    var clean = [
      'commit abcdefabcdefabcdefabcdefabcdefabcdef1234 (HEAD -> main)',
      'Author: Demo Dev <dev@example.com>',
      'Date:   2026-12-10 08:00:00 +0000',
      '',
      '    Add .env.example',
      '',
      'diff --git a/.env.example b/.env.example',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/.env.example',
      '@@ -0,0 +1,2 @@',
      '+STRIPE_SECRET_KEY=',
      '+DB_PASSWORD=changeme',
      ''
    ].join('\n');
    return { shop: shop, wordpress: wordpress, clean: clean };
  }

  return { VERSION: VERSION, planLines: planLines, isTestPath: isTestPath, isConfigPath: isConfigPath, plainLiteral: plainLiteral, analyze: analyze, render: render, parseLog: parseLog, parseDate: parseDate, classifyPath: classifyPath, samples: samples, T: T, SENSITIVE_FILES: SENSITIVE_FILES };
});

// ---------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  (function () {
    var Rastro = module.exports;
    var fs = require('fs');
    var args = process.argv.slice(2);
    var usage = [
      'Usage: node rastro.js <history.txt | -> [--visibility public|private|was-public] [--lang en|es] [--json] [--fail-on high|medium|never]',
      '       node rastro.js --repo <folder> [...]   runs git log --all -p --no-color in that folder (local, read-only)',
      '       node rastro.js --demo shop|wordpress|clean [...]',
      '',
      'Make the history file yourself:  git log --all -p --no-color > history.txt'
    ].join('\n');
    function opt(name) { var i = args.indexOf(name); if (i === -1) return null; var v = args[i + 1]; args.splice(i, 2); return v; }
    function flag(name) { var i = args.indexOf(name); if (i === -1) return false; args.splice(i, 1); return true; }
    if (flag('--help') || flag('-h')) { console.log(usage); process.exit(0); }
    var lang = opt('--lang') || 'en';
    var visibility = opt('--visibility') || 'unknown';
    var failOn = opt('--fail-on') || 'high';
    var json = flag('--json');
    var demo = opt('--demo');
    var repo = opt('--repo');
    var text;
    try {
      if (demo) {
        var s = Rastro.samples();
        if (!s[demo]) { console.error('Unknown demo. Choose: ' + Object.keys(s).join(', ')); process.exit(2); }
        text = s[demo];
      } else if (repo) {
        var cp = require('child_process');
        text = cp.execFileSync('git', ['-C', repo, 'log', '--all', '-p', '--no-color', '--no-ext-diff'], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
      } else if (args[0] === '-' || (!args.length && !process.stdin.isTTY)) {
        text = fs.readFileSync(0, 'utf8');
      } else if (args[0]) {
        text = fs.readFileSync(args[0], 'utf8');
      } else { console.log(usage); process.exit(2); }
    } catch (e) { console.error('Rastro: ' + e.message); process.exit(2); }
    var r = Rastro.analyze(text, { visibility: visibility });
    if (json) console.log(JSON.stringify(r, null, 2));
    else console.log(Rastro.render(r, lang));
    var worst = r.counts.high ? 'high' : r.counts.medium ? 'medium' : 'none';
    var fail = failOn === 'never' ? false : failOn === 'medium' ? worst !== 'none' : worst === 'high';
    process.exit(r.verdict === 'noPatch' || r.verdict === 'empty' ? 2 : fail ? 1 : 0);
  })();
}
