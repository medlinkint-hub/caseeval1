// An evaluation that was cut short must not pass as a finished one.
//
// The existing checks catch an empty reply and a missing DECISION line. The
// case in between slipped through: the model runs out of output budget, skips
// the middle of the report and signs off anyway. On a real claim (MAP-1733) it
// spent its whole 64,000-token budget, omitted the benefit limits and the
// mandatory financial calculation, and ended:
//
//   DECISION: APPROVED
//   APPROVED AMOUNT: EUR [full claimed amount as per itemized bill]
//
// A placeholder where the money should be, presented as a settled approval.
//
//   npm run test:incomplete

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

// Sections 1..13, with a hole where the report stopped short.
const sections = (nums) => nums.map(i => `${i}. SECTION ${i} HEADING\nSome body text for section ${i}.\n`).join('\n');
const ALL = [1,2,3,4,5,6,7,8,9,10,11,12,13];
const CUT = [1,2,3,4,5,12];          // what MAP-1733 actually contained

const r = await page.evaluate(([all, cut]) => {
  const f = (text, dec, stop) => evalIncompleteReasons(text, dec, stop, 0);
  // A finished report carries the mandatory financial calculation.
  const BOX = '\nGROSS AMOUNT CLAIMED:  EUR 5190.00\nNET ELIGIBLE AMOUNT:   EUR 4900.00\n';
  const good = all + BOX + '\nDECISION: APPROVED\nAPPROVED AMOUNT: EUR 4940.00\n';
  return {
    // The real one.
    real: f(cut + '\nDECISION: APPROVED\nAPPROVED AMOUNT: EUR [full claimed amount as per itemized bill]\n', 'APPROVED', null),
    placeholder: f(good.replace('EUR 4940.00', 'EUR [full claimed amount as per itemized bill]'), 'APPROVED', null),
    tbc: f(good.replace('EUR 4940.00', 'TBC'), 'APPROVED', null),
    noFigure: f(good.replace('EUR 4940.00', 'as per the itemised bill'), 'APPROVED', null),
    noLine: f(all + BOX + '\nDECISION: APPROVED\n', 'APPROVED', null),
    noBox: f(all + '\nDECISION: APPROVED\nAPPROVED AMOUNT: EUR 4940.00\n', 'APPROVED', 'end_turn'),
    hitCap: f(good, 'APPROVED', 'max_tokens'),
    // Must NOT fire.
    complete: f(good, 'APPROVED', 'end_turn'),
    partialOk: f(all + BOX + '\nDECISION: PARTIALLY APPROVED\nAPPROVED AMOUNT: EUR 87.36\n', 'PARTIALLY APPROVED', 'end_turn'),
    declined: f(all + '\nDECISION: DECLINED\nAPPROVED AMOUNT: EUR 0.00\n', 'DECLINED', 'end_turn'),
    pending: f(all + '\nDECISION: PENDING INFORMATION\n', 'PENDING INFORMATION', 'end_turn'),
    oneGap: f(sectionsMinus(all, 7) + BOX + '\nDECISION: APPROVED\nAPPROVED AMOUNT: EUR 10.00\n', 'APPROVED', 'end_turn'),
  };
  function sectionsMinus(text, drop) {
    return text.split('\n\n').filter(b => !b.startsWith(drop + '. ')).join('\n\n');
  }
}, [sections(ALL), sections(CUT)]);

// The real case.
check('the real cut-short evaluation is caught', r.real.length > 0, JSON.stringify(r.real));
check('it names the placeholder amount',
  r.real.some(x => /placeholder/.test(x)), JSON.stringify(r.real));
check('it names the missing sections, including the arithmetic',
  r.real.some(x => /sections .*missing/.test(x) && /arithmetic/.test(x)), JSON.stringify(r.real));

// Each trigger on its own.
check('a bracketed placeholder amount is caught',
  r.placeholder.some(x => /placeholder/.test(x)), JSON.stringify(r.placeholder));
check('"TBC" as an amount is caught', r.tbc.some(x => /placeholder/.test(x)), JSON.stringify(r.tbc));
check('an approval with words instead of a figure is caught',
  r.noFigure.length > 0, JSON.stringify(r.noFigure));
check('an approval with no amount line at all is caught',
  r.noLine.some(x => /no APPROVED AMOUNT line/.test(x)), JSON.stringify(r.noLine));
check('hitting the output limit is caught even when the report looks whole',
  r.hitCap.some(x => /output limit/.test(x)), JSON.stringify(r.hitCap));

check('an approval with no financial calculation is flagged',
  r.noBox.some(x => /financial calculation is missing/.test(x)), JSON.stringify(r.noBox));

// And the cases that must pass cleanly.
check('a complete approval is not flagged', r.complete.length === 0, JSON.stringify(r.complete));
check('a complete partial approval is not flagged', r.partialOk.length === 0, JSON.stringify(r.partialOk));
check('a decline with a zero amount is not flagged', r.declined.length === 0, JSON.stringify(r.declined));
check('a pending decision needs no amount', r.pending.length === 0, JSON.stringify(r.pending));
check('one legitimately absent section is not treated as truncation',
  r.oneGap.length === 0, JSON.stringify(r.oneGap));

// The flag must feed the hold, so the PDF, report and email all respect it.
const held = await page.evaluate(() => {
  CASES = [{ id: 'inc', caseNum: 'MAP-1733', patient: 'P', lastDecision: 'APPROVED',
    status: 'reviewing', pendingStatus: 'approved',
    verificationFlag: 'The evaluation is INCOMPLETE — the approved amount is a placeholder, not a figure.',
    eval: 'DECISION: APPROVED' }];
  return { state: caseDecisionState(getC('inc')), email: buildPolicyBasisBlock(getC('inc')) };
});
check('an incomplete evaluation is held like any other flagged one',
  held.state.held === true && /HELD FOR REVIEW/.test(held.state.display), JSON.stringify(held.state));
check('and its outcome cannot be emailed to the claimant',
  /DECISION NOT FINAL/.test(held.email) && /must NOT tell the client/.test(held.email),
  held.email.slice(0, 160));

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}a cut-short evaluation cannot pass as a finished one${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
