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

// ── Importing a library file ────────────────────────────────────────────
// The seven published Globelink EU wordings are ~150,000 characters each, so
// they cannot be pasted in by hand. An import that silently dropped or
// duplicated one would only be discovered when an evaluation cited the wrong
// contract, so the merge rules are checked directly.
const imp = await page.evaluate(() => {
  const w = (n) => 'wording body '.repeat(n);
  const file = [
    { name: 'Globelink EU — issued 29 Nov 2023 to 11 Mar 2025 (HDI) [V1 29-11-2023]', wording: w(50) },
    { name: 'Globelink EU — issued 01 Oct 2022 to 19 Mar 2023 (Collinson) [01-10-2022]', wording: w(40) },
  ];
  const first = mergeImportedPolicies([], file, 'Dr Sami', '2026-12-22T00:00:00.000Z');
  // Importing the same file again must replace, not duplicate.
  const again = mergeImportedPolicies(first.merged, file, 'Dr Sami', '2026-12-23T00:00:00.000Z');
  return {
    first: { added: first.added.length, replaced: first.replaced.length, count: first.merged.length,
             ids: first.merged.map(p => p.id), names: first.merged.map(p => p.name) },
    again: { added: again.added.length, replaced: again.replaced.length, count: again.merged.length,
             ids: again.merged.map(p => p.id), updated: again.merged.map(p => p.updated) },
    // Entries that cannot be used.
    noName:    mergeImportedPolicies([], [{ wording: 'x' }], 'me', 'T'),
    noWording: mergeImportedPolicies([], [{ name: 'Empty policy' }], 'me', 'T'),
    notArray:  mergeImportedPolicies([], { name: 'a', wording: 'b' }, 'me', 'T'),
    nul:       mergeImportedPolicies([], null, 'me', 'T'),
    // Over the cap: imported, but called out.
    over:      mergeImportedPolicies([], [{ name: 'Huge', wording: 'y'.repeat(POLICY_WORDING_CHAR_CAP + 10) }], 'me', 'T'),
    // A good entry alongside a bad one: the good one still lands.
    mixed:     mergeImportedPolicies([], [{ name: 'Good', wording: 'real wording' }, { name: '', wording: 'z' }], 'me', 'T'),
  };
});

check('a library file imports every policy in it',
  imp.first.added === 2 && imp.first.count === 2 && imp.first.replaced === 0, JSON.stringify(imp.first));
check('each imported policy gets its own id',
  new Set(imp.first.ids).size === 2 && imp.first.ids.every(Boolean), JSON.stringify(imp.first.ids));
check('re-importing the same file replaces rather than duplicates',
  imp.again.count === 2 && imp.again.replaced === 2 && imp.again.added === 0, JSON.stringify(imp.again));
check('a replaced policy keeps its id, so the shared copy is updated not duplicated',
  JSON.stringify(imp.again.ids) === JSON.stringify(imp.first.ids),
  JSON.stringify({ before: imp.first.ids, after: imp.again.ids }));
check('and its timestamp moves on',
  imp.again.updated.every(u => u === '2026-12-23T00:00:00.000Z'), JSON.stringify(imp.again.updated));

check('an entry with no name is skipped, not imported nameless',
  imp.noName.added.length === 0 && imp.noName.skipped.length === 1, JSON.stringify(imp.noName.skipped));
check('an entry with no wording is skipped, not imported empty',
  imp.noWording.added.length === 0 && imp.noWording.skipped.length === 1, JSON.stringify(imp.noWording.skipped));
check('a file that is not a policy library is refused with a reason',
  !!imp.notArray.error && /JSON array/.test(imp.notArray.error), JSON.stringify(imp.notArray.error));
check('null input is refused, not treated as empty', !!imp.nul.error, JSON.stringify(imp.nul.error));
check('a wording over the cap is imported but called out',
  imp.over.added.length === 1 && imp.over.oversize.length === 1, JSON.stringify({ added: imp.over.added, over: imp.over.oversize }));
check('one bad entry does not lose the good ones',
  imp.mixed.added.length === 1 && imp.mixed.skipped.length === 1 && imp.mixed.merged.length === 1,
  JSON.stringify({ added: imp.mixed.added, skipped: imp.mixed.skipped }));

// ── A failed save must not be reported as a successful import ──────────
// savePolicies1 catches a localStorage quota failure, toasts "Storage full"
// and returns. The import used to report "Imported N new" regardless, so the
// user saw both messages and believed the library had loaded when it had not -
// and a "Push to Team" after that would have sent nothing. The full wording
// library is over 2 MB, so hitting the quota is a real case, not a theoretical
// one.
const quota = await page.evaluate(async () => {
  const msgs = [];
  const realToast = window.toast;
  window.toast = (m) => { msgs.push(String(m)); };
  const realSet = Storage.prototype.setItem;
  const before = JSON.parse(localStorage.getItem('mp_policies') || '[]').length;

  // Make only the policy write fail, exactly as a quota error does.
  Storage.prototype.setItem = function (k, v) {
    if (k === 'mp_policies') { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
    return realSet.call(this, k, v);
  };
  const saveReturned = savePolicies1([{ id: 'p1', name: 'X', wording: 'body' }]);

  // And drive the real import path, through a real FileReader.
  const fake = { files: [new Blob([JSON.stringify([{ name: 'Quota test policy', wording: 'wording body' }])], { type: 'application/json' })], value: 'f.json' };
  importPolicyLibraryFile(fake);
  await new Promise(r => setTimeout(r, 400));

  Storage.prototype.setItem = realSet;
  const after = JSON.parse(localStorage.getItem('mp_policies') || '[]').length;
  const okReturn = savePolicies1(JSON.parse(localStorage.getItem('mp_policies') || '[]'));
  window.toast = realToast;
  return { saveReturned, okReturn, msgs, before, after };
});

check('savePolicies1 reports false when the write does not land',
  quota.saveReturned === false, JSON.stringify(quota.saveReturned));
check('savePolicies1 reports true when it does',
  quota.okReturn === true, JSON.stringify(quota.okReturn));
check('a failed save is not reported as a successful import',
  !quota.msgs.some(m => /✓ Imported/.test(m)),
  JSON.stringify(quota.msgs));
check('and the user is told plainly that nothing was imported',
  quota.msgs.some(m => /Nothing was imported/.test(m)),
  JSON.stringify(quota.msgs));
check('the library is genuinely unchanged after a failed import',
  quota.after === quota.before, JSON.stringify({ before: quota.before, after: quota.after }));

// ── An ambiguous policy match must refuse to guess ─────────────────────
// Loading every VERSION of a wording broke the old auto-matcher's assumption.
// Its tiers took the FIRST hit with .find(), which was harmless while the
// library held one wording per insurer. With thirteen Globelink wordings in it,
// a case insurer of "Globelink" matches all thirteen and .find() would have
// handed the model whichever sat first in the array - the wrong issue-date
// range, possibly the wrong territory and the wrong insurer.
const match = await page.evaluate(() => {
  const P = (name) => ({ id: name, name, wording: 'wording body for ' + name });
  const GLOBELINK_13 = [
    'Globelink EU — issued 03 Dec 2026 onwards (HDI) [V1 01-12-2026]',
    'Globelink EU — issued 01 Dec 2025 to 02 Dec 2026 (HDI) [V1 01-12-2025]',
    'Globelink EU — issued 29 Nov 2023 to 11 Mar 2025 (HDI) [V1 29-11-2023]',
    'Globelink EU — issued 01 Oct 2022 to 19 Mar 2023 (Collinson) [01-10-2022]',
    'Globelink UK — issued 03 Dec 2026 onwards (HDI) [UK V1 01-12-2026]',
    'Globelink UK — issued 01 Jun 2022 to 30 Sep 2023 (Astrenska) [UK 01-06-2022]',
  ].map(P);
  const DCARE = P('DCare International Medical Insurance 2026 — all plans');
  const noConflict = () => false;
  const call = (lib, ins) => {
    const r = matchPolicyForInsurer(lib, ins, noConflict);
    return { match: r.match ? r.match.name : null, n: r.candidates.length, tier: r.tier };
  };
  return {
    manyVersions: call(GLOBELINK_13.concat([DCARE]), 'Globelink'),
    oneVersion:   call([P('Globelink'), DCARE], 'Globelink'),
    exact:        call(GLOBELINK_13.concat([DCARE]), GLOBELINK_13[2].name),
    distinct:     call(GLOBELINK_13.concat([DCARE]), 'DCare'),
    underwriter:  call(GLOBELINK_13.concat([DCARE]), 'HDI Global Specialty SE'),
    emptyLib:     call([], 'Globelink'),
    noInsurerOne: call([DCARE], ''),
    noInsurerMany:call(GLOBELINK_13, ''),
    unknown:      call(GLOBELINK_13, 'Zurich Insurance plc'),
  };
});

check('thirteen versions of one wording are NOT silently picked between',
  match.manyVersions.match === null && match.manyVersions.n === 6,
  JSON.stringify(match.manyVersions));
check('a single matching wording still auto-matches as before',
  match.oneVersion.match === 'Globelink', JSON.stringify(match.oneVersion));
check('an exact name wins outright even when looser tiers would match many',
  match.exact.match === 'Globelink EU — issued 29 Nov 2023 to 11 Mar 2025 (HDI) [V1 29-11-2023]' && match.exact.n === 0,
  JSON.stringify(match.exact));
check('a distinct insurer still resolves to its own policy',
  match.distinct.match && /DCare/.test(match.distinct.match) && match.distinct.n === 0,
  JSON.stringify(match.distinct));
// The underwriter's own name ("HDI Global Specialty SE") appears in no policy
// NAME, so no tier matches it and nothing is applied. Safe: the evaluation runs
// in policy-absent mode rather than against a guessed contract. ("globelink"
// contains "globe", not "global", so the loose tiers do not fire here.)
check('an underwriter name that matches no policy name is not guessed at',
  match.underwriter.match === null && match.underwriter.n === 0, JSON.stringify(match.underwriter));
check('an empty library matches nothing', match.emptyLib.match === null && match.emptyLib.n === 0,
  JSON.stringify(match.emptyLib));
check('with no insurer named, a single-policy library is still used',
  match.noInsurerOne.match !== null, JSON.stringify(match.noInsurerOne));
check('with no insurer named and many policies, nothing is guessed',
  match.noInsurerMany.match === null && match.noInsurerMany.n === 0, JSON.stringify(match.noInsurerMany));
check('an insurer with no policy in the library matches nothing',
  match.unknown.match === null, JSON.stringify(match.unknown));

// And the ambiguity must hold the evaluation through the same gate.
const ambHeld = await page.evaluate(() => {
  CASES = [{ id: 'amb', caseNum: 'MAP-AMB', patient: 'P', lastDecision: 'APPROVED',
    status: 'reviewing', pendingStatus: 'approved',
    verificationFlag: 'The policy was NOT identified — the insurer "Globelink" matches 13 policies in the library.',
    eval: 'DECISION: APPROVED' }];
  return { state: caseDecisionState(getC('amb')), email: buildPolicyBasisBlock(getC('amb')) };
});
check('an unidentified policy holds the decision for review',
  ambHeld.state.held === true && /HELD FOR REVIEW/.test(ambHeld.state.display), JSON.stringify(ambHeld.state));
check('and that outcome cannot be stated to the claimant',
  /DECISION NOT FINAL/.test(ambHeld.email), ambHeld.email.slice(0, 140));

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}a full wording reaches the model, and a partial one cannot pass as whole${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
