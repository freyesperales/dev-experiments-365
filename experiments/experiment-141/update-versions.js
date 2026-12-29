#!/usr/bin/env node
/* Rewrites versions.js from the official WordPress API. Sends nothing about any site. Usage: node update-versions.js */
'use strict';
const fs = require('fs'), path = require('path');
(async () => {
  const res = await fetch('https://api.wordpress.org/core/version-check/1.7/');
  if (!res.ok) throw new Error('api.wordpress.org answered ' + res.status);
  const offers = (await res.json()).offers.filter((o) => o.response === 'autoupdate');
  if (offers.length < 10) throw new Error('unexpected answer: ' + offers.length + ' offers');
  const branches = {};
  for (const o of offers) {
    if (![o.version, o.php_version, o.mysql_version].every((v) => /^\d+(\.\d+)*$/.test(v))) throw new Error('unexpected version format');
    branches[o.version.split('.').slice(0, 2).join('.')] = [o.version, o.php_version, o.mysql_version];
  }
  const V = { date: new Date().toISOString().slice(0, 10), latest: offers[0].version, branches };
  fs.writeFileSync(path.join(__dirname, 'versions.js'), '/* Snapshot of https://api.wordpress.org/core/version-check/1.7/ (offers marked "autoupdate"). Regenerate: node update-versions.js */\n(function (root) {\n  var V = ' +
    JSON.stringify(V, null, 2).replace(/\[\s+("[^\]]+")\s+\]/g, (m, x) => '[' + x.replace(/\s+/g, ' ') + ']').replace(/\n/g, '\n  ') +
    ';\n  if (typeof module === \'object\' && module.exports) module.exports = V; else root.PilotoVersions = V;\n})(this);\n');
  console.log(offers.length + ' branches, latest ' + V.latest);
})().catch((e) => { console.error(e.message); process.exit(1); });
