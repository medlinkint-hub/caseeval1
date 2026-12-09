// The evaluation report must carry the amounts it was based on.
//
// A report that states an approved figure with no itemised backing cannot be
// checked months later, or sent to an insurer who asks what the number is made
// of. The annex and its downloadable copy are what make the verdict auditable.
//
//   npm run test:amounts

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

// A case with two invoices, one multi-currency, with line items.
const built = await page.evaluate(() => {
  const caseId = 'amt-test';
  CASES = [{
    id: caseId, caseNum: 'MAP-1709', patient: 'Siria Tringali',
    eval: 'Some evaluation text.\n\nDECISION: PARTIALLY APPROVED\nAPPROVED AMOUNT: EUR 2500.00',
    lastDecision: 'PARTIALLY APPROVED', amountClaimed: '9762.51',
  }];
  const invoices = [
    { filename: 'TicketDetails (5).PDF', totalEUR: 2892.00, cur: 'EUR',
      data: { provider_name: 'Turkish Airlines', invoice_number: 'TFZUDW', currency: 'EUR',
        purchase_date: '2026-11-24', card_last4: '811', total: 2892.00,
        line_items: [
          { description: 'Flight fare', category: 'other', quantity: 1, unit_price: 1933.00, total: 1933.00, ipmi_eligibility: 'requires_review' },
          { description: 'Fuel surcharge', category: 'other', quantity: 1, unit_price: 695.00, total: 695.00, ipmi_eligibility: 'excluded', eligibility_reason: 'not a medical cost' },
          { description: 'Passenger service charge', category: 'other', quantity: 1, unit_price: 264.00, total: 264.00, ipmi_eligibility: 'requires_review' },
        ] } },
    { filename: 'pharmacy.pdf', totalEUR: 45.00, cur: 'THB',
      data: { provider_name: 'Bangkok Pharmacy', invoice_number: 'BP-99', currency: 'THB', total: 1750.00,
        line_items: [{ description: 'Paracetamol', category: 'medication', quantity: 2, unit_price: 875.00, total: 1750.00, ipmi_eligibility: 'eligible' }] } },
  ];
  try { localStorage.setItem('invs_' + caseId, JSON.stringify(invoices)); } catch (e) {}

  const annex = buildInvoiceAnnexHTML(caseId);
  const csv = buildInvoiceCSV(caseId);
  return { annex, csv, annexLen: annex.length, csvLines: csv.split('\r\n').length };
});

// ── The annex ───────────────────────────────────────────────────────────
check('annex is produced', built.annexLen > 0, `length ${built.annexLen}`);
check('annex names both providers',
  built.annex.includes('Turkish Airlines') && built.annex.includes('Bangkok Pharmacy'), 'a provider is missing');
check('annex shows individual line items',
  built.annex.includes('Flight fare') && built.annex.includes('Fuel surcharge') && built.annex.includes('Paracetamol'),
  'a line item is missing');
check('annex shows the original currency, not only EUR',
  built.annex.includes('THB'), 'THB invoice was not shown in its own currency');
check('annex carries the invoice reference', built.annex.includes('TFZUDW'), 'reference missing');
check('annex shows a grand total', /Grand Total/i.test(built.annex), 'no grand total');

// ── The downloadable copy ───────────────────────────────────────────────
check('CSV is produced', built.csv.length > 0, 'empty');
check('CSV has a header plus one row per line item (4 items + header)',
  built.csvLines === 5, `${built.csvLines} lines`);
check('CSV carries the case and patient', built.csv.includes('MAP-1709') && built.csv.includes('Siria Tringali'),
  'case or patient missing');
check('CSV carries each line item', ['Flight fare', 'Fuel surcharge', 'Paracetamol'].every(x => built.csv.includes(x)),
  'a line item is missing from the CSV');

// A value beginning with "=" must not execute when opened in Excel.
const inject = await page.evaluate(() => {
  const caseId = 'inj-test';
  CASES = [{ id: caseId, caseNum: 'X-1', patient: 'P' }];
  localStorage.setItem('invs_' + caseId, JSON.stringify([{ filename: 'f.pdf', cur: 'EUR',
    data: { provider_name: '=cmd|calc', currency: 'EUR', total: 10,
      line_items: [{ description: '=1+1', total: 10, ipmi_eligibility: 'eligible' }] } }]));
  return buildInvoiceCSV(caseId);
});
check('formula-like text is neutralised in the CSV',
  inject.includes("'=cmd|calc") && inject.includes("'=1+1"),
  'a cell starting with = was left executable');

// ── The saved report must contain the annex ─────────────────────────────
const report = await page.evaluate(() => {
  const caseId = 'amt-test';
  // Re-establish the case: the injection test above replaced CASES, and
  // saveEvalAsDocument returns early when it cannot find the case.
  CASES = [{
    id: caseId, caseNum: 'MAP-1709', patient: 'Siria Tringali',
    eval: 'DECISION: PARTIALLY APPROVED', lastDecision: 'PARTIALLY APPROVED', amountClaimed: '9762.51',
  }];
  if (!getC(caseId)) throw new Error('fixture broken: case not resolvable, test would prove nothing');
  // saveEvalAsDocument writes into FILES; read the generated HTML back out.
  FILES = []; _filesForCaseId = caseId; window._currentCaseId = caseId;
  saveEvalAsDocument(caseId, 'DECISION: PARTIALLY APPROVED\nAPPROVED AMOUNT: EUR 2500.00', 'PARTIALLY APPROVED');
  const rep = FILES.find(f => f._isEvalReport);
  if (!rep) return { found: false };
  const html = decodeURIComponent(escape(atob(String(rep.data).split(',')[1])));
  return { found: true, hasAnnex: html.includes('Annex A'), hasItem: html.includes('Flight fare'),
           hasDownload: html.includes('Download these amounts'), len: html.length };
});
check('an evaluation report was saved', report.found, 'no report in FILES');
check('saved report contains Annex A', report.hasAnnex === true, 'annex missing from the saved report');
check('saved report contains the line items', report.hasItem === true, 'line items missing');
check('saved report offers the amounts as a download', report.hasDownload === true, 'no download link');

await browser.close();
console.log(failures ? `\n${R}${failures} failure(s)${X}\n` : `\n${G}extracted amounts reach the report and the download${X}\n`);
process.exit(failures ? 1 : 0);
