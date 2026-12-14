// The wear & tear calculator decides what HWA actually pays on a baggage claim.
//
// Every figure here is money: a band boundary off by one month, a category
// guessed wrongly, or an unassessable item quietly valued at zero all change
// the settlement. The age bands come straight from HWA_TW_CALCULATOR.xlsx and
// are checked against an independent transcription of the workbook's own
// IF-chain, so a future edit to the table cannot drift away from the sheet
// unnoticed.
//
//   npm run test:tw

import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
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

// ── 1. The rate table still matches the workbook ────────────────
const table = await page.evaluate(() => ({ cats: TW_CATEGORIES, bands: TW_BANDS.map(b => b.label), rates: TW_DEFAULT_RATES }));
const SHEET = {
  'Clothing and Personal Effects':    [0,    0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40],
  'Jewellery':                        [0,    0,    0,    0.05, 0.10, 0.15, 0.20, 0.25],
  'Electronic Equipment':             [0,    0.05, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60],
  'Cosmetics, Toiletries & Perfumes': [0.50, 0.50, 0.50, 0.60, 0.70, 0.80, 0.90, 0.65],
  'Winter Sports':                    [0.05, 0.10, 0.15, 0.35, 0.55, 0.70, 0.80, 1.00],
};
check('all five workbook categories present', table.cats.length === 5 && Object.keys(SHEET).every(c => table.cats.includes(c)), table.cats.join(' | '));
check('eight age bands present', table.bands.length === 8, table.bands.join(' | '));
const rateDiffs = Object.keys(SHEET).flatMap(c =>
  SHEET[c].map((v, i) => Math.abs((table.rates[c] || [])[i] - v) < 1e-9 ? null : `${c}[${i}] app=${(table.rates[c]||[])[i]} sheet=${v}`).filter(Boolean));
check('every rate matches HWA_TW_CALCULATOR.xlsx', rateDiffs.length === 0, rateDiffs.join('; '));

// ── 2. Band lookup vs the workbook's own IF-chain ───────────────
// IF(age<=1,1,IF(age<=6,2,IF(age<=12,3,IF(age<=24,4,IF(age<=36,5,IF(age<=48,6,IF(age<=60,7,8)))))))
const ages = [];
for (let a = 0; a <= 800; a++) ages.push(a / 10);
[1, 1.5, 6, 6.01, 12, 12.01, 24, 36, 48, 60, 60.01, 61, 120, 999].forEach(a => ages.push(a));
const gotBands = await page.evaluate(as => as.map(a => twBandIndex(a) + 1), ages);
const xl = a => a <= 1 ? 1 : a <= 6 ? 2 : a <= 12 ? 3 : a <= 24 ? 4 : a <= 36 ? 5 : a <= 48 ? 6 : a <= 60 ? 7 : 8;
const bandMiss = ages.map((a, i) => gotBands[i] === xl(a) ? null : `age ${a}: app band ${gotBands[i]}, workbook ${xl(a)}`).filter(Boolean);
check(`band lookup agrees with the workbook across ${ages.length} ages`, bandMiss.length === 0, bandMiss.slice(0, 5).join('; '));

// Upper limits are inclusive, which is what the workbook's <= does.
const incl = await page.evaluate(() => ({
  at1: twRateFor('Clothing and Personal Effects', 1),      justOver1: twRateFor('Clothing and Personal Effects', 1.01),
  at6: twRateFor('Clothing and Personal Effects', 6),      justOver6: twRateFor('Clothing and Personal Effects', 6.01),
  at60: twRateFor('Electronic Equipment', 60),             justOver60: twRateFor('Electronic Equipment', 60.01),
  decimalAge: twRateFor('Winter Sports', 1.5),
}));
check('exactly 1 month is still the 0% band', incl.at1 === 0 && incl.justOver1 === 0.05, JSON.stringify(incl));
check('exactly 6 months stays in the 1–6 band', incl.at6 === 0.05 && incl.justOver6 === 0.10, JSON.stringify(incl));
check('exactly 60 months stays in the 48–60 band', incl.at60 === 0.50 && incl.justOver60 === 0.60, JSON.stringify(incl));
check('a decimal age (1.5 months) is accepted', incl.decimalAge === 0.10, String(incl.decimalAge));

// An unusable age or category must not resolve to a rate.
const unusable = await page.evaluate(() => ({
  noCat: twRateFor('', 5), badCat: twRateFor('Furniture', 5),
  negative: twRateFor('Jewellery', -2), blank: twRateFor('Jewellery', ''),
  text: twRateFor('Jewellery', 'six'),
}));
check('no rate is invented for a missing or unknown category',
  unusable.noCat === null && unusable.badCat === null, JSON.stringify(unusable));
check('no rate is invented for a negative, blank or non-numeric age',
  unusable.negative === null && unusable.blank === null && unusable.text === null, JSON.stringify(unusable));

// ── 3. Age in calendar months ───────────────────────────────────
const dateCases = [
  ['2026-01-15', '2026-01-15', 0,   1, 'same day'],
  ['2026-01-15', '2026-02-15', 1,   1, 'exactly one month is still 0%'],
  ['2026-01-15', '2026-02-16', null, 2, 'one month and a day crosses into 5%'],
  ['2026-01-15', '2026-07-15', 6,   2, 'exactly six months'],
  ['2026-01-15', '2026-07-16', null, 3, 'a day over six months'],
  ['2026-01-15', '2026-07-14', null, 2, 'a day under six months'],
  ['2026-01-31', '2026-02-28', 1,   1, '31 Jan + 1 month clamps to 28 Feb'],
  ['2021-01-15', '2026-01-15', 60,  7, 'exactly sixty months'],
  ['2021-01-15', '2026-01-16', null, 8, 'a day over sixty months'],
];
const dateGot = await page.evaluate(cs => cs.map(([p, l]) => {
  const a = twAgeMonths(p, l);
  return { a, band: twBandIndex(a) + 1 };
}), dateCases);
const dateMiss = dateCases.map(([p, l, wantAge, wantBand, why], i) => {
  const g = dateGot[i];
  const okA = wantAge === null || Math.abs(g.a - wantAge) < 1e-9;
  return (okA && g.band === wantBand) ? null : `${why}: ${p}→${l} age=${g.a} band=${g.band} (want age ${wantAge ?? 'any'}, band ${wantBand})`;
}).filter(Boolean);
check(`age lands in the right band across ${dateCases.length} calendar cases`, dateMiss.length === 0, dateMiss.join('; '));

const dateEdge = await page.evaluate(() => ({
  reversed: twAgeMonths('2026-07-15', '2026-01-15'),
  noLoss: twAgeMonths('2026-01-15', ''),
  junk: twAgeMonths('not a date', '2026-01-15'),
}));
check('an item bought after the loss is not aged',
  dateEdge.reversed === null && dateEdge.noLoss === null && dateEdge.junk === null, JSON.stringify(dateEdge));

// ── 4. Per-item value and the totals ────────────────────────────
const calc = await page.evaluate(() => twCalculate([
  { name: 'Jacket', cost: 200,  ageMonths: 7,  category: 'Clothing and Personal Effects' }, // 10% → 180
  { name: 'Laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment' },          // 30% → 700
  { name: 'Ring',   cost: 500,  ageMonths: 1,  category: 'Jewellery' },                     //  0% → 500
  { name: 'Skis',   cost: 400,  ageMonths: 70, category: 'Winter Sports' },                 // 100% → 0
]));
check('each item is cost × (1 − rate), as the sheet computes column E',
  calc.rows[0].currentValue === 180 && calc.rows[1].currentValue === 700 &&
  calc.rows[2].currentValue === 500 && calc.rows[3].currentValue === 0,
  calc.rows.map(r => `${r.name}=${r.currentValue}`).join(' '));
check('a 100% category writes the item down to zero, not below',
  calc.rows[3].currentValue === 0 && calc.rows[3].resolved === true, JSON.stringify(calc.rows[3]));
check('totals match the sheet (2100 → 1380, deduction 720)',
  calc.totalInitial === 2100 && calc.totalAfter === 1380 && Math.abs(calc.deduction - 720) < 1e-9,
  `initial=${calc.totalInitial} after=${calc.totalAfter} deduction=${calc.deduction}`);

// The dangerous case: an item nobody has assessed yet.
const partial = await page.evaluate(() => twCalculate([
  { name: 'Shirt',     cost: 100, ageMonths: 7,  category: 'Clothing and Personal Effects' }, // 10% → 90
  { name: 'Mystery',   cost: 300, ageMonths: 7,  category: '' },                              // no category
  { name: 'Undated',   cost: 250, ageMonths: '', category: 'Jewellery' },                     // no age
]));
check('an unassessed item is flagged, not given a rate',
  partial.unresolved === 2 && partial.rows[1].resolved === false && partial.rows[2].resolved === false,
  JSON.stringify(partial.rows.map(r => r.resolved)));
check('an unassessed item is not valued at zero',
  partial.rows[1].currentValue === null && partial.rows[2].currentValue === null,
  JSON.stringify(partial.rows.map(r => r.currentValue)));
check('an unassessed item adds nothing to the wear & tear deduction',
  Math.abs(partial.deduction - 10) < 1e-9 && partial.unresolvedCost === 550 && partial.resolvedInitial === 100,
  `deduction=${partial.deduction} unresolvedCost=${partial.unresolvedCost} resolvedInitial=${partial.resolvedInitial}`);
check('the deduction is the sum of cost × rate over assessed items only',
  Math.abs(partial.deduction - (100 * 0.10)) < 1e-9, String(partial.deduction));

// ── 5. Category suggestion ──────────────────────────────────────
const guesses = await page.evaluate(() => ({
  skiJacket: twGuessCategory('Ski jacket, mens'),     // winter kit beats clothing
  jacket:    twGuessCategory('Rain jacket'),
  watch:     twGuessCategory('Casio watch'),          // jewellery beats clothing
  iphone:    twGuessCategory('iPhone 15 charger'),
  perfume:   twGuessCategory('Chanel eau de parfum 50ml'),
  shampoo:   twGuessCategory('Shampoo 400ml'),
  socks:     twGuessCategory('Cotton socks 3 pack'),
  nonsense:  twGuessCategory('Item 47B'),
  empty:     twGuessCategory(''),
  nul:       twGuessCategory(null),
}));
check('winter kit is suggested before clothing for a ski jacket', guesses.skiJacket === 'Winter Sports', String(guesses.skiJacket));
check('a watch is suggested as jewellery, not clothing', guesses.watch === 'Jewellery', String(guesses.watch));
check('electronics, cosmetics and clothing are each suggested',
  guesses.iphone === 'Electronic Equipment' && guesses.perfume === 'Cosmetics, Toiletries & Perfumes' &&
  guesses.shampoo === 'Cosmetics, Toiletries & Perfumes' && guesses.socks === 'Clothing and Personal Effects' &&
  guesses.jacket === 'Clothing and Personal Effects', JSON.stringify(guesses));
check('an unrecognisable description gets no guess, so no rate is assumed',
  guesses.nonsense === null && guesses.empty === null && guesses.nul === null, JSON.stringify(guesses));

// ── 6. The supplied card's falling Cosmetics rate is surfaced ───
const anomaly = await page.evaluate(() => twNonMonotonic());
check('the Cosmetics rate that falls with age is reported, not hidden',
  anomaly.length === 1 && anomaly[0].category === 'Cosmetics, Toiletries & Perfumes' &&
  anomaly[0].rate === 0.65 && anomaly[0].prevRate === 0.90,
  JSON.stringify(anomaly));

// ── 7. Import from extracted receipts ───────────────────────────
const imported = await page.evaluate(() => {
  const caseId = 'tw-test';
  CASES = [{ id: caseId, caseNum: 'MAP-1800', patient: 'Test Patient', dol: '2026-06-15' }];
  window._currentCaseId = caseId;
  const invoices = [
    { filename: 'zara.pdf', totalEUR: 150, cur: 'EUR',
      data: { provider_name: 'Zara', currency: 'EUR', purchase_date: '2026-05-15', total: 150,
        line_items: [
          { description: 'Rain jacket', category: 'other', total: 90 },
          { description: 'Cotton socks 3 pack', category: 'other', total: 15 },
          { description: 'Item 47B', category: 'other', total: 45 },
        ] } },
    { filename: 'boots.pdf', totalEUR: 60, cur: 'GBP',
      data: { provider_name: 'Boots', currency: 'GBP', purchase_date: '2024-06-15', total: 50,
        line_items: [{ description: 'Chanel eau de parfum 50ml', category: 'other', total: 50 }] } },
  ];
  localStorage.setItem('invs_' + caseId, JSON.stringify(invoices));
  twImportFromReceipts(caseId);
  const first = (getC(caseId).twItems || []).slice();
  twImportFromReceipts(caseId);                       // again — must not duplicate
  return { first, afterSecond: (getC(caseId).twItems || []).length, dol: '2026-06-15' };
});
check('every receipt line is imported', imported.first.length === 4, JSON.stringify(imported.first.map(i => i.name)));
check('importing twice does not duplicate the items', imported.afterSecond === 4, `now ${imported.afterSecond}`);
const jacket = imported.first.find(i => i.name === 'Rain jacket');
const perfumeItem = imported.first.find(i => (i.name || '').includes('parfum'));
const mystery = imported.first.find(i => i.name === 'Item 47B');
check('age is derived from the purchase date and the date of loss',
  jacket && jacket.ageMonths === 1 && jacket.purchaseDate === '2026-05-15',
  JSON.stringify(jacket));
check('a two-year-old item is aged to 24 months', perfumeItem && perfumeItem.ageMonths === 24, JSON.stringify(perfumeItem));
check('a suggested category is marked as a suggestion',
  jacket && jacket.category === 'Clothing and Personal Effects' && jacket.guessed === true, JSON.stringify(jacket));
check('a line with no recognisable category is left for the handler to choose',
  mystery && mystery.category === '' && mystery.guessed === false, JSON.stringify(mystery));
check('a non-EUR receipt line is converted to EUR',
  perfumeItem && perfumeItem.cost !== 50 && perfumeItem.cost > 50,
  `GBP 50 imported as ${perfumeItem && perfumeItem.cost}`);

// Confirming a category must clear the "suggested" flag.
const confirmed = await page.evaluate(() => {
  const caseId = 'tw-test';
  const i = (getC(caseId).twItems || []).findIndex(it => it.name === 'Rain jacket');
  twUpdateItem(caseId, i, 'category', 'Clothing and Personal Effects');
  return (getC(caseId).twItems || [])[i];
});
check('a category the handler sets is no longer flagged as a guess', confirmed.guessed === false, JSON.stringify(confirmed));

// ── 8. Editable rate card ───────────────────────────────────────
const rateEdit = await page.evaluate(() => {
  const before = twRateFor('Jewellery', 30);
  const custom = JSON.parse(JSON.stringify(TW_DEFAULT_RATES));
  custom['Jewellery'][4] = 0.42;
  saveTWRates(custom);
  const after = twRateFor('Jewellery', 30);
  const wasDefault = twRatesAreDefault();
  // A stored card missing a category must be refused, not partly applied.
  localStorage.setItem('hw_tw_rates', JSON.stringify({ Jewellery: [0, 0, 0, 0, 0, 0, 0, 0] }));
  const afterBroken = twRateFor('Clothing and Personal Effects', 70);
  localStorage.removeItem('hw_tw_rates');
  return { before, after, wasDefault, isDefaultNow: twRatesAreDefault(), afterBroken, afterReset: twRateFor('Jewellery', 30) };
});
check('editing the rate card changes the calculation', rateEdit.before === 0.10 && rateEdit.after === 0.42, JSON.stringify(rateEdit));
check('an edited card is reported as no longer the supplied one', rateEdit.wasDefault === false, String(rateEdit.wasDefault));
check('an incomplete stored card is refused and the supplied values are used', rateEdit.afterBroken === 0.40, String(rateEdit.afterBroken));
check('resetting restores the supplied card', rateEdit.afterReset === 0.10 && rateEdit.isDefaultNow === true, JSON.stringify(rateEdit));

// ── 9. Into the evaluation prompt ───────────────────────────────
const prompt = await page.evaluate(() => {
  const caseId = 'tw-prompt';
  CASES = [{ id: caseId, caseNum: 'MAP-1801', patient: 'P', dol: '2026-06-15', twItems: [
    { name: 'Laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', guessed: false, purchaseDate: '2023-12-15' },
    { name: 'Perfume', cost: 80, ageMonths: 70, category: 'Cosmetics, Toiletries & Perfumes', guessed: true, purchaseDate: '2020-08-15' },
    { name: 'Mystery', cost: 300, ageMonths: 7, category: '' },
  ] }];
  return buildTWBlock(caseId);
});
check('the prompt carries a wear & tear block', /WEAR & TEAR/.test(prompt), prompt.slice(0, 120));
check('the prompt tells the model not to recompute the figures', /do not recompute/i.test(prompt), 'missing');
check('the prompt gives the per-item percentage and depreciated value',
  /30\.0%/.test(prompt) && /EUR 700\.00/.test(prompt), 'missing 30.0% / EUR 700.00');
check('the prompt names the date of loss the ages were measured against', prompt.includes('2026-06-15'), 'missing DOL');
check('the prompt marks an unassessed item as pending, not valued',
  /CANNOT BE DEPRECIATED YET/.test(prompt) && /PENDING INFORMATION/.test(prompt), 'missing pending instruction');
check('the prompt flags a category that is only a suggestion', /NOT yet confirmed/.test(prompt), 'missing suggestion flag');
check('the prompt separates the wear & tear deduction from the policy excess',
  /NOT the policy deductible/i.test(prompt), 'missing excess warning');
check('the prompt reports the falling Cosmetics rate when that category is in use',
  /RATE CARD ANOMALY/.test(prompt), 'missing anomaly note');
// Laptop 1000 @ 30mo = 30% -> 300; Perfume 80 @ 70mo = 65% (the anomalous
// over-60 band, not 90%) -> 52; the uncategorised item contributes nothing.
check('the prompt excludes the unassessed cost from the deduction',
  /WEAR & TEAR DEDUCTION: EUR 352\.00/.test(prompt),
  (prompt.match(/WEAR & TEAR DEDUCTION: EUR [\d.]+/) || ['not found'])[0]);

const noItems = await page.evaluate(() => {
  CASES = [{ id: 'tw-empty', caseNum: 'X', patient: 'P', dol: '2026-06-15' }];
  return buildTWBlock('tw-empty');
});
check('no wear & tear block is added to a case with no items', noItems === '', noItems.slice(0, 80));

// ── 10. Annex B and the CSV ─────────────────────────────────────
const out = await page.evaluate(() => {
  const caseId = 'tw-annex';
  CASES = [{ id: caseId, caseNum: 'MAP-1802', patient: 'Annex Patient', dol: '2026-06-15', twItems: [
    { name: 'Laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', guessed: false, purchaseDate: '2023-12-15', source: 'inv0:0' },
    { name: '=cmd|calc', cost: 50, ageMonths: 7, category: 'Clothing and Personal Effects', guessed: true, purchaseDate: '2025-11-15' },
    { name: 'Mystery', cost: 300, ageMonths: 7, category: '' },
  ] }];
  localStorage.removeItem('invs_' + caseId);
  return { annex: buildTWAnnexHTML(caseId), csv: buildTWCSV(caseId), viaA: buildInvoiceAnnexHTML(caseId) };
});
check('Annex B is produced', /Annex B/.test(out.annex) && out.annex.length > 400, `len=${out.annex.length}`);
check('Annex B shows the band, percentage and depreciated value',
  /Over 24–36 months/.test(out.annex) && /30%/.test(out.annex) && /700\.00/.test(out.annex), 'missing computed cells');
check('Annex B marks an unconfirmed category', /category suggested, unconfirmed/.test(out.annex), 'missing flag');
check('Annex B shows the unassessed item as not assessed, not as zero',
  /not assessed/.test(out.annex), 'missing');
check('Annex B separates the deduction from the policy excess',
  /not the policy deductible/i.test(out.annex), 'missing');
check('Annex B reaches the report even when the case has no invoices',
  /Annex B/.test(out.viaA), 'Annex B dropped when no invoices exist');
check('the CSV carries a row per item plus the totals',
  out.csv.split('\r\n').filter(Boolean).length >= 7, `${out.csv.split('\r\n').length} lines`);
check('the CSV records whether each category was confirmed',
  /yes/.test(out.csv) && /no - suggested/.test(out.csv) && /no - not chosen/.test(out.csv), 'missing confirmation column');
check('formula-like text is neutralised in the CSV',
  /"?'=cmd\|calc/.test(out.csv), (out.csv.split('\r\n').find(l => l.includes('cmd')) || 'not found'));
check('the CSV says which rows came from a receipt',
  /receipt line inv0:0/.test(out.csv) && /entered by hand/.test(out.csv), 'missing source column');

// ── 11. The panel renders for a real case ───────────────────────
const panel = await page.evaluate(() => {
  const c = getC('tw-annex');
  const html = renderTWPanel(c);
  const empty = renderTWPanel({ id: 'nobody', caseNum: 'N', twItems: [] });
  return { html, empty, hasTable: /<table/.test(html) };
});
check('the panel renders an items table', panel.hasTable && /Payable \(€\)/.test(panel.html), 'no table');
// Both amounts, every time: the full price before any deduction and the euro
// amount taken off, so neither has to be worked out by hand.
check('the panel shows the full price, the amount deducted and the payable figure',
  /Full price \(€\)/.test(panel.html) && /Less W&amp;T \(€\)/.test(panel.html) && /Payable \(€\)/.test(panel.html),
  'a column is missing from the panel');
check('the panel totals read full price, less wear & tear, payable',
  /Total full price, before wear/.test(panel.html) && /Less wear &amp; tear/.test(panel.html) &&
  /Payable after wear &amp; tear/.test(panel.html), 'totals not in that order');
check('the panel warns when the rate card has a rate that falls with age',
  /Check the rate card/.test(panel.html), 'missing warning');
check('the panel prompts an import when a case has no items yet',
  /Import items from receipts/.test(panel.empty), 'missing prompt');

// An item bought on the day of the loss is 0 months old and attracts the 0%
// band — a real value, which must appear in the box rather than look unset.
const zero = await page.evaluate(() => {
  const html = renderTWPanel({ id: 'z', caseNum: 'Z', dol: '2026-06-15', twItems: [
    { name: 'Bought same day', cost: 0, ageMonths: 0, category: 'Clothing and Personal Effects' },
  ] });
  const r = twCalculate([{ name: 'x', cost: 120, ageMonths: 0, category: 'Clothing and Personal Effects' }]);
  return { html, rate: r.rows[0].rate, value: r.rows[0].currentValue, resolved: r.rows[0].resolved };
});
check('an age of exactly 0 months shows in the box, not blank',
  /value="0"/.test(zero.html), (zero.html.match(/type="number"[^>]*value="[^"]*"/g) || []).join(' | '));
check('an age of 0 months resolves to the 0% band, at full value',
  zero.resolved === true && zero.rate === 0 && zero.value === 120, JSON.stringify(zero));

// ── 11b. Both amounts on every item, in every output ───────────
const both = await page.evaluate(() => {
  const caseId = 'tw-both';
  CASES = [{ id: caseId, caseNum: 'MAP-1805', patient: 'Both Patient', dol: '2026-06-15', twItems: [
    { name: 'Laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', purchaseDate: '2023-12-15' },
    { name: 'Mystery', cost: 300, ageMonths: 7, category: '' },
  ] }];
  const r = twCalculate(getC(caseId).twItems);
  return { rows: r.rows, totals: { init: r.totalInitial, ded: r.deduction, after: r.totalAfter },
           prompt: buildTWBlock(caseId), annex: buildTWAnnexHTML(caseId), sheet: buildTWRows(caseId) };
});
check('each item carries the euro amount deducted as well as its full price',
  both.rows[0].cost === 1000 && both.rows[0].deducted === 300 && both.rows[0].currentValue === 700,
  JSON.stringify({ cost: both.rows[0].cost, deducted: both.rows[0].deducted, payable: both.rows[0].currentValue }));
check('full price minus the amount deducted equals the payable figure',
  Math.abs(both.rows[0].cost - both.rows[0].deducted - both.rows[0].currentValue) < 1e-9, 'the three do not reconcile');
check('an unassessed item has no deducted amount rather than a zero',
  both.rows[1].deducted === null, String(both.rows[1].deducted));
check('the evaluation is given all three amounts for each item',
  /FULL PRICE: EUR 1000\.00/.test(both.prompt) && /LESS WEAR & TEAR: EUR 300\.00/.test(both.prompt) &&
  /PAYABLE: EUR 700\.00/.test(both.prompt), 'prompt is missing one of the three');
check('the evaluation totals name the full price, the deduction and the payable figure',
  /Total FULL PRICE of the listed items: EUR 1300\.00/.test(both.prompt) &&
  /WEAR & TEAR DEDUCTION: EUR 300\.00/.test(both.prompt) &&
  /PAYABLE AFTER WEAR & TEAR: EUR 700\.00/.test(both.prompt), 'prompt totals incomplete');
check('Annex B shows all three amounts per item',
  /Full price \(€\)/.test(both.annex) && /Less W&amp;T \(€\)/.test(both.annex) &&
  /Payable \(€\)/.test(both.annex) && /\u2212300\.00/.test(both.annex),
  'annex is missing one of the three');

// The spreadsheet columns, and the totals landing under the right ones.
const head = both.sheet[0];
const iFull = head.indexOf('Full price EUR'), iDed = head.indexOf('Wear & tear deducted EUR'), iPay = head.indexOf('Payable after W&T EUR');
check('the spreadsheet has a column for each of the three amounts',
  iFull > -1 && iDed > -1 && iPay > -1, head.join(' | '));
const laptopRow = both.sheet.find(r => r[3] === 'Laptop');
check('an item row carries all three amounts',
  laptopRow && laptopRow[iFull] === '1000.00' && laptopRow[iDed] === '300.00' && laptopRow[iPay] === '700.00',
  JSON.stringify(laptopRow));
const tFull = both.sheet.find(r => /Total full price/.test(r[3]));
const tDed  = both.sheet.find(r => /Wear & tear deducted \(not/.test(r[3]));
const tPay  = both.sheet.find(r => /Payable after wear/.test(r[3]));
check('each total sits under its own column, not a neighbouring one',
  tFull && tFull[iFull] === '1300.00' && tDed && tDed[iDed] === '300.00' && tPay && tPay[iPay] === '700.00',
  JSON.stringify({ full: tFull && tFull[iFull], ded: tDed && tDed[iDed], pay: tPay && tPay[iPay] }));

// ── 11c. Three bases: depreciate, pay at cost, or decide ───────
// Two traps. Depreciating an emergency purchase (a toothbrush bought
// yesterday would take the Cosmetics 0-1 month rate of 50%), and paying
// everything bought after the loss when the benefit covers IMMEDIATE
// NECESSITIES only.
const rep = await page.evaluate(() => {
  const r = twCalculate([
    { name: 'Toothpaste', cost: 8, basis: 'necessity', purchaseDate: '2026-06-17' },
    { name: 'Emergency shirt', cost: 40, basis: 'necessity', purchaseDate: '2026-06-17' },
    { name: 'Designer handbag', cost: 900, basis: 'review', purchaseDate: '2026-06-17' },
    { name: 'Lost laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', basis: 'owned' },
  ]);
  return { rows: r.rows, t: r, legacy: twBasisOf({ basis: 'replacement' }) };
});
check('an emergency necessity is paid at its full cost, with nothing deducted',
  rep.rows[0].currentValue === 8 && rep.rows[0].deducted === 0 && rep.rows[0].rate === 0,
  JSON.stringify({ payable: rep.rows[0].currentValue, deducted: rep.rows[0].deducted }));
check('a toothbrush bought after the loss escapes the 50% cosmetics rate',
  rep.rows[0].currentValue === rep.rows[0].cost, `cost ${rep.rows[0].cost} → payable ${rep.rows[0].currentValue}`);
check('an emergency necessity needs no category and no age to be settled',
  rep.rows[0].resolved === true && rep.rows[0].category === '' && rep.rows[0].ageMonths === null,
  JSON.stringify(rep.rows[0]));
check('a luxury bought during the delay is NOT paid at cost',
  rep.rows[2].currentValue === null && rep.rows[2].resolved === false &&
  rep.rows[2].reason === 'necessity-not-established', JSON.stringify(rep.rows[2]));
check('nor is it depreciated instead',
  rep.rows[2].rate === null && rep.rows[2].deducted === null, JSON.stringify(rep.rows[2]));
check('owned items are still depreciated alongside them',
  rep.rows[3].deducted === 300 && rep.rows[3].currentValue === 700, JSON.stringify(rep.rows[3]));
check('the totals keep necessities, undecided purchases and owned items apart',
  rep.t.necessities === 2 && rep.t.necessityCost === 48 &&
  rep.t.pendingNecessity === 1 && rep.t.pendingNecessityCost === 900 &&
  rep.t.totalInitial === 1948 && Math.abs(rep.t.deduction - 300) < 1e-9 && rep.t.totalAfter === 748,
  JSON.stringify({ nec: rep.t.necessities, necCost: rep.t.necessityCost, pend: rep.t.pendingNecessity,
                   pendCost: rep.t.pendingNecessityCost, init: rep.t.totalInitial,
                   ded: rep.t.deduction, after: rep.t.totalAfter }));
check('an undecided purchase adds nothing to the wear & tear deduction',
  Math.abs(rep.t.deduction - 300) < 1e-9, String(rep.t.deduction));
check('a necessity is never counted as unassessed',
  rep.t.unresolved === 0 && rep.t.unresolvedCost === 0, JSON.stringify(rep.t));
check('items saved under the earlier name still settle at cost',
  rep.legacy === 'necessity', String(rep.legacy));

// The necessity test itself.
const nec = await page.evaluate(() => ({
  toothbrush: twNecessityGuess('Toothbrush and toothpaste'),
  socks:      twNecessityGuess('Cotton socks 3 pack'),
  charger:    twNecessityGuess('USB-C phone charger'),
  meds:       twNecessityGuess('Pharmacy - paracetamol'),
  shirt:      twNecessityGuess('Plain cotton shirt'),
  perfume:    twNecessityGuess('Chanel eau de parfum 50ml'),
  watch:      twNecessityGuess('Rolex Submariner'),
  camera:     twNecessityGuess('Sony mirrorless camera'),
  wine:       twNecessityGuess('Duty free whisky'),
  souvenir:   twNecessityGuess('Souvenir fridge magnet'),
  blank:      twNecessityGuess(''),
}));
check('basic toiletries, clothing, a charger and medicines count as necessities',
  nec.toothbrush === 'necessity' && nec.socks === 'necessity' && nec.charger === 'necessity' &&
  nec.meds === 'necessity' && nec.shirt === 'necessity', JSON.stringify(nec));
check('a perfume, a watch, a camera, alcohol or a souvenir does not',
  nec.perfume === 'review' && nec.watch === 'review' && nec.camera === 'review' &&
  nec.wine === 'review' && nec.souvenir === 'review', JSON.stringify(nec));
check('an unrecognisable purchase is left for a handler, not assumed payable',
  nec.blank === 'review', String(nec.blank));

// The date test that sets the basis.
const after = await page.evaluate(() => ({
  dayAfter: twBoughtAfterLoss('2026-06-16', '2026-06-15'),
  sameDay:  twBoughtAfterLoss('2026-06-15', '2026-06-15'),
  before:   twBoughtAfterLoss('2026-05-15', '2026-06-15'),
  noDol:    twBoughtAfterLoss('2026-06-16', ''),
  junk:     twBoughtAfterLoss('nonsense', '2026-06-15'),
}));
check('a purchase after the date of loss is recognised as made because of it',
  after.dayAfter === true && after.before === false, JSON.stringify(after));
check('a same-day purchase is treated as owned, for the handler to change',
  after.sameDay === false, 'same-day should default to owned');
check('a missing or unreadable date never silently changes the basis',
  after.noDol === false && after.junk === false, JSON.stringify(after));

// Import must set all three from the dates and the necessity test.
const impBasis = await page.evaluate(() => {
  const caseId = 'tw-delay';
  CASES = [{ id: caseId, caseNum: 'MAP-1806', patient: 'Delay Patient', dol: '2026-06-15' }];
  localStorage.setItem('invs_' + caseId, JSON.stringify([
    // Proof of purchase for a lost item, bought long before the trip.
    { filename: 'old.pdf', totalEUR: 1000, cur: 'EUR',
      data: { provider_name: 'Media Markt', currency: 'EUR', purchase_date: '2023-12-15', total: 1000,
        line_items: [{ description: 'Laptop', category: 'other', total: 1000 }] } },
    // Bought two days into the delay: two necessities and one that is not.
    { filename: 'delay.pdf', totalEUR: 323, cur: 'EUR',
      data: { provider_name: 'Airport shops', currency: 'EUR', purchase_date: '2026-06-17', total: 323,
        line_items: [
          { description: 'Toothpaste and toothbrush', category: 'other', total: 8 },
          { description: 'Shampoo 400ml', category: 'other', total: 15 },
          { description: 'Chanel eau de parfum 50ml', category: 'other', total: 300 },
        ] } },
  ]));
  twImportFromReceipts(caseId);
  const items = getC(caseId).twItems || [];
  const r = twCalculate(items);
  return { items, t: r, prompt: buildTWBlock(caseId), annex: buildTWAnnexHTML(caseId), sheet: buildTWRows(caseId) };
});
const laptop = impBasis.items.find(i => i.name === 'Laptop');
const paste = impBasis.items.find(i => /Toothpaste/.test(i.name));
const perfumeBuy = impBasis.items.find(i => /parfum/.test(i.name));
check('a receipt predating the loss imports as an owned item to depreciate',
  laptop && laptop.basis === 'owned' && laptop.ageMonths === 30, JSON.stringify(laptop));
check('a necessity bought after the loss imports as paid at cost',
  paste && paste.basis === 'necessity', JSON.stringify(paste));
check('a perfume bought after the loss imports for a necessity decision, not payment',
  perfumeBuy && perfumeBuy.basis === 'review', JSON.stringify(perfumeBuy));
check('an emergency purchase is not given a guessed category it does not need',
  paste && paste.category === '' && paste.guessed === false, JSON.stringify(paste));
check('the real necessities are paid in full and the perfume is held back',
  Math.abs(impBasis.t.totalAfter - (700 + 8 + 15)) < 1e-9 &&
  Math.abs(impBasis.t.deduction - 300) < 1e-9 && impBasis.t.pendingNecessityCost === 300,
  `payable ${impBasis.t.totalAfter}, deducted ${impBasis.t.deduction}, held ${impBasis.t.pendingNecessityCost}`);
check('the evaluation is told which items are necessities settled at cost',
  /IMMEDIATE NECESSITY, SETTLED AT COST/.test(impBasis.prompt) &&
  /LESS WEAR & TEAR: EUR 0\.00/.test(impBasis.prompt), 'prompt does not separate the bases');
check('the evaluation is told to rule on the purchases that are not necessities',
  /NECESSITY NOT ESTABLISHED/.test(impBasis.prompt) &&
  /exclude it with a reason/.test(impBasis.prompt) &&
  /PAYABLE: nil until the necessity question is decided/.test(impBasis.prompt), 'missing instruction');
check('the evaluation is told never to depreciate an at-cost item',
  /NEVER depreciated/.test(impBasis.prompt), 'missing instruction');
check('the evaluation is told to apply the delayed-baggage sub-limit',
  /OWN sub-limit/.test(impBasis.prompt) && /subject to the delayed-baggage sub-limit/.test(impBasis.prompt),
  'sub-limit not mentioned');
check('the evaluation is warned about the offset rule, so the loss is not paid twice',
  /OFFSET RULE/.test(impBasis.prompt) && /permanently lost/.test(impBasis.prompt) &&
  /not paid twice/.test(impBasis.prompt), 'offset rule missing');
check('the evaluation is told to check the delay met the waiting period',
  /waiting period/.test(impBasis.prompt) && /12 hours/.test(impBasis.prompt), 'waiting period missing');
check('the evaluation totals separate necessities from undecided purchases',
  /IMMEDIATE NECESSITIES paid AT COST \(2 item\(s\)\): EUR 23\.00/.test(impBasis.prompt) &&
  /NECESSITY NOT ESTABLISHED \(1 item\(s\)\): EUR 300\.00/.test(impBasis.prompt),
  (impBasis.prompt.match(/Of which[^\n]*/g) || ['not found']).join(' // '));
check('Annex B says how each item is settled',
  /Settled as/.test(impBasis.annex) && /immediate necessity - paid at cost/.test(impBasis.annex) &&
  /necessity NOT established/.test(impBasis.annex) && /owned - depreciated/.test(impBasis.annex),
  'annex does not show all three bases');
const bHead = impBasis.sheet[0], iBasis = bHead.indexOf('Settled as');
check('the spreadsheet records how each item is settled',
  iBasis > -1 && impBasis.sheet.some(r => r[iBasis] === 'immediate necessity - paid at cost') &&
  impBasis.sheet.some(r => r[iBasis] === 'bought after loss - necessity NOT established') &&
  impBasis.sheet.some(r => r[iBasis] === 'owned - depreciated'), bHead.join(' | '));

// Switching the basis by hand must drop the fields that no longer apply.
const switched = await page.evaluate(() => {
  const caseId = 'tw-delay';
  const i = (getC(caseId).twItems || []).findIndex(it => it.name === 'Laptop');
  twUpdateItem(caseId, i, 'basis', 'necessity');
  const asRep = (getC(caseId).twItems || [])[i];
  const rowRep = twCalculate([asRep]).rows[0];
  twUpdateItem(caseId, i, 'basis', 'owned');
  return { asRep, rowRep, backToOwned: (getC(caseId).twItems || [])[i] };
});
check('switching an item to paid-at-cost clears its age and category',
  switched.asRep.ageMonths === '' && switched.asRep.category === '', JSON.stringify(switched.asRep));
check('switched to paid-at-cost, it is settled at full price',
  switched.rowRep.currentValue === 1000 && switched.rowRep.deducted === 0, JSON.stringify(switched.rowRep));
const back = await page.evaluate(() => twCalculate([getC('tw-delay').twItems.find(i => i.name === 'Laptop')]).rows[0]);
check('switching back leaves the item needing a fresh age and category',
  switched.backToOwned.basis === 'owned' && switched.backToOwned.category === '' &&
  switched.backToOwned.ageMonths === '' && back.resolved === false && back.currentValue === null,
  JSON.stringify({ item: switched.backToOwned, resolved: back.resolved, payable: back.currentValue }));

// ── 11d. The benefit's own limits: window, daily cap, sub-limit ─
// Policy terms with real numbers, so the app applies them rather than only
// asking the evaluation to.
const win = await page.evaluate(() => {
  const st = { limit: 300, perDay: 0, start: '2026-06-15', waitHours: 12, delivered: '2026-06-20' };
  const w = (d, t) => twWindowStatus(d, t, st);
  return {
    dayBefore: w('2026-06-14', ''), sameDayNoTime: w('2026-06-15', ''),
    sameDayEarly: w('2026-06-15', '08:00'), sameDayLate: w('2026-06-15', '18:00'),
    nextDay: w('2026-06-16', ''), deliveryDay: w('2026-06-20', ''),
    afterDelivery: w('2026-06-21', ''), noDate: w('', ''),
    noSettings: twWindowStatus('2026-06-16', '', null),
  };
});
check('a purchase before the waiting period has run is outside the window',
  win.dayBefore === 'before-wait' && win.sameDayEarly === 'before-wait', JSON.stringify(win));
check('a purchase once the waiting period has run is inside it',
  win.sameDayLate === 'ok' && win.nextDay === 'ok', JSON.stringify(win));
check('a purchase after the bag was delivered is outside the window',
  win.afterDelivery === 'after-delivery', String(win.afterDelivery));
check('a receipt with no time on an opening or closing day is UNCERTAIN, not guessed',
  win.sameDayNoTime === 'uncertain' && win.deliveryDay === 'uncertain', JSON.stringify(win));
check('nothing is judged when the delay dates were never entered',
  win.noSettings === 'unknown' && win.noDate === 'unknown', JSON.stringify(win));

const caps = await page.evaluate(() => {
  const items = [
    { name: 'Day1 a', cost: 80, basis: 'necessity', purchaseDate: '2026-06-16' },
    { name: 'Day1 b', cost: 70, basis: 'necessity', purchaseDate: '2026-06-16' },
    { name: 'Day2', cost: 200, basis: 'necessity', purchaseDate: '2026-06-17' },
    { name: 'Too early', cost: 50, basis: 'necessity', purchaseDate: '2026-06-15', purchaseTime: '08:00' },
    { name: 'Laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', basis: 'owned' },
  ];
  const base = { start: '2026-06-15', waitHours: 12, delivered: '' };
  return {
    capped:   twCalculate(items, Object.assign({ limit: 300, perDay: 100 }, base)),
    limitOnly: twCalculate(items, Object.assign({ limit: 200, perDay: 0 }, base)),
    none:     twCalculate(items, Object.assign({ limit: 0, perDay: 0 }, base)),
    unset:    twCalculate(items),
  };
});
check('a purchase outside the window is excluded from the necessities',
  caps.capped.outsideWindow === 1 && caps.capped.outsideWindowCost === 50 &&
  caps.capped.necessities === 3 && caps.capped.necessityCost === 350,
  JSON.stringify({ out: caps.capped.outsideWindow, nec: caps.capped.necessities }));
check('the daily cap is applied per day, not to the total',
  caps.capped.caps.perDayCut === 150 && caps.capped.caps.days.length === 2 &&
  caps.capped.caps.days[0].over === 50 && caps.capped.caps.days[1].over === 100,
  JSON.stringify(caps.capped.caps.days));
check('the benefit limit is applied after the daily cap, not before',
  caps.capped.caps.net === 200 && caps.capped.caps.limitCut === 0,
  JSON.stringify(caps.capped.caps));
check('the benefit limit alone caps the total',
  caps.limitOnly.caps.perDayCut === 0 && caps.limitOnly.caps.limitCut === 150 &&
  caps.limitOnly.caps.net === 200, JSON.stringify(caps.limitOnly.caps));
check('with no limits entered nothing is capped',
  caps.none.caps.capped === false && caps.none.caps.net === 350, JSON.stringify(caps.none.caps));
check('with no settings at all the calculator behaves as before',
  caps.unset.caps.capped === false && caps.unset.outsideWindow === 0 && caps.unset.caps.gross === 400,
  JSON.stringify({ caps: caps.unset.caps, out: caps.unset.outsideWindow }));
check('an out-of-window purchase adds nothing to the wear & tear deduction',
  Math.abs(caps.capped.deduction - 300) < 1e-9, String(caps.capped.deduction));

const capPrompt = await page.evaluate(() => {
  const caseId = 'tw-caps';
  CASES = [{ id: caseId, caseNum: 'MAP-1807', patient: 'Caps Patient', dol: '2026-06-15',
    dbLimit: 300, dbPerDay: 100, delayStart: '2026-06-15', waitHours: 12, bagDelivered: '',
    twItems: [
      { name: 'Day1 a', cost: 80, basis: 'necessity', purchaseDate: '2026-06-16' },
      { name: 'Day1 b', cost: 70, basis: 'necessity', purchaseDate: '2026-06-16' },
      { name: 'Too early', cost: 50, basis: 'necessity', purchaseDate: '2026-06-15', purchaseTime: '08:00' },
    ] }];
  return { prompt: buildTWBlock(caseId), annex: buildTWAnnexHTML(caseId), sheet: buildTWRows(caseId),
           panel: renderTWPanel(getC(caseId)) };
});
check('the evaluation is given the cap arithmetic, not just a total',
  /Daily cap of EUR 100\.00/.test(capPrompt.prompt) &&
  /2026-06-16: spent EUR 150\.00 against a cap of EUR 100\.00 — EUR 50\.00 over/.test(capPrompt.prompt),
  (capPrompt.prompt.match(/Daily cap[^\n]*/) || ['not found'])[0]);
check('the evaluation is told the figure after the limits and that the excess still applies',
  /NECESSITIES PAYABLE AFTER THE BENEFIT LIMITS: EUR 100\.00/.test(capPrompt.prompt) &&
  /excess still applies/.test(capPrompt.prompt),
  (capPrompt.prompt.match(/NECESSITIES PAYABLE[^\n]*/) || ['not found'])[0]);
check('the evaluation is told not to recompute the limits',
  /do not recompute them/.test(capPrompt.prompt), 'missing');
check('the evaluation is told which cover window was used',
  /COVER WINDOW USED: from 2026-06-15 plus a waiting period of 12 hour\(s\)/.test(capPrompt.prompt),
  (capPrompt.prompt.match(/COVER WINDOW USED[^\n]*/) || ['not found'])[0]);
check('the evaluation is told why an early purchase was excluded',
  /OUTSIDE THE COVER WINDOW/.test(capPrompt.prompt) &&
  /BEFORE the policy waiting period had run/.test(capPrompt.prompt), 'missing');
check('an out-of-window purchase is never labelled "paid at cost"',
  /bought before cover started/.test(capPrompt.annex) &&
  !/Too early[\s\S]{0,200}?at cost/.test(capPrompt.annex),
  'annex still calls it paid at cost');
check('the spreadsheet marks it not payable rather than at cost',
  capPrompt.sheet.some(r => r[4] === 'bought before cover started - not payable'),
  JSON.stringify(capPrompt.sheet.map(r => r[4])));
check('the annex and the panel both show the limits being applied',
  /less the daily cap/.test(capPrompt.annex) && /less the daily cap/.test(capPrompt.panel),
  'cap arithmetic missing from annex or panel');
const cHead = capPrompt.sheet[0], iWin = cHead.indexOf('Cover window');
check('the spreadsheet records each purchase against the cover window',
  iWin > -1 && capPrompt.sheet.some(r => r[iWin] === 'BEFORE cover started') &&
  capPrompt.sheet.some(r => r[iWin] === 'inside the cover window'), cHead.join(' | '));

// Nothing entered: the app must say so rather than cap on a guess.
const unsetPrompt = await page.evaluate(() => {
  CASES = [{ id: 'tw-unset', caseNum: 'MAP-1808', patient: 'P', dol: '',
    twItems: [{ name: 'Toothpaste', cost: 8, basis: 'necessity', purchaseDate: '2026-06-17' }] }];
  return buildTWBlock('tw-unset');
});
check('an unset benefit limit is reported rather than assumed',
  /benefit limit has not been entered on this case/.test(unsetPrompt), 'missing note');
check('an unset delay start is reported rather than assumed',
  /no delay start date has been entered/.test(unsetPrompt), 'missing note');

// ── 11e. The limits come from the policy, not from a default ───
// A waiting period invented by the app would silently decide whether a
// purchase early in the delay is payable, so there is no default: blank means
// "not established", and nothing is refused for being too early.
const noWait = await page.evaluate(() => {
  const items = [{ name: 'Very early', cost: 50, basis: 'necessity', purchaseDate: '2026-06-15', purchaseTime: '01:00' }];
  const withWait = twCalculate(items, { limit: 0, perDay: 0, start: '2026-06-15', waitHours: 24, delivered: '' });
  const noneSet  = twCalculate(items, twDelaySettings({ dol: '2026-06-15' }));
  return { withWait: withWait.outsideWindow, noneSet: noneSet.outsideWindow,
           hours: twDelaySettings({ dol: '2026-06-15' }).waitHours,
           twelve: twDelaySettings({ dol: '2026-06-15', waitHours: 12 }).waitHours };
});
check('a stated waiting period is applied', noWait.withWait === 1, String(noWait.withWait));
check('no waiting period is invented when the policy has not been read',
  noWait.hours === null, String(noWait.hours));
check('with none established, nothing is refused for being bought too early',
  noWait.noneSet === 0, String(noWait.noneSet));
check('a waiting period that IS entered is used as given', noWait.twelve === 12, String(noWait.twelve));

const unsetWait = await page.evaluate(() => {
  CASES = [{ id: 'tw-nowait', caseNum: 'MAP-1809', patient: 'P', dol: '2026-06-15',
    twItems: [{ name: 'Toothpaste', cost: 8, basis: 'necessity', purchaseDate: '2026-06-16' }] }];
  return buildTWBlock('tw-nowait');
});
check('the evaluation is told the waiting period was never established',
  /WAITING PERIOD NOT ESTABLISHED/.test(unsetWait) && /NOTHING has been refused/.test(unsetWait),
  'missing note');
check('the evaluation is told to find the waiting period in the wording',
  /Find the waiting period in the wording/.test(unsetWait), 'missing instruction');

// A figure read from a policy is only used when the clause behind it came too.
const accept = await page.evaluate(() => ({
  good: twAcceptPolicyFigures({ benefit_limit: 300, per_day_cap: 100, waiting_hours: 24,
    quotes: { benefit_limit: 'We will pay up to EUR 300', per_day_cap: 'limited to EUR 100 per 24 hours',
              waiting_hours: 'delayed for more than 24 hours' } }),
  noQuotes: twAcceptPolicyFigures({ benefit_limit: 300, per_day_cap: 100, waiting_hours: 24, quotes: {} }),
  emptyQuote: twAcceptPolicyFigures({ benefit_limit: 300, quotes: { benefit_limit: '  ' } }),
  nulls: twAcceptPolicyFigures({ benefit_limit: null, per_day_cap: null, waiting_hours: null, quotes: {} }),
  zero: twAcceptPolicyFigures({ benefit_limit: 0, quotes: { benefit_limit: 'no cover' } }),
  junk: twAcceptPolicyFigures({}),
}));
check('a figure with the clause behind it is accepted',
  accept.good.set.dbLimit === 300 && accept.good.set.dbPerDay === 100 && accept.good.set.waitHours === 24,
  JSON.stringify(accept.good.set));
check('a figure with NO clause behind it is discarded, not trusted',
  Object.keys(accept.noQuotes.set).length === 0 && accept.noQuotes.skipped.length === 3,
  JSON.stringify(accept.noQuotes));
check('an empty or whitespace clause does not count as evidence',
  Object.keys(accept.emptyQuote.set).length === 0, JSON.stringify(accept.emptyQuote.set));
check('nulls and zeroes leave the fields alone',
  Object.keys(accept.nulls.set).length === 0 && Object.keys(accept.zero.set).length === 0,
  JSON.stringify({ nulls: accept.nulls.set, zero: accept.zero.set }));
check('a malformed reading is survived rather than thrown on',
  accept.junk && accept.junk.skipped.length === 3, JSON.stringify(accept.junk));

// The policy behind a case: chosen first, insurer second, never a fallback.
const resolve = await page.evaluate(() => {
  localStorage.setItem('mp_policies', JSON.stringify([
    { name: 'Ethniki Travel 2026', wording: 'ETHNIKI WORDING BODY' },
    { name: 'Allianz Global', wording: 'ALLIANZ WORDING BODY' },
  ]));
  return {
    chosen:  twPolicyWordingFor({ selectedPolicy: 'Allianz Global', insurer: 'Ethniki' }),
    byInsurer: twPolicyWordingFor({ insurer: 'Ethniki' }),
    missing: twPolicyWordingFor({ selectedPolicy: 'Not In Library', insurer: 'Ethniki' }),
    none:    twPolicyWordingFor({}),
  };
});
check('the policy chosen on the case wins over the insurer match',
  resolve.chosen.name === 'Allianz Global', JSON.stringify(resolve.chosen));
check('with none chosen, the insurer is matched',
  resolve.byInsurer.name === 'Ethniki Travel 2026', JSON.stringify(resolve.byInsurer));
check('a chosen policy that is missing never falls back to a different one',
  resolve.missing.wording === '' && resolve.missing.name === '', JSON.stringify(resolve.missing));
check('no policy and no insurer resolves to nothing', resolve.none.wording === '', JSON.stringify(resolve.none));

// Where the figures came from must travel with them.
const prov = await page.evaluate(() => {
  const caseId = 'tw-prov';
  CASES = [{ id: caseId, caseNum: 'MAP-1810', patient: 'P', dol: '2026-06-15',
    dbLimit: 300, dbPerDay: 100, waitHours: 24, delayStart: '2026-06-15',
    dbPolicySource: 'Ethniki Travel 2026',
    dbPolicyQuotes: { benefit_limit: 'We will pay up to EUR 300 for immediate necessities',
      per_day_cap: 'limited to EUR 100 in any 24 hours', waiting_hours: 'delayed for more than 24 hours',
      section: 'Section 4.2', outward_only: true, notes: '' },
    twItems: [{ name: 'Toothpaste', cost: 8, basis: 'necessity', purchaseDate: '2026-06-17' }] }];
  return { prompt: buildTWBlock(caseId), annex: buildTWAnnexHTML(caseId), panel: renderTWPanel(getC(caseId)) };
});
check('the evaluation is told which policy the limits came from',
  /WHERE THESE LIMITS CAME FROM/.test(prov.prompt) && /Ethniki Travel 2026/.test(prov.prompt) &&
  /Section 4\.2/.test(prov.prompt), 'provenance missing from the prompt');
check('the evaluation gets the clause behind each figure',
  /We will pay up to EUR 300 for immediate necessities/.test(prov.prompt) &&
  /limited to EUR 100 in any 24 hours/.test(prov.prompt), 'quotes missing');
check('an outward-only benefit is flagged to the evaluation',
  /OUTWARD journey/.test(prov.prompt), 'outward-only not flagged');
check('the annex and the panel both show the clauses',
  /Benefit limits taken from/.test(prov.annex) && /Read from Ethniki Travel 2026/.test(prov.panel),
  'provenance missing from annex or panel');
const hand = await page.evaluate(() => {
  CASES = [{ id: 'tw-hand', caseNum: 'MAP-1811', patient: 'P', dol: '2026-06-15', dbLimit: 300,
    twItems: [{ name: 'T', cost: 8, basis: 'necessity', purchaseDate: '2026-06-17' }] }];
  return buildTWBlock('tw-hand');
});
check('limits typed by hand are flagged as unmatched to the wording',
  /entered by hand and have not been matched/.test(hand), 'missing note');

// ── 11f. The panel's boxes survive an edit ─────────────────────
// Every edit re-renders the whole panel. Without remembering which boxes are
// open, the box being typed into closes itself after each field, so filling
// in five policy figures means reopening it five times.
const boxes = await page.evaluate(() => {
  const id = 'tw-box';
  CASES = [{ id, caseNum: 'MAP-1812', patient: 'P', dol: '2026-06-15',
    twItems: [{ name: 'A', cost: 100, ageMonths: 7, category: 'Clothing and Personal Effects', basis: 'owned' }] }];
  window._currentCaseId = id; FILES = []; _filesForCaseId = id;
  openCase(id);
  twRefresh(id);                                  // ensure the panel is rendered
  const disp = el => (document.getElementById(el) || {}).style.display;
  const out = { closed: disp('tw_delay_box') };
  twToggleDelay();                     out.opened = disp('tw_delay_box');
  twUpdateDelay(id, 'dbLimit', '300'); out.afterEdit = disp('tw_delay_box');
  twAddItem(id);                       out.afterAddItem = disp('tw_delay_box');
  twToggleDelay();                     out.reclosed = disp('tw_delay_box');
  twUpdateDelay(id, 'dbPerDay', '100'); out.staysClosed = disp('tw_delay_box');
  twToggleRates();                     out.ratesOpen = disp('tw_rates_box');
  twSaveRatesFromUI();                 out.ratesAfterSave = disp('tw_rates_box');
  out.saved = { limit: getC(id).dbLimit, perDay: getC(id).dbPerDay };
  return out;
});
check('the delay box starts closed', boxes.closed === 'none', String(boxes.closed));
check('the delay box stays open while its fields are edited',
  boxes.opened === 'block' && boxes.afterEdit === 'block' && boxes.afterAddItem === 'block',
  JSON.stringify(boxes));
check('a closed box stays closed when something else changes',
  boxes.reclosed === 'none' && boxes.staysClosed === 'none', JSON.stringify(boxes));
check('the rate card stays open after saving it',
  boxes.ratesOpen === 'block' && boxes.ratesAfterSave === 'block', JSON.stringify(boxes));
check('the figures typed into the delay box are saved',
  boxes.saved.limit === '300' && boxes.saved.perDay === '100', JSON.stringify(boxes.saved));

// ── 12. The two annexes stay separate in the saved report ───────
// Annex B is computed from the rate card, not read off a document, so it must
// not sit under Annex A's heading or its "every figure read from the
// documents" note, and it needs a download of its own.
const split = await page.evaluate(() => {
  const caseId = 'tw-split';
  CASES = [{ id: caseId, caseNum: 'MAP-1803', patient: 'Split Patient', dol: '2026-06-15',
    eval: 'Body.\n\nDECISION: PARTIALLY APPROVED\nAPPROVED AMOUNT: EUR 500.00', lastDecision: 'PARTIALLY APPROVED',
    twItems: [{ name: 'Laptop', cost: 1000, ageMonths: 30, category: 'Electronic Equipment', purchaseDate: '2023-12-15' }] }];
  localStorage.setItem('invs_' + caseId, JSON.stringify([
    { filename: 'r.pdf', totalEUR: 100, cur: 'EUR',
      data: { provider_name: 'Shop', currency: 'EUR', purchase_date: '2026-05-15', total: 100,
        line_items: [{ description: 'Shirt', category: 'other', total: 100 }] } },
  ]));
  return {
    withTW: buildInvoiceAnnexHTML(caseId),
    withoutTW: buildInvoiceAnnexHTML(caseId, true),
    twOnly: buildTWAnnexHTML(caseId),
  };
});
check('the PDF annex still carries both annexes', /Annex B/.test(split.withTW) && /Shirt/.test(split.withTW), 'missing one');
check('the invoice annex can be built without Annex B',
  !/Annex B/.test(split.withoutTW) && /Shirt/.test(split.withoutTW), 'skipTW did not exclude it');

const saved = await page.evaluate(() => {
  const caseId = 'tw-split';
  if (!getC(caseId)) throw new Error('fixture broken: case not resolvable, test would prove nothing');
  // saveEvalAsDocument writes into FILES; read the generated HTML back out.
  FILES = []; _filesForCaseId = caseId; window._currentCaseId = caseId;
  saveEvalAsDocument(caseId, getC(caseId).eval, 'PARTIALLY APPROVED');
  const rep = FILES.find(f => f._isEvalReport);
  if (!rep) return { ok: false };
  const html = decodeURIComponent(escape(atob(String(rep.data).split(',')[1])));
  const aIdx = html.indexOf('Annex A');
  const bIdx = html.indexOf('Annex B');
  const noteIdx = html.indexOf('not re-keyed by hand');
  return { ok: true, html, aIdx, bIdx, noteIdx };
});
check('an evaluation report was saved', saved.ok === true, 'no report file');
check('the saved report carries both annexes, A before B',
  saved.aIdx > -1 && saved.bIdx > saved.aIdx, `A@${saved.aIdx} B@${saved.bIdx}`);
check('Annex B is not described by Annex A\'s "read off the documents" note',
  saved.noteIdx > -1 && saved.noteIdx < saved.bIdx, `note@${saved.noteIdx} B@${saved.bIdx}`);
check('the saved report offers the wear & tear workings as their own download',
  /download="Wear_and_tear_/.test(saved.html), 'no wear & tear download');
check('the two downloads are separate files',
  /download="Extracted_amounts_/.test(saved.html) && /download="Wear_and_tear_/.test(saved.html), 'only one download');
check('the wear & tear download is on its own page',
  !!saved.html && saved.html.lastIndexOf('page-break-before:always', saved.bIdx) > saved.aIdx,
  'no page break before Annex B');

// ── 13. The rows behind the CSV and the Excel sheet are one source ──
const rows = await page.evaluate(() => {
  const r = buildTWRows('tw-split');
  const csv = buildTWCSV('tw-split');
  return { rows: r, csvFirstLine: csv.split('\r\n')[0], empty: buildTWRows('nope') };
});
check('the workings are available as rows for the Excel sheet',
  Array.isArray(rows.rows) && rows.rows.length > 2 && rows.rows[0][0] === 'Case',
  JSON.stringify((rows.rows || [])[0] || []).slice(0, 80));
check('the CSV is built from those same rows',
  rows.csvFirstLine.startsWith('Case,Patient'), rows.csvFirstLine.slice(0, 60));
check('a case with no items yields no rows', Array.isArray(rows.empty) && rows.empty.length === 0, JSON.stringify(rows.empty));

// ── 14. Re-import survives the receipts being reordered ─────────
// The source key used to be the invoice's position in the list, so a
// re-extraction that returned them in a different order pointed the key at a
// different line — duplicating one item and skipping another.
const reorder = await page.evaluate(() => {
  const caseId = 'tw-reorder';
  CASES = [{ id: caseId, caseNum: 'MAP-1804', patient: 'P', dol: '2026-06-15' }];
  const A = { filename: 'alpha.pdf', totalEUR: 100, cur: 'EUR',
    data: { provider_name: 'Alpha', currency: 'EUR', purchase_date: '2026-05-15', total: 100,
      line_items: [{ description: 'Rain jacket', category: 'other', total: 100 }] } };
  const B = { filename: 'beta.pdf', totalEUR: 60, cur: 'EUR',
    data: { provider_name: 'Beta', currency: 'EUR', purchase_date: '2026-04-15', total: 60,
      line_items: [{ description: 'Cotton socks 3 pack', category: 'other', total: 60 }] } };
  localStorage.setItem('invs_' + caseId, JSON.stringify([A, B]));
  twImportFromReceipts(caseId);
  const afterFirst = (getC(caseId).twItems || []).length;
  localStorage.setItem('invs_' + caseId, JSON.stringify([B, A]));   // re-extracted, other order
  twImportFromReceipts(caseId);
  const items = getC(caseId).twItems || [];
  return { afterFirst, afterReorder: items.length, names: items.map(i => i.name) };
});
check('both receipt lines import', reorder.afterFirst === 2, `got ${reorder.afterFirst}`);
check('re-importing after the receipts are reordered does not duplicate',
  reorder.afterReorder === 2, `got ${reorder.afterReorder}: ${reorder.names.join(', ')}`);

// ── 15. Every consumer of the case data is wired up ─────────────
// The case chat builds its own context, separate from the evaluation prompt.
// Without the wear & tear block a question like "calculate the eligible
// amount" is answered at full purchase price, because the chat sees the
// receipts but not the depreciation already worked out on the case. There is
// no way to assert this through the UI without calling the live API, so the
// wiring itself is asserted.
const src = readFileSync(path.resolve(HERE, '..', '..', 'index.html'), 'utf8');
const consumers = [
  ['the evaluation prompt', /buildTWBlock\(caseId\)/],
  ['the case chat context', /buildTWBlock\(id\)/],
  ['the saved report and the PDF', /buildTWAnnexHTML\(caseId\)/],
  ['the report download', /buildTWCSV\(caseId\)/],
  ['the Excel export', /buildTWRows\(caseId\)/],
  ['the case panel', /renderTWPanel\(c\)/],
];
// The standing evaluation rules, which no UI assertion can reach.
const rules = [
  ['cover-window rule (8a)', /8a\. DELAYED BAGGAGE — THE COVER WINDOW/],
  ['necessities-only rule (8b)', /8b\. DELAYED BAGGAGE — NECESSITIES ONLY/],
  ['the offset rule', /shall be deducted from the total of any claim payable under this section/],
  ['the waiting period', /delayed more than 12 hours from arrival/],
  ['the per-24h cap', /CAP PER 24 HOURS/],
  ['output section 9b', /9b\. WEAR AND TEAR \/ DEPRECIATION/],
];
const missingRules = rules.filter(([, re]) => !re.test(src)).map(([n]) => n);
check('the standing evaluation rules carry the necessities, offset and waiting-period tests',
  missingRules.length === 0, 'missing: ' + missingRules.join(', '));
const unwired = consumers.filter(([, re]) => !re.test(src)).map(([name]) => name);
check('the figures reach the evaluation, the chat, the report, the PDF and Excel',
  unwired.length === 0, 'not wired into: ' + unwired.join(', '));

const pageErrsAfter = errors.length;
check('no page errors were raised by any of this', pageErrsAfter === 0, errors.join(' | '));

await browser.close();
console.log(failures === 0
  ? `\n${G}wear & tear calculator correct${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
