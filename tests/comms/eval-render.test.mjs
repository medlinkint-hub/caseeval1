// The evaluation is markdown; the PDF and the saved report are what a client
// or an insurer actually reads.
//
// Rendered line by line, a markdown table arrives as rows of "|---|---|---|".
// That is how the wear & tear table looked on a real claim. These checks use
// that table verbatim and prove it comes out as a table, in both documents,
// from one shared renderer.
//
//   npm run test:render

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
for (const h of ['**://*.gstatic.com/**', '**://*.jsdelivr.net/**', '**://*.googleapis.com/**', '**://cdnjs.cloudflare.com/**'])
  await page.route(h, r => r.abort());
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(FILE, { waitUntil: 'load' });
await page.waitForTimeout(1200);
check('page loads with no errors', errors.length === 0, errors.join(' | '));

// The section as it came out of a real evaluation, MAP-1713.
const EVAL = [
  '### 9b. WEAR AND TEAR / DEPRECIATION TABLE',
  '',
  'Applying Section E Depreciation Table by item age as of 15/11/2026:',
  '',
  '| Item | Purchase Date | Age | Category | Band | W&T % | Full Price | W&T Deducted | Payable (pre-sublimit) |',
  '|---|---|---|---|---|---|---|---|---|',
  '| Louis Vuitton bag | 18.12.2022 | — | — | — | — | USD 4,009.88 | — | EXCLUDED — description mismatch, PENDING |',
  '| Backpack Samsonite | 18.11.2025 | 11.9 months | Clothing/Personal | Over 6-12 months | 10% | EUR 56.25 | EUR 5.63 | EUR 50.62 |',
  '| Lacoste sneakers | 11.12.2025 | 11.1 months | Clothing/Personal | Over 6-12 months | 10% | EUR 69.00 | EUR 6.90 | EUR 62.10 |',
  '| **TOTAL (2 items)** | | | | | | EUR 125.25 | EUR 12.53 | EUR 112.72 |',
  '',
  'A line with an <angle bracket> and an & ampersand.',
  '',
  'DECISION: PARTIALLY APPROVED',
].join('\n');

const r = await page.evaluate(src => {
  const html = evalBodyHTML(src, '#f59e0b', '#fef3c7');
  const d = document.createElement('div');
  d.innerHTML = html;
  const t = d.querySelector('table');
  return {
    html,
    tables: d.querySelectorAll('table').length,
    headers: t ? [...t.querySelectorAll('th')].map(e => e.textContent.trim()) : [],
    rows: t ? t.querySelectorAll('tbody tr').length : 0,
    firstCells: t ? [...t.querySelectorAll('tbody tr')[0].querySelectorAll('td')].map(e => e.textContent.trim()) : [],
    totalRowBold: t ? /font-weight:700/.test([...t.querySelectorAll('tbody tr')].pop().getAttribute('style') || '') : false,
    alignOfMoney: t ? [...t.querySelectorAll('tbody tr')[1].querySelectorAll('td')].map(e => (e.getAttribute('style').match(/text-align:(\w+)/) || [])[1]) : [],
    text: d.textContent,
  };
}, EVAL);

check('the markdown table becomes a real table', r.tables === 1, `${r.tables} table(s) rendered`);
check('no pipe-and-dash separator survives into the document',
  !/\|---/.test(r.text) && !/\|\s*---\s*\|/.test(r.text), 'separator row still visible');
check('the column headings are read into the table head',
  r.headers.length === 9 && r.headers[0] === 'Item' && r.headers[5] === 'W&T %',
  JSON.stringify(r.headers));
check('every item row is kept', r.rows === 4, `${r.rows} body rows`);
check('the cells land in the right columns',
  r.firstCells[0] === 'Louis Vuitton bag' && /4,009\.88/.test(r.firstCells[6]),
  JSON.stringify(r.firstCells));
check('an empty cell shows a dash rather than a blank gap',
  r.firstCells.some(c => c === '—'), JSON.stringify(r.firstCells));
check('the total row is set apart', r.totalRowBold === true, 'total row not emphasised');
check('money columns are right-aligned',
  r.alignOfMoney[6] === 'right' && r.alignOfMoney[7] === 'right' && r.alignOfMoney[8] === 'right',
  JSON.stringify(r.alignOfMoney));
check('bold inside a cell is rendered, not printed as asterisks',
  /<strong>TOTAL \(2 items\)<\/strong>/.test(r.html) && !/\*\*/.test(r.text), 'asterisks survived');
check('the decision line is still styled as the verdict',
  /PARTIALLY APPROVED/.test(r.html) && /#f59e0b/.test(r.html), 'verdict styling missing');
check('a markdown heading becomes a heading, without its hashes',
  /9b\. WEAR AND TEAR/.test(r.text) && !/###/.test(r.text), 'hashes survived');
check('model output is escaped, so stray markup cannot become HTML',
  /&lt;angle bracket&gt;/.test(r.html) && /&amp; ampersand/.test(r.html), 'not escaped');

// A total row is often labelled in the second column, because the first
// holds a row number. Checking only the first cell missed it.
const totals = await page.evaluate(() => {
  const md = [
    '| No. | Item | Full price | Payable |',
    '|---:|---|---:|---:|',
    '| 1 | Sneakers | EUR 69.00 | EUR 62.10 |',
    '| | **TOTAL (1 item)** | **EUR 69.00** | **EUR 62.10** |',
  ].join('\n');
  const d = document.createElement('div');
  d.innerHTML = evalBodyHTML(md, '#1a2a72');
  const rows = [...d.querySelectorAll('tbody tr')];
  const last = rows[rows.length - 1];
  return {
    styled: /font-weight:700/.test(last.getAttribute('style') || ''),
    ruled: /border-top:2px solid/.test(last.querySelector('td').getAttribute('style') || ''),
    emptyCellBlank: last.querySelectorAll('td')[0].textContent.trim(),
    itemRowDash: rows[0].querySelectorAll('td')[0].textContent.trim(),
  };
});
check('a total row labelled in the second column is still recognised',
  totals.styled === true && totals.ruled === true, JSON.stringify(totals));
check('a blank cell on a total row stays blank rather than showing a dash',
  totals.emptyCellBlank === '', JSON.stringify(totals.emptyCellBlank));

// Text that is not a table must be left alone.
const plain = await page.evaluate(() => {
  const html = evalBodyHTML('A sentence with a | pipe in it.\nAnother line.\n\n- a bullet', '#1a2a72');
  const d = document.createElement('div'); d.innerHTML = html;
  return { tables: d.querySelectorAll('table').length, text: d.textContent };
});
check('a stray pipe in a sentence does not create a table',
  plain.tables === 0 && /pipe in it/.test(plain.text), JSON.stringify(plain));

// Markdown tables come both with and without the outer pipes; a model emits
// either. The style without them used to be left as text, so "---|---"
// reached the document - the very thing this renderer exists to prevent.
const shapes = await page.evaluate(() => {
  const t = md => {
    const d = document.createElement('div');
    d.innerHTML = evalBodyHTML(md, '#1a2a72');
    return { tables: d.querySelectorAll('table').length,
             rows: d.querySelectorAll('tbody tr').length,
             aligns: [...d.querySelectorAll('tbody td')].map(e => (e.getAttribute('style').match(/text-align:(\w+)/) || [])[1]),
             pipes: /---\|/.test(d.textContent), text: d.textContent };
  };
  return {
    noOuter:   t('A | B\n---|---\n1 | 2'),
    aligned:   t('Item | Cost\n:--- | ---:\nShoes | EUR 69.00'),
    afterward: t('| A | B |\n|---|---|\n| 1 | 2 |\nA sentence with one | pipe.'),
    hrule:     t('before\n\n---\n\nafter'),
    prose:     t('Use a | pipe | here and there.'),
    noBody:    t('| A | B |\n|---|---|'),
    ragged:    t('| A | B | C |\n|---|---|---|\n| 1 | 2 |'),
  };
});
check('a table written without the outer pipes is still rendered as a table',
  shapes.noOuter.tables === 1 && shapes.noOuter.rows === 1 && shapes.noOuter.pipes === false,
  JSON.stringify(shapes.noOuter));
check('its alignment markers are honoured',
  shapes.aligned.aligns[0] === 'left' && shapes.aligned.aligns[1] === 'right',
  JSON.stringify(shapes.aligned.aligns));
check('a sentence after a table is not swallowed into it',
  shapes.afterward.rows === 1 && /A sentence with one \| pipe\./.test(shapes.afterward.text),
  JSON.stringify(shapes.afterward));
check('a horizontal rule is not mistaken for a table',
  shapes.hrule.tables === 0 && /before/.test(shapes.hrule.text), JSON.stringify(shapes.hrule));
check('pipes in ordinary prose do not make a table',
  shapes.prose.tables === 0 && /pipe \| here/.test(shapes.prose.text), JSON.stringify(shapes.prose));
check('a header with no rows under it does not throw',
  shapes.noBody.tables === 1 && shapes.noBody.rows === 0, JSON.stringify(shapes.noBody));
check('a row with fewer cells than the header does not throw',
  shapes.ragged.tables === 1 && shapes.ragged.rows === 1, JSON.stringify(shapes.ragged));

// Both documents must use it, so they cannot drift apart.
const both = await page.evaluate(() => {
  const caseId = 'rend';
  CASES = [{ id: caseId, caseNum: 'MAP-1713', patient: 'Render Patient', dol: '2026-11-15',
    eval: '| A | B |\n|---|---|\n| 1 | 2 |\n\nDECISION: PARTIALLY APPROVED',
    lastDecision: 'PARTIALLY APPROVED' }];
  window._currentCaseId = caseId; FILES = []; _filesForCaseId = caseId;
  localStorage.removeItem('invs_' + caseId);

  // The saved report.
  saveEvalAsDocument(caseId, getC(caseId).eval, 'PARTIALLY APPROVED');
  const rep = FILES.find(f => f._isEvalReport);
  const reportHtml = rep ? decodeURIComponent(escape(atob(String(rep.data).split(',')[1]))) : '';

  // The PDF.
  let pdfHtml = '';
  const realCreate = URL.createObjectURL, realOpen = window.open;
  URL.createObjectURL = function (b) { b.text().then(t => { pdfHtml = t; }); return 'blob:x'; };
  window.open = function () { return { focus() {}, print() {}, onload: null }; };
  exportEvalPDF(caseId);
  return new Promise(res => setTimeout(() => {
    URL.createObjectURL = realCreate; window.open = realOpen;
    res({ reportHtml, pdfHtml });
  }, 400));
});
check('the saved report renders the table as a table',
  /<table/.test(both.reportHtml) && !/\|---\|/.test(both.reportHtml), 'report still shows pipes');
check('the PDF renders the table as a table',
  /<table/.test(both.pdfHtml) && !/\|---\|/.test(both.pdfHtml), 'PDF still shows pipes');

// ── A wide table must not push the body text off the page ──────────────
// Section 9 specifies tables of up to twelve columns. The headers used to
// carry white-space:nowrap, which gives such a table a minimum width it can
// never shrink below: the whole report then grew wider than the window and the
// paragraphs beside it were CLIPPED mid-word at the right edge rather than
// wrapping. Reported from a real case (MAP-1741) and reproduced at 1024px,
// where the report overflowed by 50px.
const WIDE = [
  '| No. | Invoice | Date of service | Charge description (as written) | Qty | Unit price | Line total | Category | Benchmark LOW-HIGH | Assessment | Eligible amount | Reason |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|',
  '| 1 | INV-2026-0098 | 24 November 2026 | Cruise cancellation charge (100% non-refundable per the cruise line terms) | 1 | GBP 8,658.00 | GBP 8,658.00 | Cancellation | no benchmark | REASONABLE | EUR 10,130.86 | Matched pair of Booking and Cancellation invoices from the same supplier showing 100 per cent non-refundability |',
].join('\n');
const PARA = 'No benchmarking against Section III R&C tables is applicable here, because this is not a medical treatment invoice subject to R&C scrutiny — it is a straightforward cancellation charge, evidenced by a matched pair of Booking/Cancellation invoices from the same supplier.';

const wideHtml = await page.evaluate(([w, p]) =>
  evalBodyHTML([p, w, p].join('\n\n'), '#1a2a72', '#1a2a7215'), [WIDE, PARA]);

check('a wide table is wrapped in a scroller so it cannot widen the page',
  /eval-table-wrap/.test(wideHtml) && /overflow-x:auto/.test(wideHtml),
  wideHtml.slice(0, 200));
check('table headers are allowed to wrap, so the table can shrink',
  !/<th[^>]*white-space:nowrap/.test(wideHtml),
  (wideHtml.match(/<th[^>]*>/) || [''])[0]);

// Measure the real thing at the widths that used to break.
const CSS = 'body{font-family:Arial,sans-serif;font-size:12px;margin:0;padding:20px}'
  + '.eval-body{font-size:11.5px;line-height:1.7;overflow-wrap:break-word}'
  + '.eval-table-wrap{max-width:100%;overflow-x:auto}';
const widths = [1366, 1024, 900, 760];
const measured = [];
for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 } });
  const p2 = await ctx.newPage();
  await p2.setContent('<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + CSS
    + '</style></head><body><div class="eval-body">' + wideHtml + '</div></body></html>', { waitUntil: 'load' });
  // The page being wider than the window IS the clipping: the paragraphs are
  // block-level, so they stretch to the body's width and the text past the
  // window edge is simply not shown. Measuring the page is therefore the
  // meaningful test; measuring each paragraph's right edge is not, because it
  // never exceeds the body and so can never fail.
  measured.push(await p2.evaluate((w) => {
    const de = document.documentElement;
    return { w, over: de.scrollWidth - de.clientWidth };
  }, w));
  await ctx.close();
}
measured.forEach(m => {
  check('at ' + m.w + 'px the report does not overflow the page, so no text is cut off',
    m.over === 0, JSON.stringify(m));
});

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}evaluation tables render as tables${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
