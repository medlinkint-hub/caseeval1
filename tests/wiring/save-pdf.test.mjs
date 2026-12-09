// Save PDF must actually open a document carrying the evaluation and its
// annexes — not merely be callable.
//
// It was broken for a different reason than it looked: a brace error left
// exportEvalPDF nested inside buildInvoiceAnnexHTML, so clicking the button
// did nothing and logged nothing. These checks exercise the real path.
//
//   npm run test:pdf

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
const ctx = await browser.newContext();
const page = await ctx.newPage();
for (const h of ['**://*.gstatic.com/**', '**://*.jsdelivr.net/**', '**://*.googleapis.com/**', '**://cdnjs.cloudflare.com/**'])
  await page.route(h, r => r.abort());
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(FILE, { waitUntil: 'load' });
await page.waitForTimeout(1200);
check('page loads with no errors', errors.length === 0, errors.join(' | '));

// The button must be wired to a function that exists at runtime.
const reachable = await page.evaluate(() => typeof exportEvalPDF);
check('exportEvalPDF exists in global scope when the button is clicked',
  reachable === 'function', `typeof exportEvalPDF === "${reachable}"`);

// A fully populated case: evaluation, receipts and wear & tear items.
await page.evaluate(() => {
  const id = 'pdf-case';
  CASES = [{ id, caseNum: 'MAP-1900', patient: 'Pdf Patient', dol: '2026-06-15',
    insurer: 'Test Insurer', country: 'GR', amountClaimed: '5000', currency: 'EUR',
    desc: 'Baggage delayed on arrival.',
    eval: 'Evaluation body here.\n\nDECISION: PENDING INFORMATION\nAPPROVED AMOUNT: N/A',
    lastDecision: 'PENDING INFORMATION',
    twItems: [
      { name: 'Lost laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', basis: 'owned' },
      { name: 'Toothpaste', cost: 8, basis: 'necessity', purchaseDate: '2026-06-17' },
    ] }];
  window._currentCaseId = id; FILES = []; _filesForCaseId = id;
  localStorage.setItem('invs_' + id, JSON.stringify([
    { filename: 'shop.pdf', totalEUR: 100, cur: 'EUR',
      data: { provider_name: 'Zara Thessaloniki', invoice_number: 'INV-77', currency: 'EUR',
        purchase_date: '2026-05-15', total: 100,
        line_items: [{ description: 'Rain jacket', category: 'other', total: 100 }] } },
  ]));
});

// Capture what the button actually produces, by intercepting the blob it opens.
const produced = await page.evaluate(() => new Promise(resolve => {
  const realOpen = window.open, realCreate = URL.createObjectURL;
  let captured = null, opened = false;
  URL.createObjectURL = function (blob) {
    blob.text().then(t => { captured = t; });
    return 'blob:captured';
  };
  window.open = function () { opened = true; return { focus() {}, print() {}, onload: null, document: { title: '' } }; };
  let threw = null;
  try { exportEvalPDF('pdf-case'); } catch (e) { threw = e.message + ' | ' + (e.stack || '').split('\n')[1]; }
  setTimeout(() => {
    URL.createObjectURL = realCreate; window.open = realOpen;
    resolve({ threw, opened, html: captured });
  }, 400);
}));

check('clicking Save PDF does not throw', produced.threw === null, String(produced.threw));
check('it opens a document', produced.opened === true, 'window.open was never called');
check('the document has real content', !!produced.html && produced.html.length > 2000,
  `length ${produced.html ? produced.html.length : 0}`);

const h = produced.html || '';
check('the PDF carries the case and patient', h.includes('MAP-1900') && h.includes('Pdf Patient'), 'case details missing');
check('the PDF carries the evaluation text', h.includes('Evaluation body here'), 'evaluation body missing');
check('the PDF carries the decision', /PENDING INFORMATION/.test(h), 'decision missing');
check('the PDF carries the extracted amounts (Annex A)',
  h.includes('Zara Thessaloniki') && h.includes('Rain jacket'), 'invoice annex missing');
check('the PDF carries the wear & tear workings (Annex B)',
  /Annex B/.test(h) && h.includes('Lost laptop'), 'wear & tear annex missing');
check('the PDF shows the wear & tear deduction, not just the end figure',
  /Less W&amp;T|Less W&T/.test(h) && /300\.00/.test(h), 'per-item deduction missing');
check('the PDF keeps an at-cost necessity out of the depreciation',
  h.includes('Toothpaste') && /immediate necessity - paid at cost/.test(h), 'necessity basis missing');

check('no page errors were raised by producing it', errors.length === 0, errors.join(' | '));

// With no evaluation there is nothing to export, and it must say so quietly.
const empty = await page.evaluate(() => {
  CASES.push({ id: 'pdf-empty', caseNum: 'MAP-1901', patient: 'No Eval' });
  let opened = false; const realOpen = window.open;
  window.open = function () { opened = true; return null; };
  let threw = null;
  try { exportEvalPDF('pdf-empty'); } catch (e) { threw = e.message; }
  window.open = realOpen;
  return { opened, threw };
});
check('a case with no evaluation exports nothing instead of failing',
  empty.opened === false && empty.threw === null, JSON.stringify(empty));

await browser.close();
console.log(failures === 0 ? `\n${G}Save PDF works end to end${X}` : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
