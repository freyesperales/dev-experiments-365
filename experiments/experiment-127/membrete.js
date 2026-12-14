#!/usr/bin/env node
'use strict';
// Membrete — will Gmail show your logo next to your emails? Paste or drop the
// BIMI logo (SVG), the certificate file (PEM) your certificate authority sent,
// or type your domain: Membrete checks the logo against the SVG Tiny PS profile
// (the official BIMI Group schema plus Gmail's extra rules), takes the logo out
// of a VMC/CMC certificate, checks the certificate dates and order, and reads
// your BIMI and DMARC records. It can also repair the usual export problems
// (Illustrator's x/y, baseProfile, missing title, CSS classes, editor junk).
// Zero dependencies. Works as a Node CLI and in the browser.
// Daily Security Lab · Experiment 127 · MIT licence.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Membrete = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = '1.0.0';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var XLINK_NS = 'http://www.w3.org/1999/xlink';
  var LIMITS = { input: 4 * 1024 * 1024, svgOut: 4 * 1024 * 1024, depth: 200, nodes: 200000 };
  var GMAIL_MIN = 96, SIZE_MAX = 32 * 1024, TITLE_MAX = 64;

  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return v && v[k] != null ? v[k] : ''; }); }
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function fail(code, detail) { var e = new Error(code + (detail ? ': ' + detail : '')); e.code = code; e.detail = detail || ''; return e; }

  // ---------------------------------------------------------------------------
  // 1. The profile. Element and attribute lists below were generated from the
  //    official schema, https://bimigroup.org/resources/SVG_PS-latest.rnc.txt
  //    (the same RNC printed in draft-svg-tiny-ps-abrotman-13, section 7).
  //    COMMON attributes are allowed on every element of the profile.
  // ---------------------------------------------------------------------------
  var COMMON = 'about class content datatype id property rel resource rev role typeof xml:base xml:id xml:lang xml:space';
  var SCHEMA = {
    svg: { c: true, a: 'baseProfile color color-rendering contentScriptType direction display-align externalResourcesRequired fill fill-opacity fill-rule focusable font-family font-size font-style font-variant font-weight height line-increment playbackOrder preserveAspectRatio snapshotTime solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-align text-anchor timelineBegin unicode-bidi vector-effect version viewBox width zoomAndPan', k: 'circle defs desc ellipse g line linearGradient metadata path polygon polyline radialGradient rect solidColor text textArea title use' },
    desc: { c: true, a: 'buffered-rendering display image-rendering requiredFonts shape-rendering systemLanguage text-rendering viewport-fill viewport-fill-opacity visibility', k: '#text' },
    title: { c: true, a: 'buffered-rendering display image-rendering requiredFonts shape-rendering systemLanguage text-rendering viewport-fill viewport-fill-opacity visibility', k: '#text' },
    path: { c: true, a: 'color color-rendering d direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment pathLength requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect', k: '' },
    rect: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight height line-increment requiredFonts rx ry solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect width x y', k: '' },
    circle: { c: true, a: 'color color-rendering cx cy direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment r requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect', k: '' },
    line: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect x1 x2 y1 y2', k: '' },
    ellipse: { c: true, a: 'color color-rendering cx cy direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment requiredFonts rx ry solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect', k: '' },
    polyline: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment points requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect', k: '' },
    polygon: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment points requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect', k: '' },
    solidColor: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-align text-anchor unicode-bidi vector-effect', k: '' },
    textArea: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight height line-increment requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect width x y', k: '#text' },
    linearGradient: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight gradientUnits line-increment solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-align text-anchor unicode-bidi vector-effect x1 x2 y1 y2', k: 'stop' },
    radialGradient: { c: true, a: 'color color-rendering cx cy direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight gradientUnits line-increment r solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-align text-anchor unicode-bidi vector-effect', k: 'stop' },
    text: { c: true, a: 'color color-rendering direction display-align editable fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment requiredFonts rotate solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect x y', k: '#text' },
    g: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect', k: 'circle defs ellipse g line linearGradient path polygon polyline radialGradient rect solidColor text textArea use' },
    defs: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-align text-anchor unicode-bidi vector-effect', k: 'circle defs ellipse g line linearGradient path polygon polyline radialGradient rect solidColor text textArea use' },
    use: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight href line-increment requiredFonts solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width systemLanguage text-align text-anchor transform unicode-bidi vector-effect x y', k: '' },
    stop: { c: true, a: 'color color-rendering direction display-align fill fill-opacity fill-rule font-family font-size font-style font-variant font-weight line-increment offset solid-color solid-opacity stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-align text-anchor unicode-bidi vector-effect', k: '' },
    font: { c: false, a: 'horiz-adv-x horiz-origin', k: 'desc font-face glyph hkern' },
    glyph: { c: false, a: 'arabic-form glyph-name lang unicode', k: 'desc' },
    hkern: { c: false, a: 'g1 g2 k u1 u2', k: 'desc' },
    "font-face": { c: false, a: 'accented-height alphabetic ascent bbox cap-height descent font-family font-stretch font-style font-variant font-weight hanging ideographic mathematical overline-position overline-thickness panose-1 slope stemh stemv strikethrough-position strikethrough-thickness underline-position underline-thickness unicode-range units-per-em widths x-height', k: 'desc' },
    metadata: { c: false, a: '', k: '#text' }
  };
  var ENUMS = {"fill-rule": ["inherit", "nonzero", "evenodd"], "stroke-linecap": ["butt", "round", "square", "inherit"], "stroke-linejoin": ["miter", "round", "bevel", "inherit"], "color-rendering": ["auto", "optimizeSpeed", "optimizeQuality", "inherit"], "vector-effect": ["none", "non-scaling-stroke", "inherit"], "direction": ["ltr", "rtl", "inherit"], "unicode-bidi": ["normal", "embed", "bidi-override", "inherit"], "display-align": ["auto", "before", "center", "after", "inherit"], "font-style": ["normal", "italic", "oblique", "inherit"], "font-variant": ["normal", "small-caps", "inherit"], "font-weight": ["normal", "bold", "bolder", "lighter", "inherit"], "text-anchor": ["start", "middle", "end", "inherit"], "text-align": ["start", "center", "end", "inherit"], "xml:space": ["default", "preserve"], "baseProfile": ["tiny-ps"], "externalResourcesRequired": ["false"], "focusable": ["false"], "playbackOrder": ["all"], "preserveAspectRatio": {"pattern": "\\s*(none|xMidYMid)\\s*(meet)?\\s*"}, "snapshotTime": ["none"], "timelineBegin": ["onLoad"], "version": ["1.2"], "zoomAndPan": ["disable"], "display": ["inline", "block", "list-item", "run-in", "compact", "marker", "table", "inline-table", "table-row-group", "table-header-group", "table-footer-group", "table-row", "table-column-group", "table-column", "table-cell", "table-caption", "none", "inherit"], "visibility": ["visible", "hidden", "collapse", "inherit"], "image-rendering": ["auto", "optimizeSpeed", "optimizeQuality", "inherit"], "shape-rendering": ["auto", "optimizeSpeed", "crispEdges", "geometricPrecision", "inherit"], "text-rendering": ["auto", "optimizeSpeed", "optimizeLegibility", "geometricPrecision", "inherit"], "buffered-rendering": ["auto", "dynamic", "static", "inherit"], "gradientUnits": ["userSpaceOnUse", "objectBoundingBox"], "editable": ["none"]};

  var ALLOWED = {};
  Object.keys(SCHEMA).forEach(function (el) {
    var s = SCHEMA[el], set = {};
    (s.c ? COMMON.split(' ') : []).concat(s.a ? s.a.split(' ') : []).forEach(function (a) { set[a] = true; });
    ALLOWED[el] = { attrs: set, kids: s.k ? s.k.split(' ') : [] };
  });
  // What we tell people about elements the profile does not allow.
  var WHY_EL = {
    image: 'bitmap', script: 'script', style: 'style', a: 'link', 'switch': 'switch', foreignObject: 'foreign',
    animate: 'anim', animateTransform: 'anim', animateMotion: 'anim', animateColor: 'anim', set: 'anim', discard: 'anim', mpath: 'anim',
    audio: 'media', video: 'media', animation: 'media', handler: 'interactive', listener: 'interactive', prefetch: 'interactive',
    filter: 'filter', clipPath: 'clip', mask: 'clip', pattern: 'pattern', symbol: 'symbol', marker: 'symbol',
    tspan: 'tspan', tbreak: 'tspan', font: 'font', glyph: 'font', 'font-face': 'font', hkern: 'font', iframe: 'foreign'
  };
  for (var fe in { feBlend: 1, feColorMatrix: 1, feComposite: 1, feFlood: 1, feGaussianBlur: 1, feImage: 1, feMerge: 1, feMergeNode: 1, feOffset: 1, feTurbulence: 1, feDropShadow: 1, feMorphology: 1, feDisplacementMap: 1, feComponentTransfer: 1, feFuncA: 1, feFuncR: 1, feFuncG: 1, feFuncB: 1, feTile: 1, feSpecularLighting: 1, feDiffuseLighting: 1, fePointLight: 1, feSpotLight: 1, feDistantLight: 1, feConvolveMatrix: 1 }) WHY_EL[fe] = 'filter';
  // Namespaces design programs leave behind. Nothing in them is drawn.
  var EDITOR_NS = {
    'http://www.inkscape.org/namespaces/inkscape': 'Inkscape', 'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd': 'Inkscape',
    'http://ns.adobe.com/AdobeIllustrator/10.0/': 'Illustrator', 'http://ns.adobe.com/Extensibility/1.0/': 'Illustrator',
    'http://ns.adobe.com/Graphs/1.0/': 'Illustrator', 'http://ns.adobe.com/SaveForWeb/1.0/': 'Illustrator',
    'http://ns.adobe.com/Variables/1.0/': 'Illustrator', 'http://ns.adobe.com/ImageReplacement/1.0/': 'Illustrator',
    'http://ns.adobe.com/AdobeSVGViewerExtensions/3.0/': 'Illustrator', 'http://www.bohemiancoding.com/sketch/ns': 'Sketch',
    'http://www.serif.com/': 'Affinity', 'http://www.figma.com/figma/ns': 'Figma', 'http://www.corel.com/coreldraw/svg': 'CorelDRAW',
    'http://www.w3.org/1999/02/22-rdf-syntax-ns#': 'RDF', 'http://purl.org/dc/elements/1.1/': 'RDF', 'http://creativecommons.org/ns#': 'RDF'
  };
  // Attributes we remove on repair because they never change what is drawn.
  var HARMLESS_ATTR = { overflow: 1, 'enable-background': 1, 'xml:space': 0, 'data-name': 1, 'clip-rule': 0, 'baseprofile': 0 };
  // CSS properties we can move into attributes; opacity is mapped to
  // fill-opacity/stroke-opacity, which matches for single shapes.
  var ROOT_SHOULD_NOT = { zoomAndPan: 'disable', externalResourcesRequired: 'false', focusable: 'false', snapshotTime: 'none', playbackOrder: 'all', timelineBegin: 'onLoad' };

  // ---------------------------------------------------------------------------
  // 2. Bytes: base64, UTF-8, gzip (RFC 1952, written here so the browser and
  //    Node run the same code and an output limit applies).
  // ---------------------------------------------------------------------------
  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function huffman(lengths, offset, n) {
    var count = new Uint16Array(16), symbol = new Uint16Array(n), offs = new Uint16Array(16), i;
    for (i = 0; i < n; i++) count[lengths[offset + i]]++;
    count[0] = 0;
    for (i = 1; i < 15; i++) offs[i + 1] = offs[i] + count[i];
    for (i = 0; i < n; i++) if (lengths[offset + i] !== 0) symbol[offs[lengths[offset + i]]++] = i;
    return { count: count, symbol: symbol };
  }
  var FIXED = (function () {
    var l = new Uint8Array(288 + 30), i;
    for (i = 0; i < 144; i++) l[i] = 8;
    for (; i < 256; i++) l[i] = 9;
    for (; i < 280; i++) l[i] = 7;
    for (; i < 288; i++) l[i] = 8;
    for (i = 0; i < 30; i++) l[288 + i] = 5;
    return { len: huffman(l, 0, 288), dist: huffman(l, 288, 30) };
  })();
  function inflateRaw(src, start, limit) {
    var pos = start || 0, end = src.length, bitbuf = 0, bitcnt = 0;
    var out = new Uint8Array(Math.min(limit, Math.max(1024, (end - pos) * 4))), op = 0;
    function bits(n) {
      while (bitcnt < n) { if (pos >= end) throw fail('deflate-truncated'); bitbuf |= src[pos++] << bitcnt; bitcnt += 8; }
      var v = bitbuf & ((1 << n) - 1); bitbuf >>>= n; bitcnt -= n; return v;
    }
    function decode(h) {
      var code = 0, first = 0, index = 0, len, count;
      for (len = 1; len <= 15; len++) {
        code |= bits(1); count = h.count[len];
        if (code - count < first) return h.symbol[index + (code - first)];
        index += count; first += count; first <<= 1; code <<= 1;
      }
      throw fail('deflate-bad-code');
    }
    function room(n) {
      if (op + n > limit) throw fail('too-big');
      if (op + n > out.length) { var b = new Uint8Array(Math.min(limit, Math.max(out.length * 2, op + n))); b.set(out.subarray(0, op)); out = b; }
    }
    function codes(lenH, distH) {
      for (;;) {
        var sym = decode(lenH);
        if (sym < 256) { room(1); out[op++] = sym; } else if (sym === 256) return;
        else {
          sym -= 257; if (sym >= 29) throw fail('deflate-bad-length');
          var len = LBASE[sym] + bits(LEXT[sym]), ds = decode(distH);
          if (ds >= 30) throw fail('deflate-bad-distance');
          var dist = DBASE[ds] + bits(DEXT[ds]);
          if (dist > op) throw fail('deflate-bad-distance');
          room(len); for (var k = 0; k < len; k++) { out[op] = out[op - dist]; op++; }
        }
      }
    }
    var last;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitbuf = 0; bitcnt = 0;
        if (pos + 4 > end) throw fail('deflate-truncated');
        var len = src[pos] | (src[pos + 1] << 8), nlen = src[pos + 2] | (src[pos + 3] << 8); pos += 4;
        if ((len ^ 0xffff) !== nlen) throw fail('deflate-bad-stored');
        if (pos + len > end) throw fail('deflate-truncated');
        room(len); out.set(src.subarray(pos, pos + len), op); op += len; pos += len;
      } else if (type === 1) codes(FIXED.len, FIXED.dist);
      else if (type === 2) {
        var nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, i;
        if (nl > 286 || nd > 30) throw fail('deflate-bad-counts');
        var lengths = new Uint8Array(320), cl = new Uint8Array(19);
        for (i = 0; i < nc; i++) cl[CLORDER[i]] = bits(3);
        var clH = huffman(cl, 0, 19); i = 0;
        while (i < nl + nd) {
          var s = decode(clH), prev = 0, rep = 0;
          if (s < 16) { lengths[i++] = s; continue; }
          if (s === 16) { if (i === 0) throw fail('deflate-bad-repeat'); prev = lengths[i - 1]; rep = 3 + bits(2); }
          else if (s === 17) rep = 3 + bits(3); else rep = 11 + bits(7);
          if (i + rep > nl + nd) throw fail('deflate-bad-repeat');
          while (rep--) lengths[i++] = prev;
        }
        if (lengths[256] === 0) throw fail('deflate-no-end-code');
        codes(huffman(lengths, 0, nl), huffman(lengths, nl, nd));
      } else throw fail('deflate-bad-block');
    } while (!last);
    return out.subarray(0, op);
  }
  function isGzip(b) { return b && b.length >= 18 && b[0] === 0x1f && b[1] === 0x8b && b[2] === 8; }
  function gunzip(bytes) {
    var flg = bytes[3], p = 10;
    if (flg & 4) p += 2 + (bytes[p] | (bytes[p + 1] << 8));
    if (flg & 8) { while (p < bytes.length && bytes[p] !== 0) p++; p++; }
    if (flg & 16) { while (p < bytes.length && bytes[p] !== 0) p++; p++; }
    if (flg & 2) p += 2;
    if (p >= bytes.length) throw fail('gzip-truncated');
    return inflateRaw(bytes, p, LIMITS.svgOut);
  }
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64decode(s) {
    s = String(s).replace(/[^A-Za-z0-9+/]/g, '');
    var out = new Uint8Array(Math.floor(s.length * 3 / 4)), o = 0, buf = 0, n = 0;
    for (var i = 0; i < s.length; i++) {
      buf = (buf << 6) | B64.indexOf(s[i]); n += 6;
      if (n >= 8) { n -= 8; out[o++] = (buf >> n) & 255; }
    }
    return out.subarray(0, o);
  }
  function utf8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    return Buffer.from(bytes).toString('utf8');
  }
  function utf8len(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    return Buffer.byteLength(s, 'utf8');
  }
  function latin1(b, s, e) { var t = ''; for (var i = s; i < e; i++) t += String.fromCharCode(b[i]); return t; }

  // ---------------------------------------------------------------------------
  // 3. A small, strict XML reader. It never expands entities declared in a
  //    DOCTYPE (that is how "billion laughs" files exhaust a parser) and keeps
  //    line numbers so findings can say where to look.
  // ---------------------------------------------------------------------------
  var PREDEF = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  function parseXml(text) {
    var s = String(text), i = 0, line = 1, doc = { xmlDecl: null, doctype: null, entities: [], pis: [], comments: 0, commentBytes: 0, root: null, before: [], after: [] };
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    var nodes = 0;
    function err(msg) { var e = fail('xml', msg); e.line = line; throw e; }
    function adv(n) { for (var k = 0; k < n; k++) if (s.charCodeAt(i + k) === 10) line++; i += n; }
    function decodeEnt(t, where) {
      return t.replace(/&([^;&\s<]{0,32});?/g, function (m, e) {
        if (m[m.length - 1] !== ';') err('a bare "&" in ' + where + ' (write &amp;)');
        if (e[0] === '#') {
          var cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
          if (!isFinite(cp) || cp < 1 || cp > 0x10ffff) err('a bad character reference &' + e + ';');
          return String.fromCodePoint(cp);
        }
        if (PREDEF[e]) return PREDEF[e];
        doc.entities.push(e);
        return '&' + e + ';';
      });
    }
    var stack = [], top = null, nsStack = [{ '': null, xml: 'http://www.w3.org/XML/1998/namespace' }];
    while (i < s.length) {
      if (s.startsWith('<!--', i)) {
        var ce = s.indexOf('-->', i + 4); if (ce < 0) err('a comment that never ends');
        doc.comments++; doc.commentBytes += ce + 3 - i;
        var cnode = { type: 'comment', value: s.slice(i + 4, ce) };
        if (top) top.children.push(cnode); else (doc.root ? doc.after : doc.before).push(cnode);
        adv(ce + 3 - i); continue;
      }
      if (s.startsWith('<![CDATA[', i)) {
        if (!top) err('CDATA outside the root element');
        var de = s.indexOf(']]>', i); if (de < 0) err('a CDATA section that never ends');
        top.children.push({ type: 'text', value: s.slice(i + 9, de), cdata: true });
        adv(de + 3 - i); continue;
      }
      if (s.startsWith('<?', i)) {
        var pe = s.indexOf('?>', i); if (pe < 0) err('a processing instruction that never ends');
        var body = s.slice(i + 2, pe), target = body.split(/\s/)[0];
        if (low(target) === 'xml') { if (i !== 0 && s.slice(0, i).trim()) err('the <?xml ...?> declaration must come first'); doc.xmlDecl = '<?' + body + '?>'; }
        else { var pnode = { type: 'pi', target: target, value: body }; doc.pis.push(pnode); if (top) top.children.push(pnode); else (doc.root ? doc.after : doc.before).push(pnode); }
        adv(pe + 2 - i); continue;
      }
      if (s.startsWith('<!DOCTYPE', i) || s.startsWith('<!doctype', i)) {
        if (doc.root) err('a DOCTYPE after the root element');
        var depth = 0, j = i + 9;
        for (; j < s.length; j++) { var c = s[j]; if (c === '[') depth++; else if (c === ']') depth--; else if (c === '>' && depth <= 0) break; }
        if (j >= s.length) err('a DOCTYPE that never ends');
        doc.doctype = s.slice(i, j + 1);
        doc.declaresEntities = /<!ENTITY/i.test(doc.doctype);
        adv(j + 1 - i); continue;
      }
      if (s[i] === '<' && s[i + 1] === '/') {
        var m = /^<\/([^\s>]+)\s*>/.exec(s.slice(i, i + 300));
        if (!m) err('a broken closing tag');
        if (!top) err('a closing tag </' + m[1] + '> without an opening tag');
        if (m[1] !== top.qname) err('<' + top.qname + '> (line ' + top.line + ') is closed by </' + m[1] + '>');
        adv(m[0].length); stack.pop(); nsStack.pop(); top = stack[stack.length - 1] || null; continue;
      }
      if (s[i] === '<') {
        var startLine = line;
        var mm = /^<([A-Za-z_][\w.:-]*)/.exec(s.slice(i, i + 300));
        if (!mm) err('a "<" that does not start a tag');
        if (doc.root && !top) err('a second root element <' + mm[1] + '>');
        if (++nodes > LIMITS.nodes) err('too many elements');
        var el = { type: 'el', qname: mm[1], attrs: [], children: [], line: startLine };
        adv(mm[0].length);
        for (;;) {
          var ws = /^\s*/.exec(s.slice(i, i + 2000))[0]; adv(ws.length);
          if (s.startsWith('/>', i)) { adv(2); el.selfClose = true; break; }
          if (s[i] === '>') { adv(1); break; }
          if (i >= s.length) err('<' + el.qname + '> never ends');
          var am = /^([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/.exec(s.slice(i, i + LIMITS.input));
          if (!am) err('a broken attribute in <' + el.qname + '>');
          if (!ws.length && el.attrs.length) err('two attributes without a space between them in <' + el.qname + '>');
          var raw = am[3] != null ? am[3] : am[4];
          if (raw.indexOf('<') >= 0) err('a "<" inside the value of ' + am[1]);
          if (el.attrs.some(function (x) { return x.qname === am[1]; })) err('the attribute ' + am[1] + ' appears twice in <' + el.qname + '>');
          el.attrs.push({ qname: am[1], value: decodeEnt(raw, 'an attribute value'), line: line });
          adv(am[0].length);
        }
        // Namespaces in scope.
        var ns = Object.create(nsStack[nsStack.length - 1]);
        el.attrs.forEach(function (a) {
          if (a.qname === 'xmlns') ns[''] = a.value;
          else if (a.qname.indexOf('xmlns:') === 0) ns[a.qname.slice(6)] = a.value;
        });
        var pfx = el.qname.indexOf(':') >= 0 ? el.qname.split(':')[0] : '';
        el.local = el.qname.indexOf(':') >= 0 ? el.qname.split(':')[1] : el.qname;
        el.ns = ns[pfx] == null ? (pfx ? 'undeclared:' + pfx : null) : ns[pfx];
        el.attrs.forEach(function (a) {
          var c = a.qname.indexOf(':');
          a.prefix = c >= 0 ? a.qname.slice(0, c) : '';
          a.local = c >= 0 ? a.qname.slice(c + 1) : a.qname;
          a.ns = a.prefix === 'xmlns' || a.qname === 'xmlns' ? 'xmlns' : a.prefix ? (ns[a.prefix] == null ? 'undeclared:' + a.prefix : ns[a.prefix]) : null;
        });
        if (top) { el.parent = top; top.children.push(el); } else doc.root = el;
        if (!el.selfClose) {
          if (stack.length >= LIMITS.depth) err('elements nested too deep');
          stack.push(el); nsStack.push(ns); top = el;
        }
        continue;
      }
      // Text.
      var lt = s.indexOf('<', i); if (lt < 0) lt = s.length;
      var raw2 = s.slice(i, lt);
      if (!top) { if (raw2.trim()) err('text outside the root element'); adv(raw2.length); continue; }
      top.children.push({ type: 'text', value: decodeEnt(raw2, 'text') });
      adv(raw2.length);
    }
    if (top) err('<' + top.qname + '> (line ' + top.line + ') is never closed');
    if (!doc.root) err('no root element');
    return doc;
  }
  function esc(s, attr) { s = String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); return attr ? s.replace(/"/g, '&quot;') : s.replace(/>/g, '&gt;'); }
  function serialize(doc) {
    var out = [];
    if (doc.xmlDecl) out.push(doc.xmlDecl + '\n');
    if (doc.doctype) out.push(doc.doctype + '\n');
    function node(n) {
      if (n.type === 'text') { out.push(n.cdata ? '<![CDATA[' + n.value + ']]>' : esc(n.value)); return; }
      if (n.type === 'comment') { out.push('<!--' + n.value + '-->'); return; }
      if (n.type === 'pi') { out.push('<?' + n.value + '?>'); return; }
      out.push('<' + n.qname);
      n.attrs.forEach(function (a) { out.push(' ' + a.qname + '="' + esc(a.value, true) + '"'); });
      if (!n.children.length) { out.push('/>'); return; }
      out.push('>'); n.children.forEach(node); out.push('</' + n.qname + '>');
    }
    doc.before.forEach(function (n) { node(n); out.push('\n'); });
    node(doc.root);
    doc.after.forEach(function (n) { out.push('\n'); node(n); });
    return out.join('') + '\n';
  }
  function attr(el, name) { for (var k = 0; k < el.attrs.length; k++) if (el.attrs[k].qname === name) return el.attrs[k].value; return null; }
  function setAttr(el, name, value, after) {
    for (var k = 0; k < el.attrs.length; k++) if (el.attrs[k].qname === name) { el.attrs[k].value = value; return; }
    var a = { qname: name, value: value, prefix: '', local: name, ns: null };
    var idx = after ? el.attrs.findIndex(function (x) { return x.qname === after; }) : -1;
    if (idx >= 0) el.attrs.splice(idx + 1, 0, a); else el.attrs.push(a);
  }
  function delAttr(el, name) { el.attrs = el.attrs.filter(function (a) { return a.qname !== name; }); }
  function walk(el, fn, depth) { fn(el, depth || 0); el.children.forEach(function (c) { if (c.type === 'el') walk(c, fn, (depth || 0) + 1); }); }
  function textOf(el) { return el.children.filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.value; }).join(''); }
  function elKids(el) { return el.children.filter(function (c) { return c.type === 'el'; }); }

  // ---------------------------------------------------------------------------
  // 4. Reading what the user gives: SVG text, SVGZ bytes, a PEM file.
  // ---------------------------------------------------------------------------
  function toBytes(input) {
    if (input == null) return null;
    if (typeof input === 'string') return null;
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (input.buffer instanceof ArrayBuffer) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    return null;
  }
  // Decides what the input is. Returns { kind: 'svg'|'pem'|'bitmap'|'html'|'record'|'empty'|'unknown', text, gz }.
  function sniff(input) {
    var bytes = toBytes(input), gz = false, text;
    if (bytes) {
      if (bytes.length > LIMITS.input) return { kind: 'toobig' };
      if (isGzip(bytes)) { try { bytes = gunzip(bytes); gz = true; } catch (e) { return { kind: 'badgz', error: e.code }; } }
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { kind: 'bitmap', format: 'PNG' };
      if (bytes[0] === 0xff && bytes[1] === 0xd8) return { kind: 'bitmap', format: 'JPEG' };
      if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { kind: 'bitmap', format: 'GIF' };
      if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return { kind: 'bitmap', format: 'WebP' };
      if (bytes[0] === 0x30 && bytes[1] === 0x82) return { kind: 'der' };
      text = utf8(bytes);
    } else text = String(input == null ? '' : input);
    if (text.length > LIMITS.input) return { kind: 'toobig' };
    var t = text.replace(/^﻿/, '').trim();
    if (!t) return { kind: 'empty' };
    if (/-----BEGIN [A-Z ]+-----/.test(t)) return { kind: 'pem', text: t, gz: gz };
    if (/^v\s*=\s*(BIMI1|DMARC1)/i.test(t)) return { kind: 'record', text: t };
    if (/^<!doctype html|^<html[\s>]/i.test(t)) return { kind: 'html', text: t };
    if (/<svg[\s>]/.test(t) || /^<\?xml/.test(t)) return { kind: 'svg', text: text, gz: gz };
    return { kind: 'unknown', text: t };
  }

  // ---------------------------------------------------------------------------
  // 5. The checks on an SVG logo.
  // ---------------------------------------------------------------------------
  function f(level, key, vars) { return { level: level, key: key, vars: vars || {} }; }
  function num(v) { var m = /^\s*([0-9]*\.?[0-9]+)\s*(px)?\s*$/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[1]) : null; }
  function viewBoxOf(el) {
    var v = attr(el, 'viewBox'); if (v == null) return null;
    var p = v.trim().split(/[\s,]+/).map(Number);
    return p.length === 4 && p.every(isFinite) && p[2] > 0 && p[3] > 0 ? { x: p[0], y: p[1], w: p[2], h: p[3] } : { bad: v };
  }
  function parseStyle(s) {
    var out = [];
    String(s).replace(/\/\*[\s\S]*?\*\//g, '').split(';').forEach(function (d) {
      var c = d.indexOf(':'); if (c < 0) return;
      var k = d.slice(0, c).trim(), v = d.slice(c + 1).trim().replace(/\s*!important$/i, '');
      if (k && v) out.push([k.toLowerCase(), v]);
    });
    return out;
  }
  function isColor(v) {
    v = low(v);
    return !!v && v !== 'none' && v !== 'transparent' && v !== 'inherit' && v !== 'currentcolor' && v.indexOf('url(') !== 0;
  }
  function normColor(v) {
    v = low(v).replace(/\s+/g, '');
    var m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
    if (m) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
    var NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', blue: '#0000ff', lime: '#00ff00', green: '#008000', gray: '#808080', grey: '#808080', silver: '#c0c0c0', teal: '#008080', navy: '#000080', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', maroon: '#800000', olive: '#808000', aqua: '#00ffff', fuchsia: '#ff00ff' };
    return NAMED[v] || v;
  }
  var DRAWN = { path: 1, rect: 1, circle: 1, ellipse: 1, line: 1, polyline: 1, polygon: 1, text: 1, textArea: 1, use: 1 };

  // Group repeated problems: one finding per (key, name), with a count and the first line.
  function collector() {
    var map = {}, list = [];
    return {
      add: function (level, key, name, vars, line) {
        var id = key + '|' + name;
        if (!map[id]) { map[id] = f(level, key, Object.assign({ name: name, count: 0, line: line, where: [] }, vars || {})); list.push(map[id]); }
        var x = map[id]; x.vars.count++;
        if (vars && vars.el && x.vars.where.indexOf(vars.el) < 0 && x.vars.where.length < 6) x.vars.where.push(vars.el);
      },
      list: list
    };
  }

  function analyzeSvg(input, opts) {
    opts = opts || {};
    var sn = typeof input === 'string' ? sniff(input) : sniff(input);
    var res = { kind: sn.kind, findings: [], info: {}, doc: null, text: sn.text || '' };
    var F = res.findings;
    if (sn.kind === 'empty') { F.push(f('fix', 'in.empty')); return res; }
    if (sn.kind === 'toobig') { F.push(f('fix', 'in.toobig')); return res; }
    if (sn.kind === 'badgz') { F.push(f('fix', 'in.badgz')); return res; }
    if (sn.kind === 'bitmap') { F.push(f('fix', 'in.bitmap', { format: sn.format })); return res; }
    if (sn.kind === 'html') { F.push(f('fix', 'in.html')); return res; }
    if (sn.kind === 'pem' || sn.kind === 'der' || sn.kind === 'record') return res; // handled by the caller
    if (sn.kind === 'unknown') { F.push(f('fix', 'in.unknown')); return res; }
    var text = sn.text, doc;
    try { doc = parseXml(text); } catch (e) {
      if (e.code === 'xml') { F.push(f('fix', 'xml.broken', { why: e.detail, line: e.line })); return res; }
      throw e;
    }
    res.doc = doc;
    var bytes = utf8len(text.replace(/^﻿/, ''));
    res.info.bytes = bytes; res.info.gz = !!sn.gz;
    if (sn.gz) F.push(f('check', 'in.svgz'));
    var r = doc.root;

    // Prolog.
    if (doc.declaresEntities) F.push(f('fix', 'doc.entities'));
    else if (doc.doctype) F.push(f('check', 'doc.doctype'));
    if (doc.entities.length && !doc.declaresEntities) F.push(f('fix', 'doc.undefent', { name: doc.entities[0] }));
    doc.pis.forEach(function (p) { if (/^xml-stylesheet$/i.test(p.target)) F.push(f('fix', 'doc.stylesheet')); });

    // Root.
    if (r.local !== 'svg') { F.push(f('fix', 'root.notsvg', { name: r.qname })); return res; }
    if (r.ns !== SVG_NS) F.push(f('fix', 'root.ns', { ns: r.ns || '' }));
    var version = attr(r, 'version'), profile = attr(r, 'baseProfile');
    if (version !== '1.2') F.push(f('fix', version == null ? 'root.noversion' : 'root.version', { v: version }));
    if (profile !== 'tiny-ps') F.push(f('fix', profile == null ? 'root.noprofile' : 'root.profile', { v: profile }));
    var rx = attr(r, 'x'), ry = attr(r, 'y');
    if (rx != null || ry != null) F.push(f('fix', 'root.xy', { x: rx == null ? '-' : rx, y: ry == null ? '-' : ry }));
    Object.keys(ROOT_SHOULD_NOT).forEach(function (a) {
      var v = attr(r, a);
      if (v != null && v !== ROOT_SHOULD_NOT[a]) F.push(f('fix', 'root.shouldnot', { name: a, v: v, want: ROOT_SHOULD_NOT[a] }));
    });

    // Title and description.
    var direct = elKids(r);
    var titles = direct.filter(function (c) { return c.local === 'title' && c.ns === SVG_NS; });
    var title = titles[0] || null;
    res.info.title = title ? textOf(title).trim() : null;
    if (!title) F.push(f('fix', 'title.missing'));
    else {
      if (!textOf(title).trim()) F.push(f('fix', 'title.empty'));
      else if (textOf(title).trim().length > TITLE_MAX) F.push(f('check', 'title.long', { n: textOf(title).trim().length }));
      if (direct[0] !== title) F.push(f('fix', 'title.notfirst', { first: direct[0].qname }));
      if (titles.length > 1) F.push(f('fix', 'title.many', { n: titles.length }));
    }
    var descs = direct.filter(function (c) { return c.local === 'desc' && c.ns === SVG_NS; });
    if (!descs.length) F.push(f('check', 'desc.missing'));
    else if (descs.some(function (d) { return !textOf(d).trim(); })) F.push(f('fix', 'desc.empty'));

    // Every element and attribute against the schema.
    var C = collector(), colors = {}, texts = 0, gradients = 0, drawn = [], editors = {};
    walk(r, function (el, depth) {
      var nsName = EDITOR_NS[el.ns];
      if (el !== r && el.ns !== SVG_NS) {
        if (nsName) { editors[nsName] = true; C.add('fix', 'el.editor', el.qname, { prog: nsName }, el.line); }
        else C.add('fix', 'el.foreign', el.qname, { ns: el.ns || '' }, el.line);
        return;
      }
      var name = el.local, rule = ALLOWED[name], parent = el.parent;
      if (el !== r) {
        var pRule = parent && parent.ns === SVG_NS ? ALLOWED[parent.local] : null;
        if (!rule) C.add('fix', 'el.forbidden', name, { why: WHY_EL[name] || 'unknown' }, el.line);
        else if (name === 'title' && parent === r) { /* handled above */ }
        else if (name === 'title') C.add('fix', 'el.nestedtitle', name, { parent: parent.local }, el.line);
        else if (pRule && pRule.kids.indexOf(name) < 0 && !(parent.local === 'metadata')) C.add('fix', 'el.misplaced', name, { parent: parent.local }, el.line);
      }
      if (name === 'metadata' && elKids(el).length) C.add('fix', 'el.metadata', 'metadata', {}, el.line);
      if (name === 'text' || name === 'textArea') texts++;
      if (name === 'linearGradient' || name === 'radialGradient') gradients++;
      if (DRAWN[name] && !(parent && (parent.local === 'defs'))) drawn.push(el);
      if (!rule) return;
      el.attrs.forEach(function (a) {
        var q = a.qname, v = a.value;
        if (a.ns === 'xmlns') return;
        if (/^(https?:|\/\/|data:|file:|ftp:)/i.test(v.trim()) || /url\(\s*['"]?\s*(https?:|\/\/|data:|file:)/i.test(v)) C.add('fix', 'attr.external', q, { el: name, v: v.slice(0, 60) }, a.line);
        if (/^on/i.test(a.local) && !a.prefix) { C.add('fix', 'attr.event', q, { el: name }, a.line); return; }
        if (el === r && (q === 'x' || q === 'y')) return; // reported as root.xy
        if (el === r && ROOT_SHOULD_NOT[q]) return;
        if (a.ns === XLINK_NS && a.local === 'href') {
          if (!/^#/.test(v.trim())) C.add('fix', 'attr.hrefext', q, { el: name }, a.line);
          else C.add('check', 'attr.xlink', q, { el: name }, a.line);
          return;
        }
        if (a.prefix && a.prefix !== 'xml') {
          var pn = EDITOR_NS[a.ns];
          if (pn) { editors[pn] = true; C.add('fix', 'attr.editor', q, { el: name, prog: pn }, a.line); }
          else C.add('fix', 'attr.foreign', q, { el: name }, a.line);
          return;
        }
        if (q === 'href' && !/^#/.test(v.trim())) { C.add('fix', 'attr.hrefext', q, { el: name }, a.line); return; }
        if (q === 'style') { C.add('fix', 'attr.style', q, { el: name }, a.line); parseStyle(v).forEach(function (kv) { if (/color|fill|stroke/.test(kv[0]) && isColor(kv[1]) && kv[0] !== 'stroke-width') colors[normColor(kv[1])] = true; }); return; }
        if (!rule.attrs[q]) {
          var why = /^data-/.test(q) || HARMLESS_ATTR[q] ? 'harmless' : q === 'opacity' ? 'opacity' : /^(clip-path|mask|filter)$/.test(q) ? 'clip' : /^(gradientTransform|spreadMethod|fx|fy|fr)$/.test(q) ? 'gradient' : q === 'class' ? 'class' : 'unknown';
          C.add('fix', 'attr.forbidden', q, { el: name, why: why }, a.line);
          return;
        }
        var en = ENUMS[q];
        if (en) {
          var ok = Array.isArray(en) ? en.indexOf(v.trim()) >= 0 : new RegExp('^(?:' + en.pattern + ')$').test(v);
          if (!ok && q !== 'version' && q !== 'baseProfile') C.add('fix', 'attr.value', q, { el: name, v: v, allowed: Array.isArray(en) ? en.join(', ') : 'none | xMidYMid [meet]' }, a.line);
        }
        if ((q === 'fill' || q === 'stroke' || q === 'stop-color' || q === 'solid-color' || q === 'color') && isColor(v)) colors[normColor(v)] = true;
      });
    }, 0);
    // <style>: count colors inside it too, so a CSS-styled logo is not called one-colored.
    walk(r, function (el) { if (el.local === 'style') { var css = textOf(el); (css.match(/(fill|stroke|stop-color)\s*:\s*([^;}]+)/gi) || []).forEach(function (d) { var v = d.split(':')[1]; if (isColor(v)) colors[normColor(v)] = true; }); } });
    C.list.forEach(function (x) { F.push(x); });
    res.info.editors = Object.keys(editors);

    // Size and shape (Gmail).
    var vb = viewBoxOf(r), w = attr(r, 'width'), h = attr(r, 'height'), wn = num(w), hn = num(h);
    res.info.viewBox = vb; res.info.width = wn; res.info.height = hn;
    if (vb && vb.bad) F.push(f('fix', 'dim.badviewbox', { v: vb.bad }));
    if (w == null || h == null) F.push(f('fix', 'dim.missing', { vb: vb && !vb.bad ? 'viewBox: ' + vb.w + ' × ' + vb.h + '.' : '' }));
    else if (wn == null || hn == null) F.push(f('fix', 'dim.relative', { w: w, h: h }));
    else {
      if (wn < GMAIL_MIN || hn < GMAIL_MIN) F.push(f('fix', 'dim.small', { w: wn, h: hn }));
      if (Math.abs(wn - hn) > 0.5) F.push(f('check', 'dim.notsquare', { w: wn, h: hn }));
      else if (wn >= GMAIL_MIN) F.push(f('ok', 'dim.ok', { w: wn, h: hn }));
    }
    if (!vb) F.push(f('check', 'dim.noviewbox'));
    else if (!vb.bad) {
      if (Math.abs(vb.w - vb.h) / Math.max(vb.w, vb.h) > 0.01 && (wn == null || Math.abs(wn - hn) <= 0.5)) F.push(f('check', 'dim.vbnotsquare', { w: vb.w, h: vb.h }));
      if (wn && hn && Math.abs(wn / hn - vb.w / vb.h) > 0.01) F.push(f('check', 'dim.ratio'));
    }
    res.info.bytes = bytes;
    if (bytes > SIZE_MAX) F.push(f('check', 'size.big', { kb: (bytes / 1024).toFixed(1) }));
    else F.push(f('ok', 'size.ok', { kb: (bytes / 1024).toFixed(1) }));
    if (doc.comments) F.push(f('info', 'size.comments', { n: doc.comments, b: doc.commentBytes }));

    // Colors, text, background.
    var nColors = Object.keys(colors).length + (gradients ? 1 : 0);
    var anyFill = Object.keys(colors).length > 0;
    if (!anyFill && !gradients && drawn.length) nColors = 1; // everything in the default black
    res.info.colors = Object.keys(colors);
    if (nColors < 2) F.push(f('check', nColors ? 'color.one' : 'color.none', { n: nColors }));
    if (texts) F.push(f('check', 'text.present', { n: texts }));
    var bg = drawn[0];
    if (bg && vb && !vb.bad) {
      var full = false;
      if (bg.local === 'rect') {
        var bx = num(attr(bg, 'x')) || 0, by = num(attr(bg, 'y')) || 0, bw = num(attr(bg, 'width')), bh = num(attr(bg, 'height'));
        full = bw != null && bh != null && bx <= vb.x + vb.w * 0.02 && by <= vb.y + vb.h * 0.02 && bw >= vb.w * 0.95 && bh >= vb.h * 0.95;
      } else if (bg.local === 'circle') {
        var cr = num(attr(bg, 'r'));
        full = cr != null && cr * 2 >= Math.min(vb.w, vb.h) * 0.95;
      }
      var fill = attr(bg, 'fill');
      if (attr(bg, 'transform')) full = false;
      if (full && fill && low(fill) === 'none') full = false;
      if (!full) F.push(f('check', 'bg.transparent'));
    }
    // Overall structure verdict when nothing structural is wrong.
    if (!F.some(function (x) { return x.level === 'fix' && /^(root|title|el|attr|doc|xml)\./.test(x.key); })) F.push(f('ok', 'profile.ok', { title: res.info.title || '' }));
    return res;
  }

  // ---------------------------------------------------------------------------
  // 6. Repair: only changes that cannot alter what is drawn, plus moving CSS
  //    into attributes. Everything else is left for a person and listed.
  // ---------------------------------------------------------------------------
  function repair(input, opts) {
    opts = opts || {};
    var a = analyzeSvg(input);
    if (!a.doc) return { ok: false, analysis: a, changes: [], svg: null };
    var doc = a.doc, r = doc.root, changes = [];
    function did(key, vars) { changes.push({ key: key, vars: vars || {} }); }
    if (r.local !== 'svg') return { ok: false, analysis: a, changes: [], svg: null };

    // Prolog: comments, stylesheet PIs, DOCTYPE (unless it declares entities we would lose).
    var nComments = 0;
    function strip(list) { return list.filter(function (n) { if (n.type === 'comment') { nComments++; return false; } if (n.type === 'pi') return false; return true; }); }
    doc.before = strip(doc.before); doc.after = strip(doc.after);
    var removedPI = doc.pis.length; doc.pis = [];
    if (doc.doctype && !doc.entities.length) { doc.doctype = null; did('rep.doctype'); }

    // Element pass.
    var inlined = 0, styleDropped = {}, editorsRemoved = 0, metaRemoved = 0;
    // a) <style> with only simple class rules -> attributes.
    var rules = [], styleOk = true, styleEls = [];
    walk(r, function (el) { if (el.local === 'style' && el.ns === SVG_NS) styleEls.push(el); });
    styleEls.forEach(function (st) {
      var css = textOf(st).replace(/\/\*[\s\S]*?\*\//g, '');
      var re = /([^{}]+)\{([^{}]*)\}/g, m, consumed = '';
      while ((m = re.exec(css))) {
        consumed += m[0];
        var sels = m[1].split(',').map(function (x) { return x.trim(); });
        if (!sels.every(function (x) { return /^\.[A-Za-z_][\w-]*$/.test(x); })) { styleOk = false; continue; }
        var decls = parseStyle(m[2]);
        sels.forEach(function (x) { rules.push({ cls: x.slice(1), decls: decls }); });
      }
      if (/@/.test(css) || css.replace(re, '').trim()) styleOk = false;
    });
    function applyDecls(el, decls) {
      var rule = ALLOWED[el.local]; if (!rule) return;
      decls.forEach(function (kv) {
        var k = kv[0], v = kv[1];
        if (k === 'opacity') {
          if (rule.attrs['fill-opacity']) { setAttr(el, 'fill-opacity', v); if (attr(el, 'stroke') && rule.attrs['stroke-opacity']) setAttr(el, 'stroke-opacity', v); did('rep.opacity', { el: el.local }); }
          return;
        }
        if (rule.attrs[k] && k !== 'id' && k !== 'class') setAttr(el, k, v);
        else styleDropped[k] = true;
      });
    }
    if (styleEls.length && styleOk) {
      walk(r, function (el) {
        var cls = attr(el, 'class'); if (!cls) return;
        var mine = cls.split(/\s+/);
        rules.forEach(function (ru) { if (mine.indexOf(ru.cls) >= 0) { applyDecls(el, ru.decls); inlined++; } });
        delAttr(el, 'class');
      });
      styleEls.forEach(function (st) {
        var par = st.parent; par.children = par.children.filter(function (c) { return c !== st; });
        if (par.local === 'defs' && !elKids(par).length && par.parent) par.parent.children = par.parent.children.filter(function (c) { return c !== par; });
      });
      did('rep.css', { n: rules.length });
    }
    // b) per-element cleanup.
    walk(r, function (el) {
      el.children = el.children.filter(function (c) {
        if (c.type === 'comment') { nComments++; return false; }
        if (c.type === 'pi') return false;
        if (c.type === 'el' && c.ns !== SVG_NS && EDITOR_NS[c.ns]) { editorsRemoved++; return false; }
        if (c.type === 'el' && c.local === 'metadata' && elKids(c).length) { metaRemoved++; return false; }
        return true;
      });
      var st = attr(el, 'style');
      if (st != null && ALLOWED[el.local]) { delAttr(el, 'style'); applyDecls(el, parseStyle(st)); did('rep.styleattr'); }
      el.attrs = el.attrs.filter(function (at) {
        if (at.ns === 'xmlns' && at.qname !== 'xmlns' && EDITOR_NS[at.value]) return false;
        if (at.prefix && at.prefix !== 'xml' && at.prefix !== 'xmlns' && EDITOR_NS[at.ns]) { editorsRemoved++; return false; }
        if (/^data-/.test(at.qname) || HARMLESS_ATTR[at.qname] === 1) { did('rep.harmless', { name: at.qname }); return false; }
        return true;
      });
    });
    if (nComments) did('rep.comments', { n: nComments });
    if (removedPI) did('rep.pi');
    if (editorsRemoved) did('rep.editor', { n: editorsRemoved });
    if (metaRemoved) did('rep.metadata');
    if (Object.keys(styleDropped).length) did('rep.cssdropped', { names: Object.keys(styleDropped).join(', ') });

    // Root.
    if (attr(r, 'xmlns') !== SVG_NS && r.qname === 'svg') { setAttr(r, 'xmlns', SVG_NS); did('rep.ns'); }
    if (attr(r, 'version') !== '1.2') { setAttr(r, 'version', '1.2', 'xmlns'); did('rep.version'); }
    if (attr(r, 'baseProfile') !== 'tiny-ps') { setAttr(r, 'baseProfile', 'tiny-ps', 'version'); did('rep.profile'); }
    if (attr(r, 'x') != null || attr(r, 'y') != null) { delAttr(r, 'x'); delAttr(r, 'y'); did('rep.xy'); }
    Object.keys(ROOT_SHOULD_NOT).forEach(function (k) { var v = attr(r, k); if (v != null && v !== ROOT_SHOULD_NOT[k]) { delAttr(r, k); did('rep.shouldnot', { name: k }); } });

    // Size: square viewBox and missing, relative or small width/height.
    var vb = viewBoxOf(r), wn = num(attr(r, 'width')), hn = num(attr(r, 'height'));
    if (!vb && wn && hn) { setAttr(r, 'viewBox', '0 0 ' + wn + ' ' + hn); vb = viewBoxOf(r); did('rep.viewbox'); }
    if (vb && !vb.bad && Math.abs(vb.w - vb.h) / Math.max(vb.w, vb.h) <= 0.01) {
      var need = wn == null || hn == null || wn < GMAIL_MIN || hn < GMAIL_MIN || Math.abs(wn - hn) > 0.5;
      if (need) {
        var side = Math.max(GMAIL_MIN, Math.round(Math.min(vb.w, 4096)));
        setAttr(r, 'width', String(side)); setAttr(r, 'height', String(side)); did('rep.size', { n: side });
      }
    }

    // Title first, once, non-empty; desc.
    var name = (opts.title || '').trim();
    var titles = elKids(r).filter(function (c) { return c.local === 'title' && c.ns === SVG_NS; });
    var keep = titles[0] || null;
    if (keep && !textOf(keep).trim()) keep = null;
    titles.forEach(function (t) { if (t !== keep) { r.children = r.children.filter(function (c) { return c !== t; }); } });
    walk(r, function (el) { if (el !== r) el.children = el.children.filter(function (c) { return !(c.type === 'el' && c.local === 'title'); }); });
    if (!keep && name) { keep = { type: 'el', qname: 'title', local: 'title', ns: SVG_NS, attrs: [], children: [{ type: 'text', value: name.slice(0, TITLE_MAX) }], parent: r }; did('rep.titleadd', { t: name.slice(0, TITLE_MAX) }); }
    else if (keep && name && textOf(keep).trim() !== name) { keep.children = [{ type: 'text', value: name.slice(0, TITLE_MAX) }]; did('rep.titleset', { t: name.slice(0, TITLE_MAX) }); }
    if (keep) {
      var others = r.children.filter(function (c) { return c !== keep; });
      var lead = others.length && others[0].type === 'text' && !others[0].value.trim() ? [others.shift()] : [];
      if (r.children.filter(function (c) { return c.type === 'el'; })[0] !== keep) did('rep.titlemove');
      r.children = lead.concat([keep, { type: 'text', value: '\n' }]).concat(others);
    }
    var descs = elKids(r).filter(function (c) { return c.local === 'desc' && c.ns === SVG_NS; });
    descs.forEach(function (d) { if (!textOf(d).trim()) { r.children = r.children.filter(function (c) { return c !== d; }); did('rep.descempty'); } });
    var descText = (opts.desc || '').trim();
    if (!elKids(r).some(function (c) { return c.local === 'desc'; }) && (descText || (keep && textOf(keep).trim()))) {
      var dt = descText || (opts.lang === 'es' ? 'Logo de ' : 'Logo of ') + textOf(keep).trim();
      var d = { type: 'el', qname: 'desc', local: 'desc', ns: SVG_NS, attrs: [], children: [{ type: 'text', value: dt }], parent: r };
      var at = keep ? r.children.indexOf(keep) + 1 : 0;
      r.children.splice(at + (keep ? 1 : 0), 0, d, { type: 'text', value: '\n' }); did('rep.descadd', { t: dt });
    }
    // Drop blank text left by removed nodes, lightly.
    walk(r, function (el) {
      var out = [];
      el.children.forEach(function (c) { if (c.type === 'text' && !c.value.trim() && out.length && out[out.length - 1].type === 'text' && !out[out.length - 1].value.trim()) return; out.push(c); });
      el.children = out;
    });
    var svg = serialize(doc);
    var after = analyzeSvg(svg);
    return { ok: true, svg: svg, changes: changes, before: a, analysis: after };
  }

  // ---------------------------------------------------------------------------
  // 7. Certificates (PEM): the VMC or CMC file Gmail reads from a=. RFC 3709
  //    logotypes carry the SVG as a data: URI, normally gzip-compressed.
  // ---------------------------------------------------------------------------
  function derRead(b, p) {
    if (p + 2 > b.length) return null;
    var tag = b[p], len = b[p + 1], hl = 2;
    if (len & 0x80) { var n = len & 0x7f; if (n < 1 || n > 4 || p + 2 + n > b.length) return null; len = 0; for (var k = 0; k < n; k++) len = len * 256 + b[p + 2 + k]; hl = 2 + n; }
    if (p + hl + len > b.length) return null;
    return { tag: tag, start: p + hl, end: p + hl + len, next: p + hl + len };
  }
  function derTime(b, node) {
    var s = latin1(b, node.start, node.end), y, rest;
    if (node.tag === 0x17) { y = parseInt(s.slice(0, 2), 10); y += y < 50 ? 2000 : 1900; rest = s.slice(2); }
    else if (node.tag === 0x18) { y = parseInt(s.slice(0, 4), 10); rest = s.slice(4); }
    else return null;
    var d = Date.UTC(y, parseInt(rest.slice(0, 2), 10) - 1, parseInt(rest.slice(2, 4), 10), parseInt(rest.slice(4, 6), 10), parseInt(rest.slice(6, 8), 10), parseInt(rest.slice(8, 10) || '0', 10));
    return isFinite(d) ? new Date(d) : null;
  }
  // Certificate ::= SEQUENCE { tbsCertificate SEQUENCE { [0] version?, serial, sigAlg, issuer, validity SEQUENCE {notBefore, notAfter}, subject, ... } }
  function certInfo(der) {
    var c = derRead(der, 0); if (!c || c.tag !== 0x30) return null;
    var tbs = derRead(der, c.start); if (!tbs || tbs.tag !== 0x30) return null;
    var p = tbs.start, el = derRead(der, p);
    if (el && el.tag === 0xa0) { p = el.next; }
    var serial = derRead(der, p); if (!serial) return null;
    var alg = derRead(der, serial.next); if (!alg) return null;
    var issuer = derRead(der, alg.next); if (!issuer) return null;
    var validity = derRead(der, issuer.next); if (!validity || validity.tag !== 0x30) return null;
    var nb = derRead(der, validity.start), na = nb && derRead(der, nb.next);
    var subject = derRead(der, validity.next);
    return { notBefore: nb && derTime(der, nb), notAfter: na && derTime(der, na), subjectCN: subject ? cnOf(der, subject) : null, issuerCN: cnOf(der, issuer) };
  }
  // The common name (2.5.4.3) or organization (2.5.4.10) inside a Name.
  function cnOf(der, name) {
    var found = { cn: null, o: null };
    (function scan(start, end) {
      var p = start;
      while (p < end) {
        var n = derRead(der, p); if (!n) return;
        if (n.tag === 0x06 && n.end - n.start === 3 && der[n.start] === 0x55 && der[n.start + 1] === 0x04 && (der[n.start + 2] === 3 || der[n.start + 2] === 10)) {
          var v = derRead(der, n.next);
          if (v) { var s = utf8(der.subarray(v.start, v.end)); if (der[n.start + 2] === 3 && !found.cn) found.cn = s; if (der[n.start + 2] === 10 && !found.o) found.o = s; }
        }
        if (n.tag === 0x30 || n.tag === 0x31) scan(n.start, n.end);
        p = n.next;
      }
    })(name.start, name.end);
    return found.cn || found.o;
  }
  function findLogo(der) {
    var s = latin1(der, 0, der.length);
    var m = /data:image\/svg\+xml(;[\w=.-]+)*;base64,([A-Za-z0-9+/=]+)/.exec(s);
    if (!m) return null;
    var bytes = b64decode(m[2]), gz = isGzip(bytes);
    try { if (gz) bytes = gunzip(bytes); } catch (e) { return { error: e.code }; }
    return { svg: utf8(bytes), gz: gz, bytes: bytes.length };
  }
  function analyzePem(text, opts) {
    opts = opts || {};
    var now = opts.now ? new Date(opts.now) : new Date();
    var res = { findings: [], certs: [], logo: null, logoAnalysis: null }, F = res.findings;
    var blocks = [], re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g, m;
    while ((m = re.exec(text))) blocks.push({ type: m[1], body: m[2] });
    if (blocks.some(function (b) { return /PRIVATE KEY/.test(b.type); })) F.push(f('fix', 'pem.key'));
    var certs = blocks.filter(function (b) { return b.type === 'CERTIFICATE'; });
    if (!certs.length) { F.push(f('fix', 'pem.none')); return res; }
    var logoAt = -1;
    certs.forEach(function (b, i) {
      var der = b64decode(b.body), info = certInfo(der) || {};
      var logo = findLogo(der);
      info.n = i + 1; info.hasLogo = !!(logo && logo.svg);
      res.certs.push(info);
      if (logo && logo.svg && logoAt < 0) { logoAt = i; res.logo = logo; }
      if (logo && logo.error) F.push(f('fix', 'pem.logobroken', { n: i + 1 }));
      var label = info.subjectCN || '';
      if (info.notAfter) {
        var days = Math.floor((info.notAfter - now) / 86400000);
        var date = info.notAfter.toISOString().slice(0, 10);
        if (days < 0) F.push(f('fix', 'pem.expired', { n: i + 1, date: date, cn: label }));
        else if (days < 30) F.push(f('check', 'pem.soon', { n: i + 1, date: date, days: days, cn: label }));
        else F.push(f('ok', 'pem.valid', { n: i + 1, date: date, cn: label }));
        if (info.notBefore && info.notBefore > now) F.push(f('fix', 'pem.notyet', { n: i + 1, date: info.notBefore.toISOString().slice(0, 10) }));
      } else F.push(f('check', 'pem.unreadable', { n: i + 1 }));
    });
    if (logoAt < 0) F.push(f('fix', 'pem.nologo'));
    else if (logoAt > 0) F.push(f('fix', 'pem.order', { n: logoAt + 1 }));
    else F.push(f('info', 'pem.logo', { kb: (res.logo.bytes / 1024).toFixed(1), gz: res.logo.gz ? 'gzip' : 'plain' }));
    if (certs.length === 1) F.push(f('check', 'pem.one'));
    if (res.logo && res.logo.svg) res.logoAnalysis = analyzeSvg(res.logo.svg);
    return res;
  }

  // ---------------------------------------------------------------------------
  // 8. DNS: the BIMI assertion record and the DMARC policy it depends on
  //    (draft-brand-indicators-for-message-identification-15, section 7.x;
  //    DMARC tags per RFC 9989).
  // ---------------------------------------------------------------------------
  function tags(rec) {
    var out = {}, order = [];
    String(rec).split(';').forEach(function (p) {
      var c = p.indexOf('='); if (c < 0) { if (p.trim()) order.push({ bad: p.trim() }); return; }
      var k = p.slice(0, c).trim().toLowerCase(), v = p.slice(c + 1).trim();
      if (!(k in out)) out[k] = v; order.push(k);
    });
    return { map: out, order: order };
  }
  function analyzeBimi(records, name) {
    var F = [], recs = (records || []).filter(function (r) { return /^\s*v\s*=\s*bimi1/i.test(r); });
    var others = (records || []).filter(function (r) { return !/^\s*v\s*=\s*bimi1/i.test(r) && /bimi/i.test(r); });
    if (!recs.length) { F.push(f(others.length ? 'fix' : 'check', others.length ? 'bimi.badversion' : 'bimi.none', { name: name })); return F; }
    if (recs.length > 1) F.push(f('fix', 'bimi.many', { n: recs.length }));
    var t = tags(recs[0]);
    if (t.order[0] !== 'v' || !/^BIMI1$/.test(t.map.v)) F.push(f('fix', 'bimi.badversion', { name: name }));
    var l = t.map.l, a = t.map.a;
    if (l === undefined) F.push(f('fix', 'bimi.nol'));
    if (!l && !a) { F.push(f('info', 'bimi.declined')); return F; }
    if (l && !/^https:\/\/[^\s/]+\.[^\s/]+\//i.test(l)) F.push(f('fix', 'bimi.lhttps', { v: l }));
    if (a && !/^https:\/\/[^\s/]+\.[^\s/]+\//i.test(a)) F.push(f('fix', 'bimi.ahttps', { v: a }));
    if (!a) F.push(f('check', 'bimi.noa'));
    if (l && /\.svgz$/i.test(l)) F.push(f('check', 'in.svgz'));
    if (l && !/\.svgz?(\?|$)/i.test(l)) F.push(f('info', 'bimi.lext', { v: l }));
    if (t.map.avp && !/^(brand|personal)$/i.test(t.map.avp)) F.push(f('fix', 'bimi.avp', { v: t.map.avp }));
    if (!F.some(function (x) { return x.level === 'fix'; })) F.push(f('ok', 'bimi.ok', { l: l || '-', a: a || '-' }));
    return F;
  }
  function analyzeDmarc(records, name, isOrg) {
    var F = [], recs = (records || []).filter(function (r) { return /^\s*v\s*=\s*DMARC1/i.test(r); });
    if (!recs.length) { F.push(f('fix', 'dmarc.none', { name: name })); return F; }
    if (recs.length > 1) { F.push(f('fix', 'dmarc.many', { name: name, n: recs.length })); return F; }
    var t = tags(recs[0]).map, p = low(t.p), sp = low(t.sp), pct = t.pct;
    if (p === 'none' || !p) F.push(f('fix', 'dmarc.pnone', { name: name, p: p || '-' }));
    else if (p !== 'quarantine' && p !== 'reject') F.push(f('fix', 'dmarc.pbad', { name: name, p: p }));
    if (sp === 'none') F.push(f('fix', 'dmarc.spnone', { name: name }));
    if (pct != null && pct !== '100' && p === 'quarantine') F.push(f('fix', 'dmarc.pct', { name: name, pct: pct }));
    else if (pct != null && pct !== '100') F.push(f('check', 'dmarc.pct', { name: name, pct: pct }));
    if (low(t.t) === 'y') F.push(f('check', 'dmarc.testing', { name: name }));
    if (!F.length) F.push(f('ok', 'dmarc.ok', { name: name, p: p, org: isOrg ? 'org' : '' }));
    return F;
  }
  // Organizational domain, roughly: the last two labels, or three under a
  // common two-level public suffix. Good enough to know which DMARC to read.
  var SLD = /\.(co|com|net|org|gob|gov|edu|ac|or|ne|go)\.[a-z]{2}$/i;
  function orgDomain(d) { var p = d.split('.'); return SLD.test(d) && p.length > 3 ? p.slice(-3).join('.') : p.length > 2 && !SLD.test(d) ? p.slice(-2).join('.') : d; }

  function readQuoted(text) {
    var out = [], i = 0, s = String(text);
    while (i < s.length) {
      if (s[i] !== '"') { i++; continue; }
      var buf = '', j = i + 1;
      while (j < s.length && s[j] !== '"') { if (s[j] === '\\' && j + 1 < s.length) { var d = s.slice(j + 1, j + 4); if (/^\d{3}$/.test(d)) { buf += String.fromCharCode(parseInt(d, 10)); j += 4; continue; } buf += s[j + 1]; j += 2; continue; } buf += s[j++]; }
      out.push(buf); i = j + 1;
    }
    return out;
  }
  var RESOLVERS = [
    { id: 'cloudflare', url: function (n) { return 'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(n) + '&type=TXT'; }, headers: { accept: 'application/dns-json' } },
    { id: 'google', url: function (n) { return 'https://dns.google/resolve?name=' + encodeURIComponent(n) + '&type=TXT'; }, headers: {} }
  ];
  function txt(name, fetchFn) {
    var i = 0;
    function next(lastErr) {
      if (i >= RESOLVERS.length) return Promise.resolve({ name: name, error: String(lastErr || 'no resolver answered'), records: [] });
      var r = RESOLVERS[i++];
      return fetchFn(r.url(name), { headers: r.headers }).then(function (resp) { if (!resp.ok) throw new Error('HTTP ' + resp.status); return resp.json(); })
        .then(function (j) {
          if (!j || (j.Status !== 0 && j.Status !== 3)) throw new Error('DNS status ' + (j && j.Status));
          var recs = (j.Answer || []).filter(function (x) { return x.type === 16; }).map(function (x) { var d = String(x.data); return /^\s*"/.test(d) ? readQuoted(d).join('') : d; });
          return { name: name, records: recs, resolver: r.id };
        }, function (e) { return next(e && e.message); });
    }
    return next();
  }
  function cleanDomain(d) { return low(d).replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, '').replace(/^.*@/, ''); }
  function validName(d) { return d.indexOf('.') > 0 && d.split('.').every(function (s) { return /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?$/i.test(s); }); }
  function lookup(domain, fetchFn, opts) {
    opts = opts || {};
    var d = cleanDomain(domain), sel = low(opts.selector || 'default');
    if (!validName(d) || !/^[a-z0-9_-]+$/.test(sel)) return Promise.resolve({ error: 'invalid domain', domain: d, findings: [f('fix', 'dns.invalid', { name: domain })] });
    var org = orgDomain(d), bimiName = sel + '._bimi.' + d;
    var jobs = [txt(bimiName, fetchFn), txt('_dmarc.' + d, fetchFn)];
    if (org !== d) jobs.push(txt('_dmarc.' + org, fetchFn));
    return Promise.all(jobs).then(function (rs) {
      var out = { domain: d, org: org, bimi: rs[0], dmarc: rs[1], orgDmarc: rs[2] || null, findings: [] };
      rs.forEach(function (x) { if (x.error) out.findings.push(f('check', 'dns.error', { name: x.name, msg: x.error })); });
      var bimiF = analyzeBimi(rs[0].records, bimiName);
      // BIMI falls back to the organizational domain's record when a subdomain has none.
      if (org !== d && !rs[0].records.length) out.findings.push(f('info', 'bimi.orgfallback', { org: org }));
      out.findings = out.findings.concat(bimiF);
      if (rs[1].records.length || org === d) out.findings = out.findings.concat(analyzeDmarc(rs[1].records, '_dmarc.' + d));
      if (rs[2]) out.findings = out.findings.concat(analyzeDmarc(rs[2].records, '_dmarc.' + org, true));
      var t = tags((rs[0].records.filter(function (r) { return /^\s*v\s*=\s*bimi1/i.test(r); })[0]) || '').map;
      out.l = t.l || null; out.a = t.a || null;
      return out;
    });
  }

  // ---------------------------------------------------------------------------
  // 9. One entry point: whatever was pasted or dropped.
  // ---------------------------------------------------------------------------
  function check(input, opts) {
    opts = opts || {};
    var sn = sniff(input);
    if (sn.kind === 'pem' || sn.kind === 'der') {
      var pemText = sn.kind === 'der' ? '-----BEGIN CERTIFICATE-----\n' + bytesToB64(toBytes(input)) + '\n-----END CERTIFICATE-----' : sn.text;
      var p = analyzePem(pemText, opts);
      return { kind: 'pem', pem: p, findings: p.findings, logo: p.logoAnalysis };
    }
    if (sn.kind === 'record') {
      var isBimi = /^v\s*=\s*BIMI1/i.test(sn.text);
      var rf = isBimi ? analyzeBimi([sn.text], '') : analyzeDmarc([sn.text], '');
      return { kind: 'record', findings: rf };
    }
    var a = analyzeSvg(input, opts);
    return { kind: 'svg', svg: a, findings: a.findings };
  }
  function bytesToB64(b) { var s = ''; for (var i = 0; i < b.length; i += 3) { var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0); s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '='); } return s; }
  function verdictOf(list) { return list.some(function (x) { return x.level === 'fix'; }) ? 'fix' : list.some(function (x) { return x.level === 'check'; }) ? 'check' : 'ok'; }

  // ---------------------------------------------------------------------------
  // 10. Words (English and Spanish). Each finding: [title, what it means, fix].
  // ---------------------------------------------------------------------------
  var T = {
    en: {
      'lv.fix': 'FIX', 'lv.check': 'CHECK', 'lv.ok': 'OK', 'lv.info': 'INFO', fixlabel: 'Fix', seen: 'Seen {count}×, first at line {line}', line1: 'Line {line}', pasted: 'pasted record', inel: 'in', changes: 'What the repair changed',
      'verdict.fix': 'Gmail will not show this logo yet: something must be fixed', 'verdict.check': 'Valid, with something to review', 'verdict.ok': 'Ready: nothing to fix',
      'in.empty': ['Nothing to read', 'Paste the SVG logo, drop the .svg or .pem file, or type your domain.'],
      'in.toobig': ['The file is too big to be a logo', 'More than 4 MB. A BIMI logo should be under 32 KB.'],
      'in.badgz': ['The compressed file is damaged', 'It starts like gzip (.svgz) but does not decompress.', 'Export the logo again as a plain .svg.'],
      'in.bitmap': ['This is a {format} picture, not a vector logo', 'BIMI only accepts SVG in the SVG Tiny PS profile. A bitmap saved with an .svg name, or wrapped inside an SVG, is refused.', 'Ask your designer for the vector original (AI, EPS, PDF or SVG) and export it as SVG Tiny 1.2.'],
      'in.html': ['This is a web page, not an SVG', 'You probably saved the page that shows the logo instead of the logo file.', 'Open the logo address directly and save that file, or export it again from the design program.'],
      'in.unknown': ['This does not look like an SVG, a certificate or a record', 'An SVG starts with <svg or <?xml; a certificate with -----BEGIN CERTIFICATE-----; a record with v=BIMI1 or v=DMARC1.'],
      'in.svgz': ['Compressed SVG (.svgz)', 'The BIMI draft allows SVGZ, but Google\'s steps say to save as plain SVG, not "SVG Compressed".', 'Publish the plain .svg.'],
      'xml.broken': ['The file is broken at line {line}', 'The XML cannot be read: {why}. Mail providers refuse a logo they cannot parse.', 'Open it in a text editor at that line, or export it again.'],
      'doc.entities': ['The DOCTYPE declares entities', 'Entity declarations are how "billion laughs" files exhaust a parser. Strict validators refuse them, and so does this tool: they are never expanded here.', 'Delete the <!DOCTYPE ...> block and write the text directly.'],
      'doc.doctype': ['A DOCTYPE line is present', 'Illustrator and others add an SVG 1.1 DOCTYPE. The profile does not need it and it points to an outside DTD.', 'Delete the <!DOCTYPE ...> line (the repair does it).'],
      'doc.undefent': ['Unknown entity &{name};', 'Only &lt; &gt; &amp; &quot; &apos; and numeric references exist without a DOCTYPE.', 'Replace it with the character itself.'],
      'doc.stylesheet': ['An <?xml-stylesheet?> instruction loads an outside style sheet', 'Outside references are not allowed in SVG Tiny PS.', 'Delete that line (the repair does it).'],
      'root.notsvg': ['The root element is <{name}>, not <svg>', 'A BIMI logo is a single <svg> document.'],
      'root.ns': ['The <svg> element is not in the SVG namespace', 'It needs xmlns="http://www.w3.org/2000/svg". Without it, the file is plain XML to a validator.', 'Add xmlns="http://www.w3.org/2000/svg" to <svg> (the repair does it).'],
      'root.version': ['version="{v}" must be "1.2"', 'SVG Tiny PS is a profile of SVG Tiny 1.2; the schema accepts only version="1.2".', 'Set version="1.2" (the repair does it).'],
      'root.noversion': ['No version attribute on <svg>', 'SVG Tiny PS is a profile of SVG Tiny 1.2; the schema requires version="1.2".', 'Add version="1.2" (the repair does it).'],
      'root.noprofile': ['No baseProfile attribute on <svg>', 'The schema requires baseProfile="tiny-ps". It is the first thing validators read.', 'Add baseProfile="tiny-ps" (the repair does it).'],
      'color.none': ['No color found', 'The profile requires at least two colors when rendered, and nothing here draws in color.', 'Draw the logo with vector shapes in at least two colors.'],
      'root.profile': ['baseProfile="{v}" must be "tiny-ps"', 'This is the first thing validators read. Illustrator exports baseProfile="tiny"; Google\'s steps change it to tiny-ps.', 'Set baseProfile="tiny-ps" (the repair does it).'],
      'root.xy': ['x and y on the <svg> element (x={x}, y={y})', 'Illustrator adds them. The BIMI Group, Google and the schema all say to remove them. Careful: the "after" example on Google\'s own page still shows x="0px".', 'Delete x and y from <svg> (the repair does it).'],
      'root.shouldnot': ['{name}="{v}" is not allowed', 'The profile says {name} should not be present; if present it must be "{want}".', 'Delete it (the repair does it).'],
      'title.missing': ['No <title>', 'The profile requires one non-empty <title> right after <svg>, normally the company name.', 'Add <title>Your Company</title> as the first element (the repair does it if you give the name).'],
      'title.empty': ['The <title> is empty', 'Its content must not be empty.', 'Write the company name in it.'],
      'title.long': ['The title is long ({n} characters)', 'The profile says it should be at most 64 characters.', 'Shorten it to the company name.'],
      'title.notfirst': ['<title> is not the first element (the first is <{first}>)', 'The schema wants <title> before anything else inside <svg>; Google says it must come after <svg and before <g>.', 'Move it up (the repair does it).'],
      'title.many': ['{n} <title> elements', 'The title must occur only once under <svg>.', 'Keep one (the repair does it).'],
      'desc.missing': ['No <desc> (description)', 'Optional for the profile, but Gmail recommends it for accessibility.', 'Add <desc>Logo of Your Company</desc> after the title (the repair does it).'],
      'desc.empty': ['An empty <desc>', 'If present, its content must not be empty.', 'Write a short description or delete it (the repair deletes it).'],
      'el.editor': ['<{name}>: data from {prog}', 'Design programs leave their own elements in the file. They draw nothing, but the schema refuses any element outside SVG.', 'Remove them (the repair does it).'],
      'el.foreign': ['<{name}> from another vocabulary', 'Only SVG elements are allowed (namespace {ns}).', 'Remove it.'],
      'el.forbidden': ['<{name}> is not allowed in SVG Tiny PS', '{why}', ''],
      'el.nestedtitle': ['<title> inside <{parent}>', 'The only title allowed is the one directly under <svg>. Illustrator and Figma add titles to groups.', 'Remove it (the repair does it).'],
      'el.misplaced': ['<{name}> is not allowed inside <{parent}>', 'The schema lists which elements can go inside which (for example, <stop> only inside a gradient).', 'Move it or remove it in the design program and export again.'],
      'el.metadata': ['<metadata> with XML inside', 'The profile allows metadata as plain text only. Editors put RDF/Dublin Core blocks there.', 'Remove it (the repair does it).'],
      'attr.external': ['{name}= points outside the file', 'Outside references, including data: URIs with embedded pictures, are not allowed: the logo must be self-contained. Value: {v}', 'Replace the reference with vector shapes inside the file.'],
      'attr.event': ['{name}= is a script handler', 'Scripts and interactivity are not allowed.', 'Remove it.'],
      'attr.hrefext': ['A link to another file ({name})', 'Links and outside references are not allowed.', 'Remove the link; draw everything inside the file.'],
      'attr.xlink': ['xlink:href points inside the file', 'SVG Tiny 1.2 writes xlink:href, but the official BIMI schema lists only href without a prefix, so a strict validator may refuse it.', 'If a validator complains, replace <use xlink:href="#id"> with a copy of the shape, or write href="#id".'],
      'attr.editor': ['{name}: data from {prog}', 'Attributes in an editor\'s namespace draw nothing and are refused by the schema.', 'Remove them (the repair does it).'],
      'attr.foreign': ['{name} is not an SVG attribute', 'Attributes from other vocabularies are refused by the schema.', 'Remove it.'],
      'attr.style': ['style="..." attributes', 'The profile has no style attribute: colors must be written as attributes like fill="#123456".', 'The repair moves each property into an attribute.'],
      'attr.forbidden': ['{name}= is not allowed on these elements', '', ''],
      'attr.value': ['{name}="{v}" is not an allowed value', 'Allowed: {allowed}.', 'Change the value, or remove the attribute.'],
      'why.bitmap': 'Embedded pictures (bitmaps) are not allowed: the logo must be pure vector shapes. Fix: redraw the picture as vectors (in Illustrator: Image Trace, then expand).',
      'why.script': 'Scripts are not allowed. Fix: remove it.',
      'why.style': 'Style sheets are not in the profile. Fix: the repair moves simple class rules (.cls-1{fill:…}) into attributes; in Illustrator, choose "Presentation Attributes" when exporting.',
      'why.link': 'Links are not allowed. Fix: remove the <a> element and keep what is inside it.',
      'why.switch': 'Conditional content is not allowed. Fix: keep one version of the content.',
      'why.foreign': 'Embedded HTML or other documents are not allowed. Fix: remove it.',
      'why.anim': 'Animation is not allowed. Fix: remove it; keep the final frame.',
      'why.media': 'Audio and video are not allowed. Fix: remove it.',
      'why.interactive': 'Interactive elements are not allowed. Fix: remove it.',
      'why.filter': 'Filters (shadows, blurs) are not in the profile. Fix: flatten the effect into shapes in the design program (in Illustrator: Object > Expand Appearance).',
      'why.clip': 'Clipping paths and masks are not in the profile. Fix: in the design program, apply the clip (Pathfinder > Crop or Intersect) so only plain shapes remain.',
      'why.pattern': 'Patterns are not in the profile. Fix: expand the pattern into shapes.',
      'why.symbol': 'Symbols and markers are not in the profile. Fix: expand them into shapes.',
      'why.tspan': 'Text spans are not in the profile, and Gmail asks for no text at all. Fix: convert text to outlines (Create Outlines).',
      'why.font': 'Font definitions are only allowed in limited form; editors rarely produce it right. Fix: convert text to outlines.',
      'why.unknown': 'It is not one of the elements the official schema lists. Fix: remove it or export again as SVG Tiny 1.2.',
      'awhy.harmless': 'It does not change the drawing and the schema refuses it. Fix: the repair removes it.',
      'awhy.opacity': 'SVG Tiny PS has no opacity attribute, only fill-opacity and stroke-opacity. Fix: use fill-opacity (the repair converts it for single shapes).',
      'awhy.clip': 'Clipping, masks and filters are not in the profile. Fix: apply the effect in the design program so only plain shapes remain.',
      'awhy.gradient': 'Gradients in the profile cannot be transformed or use spreadMethod/focal points. Fix: simplify the gradient, or replace it with flat colors (often clearer at 96 pixels).',
      'awhy.class': 'class only means something with a style sheet, which the profile does not allow. Fix: the repair moves the styles into attributes.',
      'awhy.unknown': 'The official schema does not list it for this element. Fix: remove it, or export again as SVG Tiny 1.2.',
      'dim.badviewbox': ['viewBox="{v}" is not valid', 'It must be four numbers with positive width and height.'],
      'dim.missing': ['No width and height on <svg>', 'Gmail requires the size in absolute pixels, for example width="96" height="96". {vb}', 'Set width and height in pixels, equal and at least 96 (the repair does it when the viewBox is square).'],
      'dim.relative': ['Size in relative units (width="{w}" height="{h}")', 'Gmail requires absolute pixels and gives width="100%" as an example of what not to do.', 'Use pixels, at least 96 (the repair does it when the viewBox is square).'],
      'dim.small': ['Too small: {w} × {h}', 'Gmail requires at least 96 × 96 pixels.', 'Set width and height to 96 or more; the drawing scales (the repair does it when the viewBox is square).'],
      'dim.notsquare': ['Not square: {w} × {h}', 'Gmail shows the logo in a circle or a rounded square; the BIMI Group and Google recommend a centered square.', 'Put the logo on a square canvas with a solid background.'],
      'dim.ok': ['Size: {w} × {h} pixels, square', 'Meets Gmail\'s minimum of 96 pixels.'],
      'dim.noviewbox': ['No viewBox', 'Without viewBox the drawing does not scale cleanly to the small sizes mail apps use.', 'Add viewBox="0 0 width height".'],
      'dim.vbnotsquare': ['The drawing area is not square ({w} × {h})', 'The visible logo will be stretched or have empty bands.', 'Make the artboard square in the design program.'],
      'dim.ratio': ['width/height and viewBox have different proportions', 'The logo may be shifted or squeezed.', 'Make width/height match the viewBox proportions.'],
      'size.big': ['{kb} KB: over 32 KB', 'The profile and Gmail say the file should not exceed 32 KB. Big logos are usually traced bitmaps or carry editor data.', 'Run the repair, simplify paths, or remove hidden layers.'],
      'size.ok': ['{kb} KB', 'Under the 32 KB limit.'],
      'size.comments': ['{n} comments ({b} bytes)', 'Harmless but useless weight (the repair removes them).'],
      'color.one': ['Only {n} color found', 'The profile requires at least two colors when rendered. A logo in black only (or with no fill set) is refused.', 'Give the logo a solid background color, or a second color.'],
      'text.present': ['{n} text element(s)', 'Allowed by the profile, but Gmail says the file should not contain text: fonts render differently on each device.', 'Convert text to outlines (Illustrator: Type > Create Outlines).'],
      'bg.transparent': ['The background seems transparent', 'The first shape does not cover the whole canvas. Google warns that transparent backgrounds might not display as expected (dark mode, circles).', 'Add a full-size rectangle with a solid color as the first shape.'],
      'profile.ok': ['SVG Tiny PS structure is valid', 'version 1.2, baseProfile tiny-ps, title "{title}", and only elements and attributes the official schema allows.'],
      'pem.key': ['The file contains a PRIVATE KEY', 'The PEM you publish at a= is public. A private key in it gives anyone your certificate.', 'Remove the private key block now, publish only certificates, and ask your certificate authority whether to revoke and reissue.'],
      'pem.none': ['No certificate in the file', 'A VMC/CMC file has blocks that start with -----BEGIN CERTIFICATE-----.'],
      'pem.logobroken': ['The logo in certificate #{n} cannot be read', 'The embedded data does not decompress.', 'Ask your certificate authority for the file again.'],
      'pem.expired': ['Certificate #{n} expired on {date} {cn}', 'An expired certificate stops the logo and checkmark.', 'Renew it with your certificate authority and replace the file at the a= address.'],
      'pem.soon': ['Certificate #{n} expires in {days} days ({date}) {cn}', 'When it expires the logo disappears.', 'Start the renewal now.'],
      'pem.valid': ['Certificate #{n} valid until {date} {cn}', ''],
      'pem.notyet': ['Certificate #{n} is not valid until {date}', 'Mail providers will refuse it until then.'],
      'pem.unreadable': ['Certificate #{n}: dates not readable', 'The block is not a standard X.509 certificate.'],
      'pem.nologo': ['No logo inside the certificates', 'A VMC or CMC carries the logo itself (RFC 3709 logotype). This file may be a different kind of certificate, or a web (TLS) certificate.', 'Check you published the file your BIMI certificate authority sent.'],
      'pem.order': ['The logo is in certificate #{n}, not the first', 'Google says the order is: your certificate first, then intermediate, then root.', 'Put the certificate that carries the logo first.'],
      'pem.logo': ['Logo found inside the first certificate ({kb} KB, {gz})', 'It is checked below like any SVG.'],
      'pem.one': ['Only one certificate in the file', 'Google asks you to append the intermediate and root certificates, in order.', 'Add the chain your certificate authority gave you after your certificate.'],
      'bimi.none': ['No BIMI record at {name}', 'Without it, no mail provider looks for your logo.', 'Publish a TXT record there: v=BIMI1; l=https://…/logo.svg; a=https://…/certificate.pem'],
      'bimi.badversion': ['The BIMI record does not start with v=BIMI1', 'v= must be the first tag and exactly BIMI1, or the record is ignored ({name}).'],
      'bimi.many': ['{n} BIMI records at the same name', 'Receivers may ignore all of them.', 'Keep one.'],
      'bimi.nol': ['No l= tag', 'l= is required, even empty.'],
      'bimi.declined': ['The record declines BIMI (l= and a= empty)', 'This is an explicit "no logo" for this selector.'],
      'bimi.lhttps': ['l= is not an https address: {v}', 'The logo must be served over HTTPS.', 'Use https://… to the .svg file.'],
      'bimi.ahttps': ['a= is not an https address: {v}', 'The certificate must be served over HTTPS.'],
      'bimi.noa': ['No a= (certificate)', 'Without a VMC or CMC, Gmail and Apple Mail do not show the logo. Some other providers may.', 'Get a VMC (needs a registered trademark) or a CMC, and point a= to its .pem file.'],
      'bimi.lext': ['l= does not end in .svg: {v}', 'Not an error by itself, but check that the address returns the SVG file and not a web page.'],
      'bimi.avp': ['avp={v} is not valid', 'Allowed values: brand or personal.'],
      'bimi.ok': ['BIMI record found', 'l={l} · a={a}'],
      'bimi.orgfallback': ['No record on this subdomain: receivers then try {org}', 'BIMI falls back to the organizational domain.'],
      'dmarc.none': ['No DMARC record at {name}', 'BIMI requires DMARC with p=quarantine or p=reject.', 'Publish DMARC first (start with p=none to read reports, then move to quarantine).'],
      'dmarc.many': ['{n} DMARC records at {name}', 'Receivers then act as if there were none.', 'Keep one.'],
      'dmarc.pnone': ['DMARC ({name}) is p={p}: no logo', 'BIMI is not processed when the policy is p=none.', 'Move to p=quarantine or p=reject once your reports show all your senders pass.'],
      'dmarc.pbad': ['DMARC ({name}) has p={p}', 'Valid values are none, quarantine, reject.'],
      'dmarc.spnone': ['DMARC ({name}) has sp=none', 'BIMI is not processed for subdomains with sp=none.', 'Remove sp=none or set sp=quarantine.'],
      'dmarc.pct': ['DMARC ({name}) has pct={pct}', 'With p=quarantine, BIMI and Gmail require pct=100 (or no pct tag). RFC 9989 replaced pct with t=.', 'Remove pct or set pct=100.'],
      'dmarc.testing': ['DMARC ({name}) has t=y (test mode)', 'RFC 9989 test mode asks receivers not to apply the policy. The BIMI draft predates t=; expect providers to treat it like a weaker policy.', 'Remove t=y when you are ready.'],
      'dmarc.ok': ['DMARC ({name}): p={p}', 'Strong enough for BIMI.'],
      'dns.invalid': ['"{name}" is not a domain name', ''],
      'dns.error': ['Could not ask DNS for {name}', '{msg}'],
      'fetch.error': ['Could not download {url}', '{msg}'],
      'rep.doctype': 'Removed the DOCTYPE', 'rep.opacity': 'Converted opacity to fill-opacity/stroke-opacity on <{el}> (exact for single shapes; check overlapping groups)', 'rep.css': 'Moved {n} CSS class rule(s) into attributes and removed <style>', 'rep.styleattr': 'Moved style="..." properties into attributes', 'rep.harmless': 'Removed {name}', 'rep.comments': 'Removed {n} comment(s)', 'rep.pi': 'Removed processing instructions', 'rep.editor': 'Removed {n} editor element(s)/attribute(s)', 'rep.metadata': 'Removed <metadata> with XML inside', 'rep.cssdropped': 'Dropped CSS properties the profile does not have: {names} (check the result)', 'rep.ns': 'Added the SVG namespace', 'rep.version': 'Set version="1.2"', 'rep.profile': 'Set baseProfile="tiny-ps"', 'rep.xy': 'Removed x and y from <svg>', 'rep.shouldnot': 'Removed {name}', 'rep.viewbox': 'Added a viewBox from width and height', 'rep.size': 'Set width and height to {n} pixels', 'rep.titleadd': 'Added <title>{t}</title>', 'rep.titleset': 'Set the title to "{t}"', 'rep.titlemove': 'Moved <title> to the first position', 'rep.descempty': 'Removed an empty <desc>', 'rep.descadd': 'Added <desc>{t}</desc>'
    },
    es: {
      'lv.fix': 'ARREGLAR', 'lv.check': 'REVISAR', 'lv.ok': 'BIEN', 'lv.info': 'INFO', fixlabel: 'Arreglo', seen: 'Aparece {count} veces, la primera en la línea {line}', line1: 'Línea {line}', pasted: 'registro pegado', inel: 'en', changes: 'Qué cambió la reparación',
      'verdict.fix': 'Gmail todavía no mostrará este logo: hay algo que arreglar', 'verdict.check': 'Es válido, con algo que revisar', 'verdict.ok': 'Listo: nada que arreglar',
      'in.empty': ['No hay nada que leer', 'Pega el logo SVG, arrastra el archivo .svg o .pem, o escribe tu dominio.'],
      'in.toobig': ['El archivo es demasiado grande para un logo', 'Pasa de 4 MB. Un logo BIMI debería pesar menos de 32 KB.'],
      'in.badgz': ['El archivo comprimido está dañado', 'Empieza como gzip (.svgz) pero no se descomprime.', 'Exporta el logo de nuevo como .svg normal.'],
      'in.bitmap': ['Es una imagen {format}, no un logo vectorial', 'BIMI solo acepta SVG con el perfil SVG Tiny PS. Una imagen de píxeles guardada con nombre .svg, o metida dentro de un SVG, se rechaza.', 'Pide a tu diseñador el original vectorial (AI, EPS, PDF o SVG) y expórtalo como SVG Tiny 1.2.'],
      'in.html': ['Es una página web, no un SVG', 'Seguramente guardaste la página que muestra el logo en vez del archivo del logo.', 'Abre directamente la dirección del logo y guarda ese archivo, o expórtalo de nuevo desde el programa de diseño.'],
      'in.unknown': ['Esto no parece un SVG, un certificado ni un registro', 'Un SVG empieza con <svg o <?xml; un certificado con -----BEGIN CERTIFICATE-----; un registro con v=BIMI1 o v=DMARC1.'],
      'in.svgz': ['SVG comprimido (.svgz)', 'El borrador de BIMI permite SVGZ, pero los pasos de Google piden guardar como SVG normal, no «SVG comprimido».', 'Publica el .svg normal.'],
      'xml.broken': ['El archivo está roto en la línea {line}', 'No se puede leer el XML: {why}. Los proveedores de correo rechazan un logo que no pueden leer.', 'Ábrelo en un editor de texto en esa línea o expórtalo otra vez.'],
      'doc.entities': ['El DOCTYPE declara entidades', 'Las declaraciones de entidades son la forma en que los archivos «billion laughs» agotan a un lector XML. Los validadores estrictos las rechazan y esta herramienta tampoco las expande.', 'Borra el bloque <!DOCTYPE ...> y escribe el texto directamente.'],
      'doc.doctype': ['Hay una línea DOCTYPE', 'Illustrator y otros agregan un DOCTYPE de SVG 1.1. El perfil no lo necesita y apunta a un DTD externo.', 'Borra la línea <!DOCTYPE ...> (la reparación lo hace).'],
      'doc.undefent': ['Entidad desconocida &{name};', 'Sin DOCTYPE solo existen &lt; &gt; &amp; &quot; &apos; y las referencias numéricas.', 'Cámbiala por el carácter mismo.'],
      'doc.stylesheet': ['Una instrucción <?xml-stylesheet?> carga una hoja de estilos externa', 'SVG Tiny PS no permite referencias externas.', 'Borra esa línea (la reparación lo hace).'],
      'root.notsvg': ['El elemento raíz es <{name}>, no <svg>', 'Un logo BIMI es un único documento <svg>.'],
      'root.ns': ['El elemento <svg> no está en el espacio de nombres de SVG', 'Necesita xmlns="http://www.w3.org/2000/svg". Sin eso, para un validador es XML cualquiera.', 'Agrega xmlns="http://www.w3.org/2000/svg" a <svg> (la reparación lo hace).'],
      'root.version': ['version="{v}" debe ser "1.2"', 'SVG Tiny PS es un perfil de SVG Tiny 1.2; el esquema solo acepta version="1.2".', 'Pon version="1.2" (la reparación lo hace).'],
      'root.noversion': ['<svg> no tiene el atributo version', 'SVG Tiny PS es un perfil de SVG Tiny 1.2; el esquema exige version="1.2".', 'Agrega version="1.2" (la reparación lo hace).'],
      'root.noprofile': ['<svg> no tiene el atributo baseProfile', 'El esquema exige baseProfile="tiny-ps". Es lo primero que leen los validadores.', 'Agrega baseProfile="tiny-ps" (la reparación lo hace).'],
      'color.none': ['No se encontró ningún color', 'El perfil exige al menos dos colores al dibujarse, y aquí nada dibuja en color.', 'Dibuja el logo con formas vectoriales en al menos dos colores.'],
      'root.profile': ['baseProfile="{v}" debe ser "tiny-ps"', 'Es lo primero que leen los validadores. Illustrator exporta baseProfile="tiny"; los pasos de Google lo cambian a tiny-ps.', 'Pon baseProfile="tiny-ps" (la reparación lo hace).'],
      'root.xy': ['x e y en el elemento <svg> (x={x}, y={y})', 'Illustrator los agrega. BIMI Group, Google y el esquema piden quitarlos. Ojo: el ejemplo «después» de la propia página de Google todavía muestra x="0px".', 'Borra x e y de <svg> (la reparación lo hace).'],
      'root.shouldnot': ['{name}="{v}" no está permitido', 'El perfil dice que {name} no debería estar; si está, debe valer "{want}".', 'Bórralo (la reparación lo hace).'],
      'title.missing': ['Falta <title>', 'El perfil exige un <title> no vacío justo después de <svg>, normalmente el nombre de la empresa.', 'Agrega <title>Tu Empresa</title> como primer elemento (la reparación lo hace si le das el nombre).'],
      'title.empty': ['El <title> está vacío', 'Su contenido no puede estar vacío.', 'Escribe ahí el nombre de la empresa.'],
      'title.long': ['El título es largo ({n} caracteres)', 'El perfil dice que debería tener 64 caracteres como máximo.', 'Acórtalo al nombre de la empresa.'],
      'title.notfirst': ['<title> no es el primer elemento (el primero es <{first}>)', 'El esquema pide <title> antes que todo dentro de <svg>; Google dice que va después de <svg y antes de <g>.', 'Súbelo (la reparación lo hace).'],
      'title.many': ['{n} elementos <title>', 'El título debe aparecer una sola vez bajo <svg>.', 'Deja uno (la reparación lo hace).'],
      'desc.missing': ['Falta <desc> (descripción)', 'Es opcional para el perfil, pero Gmail la recomienda por accesibilidad.', 'Agrega <desc>Logo de Tu Empresa</desc> después del título (la reparación lo hace).'],
      'desc.empty': ['Un <desc> vacío', 'Si existe, su contenido no puede estar vacío.', 'Escribe una descripción breve o bórralo (la reparación lo borra).'],
      'el.editor': ['<{name}>: datos de {prog}', 'Los programas de diseño dejan sus propios elementos en el archivo. No dibujan nada, pero el esquema rechaza cualquier elemento que no sea SVG.', 'Quítalos (la reparación lo hace).'],
      'el.foreign': ['<{name}> pertenece a otro vocabulario', 'Solo se permiten elementos SVG (espacio de nombres {ns}).', 'Quítalo.'],
      'el.forbidden': ['<{name}> no está permitido en SVG Tiny PS', '{why}', ''],
      'el.nestedtitle': ['<title> dentro de <{parent}>', 'El único título permitido es el que va directamente bajo <svg>. Illustrator y Figma ponen títulos en los grupos.', 'Quítalo (la reparación lo hace).'],
      'el.misplaced': ['<{name}> no puede ir dentro de <{parent}>', 'El esquema define qué elemento puede ir dentro de cuál (por ejemplo, <stop> solo dentro de un degradado).', 'Muévelo o quítalo en el programa de diseño y exporta de nuevo.'],
      'el.metadata': ['<metadata> con XML adentro', 'El perfil solo admite metadatos como texto. Los editores ponen ahí bloques RDF o Dublin Core.', 'Quítalo (la reparación lo hace).'],
      'attr.external': ['{name}= apunta fuera del archivo', 'No se permiten referencias externas, tampoco direcciones data: con imágenes incrustadas: el logo debe ser autónomo. Valor: {v}', 'Cambia la referencia por formas vectoriales dentro del archivo.'],
      'attr.event': ['{name}= es un manejador de script', 'No se permiten scripts ni interactividad.', 'Quítalo.'],
      'attr.hrefext': ['Un enlace a otro archivo ({name})', 'No se permiten enlaces ni referencias externas.', 'Quita el enlace; dibuja todo dentro del archivo.'],
      'attr.xlink': ['xlink:href apunta dentro del archivo', 'SVG Tiny 1.2 usa xlink:href, pero el esquema oficial de BIMI solo admite href sin prefijo, así que un validador estricto puede rechazarlo.', 'Si un validador reclama, cambia <use xlink:href="#id"> por una copia de la forma, o escribe href="#id".'],
      'attr.editor': ['{name}: datos de {prog}', 'Los atributos del espacio de nombres de un editor no dibujan nada y el esquema los rechaza.', 'Quítalos (la reparación lo hace).'],
      'attr.foreign': ['{name} no es un atributo SVG', 'El esquema rechaza atributos de otros vocabularios.', 'Quítalo.'],
      'attr.style': ['Atributos style="..."', 'El perfil no tiene atributo style: los colores van como atributos, por ejemplo fill="#123456".', 'La reparación pasa cada propiedad a un atributo.'],
      'attr.forbidden': ['{name}= no está permitido en estos elementos', '', ''],
      'attr.value': ['{name}="{v}" no es un valor permitido', 'Permitidos: {allowed}.', 'Cambia el valor o quita el atributo.'],
      'why.bitmap': 'No se permiten imágenes de píxeles incrustadas: el logo debe ser solo formas vectoriales. Arreglo: redibuja la imagen como vectores (en Illustrator: Calco de imagen y luego Expandir).',
      'why.script': 'No se permiten scripts. Arreglo: quítalo.',
      'why.style': 'Las hojas de estilo no están en el perfil. Arreglo: la reparación pasa las reglas simples de clase (.cls-1{fill:…}) a atributos; en Illustrator, elige «Atributos de presentación» al exportar.',
      'why.link': 'No se permiten enlaces. Arreglo: quita el elemento <a> y deja lo que tiene adentro.',
      'why.switch': 'No se permite contenido condicional. Arreglo: deja una sola versión del contenido.',
      'why.foreign': 'No se permite HTML ni otros documentos incrustados. Arreglo: quítalo.',
      'why.anim': 'No se permite animación. Arreglo: quítala; deja el cuadro final.',
      'why.media': 'No se permite audio ni video. Arreglo: quítalo.',
      'why.interactive': 'No se permiten elementos interactivos. Arreglo: quítalo.',
      'why.filter': 'Los filtros (sombras, desenfoques) no están en el perfil. Arreglo: convierte el efecto en formas en el programa de diseño (en Illustrator: Objeto > Expandir apariencia).',
      'why.clip': 'Las máscaras y trazados de recorte no están en el perfil. Arreglo: aplica el recorte en el programa de diseño (Buscatrazos > Recortar o Intersecar) para que queden formas simples.',
      'why.pattern': 'Los motivos (patterns) no están en el perfil. Arreglo: expande el motivo en formas.',
      'why.symbol': 'Los símbolos y marcadores no están en el perfil. Arreglo: expándelos en formas.',
      'why.tspan': 'Los fragmentos de texto no están en el perfil y Gmail pide que no haya texto. Arreglo: convierte el texto en contornos (Crear contornos).',
      'why.font': 'Las definiciones de fuentes solo se admiten en una forma limitada que los editores casi nunca producen bien. Arreglo: convierte el texto en contornos.',
      'why.unknown': 'No es uno de los elementos que admite el esquema oficial. Arreglo: quítalo o exporta otra vez como SVG Tiny 1.2.',
      'awhy.harmless': 'No cambia el dibujo y el esquema lo rechaza. Arreglo: la reparación lo quita.',
      'awhy.opacity': 'SVG Tiny PS no tiene atributo opacity, solo fill-opacity y stroke-opacity. Arreglo: usa fill-opacity (la reparación lo convierte en formas sueltas).',
      'awhy.clip': 'Los recortes, máscaras y filtros no están en el perfil. Arreglo: aplica el efecto en el programa de diseño para que queden formas simples.',
      'awhy.gradient': 'En el perfil, los degradados no admiten transformaciones, spreadMethod ni punto focal. Arreglo: simplifica el degradado o cámbialo por colores planos (suele verse mejor a 96 píxeles).',
      'awhy.class': 'class solo sirve con una hoja de estilos, y el perfil no la permite. Arreglo: la reparación pasa los estilos a atributos.',
      'awhy.unknown': 'El esquema oficial no lo admite en este elemento. Arreglo: quítalo o exporta otra vez como SVG Tiny 1.2.',
      'dim.badviewbox': ['viewBox="{v}" no es válido', 'Deben ser cuatro números, con ancho y alto positivos.'],
      'dim.missing': ['<svg> no tiene width ni height', 'Gmail exige el tamaño en píxeles absolutos, por ejemplo width="96" height="96". {vb}', 'Pon width y height en píxeles, iguales y de al menos 96 (la reparación lo hace si el viewBox es cuadrado).'],
      'dim.relative': ['Tamaño en unidades relativas (width="{w}" height="{h}")', 'Gmail exige píxeles absolutos y pone width="100%" como ejemplo de lo que no hay que hacer.', 'Usa píxeles, al menos 96 (la reparación lo hace si el viewBox es cuadrado).'],
      'dim.small': ['Demasiado pequeño: {w} × {h}', 'Gmail exige al menos 96 × 96 píxeles.', 'Pon width y height en 96 o más; el dibujo se escala (la reparación lo hace si el viewBox es cuadrado).'],
      'dim.notsquare': ['No es cuadrado: {w} × {h}', 'Gmail muestra el logo en un círculo o un cuadrado redondeado; BIMI Group y Google recomiendan un cuadrado centrado.', 'Pon el logo en un lienzo cuadrado con fondo de color sólido.'],
      'dim.ok': ['Tamaño: {w} × {h} píxeles, cuadrado', 'Cumple el mínimo de 96 píxeles de Gmail.'],
      'dim.noviewbox': ['Falta viewBox', 'Sin viewBox, el dibujo no se escala bien a los tamaños pequeños que usan las aplicaciones de correo.', 'Agrega viewBox="0 0 ancho alto".'],
      'dim.vbnotsquare': ['El área de dibujo no es cuadrada ({w} × {h})', 'El logo visible quedará estirado o con franjas vacías.', 'Haz cuadrada la mesa de trabajo en el programa de diseño.'],
      'dim.ratio': ['width/height y viewBox tienen proporciones distintas', 'El logo puede quedar corrido o aplastado.', 'Haz que width/height tengan las proporciones del viewBox.'],
      'size.big': ['{kb} KB: pasa de 32 KB', 'El perfil y Gmail piden no superar 32 KB. Los logos pesados suelen ser imágenes calcadas o llevan datos del editor.', 'Usa la reparación, simplifica los trazados o borra capas ocultas.'],
      'size.ok': ['{kb} KB', 'Por debajo del límite de 32 KB.'],
      'size.comments': ['{n} comentarios ({b} bytes)', 'No hacen daño, pero pesan sin servir (la reparación los quita).'],
      'color.one': ['Solo se encontró {n} color', 'El perfil exige al menos dos colores al dibujarse. Un logo solo en negro (o sin color definido) se rechaza.', 'Dale al logo un fondo de color sólido o un segundo color.'],
      'text.present': ['{n} elemento(s) de texto', 'El perfil los permite, pero Gmail pide que el archivo no tenga texto: las fuentes se ven distinto en cada dispositivo.', 'Convierte el texto en contornos (Illustrator: Texto > Crear contornos).'],
      'bg.transparent': ['El fondo parece transparente', 'La primera forma no cubre todo el lienzo. Google advierte que los fondos transparentes pueden no verse como esperas (modo oscuro, círculos).', 'Agrega como primera forma un rectángulo del tamaño completo con un color sólido.'],
      'profile.ok': ['La estructura SVG Tiny PS es válida', 'version 1.2, baseProfile tiny-ps, título «{title}» y solo elementos y atributos que admite el esquema oficial.'],
      'pem.key': ['El archivo contiene una CLAVE PRIVADA (PRIVATE KEY)', 'El PEM que publicas en a= es público. Una clave privada ahí le entrega tu certificado a cualquiera.', 'Quita ya el bloque de la clave privada, publica solo certificados y pregunta a tu autoridad certificadora si hay que revocarlo y emitir otro.'],
      'pem.none': ['No hay ningún certificado en el archivo', 'Un archivo VMC/CMC tiene bloques que empiezan con -----BEGIN CERTIFICATE-----.'],
      'pem.logobroken': ['No se puede leer el logo del certificado n.º {n}', 'Los datos incrustados no se descomprimen.', 'Pide el archivo otra vez a tu autoridad certificadora.'],
      'pem.expired': ['El certificado n.º {n} venció el {date} {cn}', 'Un certificado vencido apaga el logo y la marca de verificación.', 'Renuévalo con tu autoridad certificadora y cambia el archivo en la dirección de a=.'],
      'pem.soon': ['El certificado n.º {n} vence en {days} días ({date}) {cn}', 'Cuando venza, el logo desaparece.', 'Empieza ya la renovación.'],
      'pem.valid': ['Certificado n.º {n} vigente hasta el {date} {cn}', ''],
      'pem.notyet': ['El certificado n.º {n} no es válido hasta el {date}', 'Los proveedores de correo lo rechazarán hasta entonces.'],
      'pem.unreadable': ['Certificado n.º {n}: no se pueden leer las fechas', 'El bloque no es un certificado X.509 estándar.'],
      'pem.nologo': ['No hay logo dentro de los certificados', 'Un VMC o CMC lleva el logo adentro (logotipo del RFC 3709). Puede que este archivo sea otro tipo de certificado, por ejemplo el de la web (TLS).', 'Revisa que publicaste el archivo que te mandó tu autoridad certificadora de BIMI.'],
      'pem.order': ['El logo está en el certificado n.º {n}, no en el primero', 'Google indica este orden: tu certificado primero, luego el intermedio y al final el raíz.', 'Pon primero el certificado que lleva el logo.'],
      'pem.logo': ['Logo encontrado dentro del primer certificado ({kb} KB, {gz})', 'Se revisa abajo como cualquier SVG.'],
      'pem.one': ['Solo hay un certificado en el archivo', 'Google pide agregar los certificados intermedio y raíz, en orden.', 'Agrega después de tu certificado la cadena que te dio la autoridad certificadora.'],
      'bimi.none': ['No hay registro BIMI en {name}', 'Sin él, ningún proveedor de correo busca tu logo.', 'Publica ahí un registro TXT: v=BIMI1; l=https://…/logo.svg; a=https://…/certificado.pem'],
      'bimi.badversion': ['El registro BIMI no empieza con v=BIMI1', 'v= debe ser la primera etiqueta y valer exactamente BIMI1, o el registro se ignora ({name}).'],
      'bimi.many': ['{n} registros BIMI con el mismo nombre', 'Los receptores pueden ignorarlos todos.', 'Deja uno.'],
      'bimi.nol': ['Falta la etiqueta l=', 'l= es obligatoria, aunque esté vacía.'],
      'bimi.declined': ['El registro rechaza BIMI (l= y a= vacías)', 'Es un «sin logo» explícito para este selector.'],
      'bimi.lhttps': ['l= no es una dirección https: {v}', 'El logo debe servirse por HTTPS.', 'Usa https://… hacia el archivo .svg.'],
      'bimi.ahttps': ['a= no es una dirección https: {v}', 'El certificado debe servirse por HTTPS.'],
      'bimi.noa': ['Falta a= (certificado)', 'Sin un VMC o CMC, Gmail y Apple Mail no muestran el logo. Otros proveedores quizá sí.', 'Consigue un VMC (exige marca registrada) o un CMC y apunta a= a su archivo .pem.'],
      'bimi.lext': ['l= no termina en .svg: {v}', 'No es un error en sí, pero revisa que la dirección entregue el archivo SVG y no una página web.'],
      'bimi.avp': ['avp={v} no es válido', 'Valores permitidos: brand o personal.'],
      'bimi.ok': ['Registro BIMI encontrado', 'l={l} · a={a}'],
      'bimi.orgfallback': ['Este subdominio no tiene registro: los receptores prueban entonces con {org}', 'BIMI recurre al dominio de la organización.'],
      'dmarc.none': ['No hay registro DMARC en {name}', 'BIMI exige DMARC con p=quarantine o p=reject.', 'Publica primero DMARC (parte con p=none para leer los informes y luego pasa a quarantine).'],
      'dmarc.many': ['{n} registros DMARC en {name}', 'Los receptores actúan entonces como si no hubiera ninguno.', 'Deja uno.'],
      'dmarc.pnone': ['El DMARC ({name}) está en p={p}: no hay logo', 'BIMI no se procesa con la política p=none.', 'Pasa a p=quarantine o p=reject cuando tus informes muestren que todos tus remitentes aprueban.'],
      'dmarc.pbad': ['El DMARC ({name}) tiene p={p}', 'Los valores válidos son none, quarantine y reject.'],
      'dmarc.spnone': ['El DMARC ({name}) tiene sp=none', 'BIMI no se procesa en subdominios con sp=none.', 'Quita sp=none o pon sp=quarantine.'],
      'dmarc.pct': ['El DMARC ({name}) tiene pct={pct}', 'Con p=quarantine, BIMI y Gmail exigen pct=100 (o ninguna etiqueta pct). El RFC 9989 reemplazó pct por t=.', 'Quita pct o pon pct=100.'],
      'dmarc.testing': ['El DMARC ({name}) tiene t=y (modo de prueba)', 'El modo de prueba del RFC 9989 pide a los receptores no aplicar la política. El borrador de BIMI es anterior a t=; cuenta con que los proveedores lo traten como una política más débil.', 'Quita t=y cuando estés listo.'],
      'dmarc.ok': ['DMARC ({name}): p={p}', 'Suficiente para BIMI.'],
      'dns.invalid': ['«{name}» no es un nombre de dominio', ''],
      'dns.error': ['No se pudo consultar el DNS de {name}', '{msg}'],
      'fetch.error': ['No se pudo descargar {url}', '{msg}'],
      'rep.doctype': 'Quité el DOCTYPE', 'rep.opacity': 'Convertí opacity en fill-opacity/stroke-opacity en <{el}> (exacto en formas sueltas; revisa grupos superpuestos)', 'rep.css': 'Pasé {n} regla(s) de clase CSS a atributos y quité <style>', 'rep.styleattr': 'Pasé las propiedades de style="..." a atributos', 'rep.harmless': 'Quité {name}', 'rep.comments': 'Quité {n} comentario(s)', 'rep.pi': 'Quité instrucciones de procesamiento', 'rep.editor': 'Quité {n} elemento(s)/atributo(s) del editor', 'rep.metadata': 'Quité <metadata> con XML adentro', 'rep.cssdropped': 'Descarté propiedades CSS que el perfil no tiene: {names} (revisa el resultado)', 'rep.ns': 'Agregué el espacio de nombres SVG', 'rep.version': 'Puse version="1.2"', 'rep.profile': 'Puse baseProfile="tiny-ps"', 'rep.xy': 'Quité x e y de <svg>', 'rep.shouldnot': 'Quité {name}', 'rep.viewbox': 'Agregué un viewBox a partir de width y height', 'rep.size': 'Puse width y height en {n} píxeles', 'rep.titleadd': 'Agregué <title>{t}</title>', 'rep.titleset': 'Puse el título «{t}»', 'rep.titlemove': 'Moví <title> al primer lugar', 'rep.descempty': 'Quité un <desc> vacío', 'rep.descadd': 'Agregué <desc>{t}</desc>'
    }
  };
  function words(lang) { return T[lang === 'es' ? 'es' : 'en']; }
  function finding(x, lang) {
    var w = words(lang), e = w[x.key];
    if (!e) return { title: x.key, body: '', fix: '' };
    if (typeof e === 'string') return { title: fmt(e, x.vars), body: '', fix: '' };
    var v = Object.assign({}, x.vars || {}); if (v.name === '') v.name = w.pasted; var body = fmt(e[1] || '', v), fix = fmt(e[2] || '', v);
    if (x.key === 'el.forbidden') { var wy = w['why.' + v.why] || w['why.unknown']; var cut = wy.split(/ (?:Fix|Arreglo): /); body = cut[0]; fix = cut[1] || ''; }
    if (x.key === 'attr.forbidden') { var aw = w['awhy.' + v.why] || w['awhy.unknown']; var c2 = aw.split(/ (?:Fix|Arreglo): /); body = c2[0]; fix = c2[1] || ''; }
    if (v.count) {
      var seen = fmt(v.count > 1 ? w.seen : w.line1, v) + (v.where && v.where.length ? ' (' + w.inel + ' <' + v.where.join('>, <') + '>)' : '') + '.';
      body = body ? body + ' ' + seen : seen;
    }
    return { title: fmt(e[0], v).replace(/\s+$/, ''), body: body, fix: fix };
  }
  function groupChanges(changes) {
    var seen = {}, out = [];
    (changes || []).forEach(function (c) {
      var id = c.key + '|' + JSON.stringify(c.vars || {});
      if (seen[id]) { seen[id].n++; return; }
      seen[id] = { key: c.key, vars: c.vars, n: 1 }; out.push(seen[id]);
    });
    return out;
  }
  function toText(block, lang) {
    var w = words(lang), lines = [], order = { fix: 0, check: 1, ok: 2, info: 3 };
    var list = (block.findings || []).slice().sort(function (a, b) { return order[a.level] - order[b.level]; });
    lines.push('Membrete ' + VERSION + '  ·  ' + (block.label || block.kind));
    if (block.kind === 'repair') {
      lines.push('');
      lines.push('>> ' + w.changes + ':');
      groupChanges(block.changes).forEach(function (c) { lines.push('   - ' + fmt(w[c.key] || c.key, c.vars) + (c.n > 1 ? ' (×' + c.n + ')' : '')); });
    }
    lines.push('');
    lines.push('>> ' + w['verdict.' + verdictOf(list)]);
    lines.push('');
    list.forEach(function (x) {
      var t = finding(x, lang), tag = ('[' + w['lv.' + x.level] + ']' + '          ').slice(0, 11);
      lines.push(tag + t.title);
      if (t.body) lines.push(wrap(t.body, 11));
      if (t.fix) lines.push(wrap(w.fixlabel + ': ' + t.fix, 11));
    });
    return lines.join('\n');
  }
  function wrap(s, indent) {
    var pad = new Array(indent + 1).join(' '), out = [], line = '';
    String(s).split(/\s+/).forEach(function (word) { if ((line + ' ' + word).trim().length > 90 - indent) { out.push(pad + line.trim()); line = word; } else line += ' ' + word; });
    if (line.trim()) out.push(pad + line.trim());
    return out.join('\n');
  }

  // ---------------------------------------------------------------------------
  // 11. Demos (invented logos and certificate; example.com only).
  // ---------------------------------------------------------------------------
  var DEMOS = {
    illustrator: '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->\n<svg version="1.2" baseProfile="tiny" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" viewBox="0 0 512 512" overflow="visible" xml:space="preserve">\n<g id="design">\n\t<rect fill="#1D4E89" width="512" height="512"/>\n\t<circle fill="#F2B134" cx="256" cy="256" r="150"/>\n\t<path fill="#FFFFFF" d="M196,186h120v40h-80v40h70v40h-70v60h-40V186z"/>\n</g>\n</svg>\n',
    css: '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="100%" height="100%">\n  <defs><style>.cls-1{fill:#0b6e4f;}.cls-2{fill:#ffffff;opacity:.9;}</style></defs>\n  <title>Ejemplo Verde</title>\n  <rect class="cls-1" width="400" height="400"/>\n  <path class="cls-2" d="M120 120h160v40H160v40h100v40H160v40h120v40H120z" data-name="E"/>\n</svg>\n',
    bitmap: '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.2" baseProfile="tiny-ps" width="96" height="96" viewBox="0 0 96 96">\n  <title>Example Bakery</title>\n  <image width="96" height="96" xlink:href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="/>\n  <script>alert(1)</script>\n</svg>\n',
    good: '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps" width="400" height="400" viewBox="0 0 400 400">\n  <title>Example, Inc.</title>\n  <desc>Logo of Example, Inc.</desc>\n  <rect width="400" height="400" fill="#123c69"/>\n  <circle cx="200" cy="200" r="125" fill="#ffffff"/>\n  <path d="M150 140h100v30h-65v15h55v30h-55v15h65v30H150z" fill="#ac3b61"/>\n</svg>\n',
    record: 'v=DMARC1; p=quarantine; pct=50; rua=mailto:dmarc@example.com'
  };

  return {
    VERSION: VERSION, SCHEMA: SCHEMA, ENUMS: ENUMS, LIMITS: LIMITS, DEMOS: DEMOS,
    parseXml: parseXml, serialize: serialize, sniff: sniff, analyzeSvg: analyzeSvg, repair: repair,
    analyzePem: analyzePem, certInfo: certInfo, findLogo: findLogo, analyzeBimi: analyzeBimi, analyzeDmarc: analyzeDmarc,
    orgDomain: orgDomain, lookup: lookup, check: check, verdictOf: verdictOf, finding: finding, words: words, toText: toText,
    gunzip: gunzip, b64decode: b64decode
  };
});

// -----------------------------------------------------------------------------
// CLI
// -----------------------------------------------------------------------------
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var M = module.exports, fs = require('fs');
  var args = process.argv.slice(2), o = { lang: 'en', json: false, demo: null, file: null, domain: null, selector: 'default', fix: null, title: null };
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--lang') o.lang = args[++i] === 'es' ? 'es' : 'en';
    else if (a === '--es') o.lang = 'es';
    else if (a === '--json') o.json = true;
    else if (a === '--demo') o.demo = args[++i] || 'illustrator';
    else if (a === '--domain' || a === '-d') o.domain = args[++i];
    else if (a === '--selector' || a === '-s') o.selector = args[++i];
    else if (a === '--fix') o.fix = args[++i];
    else if (a === '--title') o.title = args[++i];
    else if (a === '-h' || a === '--help') {
      console.log([
        'Usage: node membrete.js logo.svg [--fix fixed.svg --title "Your Company"] [--lang es] [--json]',
        '       node membrete.js certificate.pem            # the VMC/CMC file: dates, order, embedded logo',
        '       node membrete.js --domain example.com       # BIMI + DMARC records, then the logo and certificate they point to',
        '       node membrete.js --demo illustrator|css|bitmap|good|record',
        'Exit code 1 when something must be fixed, 2 for bad input.'
      ].join('\n'));
      process.exit(0);
    } else o.file = a;
  }
  var out = function (blocks) {
    if (o.json) console.log(JSON.stringify(blocks.map(function (b) { var c = Object.assign({}, b); if (c.result && c.result.svg) { c.result = Object.assign({}, c.result, { svg: Object.assign({}, c.result.svg, { doc: undefined, text: undefined }) }); } return c; }), null, 2));
    else console.log(blocks.map(function (b) { return M.toText(b, o.lang); }).join('\n\n'));
    var all = [];
    blocks.forEach(function (b) { all = all.concat(b.findings || []); });
    process.exit(all.some(function (x) { return x.level === 'fix'; }) ? 1 : 0);
  };
  var run = function (input, label) {
    var r = M.check(input);
    var blocks = [{ label: label, kind: r.kind, findings: r.findings, result: r }];
    if (r.kind === 'pem' && r.logo) blocks.push({ label: 'logo inside the certificate', kind: 'svg', findings: r.logo.findings, result: { svg: r.logo } });
    if (o.fix && r.kind === 'svg') {
      var rep = M.repair(input, { title: o.title, lang: o.lang });
      if (rep.ok) { fs.writeFileSync(o.fix, rep.svg); blocks.push({ label: 'repaired → ' + o.fix, kind: 'repair', changes: rep.changes, findings: rep.analysis.findings }); }
    }
    return blocks;
  };
  if (o.demo) {
    if (!M.DEMOS[o.demo]) { console.error('Unknown demo. Choose: ' + Object.keys(M.DEMOS).join(', ')); process.exit(2); }
    out(run(M.DEMOS[o.demo], 'demo: ' + o.demo));
  } else if (o.file) {
    var buf;
    try { buf = o.file === '-' ? fs.readFileSync(0) : fs.readFileSync(o.file); } catch (e) { console.error('Cannot read ' + o.file + ': ' + e.message); process.exit(2); }
    out(run(new Uint8Array(buf), o.file));
  } else if (o.domain) {
    if (typeof fetch !== 'function') { console.error('This Node has no fetch(): use Node 18 or newer for --domain.'); process.exit(2); }
    M.lookup(o.domain, fetch, { selector: o.selector }).then(function (d) {
      var blocks = [{ label: 'DNS: ' + (d.domain || o.domain), kind: 'dns', findings: d.findings }];
      var get = function (url) { return fetch(url, { redirect: 'follow' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); }); };
      var jobs = [];
      if (d.l && /^https:\/\//i.test(d.l)) jobs.push(get(d.l).then(function (b) { return run(b, 'l= ' + d.l); }, function (e) { return [{ label: 'l= ' + d.l, kind: 'fetch', findings: [{ level: 'fix', key: 'fetch.error', vars: { url: d.l, msg: e.message } }] }]; }));
      if (d.a && /^https:\/\//i.test(d.a)) jobs.push(get(d.a).then(function (b) { return run(b, 'a= ' + d.a); }, function (e) { return [{ label: 'a= ' + d.a, kind: 'fetch', findings: [{ level: 'fix', key: 'fetch.error', vars: { url: d.a, msg: e.message } }] }]; }));
      return Promise.all(jobs).then(function (rs) { rs.forEach(function (b) { blocks = blocks.concat(b); }); out(blocks); });
    });
  } else {
    console.error('Give a logo (.svg/.svgz), a certificate (.pem), or --domain. --help for options.'); process.exit(2);
  }
}
