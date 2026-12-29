// An attachment inside an email must reach the evaluation on its own.
//
// Most claim evidence arrives as a PDF attached to an email, and the email
// body says only "your receipt is attached". The upload list used to tell the
// user "upload PDF separately" for such a mail, which is work the app already
// does: readFileForAI walks the MIME tree and sends each attachment as its own
// block. The hint was left over from before attachment routing existed.
//
// This guards the behaviour the hint's removal depends on. If attachment
// routing ever breaks, the receipts stop reaching the model silently — the
// evaluation would simply value the claim without them.
//
//   npm run test:emlattach

import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = 'file://' + path.resolve(HERE, '..', '..', 'index.html');
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const G = '\x1b[32m', R = '\x1b[31m', D = '\x1b[2m', X = '\x1b[0m';
let failures = 0;
const check = (name, cond, detail) => cond
  ? console.log(`${G}PASS${X}  ${name}`)
  : (console.log(`${R}FAIL${X}  ${name}\n      ${D}${detail}${X}`), failures++);

const browser = await chromium.launch(LAUNCH);
const page = await (await browser.newContext()).newPage();
for (const h of ['**://*.gstatic.com/**', '**://*.jsdelivr.net/**', '**://*.googleapis.com/**', '**://cdnjs.cloudflare.com/**', '**://open.er-api.com/**'])
  await page.route(h, r => r.abort());
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(FILE, { waitUntil: 'load' });
await page.waitForTimeout(1200);
check('page loads with no errors', errors.length === 0, errors.join(' | '));

const MINI_PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n'
  + '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
  + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

const r = await page.evaluate(async (pdf) => {
  const mk = (parts) => 'data:message/rfc822;base64,'
    + btoa(unescape(encodeURIComponent(parts.join('\r\n'))));
  const b64pdf = btoa(pdf);
  const headers = (subject) => [
    'From: Airbnb <noreply@airbnb.com>', 'To: claimant@example.com',
    'Subject: ' + subject, 'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="BOUND1"', ''];

  // The real shape: an empty-ish body, the evidence in the attachment.
  const withPdf = mk(headers('Confirmed - here is your Airbnb receipt').concat([
    '--BOUND1', 'Content-Type: text/plain; charset=utf-8', '', 'Your receipt is attached.', '',
    '--BOUND1', 'Content-Type: application/pdf; name="airbnb-receipt.pdf"',
    'Content-Disposition: attachment; filename="airbnb-receipt.pdf"',
    'Content-Transfer-Encoding: base64', '', b64pdf, '', '--BOUND1--', '']));

  // Two attachments must both arrive, not just the first.
  const withTwo = mk(headers('Reservation confirmation').concat([
    '--BOUND1', 'Content-Type: text/plain; charset=utf-8', '', 'Documents attached.', '',
    '--BOUND1', 'Content-Type: application/pdf; name="booking.pdf"',
    'Content-Disposition: attachment; filename="booking.pdf"',
    'Content-Transfer-Encoding: base64', '', b64pdf, '',
    '--BOUND1', 'Content-Type: application/pdf; name="cancellation.pdf"',
    'Content-Disposition: attachment; filename="cancellation.pdf"',
    'Content-Transfer-Encoding: base64', '', b64pdf, '', '--BOUND1--', '']));

  const read = async (d, name) => (await readFileForAI({ name, ext: 'eml', data: d, size: 2048 }))
    .map(b => ({ type: b.type, title: b.title || '', media: (b.source && b.source.media_type) || '',
                 text: b.type === 'text' ? String(b.text) : '' }));
  return { one: await read(withPdf, 'airbnb.eml'), two: await read(withTwo, 'booking.eml') };
}, MINI_PDF);

const docs = r.one.filter(b => b.type === 'document');
check('a PDF attached to an email is sent as its own document block',
  docs.length === 1 && docs[0].media === 'application/pdf', JSON.stringify(r.one.map(b => b.type)));
check('and it is labelled so the reader knows it came from the email',
  /EMAIL ATTACHMENT/.test(docs[0] ? docs[0].title : ''), JSON.stringify(docs[0]));
check('its filename is carried through',
  /airbnb-receipt\.pdf/.test(docs[0] ? docs[0].title : ''), JSON.stringify(docs[0]));
check('the email body still comes through beside it',
  r.one.some(b => b.type === 'text' && /receipt is attached/i.test(b.text)),
  JSON.stringify(r.one.map(b => b.text.slice(0, 50))));

const docs2 = r.two.filter(b => b.type === 'document');
check('every attachment arrives, not only the first',
  docs2.length === 2, JSON.stringify(docs2.map(d => d.title)));
check('each keeps its own filename',
  /booking\.pdf/.test(docs2.map(d => d.title).join(' ')) && /cancellation\.pdf/.test(docs2.map(d => d.title).join(' ')),
  JSON.stringify(docs2.map(d => d.title)));

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}an attachment inside an email reaches the evaluation on its own${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
