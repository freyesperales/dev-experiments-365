'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const M = require('../membrete.js');

const NOW = '2026-12-14T12:00:00Z';
const fx = (n) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', n), 'utf8');
const keys = (r) => r.findings.map((f) => f.key);
const has = (r, k, level) => r.findings.some((f) => f.key === k && (!level || f.level === level));
const svg = (body, rootAttrs) => '<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps" width="96" height="96" viewBox="0 0 96 96"' + (rootAttrs || '') + '>' + body + '</svg>';
const OKBODY = '<title>Example</title><desc>Logo</desc><rect width="96" height="96" fill="#123456"/><circle cx="48" cy="48" r="30" fill="#ffffff"/>';

test('a clean SVG Tiny PS logo passes with no fix and no check', () => {
  const r = M.analyzeSvg(M.DEMOS.good);
  assert.deepStrictEqual(r.findings.filter((f) => f.level === 'fix' || f.level === 'check'), []);
  assert.ok(has(r, 'profile.ok', 'ok'));
  assert.strictEqual(r.info.title, 'Example, Inc.');
});

test('the Illustrator export: baseProfile tiny, x/y, no title, overflow, no width/height', () => {
  const r = M.analyzeSvg(M.DEMOS.illustrator);
  for (const k of ['root.profile', 'root.xy', 'title.missing', 'attr.forbidden', 'dim.missing']) assert.ok(has(r, k, 'fix'), k);
  assert.ok(has(r, 'desc.missing', 'check'));
  assert.ok(!has(r, 'profile.ok'));
  const ov = r.findings.find((f) => f.key === 'attr.forbidden');
  assert.strictEqual(ov.vars.name, 'overflow');
  assert.strictEqual(ov.vars.why, 'harmless');
});

test('repair turns the Illustrator export into a valid file and says what it changed', () => {
  const rep = M.repair(M.DEMOS.illustrator, { title: 'Example Foods' });
  assert.ok(rep.ok);
  assert.strictEqual(M.verdictOf(rep.analysis.findings), 'ok');
  const changed = rep.changes.map((c) => c.key);
  for (const k of ['rep.profile', 'rep.xy', 'rep.titleadd', 'rep.descadd', 'rep.size', 'rep.harmless', 'rep.comments']) assert.ok(changed.includes(k), k);
  assert.match(rep.svg, /<title>Example Foods<\/title>/);
  assert.doesNotMatch(rep.svg, / x="0px"/);
  // The drawing itself is untouched.
  assert.match(rep.svg, /<circle fill="#F2B134" cx="256" cy="256" r="150"\/>/);
});

test('repair without a company name cannot invent a title and says so', () => {
  const rep = M.repair(M.DEMOS.illustrator);
  assert.ok(has(rep.analysis, 'title.missing', 'fix'));
});

test('repair moves simple CSS class rules into attributes and maps opacity', () => {
  const before = M.analyzeSvg(M.DEMOS.css);
  assert.ok(has(before, 'el.forbidden'));
  assert.ok(has(before, 'root.noversion') && has(before, 'root.noprofile') && has(before, 'dim.relative'));
  const rep = M.repair(M.DEMOS.css, { lang: 'es' });
  assert.strictEqual(M.verdictOf(rep.analysis.findings), 'ok');
  assert.match(rep.svg, /<rect width="400" height="400" fill="#0b6e4f"\/>/);
  assert.match(rep.svg, /fill="#ffffff" fill-opacity="\.9"/);
  assert.doesNotMatch(rep.svg, /<style|class=|data-name|<defs/);
  assert.match(rep.svg, /<desc>Logo de Ejemplo Verde<\/desc>/);
});

test('CSS with selectors it cannot map is left for a person', () => {
  const s = svg('<title>T</title><style>rect:hover{fill:red}</style><rect class="a" width="96" height="96" fill="#000"/><circle r="9" fill="#fff"/>');
  const rep = M.repair(s);
  assert.ok(has(rep.analysis, 'el.forbidden', 'fix'));
  assert.ok(!rep.changes.some((c) => c.key === 'rep.css'));
});

test('bitmaps, scripts, links, animation, filters and masks are refused', () => {
  const s = svg('<title>T</title><image width="9" height="9" href="data:image/png;base64,AAAA"/><script>x()</script><a href="https://example.com"><rect width="9" height="9"/></a><animate attributeName="x"/><filter id="f"/><mask id="m"/>');
  const r = M.analyzeSvg(s);
  const why = r.findings.filter((f) => f.key === 'el.forbidden').map((f) => f.vars.why).sort();
  assert.deepStrictEqual(why, ['anim', 'bitmap', 'clip', 'filter', 'link', 'script']);
  const t = M.finding(r.findings.find((f) => f.vars.why === 'bitmap'), 'en');
  assert.match(t.fix, /Image Trace/);
});

test('attributes: event handlers, outside links, style, opacity, gradientTransform, editor namespaces', () => {
  const s = svg('<title>T</title><defs><linearGradient id="g" gradientTransform="rotate(9)"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs>' +
    '<rect width="96" height="96" fill="url(#g)" onclick="x()" opacity="0.5" style="stroke:#000" inkscape:label="bg"/>' +
    '<use href="https://example.com/x.svg#a"/><use xlink:href="#a"/>', ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:xlink="http://www.w3.org/1999/xlink"');
  const r = M.analyzeSvg(s);
  assert.ok(has(r, 'attr.event', 'fix'));
  assert.ok(has(r, 'attr.hrefext', 'fix'));
  assert.ok(has(r, 'attr.external', 'fix'));
  assert.ok(has(r, 'attr.style', 'fix'));
  assert.ok(has(r, 'attr.xlink', 'check'));
  assert.ok(has(r, 'attr.editor', 'fix'));
  const why = r.findings.filter((f) => f.key === 'attr.forbidden').map((f) => f.vars.name + ':' + f.vars.why).sort();
  assert.deepStrictEqual(why, ['gradientTransform:gradient', 'opacity:opacity']);
});

test('enumerated values from the schema are enforced (zoomAndPan, fill-rule, font-weight 700)', () => {
  const s = svg('<title>T</title><rect width="96" height="96" fill="#111" fill-rule="wrong"/><text font-weight="700" fill="#eee">A</text>', ' zoomAndPan="magnify"');
  const r = M.analyzeSvg(s);
  assert.ok(has(r, 'root.shouldnot', 'fix'));
  const vals = r.findings.filter((f) => f.key === 'attr.value').map((f) => f.vars.name).sort();
  assert.deepStrictEqual(vals, ['fill-rule', 'font-weight']);
  assert.ok(has(r, 'text.present', 'check'));
});

test('title rules: first, once, non-empty, at most 64 characters, none nested', () => {
  let r = M.analyzeSvg(svg('<rect width="96" height="96" fill="#111"/><title>T</title><title>U</title><g><title>x</title><circle r="5" fill="#fff"/></g>'));
  assert.ok(has(r, 'title.notfirst') && has(r, 'title.many') && has(r, 'el.nestedtitle'));
  r = M.analyzeSvg(svg('<title>   </title><rect width="96" height="96" fill="#111"/><circle r="5" fill="#fff"/>'));
  assert.ok(has(r, 'title.empty', 'fix'));
  r = M.analyzeSvg(svg('<title>' + 'A'.repeat(70) + '</title><rect width="96" height="96" fill="#111"/><circle r="5" fill="#fff"/>'));
  assert.ok(has(r, 'title.long', 'check'));
  const rep = M.repair(svg('<rect width="96" height="96" fill="#111"/><title>T</title><title>U</title><g><title>x</title><circle r="5" fill="#fff"/></g>'));
  assert.strictEqual((rep.svg.match(/<title>/g) || []).length, 1);
  assert.ok(!has(rep.analysis, 'title.notfirst'));
});

test('misplaced elements: <stop> outside a gradient, <metadata> with RDF inside', () => {
  const r = M.analyzeSvg(svg('<title>T</title><metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></metadata><stop offset="0"/><rect width="96" height="96" fill="#111"/><circle r="5" fill="#fff"/>'));
  assert.ok(has(r, 'el.misplaced'));
  assert.ok(has(r, 'el.metadata'));
  const rep = M.repair(svg('<title>T</title><metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></metadata><rect width="96" height="96" fill="#111"/><circle r="5" fill="#fff"/>'));
  assert.doesNotMatch(rep.svg, /metadata/);
});

test('Gmail size rules: relative units, under 96, not square, viewBox ratio', () => {
  const base = (w, h, vb) => '<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps" width="' + w + '" height="' + h + '" viewBox="' + vb + '"><title>T</title><rect width="10" height="10" fill="#111"/><circle r="3" fill="#fff"/></svg>';
  assert.ok(has(M.analyzeSvg(base('100%', '100%', '0 0 10 10')), 'dim.relative', 'fix'));
  assert.ok(has(M.analyzeSvg(base('48', '48', '0 0 10 10')), 'dim.small', 'fix'));
  assert.ok(has(M.analyzeSvg(base('200', '100', '0 0 20 10')), 'dim.notsquare', 'check'));
  assert.ok(has(M.analyzeSvg(base('100', '100', '0 0 20 10')), 'dim.ratio', 'check'));
  assert.ok(has(M.analyzeSvg(base('96px', '96px', '0 0 10 10')), 'dim.ok', 'ok'));
  const rep = M.repair(base('48', '48', '0 0 10 10'));
  assert.match(rep.svg, /width="96" height="96"/);
});

test('size over 32 KB, one color only, transparent background', () => {
  const big = svg('<title>T</title><rect width="96" height="96" fill="#111"/><circle r="5" fill="#fff"/><desc>' + 'x'.repeat(33 * 1024) + '</desc>');
  assert.ok(has(M.analyzeSvg(big), 'size.big', 'check'));
  const mono = svg('<title>T</title><path d="M0 0h96v96z"/>');
  assert.ok(has(M.analyzeSvg(mono), 'color.one', 'check'));
  const transp = svg('<title>T</title><circle cx="48" cy="48" r="10" fill="#111"/><rect x="10" y="10" width="5" height="5" fill="#f00"/>');
  assert.ok(has(M.analyzeSvg(transp), 'bg.transparent', 'check'));
  assert.ok(!has(M.analyzeSvg(svg(OKBODY)), 'bg.transparent'));
});

test('DOCTYPE with entities is refused and never expanded; a plain DOCTYPE is a check the repair removes', () => {
  const lol = '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>' + svg('<title>&b;</title><rect width="96" height="96" fill="#111"/><circle r="5" fill="#fff"/>');
  const r = M.analyzeSvg(lol);
  assert.ok(has(r, 'doc.entities', 'fix'));
  assert.strictEqual(r.info.title, '&b;');
  const plain = '<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' + svg(OKBODY);
  assert.ok(has(M.analyzeSvg(plain), 'doc.doctype', 'check'));
  assert.doesNotMatch(M.repair(plain).svg, /DOCTYPE/);
});

test('broken XML reports the line', () => {
  const r = M.analyzeSvg('<svg xmlns="http://www.w3.org/2000/svg">\n<title>T</title>\n<rect width="1">\n</svg>');
  assert.ok(has(r, 'xml.broken', 'fix'));
  assert.strictEqual(r.findings[0].vars.line, 4);
  assert.ok(has(M.analyzeSvg('<svg a="1" a="2"></svg>'), 'xml.broken'));
  assert.ok(has(M.analyzeSvg('<svg><rect fill="a & b"/></svg>'), 'xml.broken'));
});

test('what is not an SVG: PNG bytes, an HTML page, a stray text, an empty paste', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.ok(has(M.check(png), 'in.bitmap'));
  assert.ok(has(M.check('<!DOCTYPE html><html><body><img src="logo.svg"></body></html>'), 'in.html'));
  assert.ok(has(M.check('hello'), 'in.unknown'));
  assert.ok(has(M.check('   '), 'in.empty'));
});

test('SVGZ bytes are decompressed, checked, and flagged as compressed', () => {
  const gz = new Uint8Array(zlib.gzipSync(Buffer.from(M.DEMOS.good)));
  const r = M.check(gz);
  assert.strictEqual(r.kind, 'svg');
  assert.ok(has(r, 'in.svgz', 'check'));
  assert.ok(has(r, 'profile.ok', 'ok'));
});

test('PEM: the logo is taken out of the first certificate and checked', () => {
  const r = M.check(fx('vmc-good.pem'), { now: NOW });
  assert.strictEqual(r.kind, 'pem');
  assert.ok(has(r, 'pem.logo', 'info'));
  assert.strictEqual(M.verdictOf(r.findings), 'ok');
  assert.strictEqual(r.pem.certs.length, 2);
  assert.strictEqual(r.pem.certs[0].subjectCN, 'Example, Inc.');
  assert.strictEqual(r.pem.certs[0].notAfter.toISOString().slice(0, 10), '2030-12-31');
  assert.ok(r.logo && has(r.logo, 'profile.ok'));
  assert.strictEqual(r.logo.info.title, 'Example, Inc.');
});

test('PEM: wrong order, expired, only one certificate, a private key, no certificate', () => {
  assert.ok(has(M.check(fx('vmc-wrong-order.pem'), { now: NOW }), 'pem.order', 'fix'));
  const ex = M.check(fx('vmc-expired.pem'), { now: NOW });
  assert.ok(ex.findings.some((f) => f.key === 'pem.expired' && f.vars.date === '2025-01-01'));
  assert.ok(has(M.check(fx('vmc-leaf-only.pem'), { now: NOW }), 'pem.one', 'check'));
  const withKey = fx('vmc-good.pem') + '-----BEGIN PRIVATE KEY-----\nTk9UIEEgUkVBTCBLRVk=\n-----END PRIVATE KEY-----\n';
  assert.ok(has(M.check(withKey, { now: NOW }), 'pem.key', 'fix'));
  assert.ok(has(M.check('-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----', { now: NOW }), 'pem.none', 'fix'));
  // A certificate about to expire.
  const soon = M.analyzePem(fx('vmc-good.pem'), { now: '2030-12-20T00:00:00Z' });
  assert.ok(soon.findings.some((f) => f.key === 'pem.soon' && f.vars.n === 1));
});

test('PEM: a web (TLS) certificate without a logo is called out', () => {
  // The root of the fixture chain carries no logo.
  const rootOnly = fx('vmc-good.pem').split('-----END CERTIFICATE-----')[1] + '-----END CERTIFICATE-----';
  assert.ok(has(M.check(rootOnly, { now: NOW }), 'pem.nologo', 'fix'));
});

test('BIMI record rules (draft -15): v= first, https, declined, no a=', () => {
  assert.ok(has({ findings: M.analyzeBimi(['v=BIMI1; l=https://example.com/logo.svg; a=https://example.com/vmc.pem'], 'x') }, 'bimi.ok', 'ok'));
  assert.ok(has({ findings: M.analyzeBimi(['v=BIMI1; l=http://example.com/logo.svg; a=;'], 'x') }, 'bimi.lhttps', 'fix'));
  assert.ok(has({ findings: M.analyzeBimi(['v=BIMI1; l=https://example.com/logo.svg'], 'x') }, 'bimi.noa', 'check'));
  assert.ok(has({ findings: M.analyzeBimi(['v=BIMI1; l=; a=;'], 'x') }, 'bimi.declined', 'info'));
  assert.ok(has({ findings: M.analyzeBimi(['l=https://example.com/a.svg; v=BIMI1'], 'x') }, 'bimi.badversion', 'fix'));
  assert.ok(has({ findings: M.analyzeBimi(['v=BIMI1; l=https://a.example/l.svg', 'v=BIMI1; l=https://b.example/l.svg'], 'x') }, 'bimi.many', 'fix'));
  assert.ok(has({ findings: M.analyzeBimi([], 'default._bimi.example.com') }, 'bimi.none', 'check'));
});

test('DMARC rules for BIMI: p=none, pct under 100 with quarantine, sp=none, t=y', () => {
  const d = (r) => ({ findings: M.analyzeDmarc([r], '_dmarc.example.com') });
  assert.ok(has(d('v=DMARC1; p=none; rua=mailto:a@example.com'), 'dmarc.pnone', 'fix'));
  assert.ok(has(d('v=DMARC1; p=quarantine; pct=50'), 'dmarc.pct', 'fix'));
  assert.ok(has(d('v=DMARC1; p=reject; sp=none'), 'dmarc.spnone', 'fix'));
  assert.ok(has(d('v=DMARC1; p=reject; t=y'), 'dmarc.testing', 'check'));
  assert.ok(has(d('v=DMARC1; p=reject'), 'dmarc.ok', 'ok'));
  assert.ok(has({ findings: M.analyzeDmarc(['v=DMARC1; p=reject', 'v=DMARC1; p=none'], 'x') }, 'dmarc.many', 'fix'));
  assert.ok(has({ findings: M.analyzeDmarc([], 'x') }, 'dmarc.none', 'fix'));
});

test('lookup asks DNS-over-HTTPS for BIMI and DMARC, also the organizational domain', async () => {
  const asked = [];
  const answers = {
    'default._bimi.mail.example.co.uk': [],
    '_dmarc.mail.example.co.uk': [],
    '_dmarc.example.co.uk': ['"v=DMARC1; p=quarantine; pct=100"']
  };
  const fakeFetch = async (url) => {
    const name = decodeURIComponent(/name=([^&]+)/.exec(url)[1]);
    asked.push(name);
    const recs = answers[name] || [];
    return { ok: true, json: async () => ({ Status: recs.length ? 0 : 3, Answer: recs.map((d) => ({ type: 16, data: d })) }) };
  };
  const out = await M.lookup('https://mail.example.co.uk/', fakeFetch);
  assert.deepStrictEqual(asked.sort(), ['_dmarc.example.co.uk', '_dmarc.mail.example.co.uk', 'default._bimi.mail.example.co.uk']);
  assert.strictEqual(out.org, 'example.co.uk');
  assert.ok(out.findings.some((f) => f.key === 'bimi.orgfallback'));
  assert.ok(out.findings.some((f) => f.key === 'dmarc.ok' && f.vars.name === '_dmarc.example.co.uk'));
  const bad = await M.lookup('not a domain', fakeFetch);
  assert.ok(bad.findings.some((f) => f.key === 'dns.invalid'));
});

test('a failing resolver falls back to the second one, then reports the error', async () => {
  let calls = 0;
  const flaky = async (url) => { calls++; if (url.includes('cloudflare')) throw new Error('blocked'); return { ok: true, json: async () => ({ Status: 0, Answer: [{ type: 16, data: '"v=BIMI1; l=https://example.com/l.svg; a=https://example.com/v.pem"' }] }) }; };
  const out = await M.lookup('example.com', flaky);
  assert.ok(out.findings.some((f) => f.key === 'bimi.ok'));
  assert.strictEqual(out.l, 'https://example.com/l.svg');
  const down = await M.lookup('example.com', async () => { throw new Error('offline'); });
  assert.ok(down.findings.some((f) => f.key === 'dns.error'));
});

test('orgDomain handles common two-level suffixes', () => {
  assert.strictEqual(M.orgDomain('mail.example.com'), 'example.com');
  assert.strictEqual(M.orgDomain('example.com'), 'example.com');
  assert.strictEqual(M.orgDomain('news.example.com.br'), 'example.com.br');
  assert.strictEqual(M.orgDomain('example.co.uk'), 'example.co.uk');
});

test('every finding key used has words in both languages', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'membrete.js'), 'utf8');
  const used = new Set();
  for (const m of src.matchAll(/f\('(?:fix|check|ok|info)', '([a-z0-9.]+)'/g)) used.add(m[1]);
  for (const m of src.matchAll(/C\.add\('(?:fix|check)', '([a-z0-9.]+)'/g)) used.add(m[1]);
  for (const m of src.matchAll(/did\('([a-z0-9.]+)'/g)) used.add(m[1]);
  for (const m of src.matchAll(/\? '([a-z]+\.[a-z0-9]+)' : '([a-z]+\.[a-z0-9]+)'/g)) { used.add(m[1]); used.add(m[2]); }
  assert.ok(used.size > 80, 'found ' + used.size);
  for (const k of used) for (const lang of ['en', 'es']) assert.ok(M.words(lang)[k], lang + ' missing ' + k);
});

test('the text report is bilingual and ends with exit-code-relevant levels', () => {
  const r = M.check(M.DEMOS.illustrator);
  const es = M.toText({ label: 'x', findings: r.findings }, 'es');
  assert.match(es, /Gmail todavía no mostrará este logo/);
  assert.match(es, /\[ARREGLAR\] baseProfile="tiny" debe ser "tiny-ps"/);
  assert.doesNotMatch(es, /vos |tenés|podés/);
});

test('the schema table matches the official RNC: elements and a few attributes', () => {
  assert.deepStrictEqual(Object.keys(M.SCHEMA).sort(), ['circle', 'defs', 'desc', 'ellipse', 'font', 'font-face', 'g', 'glyph', 'hkern', 'line', 'linearGradient', 'metadata', 'path', 'polygon', 'polyline', 'radialGradient', 'rect', 'solidColor', 'stop', 'svg', 'text', 'textArea', 'title', 'use']);
  assert.ok(!/\bx\b/.test(M.SCHEMA.svg.a), 'no x on <svg>');
  assert.ok(/\bpoints\b/.test(M.SCHEMA.polygon.a));
  assert.ok(!/\bopacity\b/.test(M.SCHEMA.rect.a.replace(/(fill|stroke|stop|solid)-opacity/g, '')));
  assert.deepStrictEqual(M.ENUMS.baseProfile, ['tiny-ps']);
});
