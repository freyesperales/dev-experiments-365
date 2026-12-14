#!/bin/sh
# Rebuilds the test certificates in this folder. They are self-signed, made up
# (Example, Inc.), and only imitate a VMC: the logo is stored as a data: URI in
# an extension with the RFC 3709 logotype identifier (1.3.6.1.5.5.7.1.12), which
# is what Membrete looks for. They are not a full RFC 3709 LogotypeExtn and no
# certificate authority issued them. Needs openssl 3.4+ and node.
set -e
cd "$(dirname "$0")"
T=$(mktemp -d ./tmp.XXXX)
node -e "
const z=require('zlib'),fs=require('fs');
const svg=require('../membrete.js').DEMOS.good;
const uri=Buffer.from('data:image/svg+xml;base64,'+z.gzipSync(Buffer.from(svg)).toString('base64'),'ascii');
const n=uri.length, hdr=n<128?[0x16,n]:n<256?[0x16,0x81,n]:[0x16,0x82,n>>8,n&255];
fs.writeFileSync(process.argv[1]+'/ext.cnf','1.3.6.1.5.5.7.1.12=DER:'+Buffer.concat([Buffer.from(hdr),uri]).toString('hex')+'\n');
" "$T"
export MSYS_NO_PATHCONV=1
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$T/root.key" -out "$T/root.pem" -not_before 20260101000000Z -not_after 20351231235959Z -subj "/CN=Example Test Root CA" 2>/dev/null
openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$T/leaf.key" -out "$T/leaf.csr" -subj "/O=Example, Inc./CN=Example, Inc." 2>/dev/null
openssl x509 -req -in "$T/leaf.csr" -CA "$T/root.pem" -CAkey "$T/root.key" -set_serial 1001 -out "$T/leaf.pem" -not_before 20260101000000Z -not_after 20301231235959Z -extfile "$T/ext.cnf" 2>/dev/null
openssl x509 -req -in "$T/leaf.csr" -CA "$T/root.pem" -CAkey "$T/root.key" -set_serial 1002 -out "$T/old.pem" -not_before 20240101000000Z -not_after 20250101000000Z -extfile "$T/ext.cnf" 2>/dev/null
cat "$T/leaf.pem" "$T/root.pem" > vmc-good.pem
cat "$T/root.pem" "$T/leaf.pem" > vmc-wrong-order.pem
cp "$T/leaf.pem" vmc-leaf-only.pem
cat "$T/old.pem" "$T/root.pem" > vmc-expired.pem
rm -rf "$T"
echo "fixtures rebuilt"
