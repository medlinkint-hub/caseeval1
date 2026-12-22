// A full policy wording must reach the model, and a partial one must be loud.
//
// Dr Sami asked for full policy wordings rather than summaries. The published
// Globelink EU wordings run to ~153,600 characters each. The cap in runEval was
// 100,000, applied silently: it dropped the last 35% of the document and then
// reported the TRIMMED size in the status line, so a truncated policy looked
// exactly like a complete one. What fell past the cut, in the 03/12/2026
// wording, was:
//
//   PART 9 - GENERAL DEFINITIONS   (incl. "pre-existing medical condition")
//   APPENDIX A - INCLUDED SPORTS & ACTIVITIES (incl. the EUR 300/500 excesses)
//   APPENDIX B - WINTER SPORTS COVER
//   Section S2 - TRAVEL DISRUPTION (FORCE MAJEURE)
//   Section S1 - End Supplier Failure
//
// i.e. the clauses that decide claims. A model that cannot see a definition
// will report the clause absent, which reads as a finding rather than a gap.
//
//   npm run test:policy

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

// The size of the real published wordings, which is what the cap has to clear.
const REAL_WORDING = 153624;

const r = await page.evaluate((real) => {
  const cap = POLICY_WORDING_CHAR_CAP;
  const body = (n) => 'x'.repeat(n);
  return {
    cap,
    // A real full wording, untouched.
    realOne: capPolicyWording(body(real), cap),
    // Exactly at the cap: still whole.
    atCap: capPolicyWording(body(cap), cap),
    // One over: cut.
    overCap: capPolicyWording(body(cap + 1), cap),
    // Well over.
    huge: capPolicyWording(body(cap * 2), cap),
    // Degenerate input must not throw.
    empty: capPolicyWording('', cap),
    nul: capPolicyWording(null, cap),
    // A short wording is returned trimmed but whole.
    short: capPolicyWording('  Section 4 Baggage. What is covered.  ', cap),
  };
}, REAL_WORDING);

// The cap must clear a real published wording, with room to spare. This is the
// regression guard: lowering it back under ~150,000 silently breaks the thing
// that was asked for.
check('the cap clears a real full wording (153,624 chars)',
  r.cap >= REAL_WORDING, `cap is ${r.cap}, a real wording is ${REAL_WORDING}`);

check('a real full wording is passed through whole',
  r.realOne.full === REAL_WORDING && r.realOne.text.length === REAL_WORDING && r.realOne.note === '',
  JSON.stringify({ full: r.realOne.full, len: r.realOne.text.length, note: r.realOne.note.slice(0, 60) }));

check('a wording exactly at the cap is not truncated',
  r.atCap.note === '' && r.atCap.text.length === r.cap, `note=${r.atCap.note.slice(0, 60)}`);

check('one character over the cap IS truncated',
  r.overCap.note !== '', 'no note was produced');

// The three things a truncation has to do.
check('truncation reports the true original size, not the trimmed one',
  r.huge.full === r.cap * 2 && r.huge.note.includes((r.cap * 2).toLocaleString()),
  JSON.stringify({ full: r.huge.full, note: r.huge.note }));

check('truncation names how much the model actually saw',
  r.huge.note.includes(r.cap.toLocaleString()), r.huge.note);

check('the model is told the remainder was withheld',
  /TRUNCATED/.test(r.huge.text) && /NOT supplied/i.test(r.huge.text),
  r.huge.text.slice(-400));

// The important instruction: absence of a clause from a cut extract is not a
// finding that the clause does not exist.
check('the model is told not to treat a missing clause as absent',
  /do NOT conclude that it does not exist/i.test(r.huge.text) && /PENDING INFORMATION/.test(r.huge.text),
  r.huge.text.slice(-400));

check('the named casualties of a cut are spelled out',
  /General Definitions/.test(r.huge.text) && /appendices/i.test(r.huge.text),
  r.huge.text.slice(-400));

// Degenerate input.
check('empty wording is handled', r.empty.full === 0 && r.empty.note === '', JSON.stringify(r.empty));
check('null wording is handled', r.nul.full === 0 && r.nul.note === '', JSON.stringify(r.nul));
check('a short wording is returned whole and trimmed',
  r.short.text === 'Section 4 Baggage. What is covered.' && r.short.note === '',
  JSON.stringify(r.short));

// And the note must hold the evaluation, through the same gate as every other
// flagged one, so a decision on a partial policy cannot be emailed as final.
const held = await page.evaluate(() => {
  CASES = [{ id: 'tr', caseNum: 'MAP-TRUNC', patient: 'P', lastDecision: 'DECLINED',
    status: 'reviewing', pendingStatus: 'declined',
    verificationFlag: 'The evaluation was made against an INCOMPLETE POLICY — the policy wording was too long to send in full.',
    eval: 'DECISION: DECLINED' }];
  return { state: caseDecisionState(getC('tr')), email: buildPolicyBasisBlock(getC('tr')) };
});
check('a decision made on a partial policy is held for review',
  held.state.held === true && /HELD FOR REVIEW/.test(held.state.display), JSON.stringify(held.state));
check('and that outcome cannot be stated to the claimant',
  /DECISION NOT FINAL/.test(held.email), held.email.slice(0, 160));

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}a full wording reaches the model, and a partial one cannot pass as whole${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
