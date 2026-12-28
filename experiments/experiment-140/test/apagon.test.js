'use strict';
const test = require('node:test'), assert = require('node:assert'), path = require('path');
const { spawnSync } = require('child_process');
const A = require('../apagon.js');
const TODAY = '2026-12-28', HEAD = 'Sender address,Domain,Authentication Protocol,TLS 1.0,TLS 1.1,TLS 1.2,Messages sent\n';
const run = (o) => A.analyze(Object.assign({ today: TODAY }, o));
const one = (answers, addr) => run({ report: HEAD + (addr || 'x@example.com') + ',example.com,TlsAuthLogin,0,0,100,5', answers: { [addr || 'x@example.com']: answers } }).senders[0];
const cli = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'apagon.js'), ...a], { encoding: 'utf8' });
const fx = (f) => path.join(__dirname, '..', 'fixtures', f);

test('report: passwords stop, OAuth keeps working, both label styles are read', () => {
  const r = run({ report: HEAD + 'a@example.com,example.com,TlsAuthLogin,0,0,100,3\nb@example.com,example.com,XOAUTH2,0,0,100,9\nc@example.com,example.com,Basic Auth,0,0,100,1\nd@example.com,example.com,Modern Auth,0,0,100,1' });
  assert.deepEqual(r.senders.map((s) => s.id + ':' + s.state), ['a@example.com:stops', 'c@example.com:stops', 'b@example.com:keeps', 'd@example.com:keeps']);
});
test('report: thousands separators, quotes, BOM, semicolons, tabs and sep= line', () => {
  assert.equal(run({ report: '\uFEFF"Sender address","Authentication Protocol","Messages sent"\r\n"A@Example.com","TlsAuthLogin","1,240"\r\n' }).senders[0].messages, 1240);
  assert.equal(run({ report: 'sep=;\nSender address;Authentication Protocol;Messages sent\na@example.com;TlsAuthLogin;1.240' }).senders[0].messages, 1240);
  assert.equal(run({ report: 'Sender address\tAuthentication Protocol\tMessages sent\na@example.com\tXOAUTH2\t7' }).keeps, 1);
});
test('report: UTF-16 file is decoded', () => {
  const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(HEAD + 'a@example.com,example.com,TlsAuthLogin,0,0,100,3', 'utf16le')]);
  assert.equal(run({ report: A.decode(new Uint8Array(buf)) }).stops, 1);
});
test('report: the same mailbox with password and OAuth still counts as stopping, messages added', () => {
  const s = run({ report: HEAD + 'a@example.com,example.com,XOAUTH2,0,0,100,3\nA@example.com,example.com,TlsAuthLogin,0,0,100,4' }).senders;
  assert.equal(s.length, 1); assert.equal(s[0].state, 'stops'); assert.equal(s[0].messages, 7); assert.ok(s[0].notes.includes('mixed'));
});
test('report: unknown protocol is CHECK, never guessed', () => {
  const s = run({ report: HEAD + 'a@example.com,example.com,Something,0,0,100,3' }).senders[0];
  assert.equal(s.state, 'check'); assert.match(A.noteText(s, 'odd', 'en'), /Something/);
});
test('report: old TLS is flagged only when used', () => {
  assert.ok(run({ report: HEAD + 'a@example.com,example.com,TlsAuthLogin,12.5%,0%,87.5%,3' }).senders[0].notes.includes('old-tls'));
  assert.ok(!one({}).notes.includes('old-tls'));
});
test('report: list of addresses is CHECK; errors are specific', () => {
  const r = run({ report: 'a@example.com\nb@example.com' });
  assert.equal(r.check, 2); assert.ok(r.isList);
  assert.equal(run({ report: 'hello,world\n1,2' }).error, 'no-sender-column');
  assert.equal(run({ report: HEAD }).error, 'no-rows');
  assert.equal(run({}).verdict, 'empty');
});
test('route: OAuth wins when it is possible', () => assert.equal(one({ kind: 'device', outside: 'yes', oauth: 'yes', ip: 'yes' }).route, 'oauth'));
test('route: internal only gets High Volume Email; outside recipients never do', () => {
  assert.equal(one({ kind: 'device', outside: 'no', oauth: 'no', ip: 'no' }).route, 'hve');
  for (const kind of A.KINDS) for (const oauth of A.YN) for (const ip of A.YN) assert.notEqual(one({ kind, outside: 'yes', oauth, ip }).route, 'hve');
});
test('route: relay only with a fixed address and never from third-party hosting', () => {
  assert.equal(one({ kind: 'app', outside: 'yes', oauth: 'no', ip: 'yes' }).route, 'relay');
  assert.equal(one({ kind: 'app', outside: 'yes', oauth: 'no', ip: 'no' }).route, 'provider');
  for (const kind of ['website', 'service']) for (const outside of A.YN) for (const oauth of A.YN) assert.notEqual(one({ kind, outside, oauth, ip: 'yes' }).route, 'relay');
});
test('route: missing answers ask instead of guessing; Direct Send is never recommended', () => {
  const s = one({ kind: 'device', oauth: 'no' });
  assert.equal(s.route, 'answer'); assert.deepEqual(s.missing, ['outside', 'ip']);
  for (const kind of A.KINDS) for (const outside of A.YN) for (const oauth of A.YN) for (const ip of A.YN) {
    const x = one({ kind, outside, oauth, ip });
    assert.equal(x.options.direct[0], 'no');
    if (x.route === 'answer') assert.ok(x.missing.length, JSON.stringify({ kind, outside, oauth, ip }));
    else if (x.route !== 'provider') assert.notEqual(x.options[x.route][0], 'no');
  }
});
test('route: OAuth unknown keeps a plan B and says to ask first', () => {
  const s = one({ kind: 'device', outside: 'yes', ip: 'yes' });
  assert.equal(s.route, 'relay'); assert.equal(s.askFirst, true);
});
test('person: always the Microsoft sign-in window, never a relay', () => {
  for (const outside of A.YN) for (const oauth of A.YN) assert.equal(one({ kind: 'person', outside, oauth, ip: 'yes' }).route, 'oauth');
});
test('website: OAuth plugin first, sending service if that is ruled out', () => {
  assert.equal(one({ kind: 'website' }).route, 'oauth');
  assert.equal(one({ kind: 'website', oauth: 'no', outside: 'yes' }).route, 'provider');
});
test('settings: wp-config, .env, PHPMailer, Nodemailer, Django, Postfix, msmtp, printer page', () => {
  const cases = [
    ["define('WPMS_SMTP_HOST', 'smtp.office365.com');\ndefine('WPMS_SMTP_USER', 'w@example.com');\ndefine('WPMS_SMTP_PASS', 'zzTOP99');", 'basic'],
    ['MAIL_HOST=smtp.office365.com\nMAIL_USERNAME=w@example.com\nMAIL_PASSWORD="zzTOP99"', 'basic'],
    ["$mail->Host = 'smtp.office365.com';\n$mail->Username = 'w@example.com';\n$mail->Password = 'zzTOP99';", 'basic'],
    ["nodemailer.createTransport({\n host: 'smtp.office365.com',\n auth: { user: 'w@example.com', pass: 'zzTOP99' }\n})", 'basic'],
    ["nodemailer.createTransport({\n host: 'smtp.office365.com',\n auth: { type: 'OAuth2', user: 'w@example.com', clientId: 'x', clientSecret: 'zzTOP99' }\n})", 'oauth'],
    ["EMAIL_HOST = 'smtp.office365.com'\nEMAIL_HOST_USER = 'w@example.com'\nEMAIL_HOST_PASSWORD = 'zzTOP99'", 'basic'],
    ['[smtp.office365.com]:587 w@example.com:zzTOP99', 'basic'],
    ['host smtp.office365.com\nauth xoauth2\nuser w@example.com', 'oauth'],
    ['SMTP server: smtp.office365.com\nPort: 587\n\nUser name: w@example.com\nPassword: zzTOP99', 'basic'],
    ['{"smtp":{"host":"smtp.office365.com","port":587,"auth":true,"user":"w@example.com","pass":"zzTOP99"}}', 'basic']
  ];
  for (const [text, auth] of cases) {
    const c = A.readSettings(text);
    assert.equal(c.length, 1, text); assert.equal(c[0].user, 'w@example.com', text); assert.equal(c[0].auth, auth, text);
    const r = run({ settings: text });
    assert.ok(!JSON.stringify(r).includes('zzTOP99') && !A.render(r, 'en').includes('zzTOP99'), 'secret leaked: ' + text);
  }
});
test('settings: several connections do not swap users or passwords', () => {
  const hostFirst = 'A_HOST=smtp.office365.com\nA_USER=a@example.com\nA_PASS=x1\nB_HOST=smtp.office365.com\nB_USER=b@example.com\nB_AUTH=xoauth2';
  assert.deepEqual(A.readSettings(hostFirst).map((c) => [c.user, c.auth]), [['a@example.com', 'basic'], ['b@example.com', 'oauth']]);
  const userFirst = 'A_USER=a@example.com\nA_PASS=x1\nA_HOST=smtp.office365.com\nB_USER=b@example.com\nB_PASS=x2\nB_HOST=smtp.example.net';
  assert.deepEqual(A.readSettings(userFirst).map((c) => [c.user, c.type]), [['a@example.com', 'm365'], ['b@example.com', 'other']]);
  const json = JSON.stringify({ connections: { one: { username: 'a@example.com', password: 'x', host: 'smtp.office365.com' }, two: { username: 'b@example.com', password: 'y', host: 'smtp.office365.com' } } });
  assert.deepEqual(A.readSettings(json).map((c) => c.user), ['a@example.com', 'b@example.com']);
});
test('settings: port 465 flagged, comments ignored, other servers are not affected', () => {
  assert.ok(run({ settings: 'MAIL_HOST=smtp.office365.com\nMAIL_PORT=465\nMAIL_USER=a@example.com\nMAIL_PASS=x' }).senders[0].notes.includes('port-465'));
  assert.equal(run({ settings: '# MAIL_HOST=smtp.office365.com' }).verdict, 'empty');
  const r = run({ settings: 'HOST=smtp.hve.mx.microsoft\n\nHOST=smtp-hve.office365.com\n\nHOST=example-com.mail.protection.outlook.com\n\nHOST=smtp.azurecomm.net\n\nHOST=smtp.example.net' });
  assert.equal(r.verdict, 'elsewhere'); assert.deepEqual(r.places.map((p) => p.type), ['hve', 'hve', 'mx', 'acs', 'other']);
  assert.match(A.placeText(r.places[1], 'en'), /old address/);
});
test('report and settings about the same mailbox are one sender', () => {
  const r = run({ report: HEAD + 'web@example.com,example.com,TlsAuthLogin,0,0,100,3', settings: "define('WPMS_SMTP_HOST','smtp.office365.com');\ndefine('WPMS_SMTP_USER','web@example.com');" });
  assert.equal(r.senders.length, 1); assert.deepEqual(r.senders[0].from, ['report', 'settings']); assert.equal(r.senders[0].kind, 'website');
});
test('exemption: batches of 10, 50 at most, busiest first, OAuth left out', () => {
  let csv = HEAD; for (let i = 0; i < 57; i++) csv += 'u' + i + '@example.com,example.com,TlsAuthLogin,0,0,100,' + i + '\n';
  const r = run({ report: csv + 'ok@example.com,example.com,XOAUTH2,0,0,100,999' });
  assert.deepEqual(r.batches.map((b) => b.length), [10, 10, 10, 10, 10]); assert.equal(r.batches[0][0], 'u56@example.com');
  assert.equal(r.overflow.length, 7); assert.ok(!r.batches.flat().includes('ok@example.com'));
});
test('exemption: after 31 March 2027 the tool says its dates are old', () => {
  const r = A.analyze({ today: '2027-04-01', report: HEAD + 'a@example.com,example.com,TlsAuthLogin,0,0,100,3' });
  assert.equal(r.batches.length, 0); assert.match(A.render(r, 'en'), /exemption period ended/);
  assert.equal(run({ report: 'a@example.com' }).daysLeft, 93);
});
test('words: both languages have the same keys and every reason has text', () => {
  const keys = (o) => Object.keys(o).sort().flatMap((k) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? keys(o[k]).map((x) => k + '.' + x) : [k + (Array.isArray(o[k]) ? '#' + o[k].length : '')]));
  assert.deepEqual(keys(A.T.en), keys(A.T.es));
  for (const lang of ['en', 'es']) for (const d of Object.keys(A.samples())) assert.doesNotMatch(A.render(run(A.samples()[d]), lang), /undefined|\{\w+\}/);
});
test('huge or hostile text ends quickly', () => {
  const t = Date.now();
  run({ report: 'a'.repeat(400000), settings: 'mail' + 'a-'.repeat(200000) + '\nuser ' + ' '.repeat(100000) });
  assert.equal(run({ report: 'a'.repeat(2000001) }).error, 'too-big');
  assert.ok(Date.now() - t < 5000, (Date.now() - t) + ' ms');
});
test('CLI: exit codes, files, answers and no secret in the output', () => {
  assert.equal(cli('--demo', 'office').status, 1); assert.equal(cli('--demo', 'ready').status, 0);
  assert.equal(cli().status, 2); assert.equal(cli('nope.csv').status, 2); assert.equal(cli('--demo', 'toString').status, 2);
  const r = cli(fx('report.csv'), '--answers', fx('answers.csv'), '--settings', fx('sample.env'), '--json', '--today', TODAY), j = JSON.parse(r.stdout);
  assert.deepEqual(j.senders.map((s) => s.id + ':' + s.route), ['billing@example.com:relay', 'scanner@example.com:hve', 'orders@example.com:oauth', 'crm@example.com:none']);
  assert.ok(!r.stdout.includes('S3cret'));
});
