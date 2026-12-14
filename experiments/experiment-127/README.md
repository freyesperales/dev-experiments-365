# Membrete

Will Gmail show your logo next to your emails? Drop your BIMI logo (SVG) or the certificate file (PEM), or type your domain: Membrete checks the logo against the official SVG Tiny PS schema and Gmail's rules, repairs the usual Illustrator export problems, and reads your BIMI and DMARC records.

En español: arrastra tu logo BIMI (SVG) o el certificado (PEM), o escribe tu dominio; Membrete revisa el logo según el esquema oficial SVG Tiny PS y las reglas de Gmail, repara los problemas típicos de la exportación de Illustrator y lee tus registros BIMI y DMARC.
Funciona en tu navegador, sin cuenta; tus archivos no se envían a ninguna parte.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-127/ (add `?lang=es` for Spanish)

## Sample run

`node membrete.js --demo illustrator --fix fixed.svg --title "Example Foods"`: an invented logo exported from Illustrator as "SVG Tiny 1.2", the way Google's own steps start:

```
Membrete 1.0.0  ·  demo: illustrator

>> Gmail will not show this logo yet: something must be fixed

[FIX]      baseProfile="tiny" must be "tiny-ps"
           This is the first thing validators read. Illustrator exports
           baseProfile="tiny"; Google's steps change it to tiny-ps.
[FIX]      x and y on the <svg> element (x=0px, y=0px)
           Illustrator adds them. The BIMI Group, Google and the schema all say to remove
           them. Careful: the "after" example on Google's own page still shows x="0px".
[FIX]      No <title>
[FIX]      overflow= is not allowed on these elements
[FIX]      No width and height on <svg>
           Gmail requires the size in absolute pixels, for example width="96" height="96".
           viewBox: 512 × 512.
[CHECK]    No <desc> (description)
[OK]       0.5 KB
[INFO]     1 comments (94 bytes)
... (explanations and fixes shortened here)

Membrete 1.0.0  ·  repaired → fixed.svg

>> What the repair changed:
   - Removed overflow
   - Removed 1 comment(s)
   - Set baseProfile="tiny-ps"
   - Removed x and y from <svg>
   - Set width and height to 512 pixels
   - Added <title>Example Foods</title>
   - Moved <title> to the first position
   - Added <desc>Logo of Example Foods</desc>

>> Ready: nothing to fix

[OK]       Size: 512 × 512 pixels, square
[OK]       0.5 KB
[OK]       SVG Tiny PS structure is valid
```

The exit code is 1 when something must be fixed, so it fits in a CI step for whoever keeps the logo in a repository.

## Install and run

No install. Node 18 or newer, one file:

```
node membrete.js logo.svg                                     # check the logo (also .svgz)
node membrete.js logo.svg --fix logo-bimi.svg --title "Your Company"   # check and write a repaired copy
node membrete.js certificate.pem                              # VMC/CMC: dates, order, private key by mistake, and the logo inside
node membrete.js --domain example.com                         # BIMI + DMARC records, then download and check the logo and certificate they point to
node membrete.js logo.svg --lang es --json                    # Spanish, or everything as JSON
node membrete.js --demo illustrator                           # demos: illustrator, css, bitmap, good, record
```

Exit codes: 0 nothing to fix, 1 something to fix, 2 bad input.

## Who it is for

The owner of a small business, or whoever runs its email and website, who wants the company logo to appear next to its emails in Gmail and other mail apps that support BIMI, and the designer who has to deliver "an SVG Tiny PS file" without knowing what that is. Run it **before** paying for a certificate: the certificate authority asks for the SVG in this profile, and the DMARC policy must already be enforced.

## What it checks

**The logo (SVG)**, against the official schema of the BIMI Group (the RELAX NG file printed in draft-svg-tiny-ps-abrotman-13; Membrete's tables were generated from it):

- `version="1.2"`, `baseProfile="tiny-ps"`, SVG namespace, no `x`/`y` on `<svg>`, no `zoomAndPan`, `focusable`… with other values;
- one non-empty `<title>`, first, at most 64 characters; no titles inside groups; `<desc>` present and not empty;
- every element and every attribute against the list the schema allows for that element: bitmaps (`<image>`), scripts, `<style>`, links, animation, filters, masks and clip paths, patterns, `<tspan>`, editor data (Illustrator, Inkscape, Sketch, Figma, Affinity, RDF metadata), `style="…"`, `opacity`, `gradientTransform`, event handlers, outside references and `data:` pictures, wrong values such as `font-weight="700"`;
- `xlink:href="#id"`: allowed by SVG Tiny 1.2 but not listed by the BIMI schema, so it is a CHECK, not a FIX;
- DOCTYPE (removed on repair) and DOCTYPE entities (refused and never expanded: a "billion laughs" file cannot hang the tool);
- Gmail's rules: width and height in absolute pixels, at least 96, square, a viewBox in the same proportions, 32 KB, no text, a solid background (heuristic: the first shape must cover the canvas), at least two colors.

**The repair** only makes changes that do not alter the drawing: version and baseProfile, `x`/`y`, title (with the name you give) and description, width/height when the viewBox is square, simple CSS class rules (`.cls-1{fill:#…}`) and `style="…"` moved into attributes, `opacity` turned into `fill-opacity`/`stroke-opacity` (exact for single shapes; it says so), comments, DOCTYPE, editor data. It then checks its own output and lists what is still for a person (a bitmap, a filter, a gradient transform). It never redraws your logo.

**The certificate (PEM)** your certificate authority sent with a VMC or CMC: how many certificates and in which order (Google: yours first, then intermediate, then root), each one's dates (expired, expiring in under 30 days, not yet valid), a private key pasted by mistake, and the logo embedded in the certificate (RFC 3709 logotype data, gzip-compressed), which is then checked like any SVG.

**DNS** (`default._bimi.domain` and DMARC, through Cloudflare's or Google's public DNS-over-HTTPS): `v=BIMI1` first, `l=` and `a=` over HTTPS, declined records, no certificate; DMARC `p=none`, `sp=none`, `pct` under 100 with quarantine (BIMI draft -15), `t=y` test mode (RFC 9989), on the domain and on its organizational domain.

## Why it exists

- Google rewrote both of its BIMI pages on 2026-12-10 ([set up BIMI](https://knowledge.workspace.google.com/admin/security/set-up-bimi?hl=en), [create the SVG](https://knowledge.workspace.google.com/admin/security/create-a-bimi-svg-file-detailed-steps?hl=en)). The second walks you through hand-editing an Illustrator export — and its own "after" sample still carries `x="0px"` and `overflow="visible"`, which the BIMI schema rejects.
- The [BIMI Group's inspector](https://bimigroup.org/bimi-generator/) checks the DNS record and says on its page that it "does not validate your SVG or Mark Certificate". The [BIMI Group](https://bimigroup.org/creating-bimi-svg-logo-files/) itself says most SVG files "will need to be modified manually (or via special-purpose scripts)". This is that script, readable and offline.
- Certificates cost real money ([a 2021 thread](https://news.ycombinator.com/item?id=28196978) quoted 800–1500 USD for a VMC; that is an old opinion, not a current price). A small business should get the free parts — the file, DMARC enforcement — right before paying, not after a rejection.

All sources, with dates and what each one changed in the build: [RESEARCH.md](RESEARCH.md).

## Limitations

- It does not decide whether a certificate authority will accept your logo or trademark, and it does not verify certificate signatures or the chain of trust: it reads dates, order and the embedded logo.
- The certificate fixtures in `fixtures/` are self-signed and only imitate a VMC (the logo is stored as a data URI under the RFC 3709 logotype identifier, not as a full LogotypeExtn). Membrete looks for an `image/svg+xml` data URI anywhere in each certificate; that this matches how certificate authorities embed the logo in real VMCs and CMCs was not verified in this run, and the tool has not been run against a real VMC. If it says "no logo" on a real certificate, please open an issue.
- The "solid background" and "two colors" checks are heuristics on the file, not a rendering; a logo drawn with gradients or `currentColor` can be judged wrong. They are CHECKs, not FIXes.
- The repair does not convert text to outlines, expand filters or flatten gradients: that needs a design program.
- In the browser, the logo and certificate that your DNS record points to cannot be downloaded (cross-site rules); the page shows their addresses for you to open and drop. The command line downloads them.
- The schema the tool follows is the BIMI Group's "latest" RNC as of 2026-12-14 and draft -13; mail providers may be stricter or looser than it.

## Tests

```
npm test     # node --test: 28 tests, no dependencies
```

Fixtures: the demos inside `membrete.js` (all invented, example.com only) and four self-signed certificates in `fixtures/` (rebuild with `sh fixtures/make-certs.sh`).

---

Daily Security Lab · Experiment 127 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
