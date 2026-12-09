// A client told their claim is limited or declined is entitled to see the
// words that say so.
//
// The emails had the evaluation but no policy wording, so the best they could
// do was paraphrase a clause or fall back on "according to the policy terms".
// These checks prove the wording now reaches the email, that what is offered
// for quoting is cut verbatim out of the stored policy, and - the property
// that matters most - that nothing is offered when there is nothing to quote.
//
//   npm run test:comms

import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const FILE = 'file://' + path.resolve(ROOT, 'index.html');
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

const WORDING = [
  'SECTION 4 - BAGGAGE AND PERSONAL EFFECTS',
  '4.1 Baggage and Personal Effects. We will pay You up to the sum insured shown in Your Schedule of Insurance in respect of loss of or damage to Property, after making reasonable allowance for wear, tear and depreciation.',
  '4.2 Delayed Baggage. We will pay up to the sum insured shown in Your Schedule of Insurance in respect of the cost of immediate necessities purchased or hired by You if on arrival at Your outward destination You are deprived of Your travel baggage for more than 12 hours.',
  'WHAT IS NOT COVERED. 1. The Excess amount shown in Your Schedule of Insurance. 2. Loss or damage caused by wear and tear, depreciation, deterioration or any gradual occurrence.',
  'SECTION 5 - MONEY AND DOCUMENTS. 5.1 We will pay up to the cash limit shown in Your Schedule.',
].join('\n\n');

const r = await page.evaluate(wording => {
  localStorage.setItem('mp_policies', JSON.stringify([{ name: 'Ethniki Travel 2026', wording }]));
  const mk = (over) => Object.assign({
    id: 'c1', caseNum: 'MAP-2000', patient: 'Test Patient', insurer: 'Ethniki',
    selectedPolicy: 'Ethniki Travel 2026', lastDecision: 'PARTIALLY APPROVED',
    eval: 'Body.\n\nPOLICY CLAUSE: Section 4.2 Delayed Baggage\nREASON: Only immediate necessities are covered.\n\nDECISION: PARTIALLY APPROVED',
  }, over || {});

  const withPolicy = buildPolicyBasisBlock(mk());
  const noPolicy = buildPolicyBasisBlock(mk({ selectedPolicy: '', insurer: 'Nobody', eval: 'POLICY CLAUSE: Section 4.2\nDECISION: DECLINED' }));
  const noMatch = buildPolicyBasisBlock(mk({ eval: 'POLICY CLAUSE: Section 99.9 Spaceflight\nDECISION: DECLINED' }));
  const notApplicable = buildPolicyBasisBlock(mk({ eval: 'POLICY CLAUSE: NOT APPLICABLE — no policy provided\nDECISION: PENDING INFORMATION' }));
  const noEval = buildPolicyBasisBlock(mk({ eval: '' }));

  return {
    withPolicy, noPolicy, noMatch, notApplicable, noEval,
    clause: citedClauseFor(mk()),
    clauseNA: citedClauseFor(mk({ eval: 'POLICY CLAUSE: NOT APPLICABLE — no policy provided' })),
    clauseNone: citedClauseFor(mk({ eval: 'no clause here' })),
    excerpts: policyExcerpts(wording, 'Section 4.2 Delayed Baggage', 3, 700),
    excerptsJunk: policyExcerpts(wording, 'Section 99.9 Spaceflight', 3, 700),
    excerptsNoWording: policyExcerpts('', 'Section 4.2', 3, 700),
    rules: _commsRules('professional'),
  };
}, WORDING);

// The clause the evaluation cited.
check('the clause cited in the evaluation is picked up',
  r.clause === 'Section 4.2 Delayed Baggage', JSON.stringify(r.clause));
check('a "NOT APPLICABLE" clause is treated as no clause at all',
  r.clauseNA === '' && r.clauseNone === '', JSON.stringify([r.clauseNA, r.clauseNone]));

// What is offered for quoting must be the policy's own words.
check('passages are found for the cited clause', r.excerpts.length > 0, JSON.stringify(r.excerpts));
const flat = WORDING.replace(/\s+/g, ' ');
const verbatim = r.excerpts.every(t => flat.includes(t.replace(/^…|…$/g, '').trim()));
check('every passage offered is cut verbatim from the stored wording, not written',
  verbatim, r.excerpts.join(' || ').slice(0, 300));
check('the passage for 4.2 carries the words the decision rests on',
  r.excerpts.some(t => /immediate necessities purchased or hired/.test(t)),
  r.excerpts.join(' || ').slice(0, 300));
check('a clause the wording does not contain yields no passage',
  r.excerptsJunk.length === 0, JSON.stringify(r.excerptsJunk));
check('no wording yields no passage', r.excerptsNoWording.length === 0, JSON.stringify(r.excerptsNoWording));

// The block handed to the email.
check('the email is given the policy name and the cited clause',
  /Ethniki Travel 2026/.test(r.withPolicy) && /Section 4\.2 Delayed Baggage/.test(r.withPolicy),
  r.withPolicy.slice(0, 200));
check('the email is given the wording to quote, verbatim',
  /VERBATIM WORDING/.test(r.withPolicy) && /immediate necessities purchased or hired/.test(r.withPolicy),
  'wording not offered');
check('the email is told to quote only what supports the decision',
  /Quote only what actually supports the decision/.test(r.withPolicy), 'missing restraint');

// The property that matters most: nothing to quote means quote nothing.
check('with no policy stored, the email is told to cite nothing',
  /NO POLICY WORDING IS STORED/.test(r.noPolicy) &&
  /do NOT quote, cite, paraphrase or reconstruct any clause/.test(r.noPolicy),
  r.noPolicy.slice(0, 300));
check('with no policy stored, no wording is offered to quote',
  !/VERBATIM WORDING/.test(r.noPolicy), 'wording offered when none exists');
check('a clause that matches nothing in the wording offers no passage',
  /could not be matched to that clause reference/.test(r.noMatch) && !/VERBATIM WORDING/.test(r.noMatch),
  r.noMatch.slice(0, 300));
check('a case with no evaluation still produces a safe block',
  /POLICY BASIS/.test(r.noEval) && !/undefined/.test(r.noEval), r.noEval.slice(0, 200));
check('a "NOT APPLICABLE" clause does not become a citation',
  !/NOT APPLICABLE/.test(r.notApplicable.replace(/Decision:[^\n]*/, '')) ||
  !/Clause cited/.test(r.notApplicable), r.notApplicable.slice(0, 250));

// The rules that govern what the model does with it.
check('the rules tell the email to quote the wording verbatim and name the section',
  /VERBATIM, inside quotation marks/.test(r.rules) && /name the section/.test(r.rules), 'rule 5a missing');
check('the rules forbid inventing or reconstructing wording',
  /NEVER invent, reconstruct, paraphrase-as-a-quote, or guess policy wording/.test(r.rules) &&
  /quotation mark around words the policy does not contain is a serious error/.test(r.rules),
  'rule 5b missing');

// Both client-facing email paths must receive the block.
const src = readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
const uses = (src.match(/\+buildPolicyBasisBlock\(c\)/g) || []).length;
check('both the drafted email and the patient reply receive the policy basis',
  uses >= 2, `found ${uses} call site(s)`);

check('no page errors were raised', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failures === 0
  ? `\n${G}client emails carry the wording behind the decision${X}`
  : `\n${R}${failures} check(s) failed${X}`);
process.exit(failures ? 1 : 0);
