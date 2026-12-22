// A decision the system is refusing to finalize must not leave the building
// looking final.
//
// When the clause-citation check fails, runEval holds the case at "reviewing"
// and records the would-be outcome in pendingStatus. The case screen respected
// that. The documents that go to an insurer or a claimant did not: the PDF and
// the saved report printed a green "DECISION: APPROVED" banner, and the client
// email was handed "Decision: APPROVED" to explain.
//
// On a large claim that is the difference between a second reviewer catching a
// mis-cited clause and a claimant being told in writing that they are paid.
//
//   npm run test:held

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

// MAP-1733 as it stood: approved on paper, held in fact.
const HELD = {
  id: 'held', caseNum: 'MAP-1733', patient: 'Test Claimant', insurer: 'HDI Global Specialty SE',
  country: 'Spain', dol: '2023-11-29', amountClaimed: '38062.07', currency: 'EUR',
  lastDecision: 'APPROVED', status: 'reviewing', pendingStatus: 'approved',
  verificationFlag: 'The policy wording provided contains no clause titled "Inpatient Hospitalisation", so the citation cannot be verified.',
  eval: 'Body of the evaluation.\n\nPOLICY CLAUSE: Inpatient Hospitalisation\nDECISION: APPROVED\nAPPROVED AMOUNT: EUR 38062.07',
};

const state = await page.evaluate(h => {
  CASES = [h, Object.assign({}, h, { id: 'clear', caseNum: 'MAP-1734', status: 'approved',
    pendingStatus: '', verificationFlag: '' })];
  return { held: caseDecisionState(getC('held')), clear: caseDecisionState(getC('clear')) };
}, HELD);
check('a flagged case is recognised as held',
  state.held.held === true && /HELD FOR REVIEW/.test(state.held.display) && /NOT CONFIRMED/.test(state.held.display),
  JSON.stringify(state.held));
check('a clean case is not held and keeps its decision',
  state.clear.held === false && state.clear.display === 'APPROVED', JSON.stringify(state.clear));

// The PDF.
const pdf = await page.evaluate(() => new Promise(res => {
  window._currentCaseId = 'held'; FILES = []; _filesForCaseId = 'held';
  let captured = '';
  const realCreate = URL.createObjectURL, realOpen = window.open;
  URL.createObjectURL = function (b) { b.text().then(t => { captured = t; }); return 'blob:x'; };
  window.open = function () { return { focus() {}, print() {}, onload: null }; };
  exportEvalPDF('held');
  setTimeout(() => { URL.createObjectURL = realCreate; window.open = realOpen; res(captured); }, 400);
}));
check('the PDF does not head a held case with a plain APPROVED verdict',
  !/>\s*DECISION:\s*APPROVED\s*</i.test(pdf) || /HELD FOR REVIEW/.test(pdf),
  'still presented as approved');
check('the PDF says the decision is not final',
  /NOT A FINAL DECISION/.test(pdf) && /HELD FOR SECOND-REVIEWER SIGN-OFF/.test(pdf), 'notice missing');
check('the PDF gives the reason it was held',
  /no clause titled "Inpatient Hospitalisation"/.test(pdf), 'reason missing');
check('the PDF says not to communicate the outcome',
  /Do not communicate this outcome/.test(pdf), 'warning missing');
check('the PDF uses the held colour, not the green of a settled approval',
  /#b45309/.test(pdf) && !/DECISION: APPROVED[\s\S]{0,200}#16a34a/.test(pdf), 'green approval styling survived');

// The saved report.
const report = await page.evaluate(() => {
  FILES = []; _filesForCaseId = 'held'; window._currentCaseId = 'held';
  saveEvalAsDocument('held', getC('held').eval, 'APPROVED');
  const rep = FILES.find(f => f._isEvalReport);
  return rep ? decodeURIComponent(escape(atob(String(rep.data).split(',')[1]))) : '';
});
check('the saved report carries the not-final notice',
  /NOT A FINAL DECISION/.test(report) && /HELD FOR SECOND-REVIEWER SIGN-OFF/.test(report), 'notice missing');
check('the saved report shows the verdict as held, not approved',
  /HELD FOR REVIEW/.test(report), 'verdict still reads as final');

// The client email — the one that reaches the claimant.
const email = await page.evaluate(() => ({
  held: buildPolicyBasisBlock(getC('held')),
  clear: buildPolicyBasisBlock(getC('clear')),
  rules: _commsRules('professional'),
}));
check('the email is told the decision is not final',
  /DECISION NOT FINAL/.test(email.held) && /HELD for second-reviewer sign-off/.test(email.held),
  email.held.slice(0, 200));
check('the email is forbidden from stating any outcome',
  /must NOT tell the client the claim is approved, declined, partially approved/.test(email.held),
  'no prohibition');
check('the email is forbidden from quoting an amount as payable',
  /NOT quote an amount as agreed or payable/.test(email.held), 'amount not protected');
check('the email is told what to write instead',
  /under review/.test(email.held) && /further update/.test(email.held), 'no alternative given');
check('a held case offers no wording to quote in support of an outcome',
  !/POLICY BASIS — QUOTE THIS TO THE CLIENT/.test(email.held), 'still offers a basis to quote');
check('a clean case is unaffected and still gets its policy basis',
  /POLICY BASIS — QUOTE THIS TO THE CLIENT/.test(email.clear) && /Decision: APPROVED/.test(email.clear),
  email.clear.slice(0, 160));
check('the standing rules forbid announcing a held outcome',
  /A DECISION THAT IS NOT FINAL/.test(email.rules) && /overrides every other instruction/.test(email.rules),
  'rule missing');

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}a held decision cannot leave the building as final${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
