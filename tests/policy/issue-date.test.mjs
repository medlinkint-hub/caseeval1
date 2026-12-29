// The wording that governs a claim is the one in force when the policy was
// ISSUED — not when its cover started, and not simply the newest one.
//
// Globelink publishes seven EU and six UK wordings, and the underwriter
// changed on 29 Nov 2023 (Collinson before, HDI from that date; Astrenska on
// the UK side). Citing the wrong issue-date range therefore names the wrong
// contract and can name the wrong insurer, which decides the complaints route
// and who a recovery runs against.
//
// The range is read from the wording's own header; the issue date from the
// case. The cover start is deliberately NOT treated as the issue date: a
// policy bought on 20 Nov for a December trip was issued under the previous
// wording. It settles one case on its own — a policy cannot be issued after
// its cover has begun.
//
//   npm run test:issuedate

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

const r = await page.evaluate(() => {
  const hdr = (range) => '=== HWA POLICY LIBRARY — VERSION CONTROL HEADER ===\n'
    + 'Applies to POLICIES ISSUED: ' + range + '\n=== END VERSION CONTROL HEADER ===\n\nSection A ...';
  // The real HDI range, and the real open-ended current one.
  const HDI = hdr('2023-11-29 to 2025-03-11');
  const NOW = hdr('2026-12-03 to current');
  const DCARE = 'Applies to POLICIES ISSUED: the 2026 wording; AKD publishes no dated version index\nSection A ...';
  const PLAIN = 'Section A — Cancellation. What is covered ...';
  const c = (w, issued, start) => {
    const x = checkPolicyIssueDate(w, issued, start);
    return { s: x.status, m: x.message };
  };
  return {
    range:   policyEffectiveRange(HDI),
    openEnd: policyEffectiveRange(NOW),
    prose:   policyEffectiveRange(DCARE),
    none:    policyEffectiveRange(PLAIN),
    reversed: policyEffectiveRange(hdr('2025-03-11 to 2023-11-29')),

    inside:     c(HDI, '2024-06-01', ''),
    onFrom:     c(HDI, '2023-11-29', ''),
    onTo:       c(HDI, '2025-03-11', ''),
    tooNew:     c(HDI, '2023-11-20', ''),   // issued under Collinson
    tooOld:     c(HDI, '2025-06-01', ''),
    openInside: c(NOW, '2027-02-01', ''),
    openBefore: c(NOW, '2026-11-01', ''),

    // Cover start alone: conclusive only one way.
    startBeforeRange: c(HDI, '', '2023-11-01'),  // cover began before the range opened
    startInRange:     c(HDI, '', '2023-12-15'),  // says nothing — could be a Nov issue
    startAfterRange:  c(HDI, '', '2025-08-01'),  // says nothing — could be a 2024 issue
    noDates:          c(HDI, '', ''),
    noRange:          c(PLAIN, '2024-06-01', ''),
    junkDate:         c(HDI, 'not a date', ''),
  };
});

check('a dated range is read from the wording header',
  r.range && r.range.from === '2023-11-29' && r.range.to === '2025-03-11', JSON.stringify(r.range));
check('an open-ended range has no end',
  r.openEnd && r.openEnd.from === '2026-12-03' && r.openEnd.to === null, JSON.stringify(r.openEnd));
check('a wording with no dated header declares no range', r.none === null, JSON.stringify(r.none));
check("DCare's prose header is not mistaken for a range", r.prose === null, JSON.stringify(r.prose));
check('a reversed range is rejected rather than used', r.reversed === null, JSON.stringify(r.reversed));

check('a policy issued inside the range passes', r.inside.s === 'ok', JSON.stringify(r.inside));
check('the first day of the range is inside it', r.onFrom.s === 'ok', JSON.stringify(r.onFrom));
check('the last day of the range is inside it', r.onTo.s === 'ok', JSON.stringify(r.onTo));

check('a policy issued nine days before the range is caught',
  r.tooNew.s === 'mismatch' && /NEWER than the policy/.test(r.tooNew.m), JSON.stringify(r.tooNew));
check('a policy issued after the range is caught',
  r.tooOld.s === 'mismatch' && /OLDER than the policy/.test(r.tooOld.m), JSON.stringify(r.tooOld));
check('the open-ended range accepts a later policy', r.openInside.s === 'ok', JSON.stringify(r.openInside));
check('the open-ended range still rejects an earlier one',
  r.openBefore.s === 'mismatch', JSON.stringify(r.openBefore));

// The one thing cover start proves, and the two it does not.
check('cover starting before the range opens is a conclusive mismatch',
  r.startBeforeRange.s === 'mismatch' && /cannot be issued after its cover/.test(r.startBeforeRange.m),
  JSON.stringify(r.startBeforeRange));
check('cover starting inside the range is NOT treated as proof of the issue date',
  r.startInRange.s === 'unknown', JSON.stringify(r.startInRange));
check('cover starting after the range is NOT reported as a mismatch',
  r.startAfterRange.s === 'unknown', JSON.stringify(r.startAfterRange));
check('with no dates at all the check reports unknown, not ok',
  r.noDates.s === 'unknown', JSON.stringify(r.noDates));
check('an unparseable date is treated as absent, not as a mismatch',
  r.junkDate.s === 'unknown', JSON.stringify(r.junkDate));
check('a wording with no declared range is not checked at all',
  r.noRange.s === 'no-range', JSON.stringify(r.noRange));
check('and an unknown result still names the range for the model to check',
  /2023-11-29 to 2025-03-11/.test(r.noDates.m), r.noDates.m);

// A mismatch must hold the decision through the same gate as every other flag.
const held = await page.evaluate(() => {
  CASES = [{ id: 'ver', caseNum: 'MAP-VER', patient: 'P', lastDecision: 'APPROVED',
    status: 'reviewing', pendingStatus: 'approved',
    verificationFlag: 'The WRONG VERSION of the policy wording may have been applied — the policy was ISSUED on 2023-11-20, which is OUTSIDE this wording\u2019s range.',
    eval: 'DECISION: APPROVED' }];
  return { state: caseDecisionState(getC('ver')), email: buildPolicyBasisBlock(getC('ver')) };
});
check('a version mismatch holds the decision for review',
  held.state.held === true && /HELD FOR REVIEW/.test(held.state.display), JSON.stringify(held.state));
check('and that outcome cannot be stated to the claimant',
  /DECISION NOT FINAL/.test(held.email), held.email.slice(0, 140));

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}a claim is checked against the wording in force when the policy was issued${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
