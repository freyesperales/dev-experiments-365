# Rebanada

Your DNS panel says the DKIM key is "too long (maximum 255 characters)"? Paste the key your email provider gave you: Rebanada checks it, slices it the way DNS expects, and compares it with what DNS really publishes.

En español: pega la clave DKIM que te dio tu proveedor de correo; Rebanada la revisa, la parte en trozos de 255 caracteres como la espera el DNS y te dice si lo publicado quedó cortado, desordenado o con comillas.
Funciona en tu navegador, sin cuenta; la clave no se envía a ninguna parte.

**Live demo:** https://freyesperales.github.io/dev-experiments-365/experiments/experiment-121/ (add `?lang=es` for Spanish)

## Sample run

`node rebanada.js --demo reordered`: an invented 2048-bit Google Workspace key whose two pieces were entered in the wrong order in DNS:

```
Rebanada 1.0.0  ·  RSA 2048 bits  ·  410 characters

>> Something must be fixed before this key works

[FIX]      DNS has the 2 pieces in the wrong order
           All the pieces are there, but receivers join them in the order DNS gives, and the key comes out scrambled. Google names this exact problem.
           Fix: Delete the record and enter the pieces again in order, in one TXT record.
[OK]       RSA key of 2048 bits
           Meets the RFC 8301 recommendation (2048 bits or more).
[INFO]     410 characters: too long for one DNS string
           A single DNS string holds at most 255 characters (RFC 1035). This value needs 2 strings. Receivers join them with nothing in between (RFC 6376 §3.6.2.2), so slicing does not change the key.
           Fix: Use one of the formats below, depending on what your DNS panel accepts.
[INFO]     If your panel refuses even split strings
           Some panels limit the whole field to 255 characters. A 1024-bit key record is about 234 characters and fits. Google offers this as the fallback; RFC 8301 still allows 1024 bits.
... (formats shortened here)
For a panel that accepts several quoted strings in one box:
"v=DKIM1; k=rsa; p=MIIBIjANBgkq…" "0Lg9Z+Mhez8W…IDAQAB"
```

The exit code is 1 because there is something to fix.

## Install and run

No install. Node 18 or newer, one file:

```
node rebanada.js key.txt                                   # the value your provider gave you
node rebanada.js key.txt --selector google --domain example.com   # ...and compare it with DNS
node rebanada.js --selector google --domain example.com    # only check what DNS publishes
Get-Clipboard | node rebanada.js -                         # Windows, from the clipboard (macOS: pbpaste)
node rebanada.js key.txt --lang es --json                  # Spanish, or everything as JSON
node rebanada.js --demo google2048                         # demos: google2048, cut255, rsa1024, ed25519, reordered, quoted
```

Exit codes: 0 nothing to fix, 1 something to fix, 2 bad input. On a Windows PC whose antivirus inspects HTTPS, Node may refuse the DNS answer (`SELF_SIGNED_CERT_IN_CHAIN`); run `node --use-system-ca rebanada.js …` (it works in Node 22.17, used to build this; older versions may not have the option).

## Who it is for

The owner of a small business, or whoever set up its email, when Google Workspace (or cPanel, Zoho, Brevo…) hands over a DKIM key and the DNS panel of the domain registrar, the hosting company or the shop platform refuses it, cuts it, or accepts it and mail still fails DKIM.

## What it does

- **Reads what you paste in any shape:** the bare value, the value in quotes, strings already split, a zone file line with `( … )` and comments, or `dig` output.
- **Measures the key inside `p=`:** decodes the base64 and the DER to get the real key type and size (RSA as SubjectPublicKeyInfo, which providers use, or the RSAPublicKey that RFC 6376 describes; Ed25519 raw keys per RFC 8463). A key whose DER announces more bytes than the text holds is reported as **cut**, with how long it should be.
- **Applies the rules:** under 1024 bits is a fix and 1024 a warning (RFC 8301); `v=` first and exactly `DKIM1`; repeated tags; `t=y` test mode; `h=sha1` only; `s=` without email; an empty `p=` (revoked); a pasted SPF or DMARC record, or a private key, by mistake.
- **Slices it** into strings of at most 255 characters (RFC 1035), in three ready-to-copy formats: one box with several quoted strings (the method Google documents), the pieces one by one in order, and a BIND zone file.
- **Asks DNS** (optional, DNS-over-HTTPS to Cloudflare, Google as fallback) and compares piece by piece: identical, cut short, the pieces in the wrong order, quotes stored as text, a damaged copy, another key, several records at one selector, nothing published, or the record created at `google._domainkey.example.com.example.com` because the full name was typed in a Host box that already adds the domain. A CNAME (Microsoft 365, SendGrid) is recognised as "your provider manages this key".
- With only the selector and domain, it checks the **published** key itself, which is how a key cut silently by a panel is found.

## Why it exists

- Google's own help page, [updated on 3 December 2026](https://knowledge.workspace.google.com/admin/security/troubleshoot-dkim-issues?hl=en), says most panels limit TXT values to 255 characters, that a 2048-bit key "might be truncated" or its records "sent out of order", and tells you to split it into quoted strings by hand. Nobody tells you whether you did it right.
- Small shops hit it on day one: on the [Shopify community](https://community.shopify.com/t/how-can-i-authenticate-gmail-in-google-workspace-with-shopifys-domain-dns/167342) the "Value is too long (maximum is 255 characters)" question has no official answer since 2022.
- The size limit is old and well known: [RFC 8301](https://www.rfc-editor.org/rfc/rfc8301.txt) says DNS software that "only handles a single 256-octet string" is why longer keys were rare, and [RFC 6376](https://www.rfc-editor.org/rfc/rfc6376.txt) says receivers join the strings with nothing in between. Full list of sources: [RESEARCH.md](RESEARCH.md).

## Privacy

The browser page declares a Content-Security-Policy whose `connect-src` allows only `cloudflare-dns.com` and `dns.google`, and only the "Ask DNS" button uses them, sending the record name (`selector._domainkey.domain`), never the key. Everything is shown with `textContent`. The CLI reads a file or standard input; with `--selector/--domain` it sends the same single DNS question.

## Limitations

- It cannot tell whether your particular panel accepts several quoted strings; it gives the formats and the 1024-bit fallback. Some panels limit the whole field to 255 characters, and then only a shorter key or another DNS host works.
- It checks the key record, not a signature: it cannot prove that the private key in your email provider matches the public key you published. Send yourself a message and read the result with [Matasellos](../experiment-114/).
- DNS answers can be up to an hour old (TTL). If you just changed the record, wait and ask again.
- Through Google's resolver the string boundaries are lost (it returns them joined), so "wrong order" can only be detected when Cloudflare answers.
- "Damaged copy" compares the first 40–60 characters; a key that differs from the start is reported as "another key".
- RSA keys longer than 4096 bits and key types other than `rsa` and `ed25519` are flagged, not measured.

## Tests

`npm test` (or `node --test test/*.test.js`): 17 tests. Keys are generated on the fly with `node:crypto` (512, 1024, 2048, 3072 and 4096-bit RSA, Ed25519, a private key pasted by mistake); DNS answers are fixtures in the JSON shape Cloudflare and Google return; names are example.com. They cover every input shape, the DER reader, slicing round-trips at several widths, every finding in English and Spanish, the comparison cases, the resolver fallback and the doubled-name lookup with a fake `fetch`, and the CLI. No test touches the network.

---

Daily Security Lab · Experiment 121 of dev-experiments-365 — built by an AI agent directed by Francisco Reyes (farp.dev)
