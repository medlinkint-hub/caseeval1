# Wear & tear (depreciation) calculator

Ported from `HWA_TW_CALCULATOR.xlsx`. On a baggage or personal-effects claim
the insurer pays what each item was **worth on the day it was lost**, not what
it cost new, so every item has to be written down for its age. This does that
inside CaseEval, on the case, and carries the result into the evaluation and
into the report HWA sends out.

## Where it is

Open a case → the **⚖ Wear & Tear / Depreciation** card, under Financial.

## How a handler uses it

1. **Extract ALL Amounts from Documents** first, so the receipts are read.
2. **Import items from receipts** — every receipt line comes in with its
   purchase cost (converted to EUR), its purchase date, and a *suggested*
   category. Importing twice does not duplicate anything.
3. Fix what is flagged in red: a missing category, or a missing age.
4. Confirm any category shown as *suggested from the description*. A category
   is what picks the percentage, so a wrong one is a wrong settlement.
5. The totals and each item's depreciated value update as you type.
6. **Download CSV** for the file, or let the figures ride along in the
   evaluation report as **Annex B**.

Set the case's **Date of Loss** before importing — every age is measured
against it. Without it, ages are left blank for you to type in months.

## Three bases: depreciate, pay at cost, or decide

Not every item on a baggage claim is depreciated, and not everything bought
after the loss is payable. Each item is settled one of three ways:

| Settled as | What it is | How it is paid |
|---|---|---|
| **Owned — depreciate** | something the claimant owned and lost or had damaged | its depreciated value, per the rate card |
| **Emergency necessity — at cost** | an *immediate necessity* bought because the baggage was delayed or lost | **at purchase price, nothing deducted** |
| **After loss — necessity?** | bought after the loss but not shown to be an immediate necessity | **nothing, until a handler rules on it** |

### Why three and not two

Delayed-baggage cover pays **"the cost of immediate necessities purchased or
hired"** — not everything bought after the bag went missing. Two different
errors are possible, and the app guards both:

- **Depreciating a necessity.** On a delay claim most receipts are emergency
  purchases made days ago. Under the supplied card a toothbrush bought
  yesterday would attract the Cosmetics 0–1 month rate of **50%**.
- **Paying everything bought after the loss.** A perfume, a watch, a camera,
  alcohol or a souvenir bought during the delay is **not** an immediate
  necessity and is not payable under this benefit at all.

### How the basis is decided

**From the dates, then the necessity test — never from a guess about value.**

1. Bought **on or before** the date of loss → *owned*, depreciated as normal.
2. Bought **after** the date of loss → the necessity test runs on the item
   description. Basic toiletries, basic replacement clothing, a charger and
   prescribed medicines come in as *emergency necessity*. **Anything it does
   not recognise is held as "necessity?"** — not paid, not depreciated, and
   waiting on a handler. Conservative on purpose: assuming payment would
   over-pay, and assuming depreciation would under-pay.
3. Bought on the **same day** as the loss → *owned*, because that one is
   genuinely ambiguous and belongs to the handler.

Change any item with the **Settled as** dropdown. Switching away from *owned*
clears the age and category; switching back asks for them again rather than
depreciating on stale values.

### The benefit's own limits, applied by the app

The necessities benefit is narrow, and these are policy terms with real
numbers — so the app applies them rather than only asking the evaluation to.
Open **Delay benefit** in the panel toolbar and fill in what the policy
schedule says:

| Field | What it does |
|---|---|
| **Benefit limit (€)** | caps the necessities total |
| **Cap per 24h (€)** | where the policy has one, caps each day separately |
| **Delay began** | when the insured was left without the bag (defaults to the date of loss) |
| **Waiting period (h)** | how long before cover starts (default 12) |
| **Bag delivered** | when cover ends; blank means still missing |

### Reading them from the policy

**Read from policy** in that box takes the figures out of the wording attached
to the case — the policy chosen on the case, or a library policy matching the
insurer. A policy chosen but missing from the library resolves to *nothing*
rather than falling back to a different one.

Two rules make the reading safe to rely on:

- **A figure is used only when the clause behind it came too.** The reading
  must return the verbatim sentence each figure came from; a number with no
  quote is discarded, not trusted. That is exactly the kind of plausible
  invention that would otherwise set a wrong benefit limit on a real claim.
- **Nothing is overwritten on a guess.** A figure the wording does not state
  comes back null and the field is left as it was.

The clauses it found are shown in the panel, carried into the evaluation, and
printed in Annex B — so a handler can check each figure and an insurer can be
shown the words it rests on. Limits typed by hand instead are marked to the
evaluation as *not matched to the wording*, so it verifies them against the
schedule.

### No invented waiting period

There is **no default waiting period**. A waiting period invented by the app
would silently decide whether a purchase early in the delay is payable — if
the policy says 24 hours and the app assumed 12, purchases at hour 13 would be
paid that the policy never covered.

So the field starts blank. With none established, **nothing is refused for
being bought too early**, and the evaluation is told the period was never
established and to find it in the wording itself.

**Leave a field blank and that limit is not applied.** Nothing is ever capped
or refused on a guess, and the evaluation is told explicitly when a limit was
not entered so it finds it in the schedule itself.

**The cover window.** A purchase made before the waiting period had run is
commonly not reimbursed at all, and one made after the bag arrived was not
caused by the delay. Both are excluded from the payable total and shown with
the reason. Where a receipt carries **no printed time** and falls on the
opening or closing day, the app reports it as **UNCERTAIN** rather than
guessing either way — refusing a valid purchase on an assumed clock time
would be as wrong as paying one that was never covered.

**The order the caps run in** is the standard one: the daily cap first, then
the benefit limit, then the policy excess on top. The arithmetic is shown
rather than just the answer — in the panel, the annex, the spreadsheet and the
evaluation:

```
3 emergency necessities, paid at cost        €350.00
  less the daily cap on 2 day(s)             −€150.00
  necessities payable                         €200.00
```

### What stays with the evaluation

There is **no per-item price cap** in the wordings — "immediate necessities"
is a test of *need*, not of price. So a high-value purchase is not refused by
the app on its price; the evaluation is told to test each necessity for
**proportionality** against the necessities wording — a high-value
"necessity" bought during a short delay is not reasonable — and never to
combine the three bases in one subtotal, since they are different benefits
with different limits.

The **offset rule** also stays with the evaluation: standard wording deducts
necessities already paid from any later lost-baggage settlement on the same
claim, so the same loss is not paid twice.

## Both amounts, every time

Every item shows **three** figures side by side, in every output — the panel,
the evaluation, the saved report, the PDF, the CSV and the Excel sheet:

| | |
|---|---|
| **Full price (€)** | what the item cost, before anything is taken off |
| **Less W&T (€)** | the wear & tear deducted, in euros |
| **Payable (€)** | what is payable after the deduction |

The three always reconcile: full price − deducted = payable. The totals read
the same way: total full price, less wear & tear, payable after wear & tear.
Nobody reading an evaluation or an annex should have to subtract one column
from another to see what came off what, and a claimant querying a deduction
can be shown the euro amount directly.

An item that cannot be assessed yet shows no deducted amount at all — not a
zero, which would read as "nothing was deducted".

## What Lloyd's actually requires

Lloyd's-market travel wording pays baggage **"after making reasonable
allowance for wear, tear and depreciation"**. That is the whole rule: Lloyd's
sets the *principle* and publishes **no percentage table**. This rate card is
HWA's own instrument, and the only test it has to meet is that it be
**reasonable** and consistently applied.

Two consequences worth keeping in mind:

- A rate that **falls** as an item ages (see the Cosmetics note below) is the
  hardest thing to defend against a "reasonable" test, because it values an
  older item above a newer one.
- Policies commonly **exclude perfumes, cosmetics and perishables** from
  baggage cover altogether, and separately exclude loss *caused by* wear,
  tear, depreciation or "any gradual occurrence". Check the wording before
  depreciating at all — the question may not arise.

## The rate card

Eight age bands × five categories, exactly as the workbook supplies them:

| Age | Clothing & Personal Effects | Jewellery | Electronic Equipment | Cosmetics, Toiletries & Perfumes | Winter Sports |
|---|---|---|---|---|---|
| 0–1 month | 0% | 0% | 0% | 50% | 5% |
| Over 1–6 months | 5% | 0% | 5% | 50% | 10% |
| Over 6–12 months | 10% | 0% | 10% | 50% | 15% |
| Over 12–24 months | 15% | 5% | 20% | 60% | 35% |
| Over 24–36 months | 20% | 10% | 30% | 70% | 55% |
| Over 36–48 months | 25% | 15% | 40% | 80% | 70% |
| Over 48–60 months | 30% | 20% | 50% | 90% | 80% |
| Over 60 months | 40% | 25% | 60% | **65%** | 100% |

**Rate card** in the toolbar opens these for editing, as the workbook's
Instructions sheet says it should. Edits are stored in the browser only, apply
to every case on that browser, and the panel and the evaluation both say when
the card is no longer the supplied one. **Reset to the supplied card** undoes
them.

### One thing to check in the supplied card

Cosmetics, Toiletries & Perfumes runs 50 → 50 → 50 → 60 → 70 → 80 → **90**,
then **falls to 65%** over 60 months. Every other column rises with age. As
supplied, a six-year-old perfume is therefore valued *higher* than a
five-year-old one. This is reproduced exactly as the workbook has it and has
**not** been altered, but the panel, the evaluation prompt and Annex B all flag
it, because an insurer checking the arithmetic will query it. If it is a typo
for 95%, change it under **Rate card**.

## The rules it applies

**Age bands include their upper limit.** Taken from the workbook's own formula,
`IF(age<=1,1, IF(age<=6,2, …))`, so 6.0 months is "over 1–6" and 6.01 is
"over 6–12". Decimal ages are accepted, as the Instructions sheet allows.
Everything over 60 months uses the last band.

**Age is in calendar months, not days ÷ 30.44.** The first band is "0–1 month
*including* exactly 1 month", so 15 January → 15 February has to come out as
exactly 1.0 and attract 0%. Dividing days by an average month length gives
1.018 and pushes that item into the 5% band — a wrong deduction on every item
bought a round number of months before the loss. Month-end is clamped: 31
January + 1 month is 28/29 February.

**Depreciated value = cost × (1 − rate)**, the workbook's column E.

**An item nobody has assessed is never given a figure.** Where the category or
the age is missing, the item is shown in red, excluded from the totals, and
sent to PENDING INFORMATION in the evaluation. It is *not* valued at zero and
*not* valued at full cost. This is the one place the implementation departs
from the workbook: there, an uncategorised item's Current Value cell is blank,
so `M5 − M6` counts its **whole cost** as depreciation — a silent 100%
write-down on an item nobody has looked at.

**"Deduction", not "deductible".** The workbook labels the `M5 − M6` line
*Deductible*. CaseEval already uses "deductible" for the policy excess, so this
line is called the **wear & tear deduction** everywhere, and the evaluation is
told to keep the two apart and apply the excess separately.

## What reaches the evaluation

`buildTWBlock()` puts the computed per-item table, the totals and the deduction
into the evaluation prompt as established fact, with an instruction not to
recompute any band or percentage — a model re-deriving them gets it wrong often
enough to turn a sound deduction into one that has to be withdrawn.

`SYS_EVAL` gained:

- **Section V rule 8** — baggage and personal effects are settled on the
  depreciated value unless the policy is expressly new-for-old or waives wear
  and tear; the deduction comes before the excess and any co-payment.
- **Output section 9b** — reproduce the table, name the basis being settled on
  and quote the wording that decides it, list every unassessable item as
  pending, and state the rate card anomaly if that category is in use.
- A **LESS: Wear & tear** line in the mandatory financial calculation.

## Everywhere the figures go

Once items are on a case, the same computed figures reach every place that
quotes money, so none of them can disagree with the others:

| Where | What it gets |
|---|---|
| The AI evaluation | `buildTWBlock()` — the per-item table with all three amounts, the totals and the deduction, as established fact the model is told not to recompute |
| The case chat | the same block, so "calculate the eligible amount" answers on depreciated values rather than purchase prices |
| The saved evaluation report | **Annex B**, on its own page, with its own CSV download |
| The evaluation PDF | Annex A and Annex B together |
| **Extract → Excel** | a second **Wear & tear** sheet beside Receipts |
| The panel | **Download CSV** |

Annex B is kept out of Annex A's block deliberately. Annex A is headed
"every figure read from the documents … not re-keyed by hand"; the wear and
tear figures are *computed* from the rate card, so putting them under that
note would misdescribe them, and an insurer querying a depreciation deduction
wants that sheet on its own.

Imported items are keyed on the receipt's **filename** plus the line's
position within that receipt. Keying on the invoice's position in the list
meant that re-extracting the documents in a different order pointed a key at a
different line, which could duplicate one item and skip another.

## Tests

```
npm run test:tw
```

165 checks. The ones worth knowing about:

- The rate table is compared cell by cell against a second, independent
  transcription of the sheet, so a future edit cannot quietly drift from it.
- The band lookup is compared against an independent transcription of the
  workbook's `IF` chain across **816 ages**, every tenth of a month from 0 to
  80, plus each exact boundary.
- Nine calendar cases confirm that exactly 1, exactly 6 and exactly 60 months
  land in the band the rate card intends, and that a day either side moves.
- An unassessed item is proved to add nothing to the deduction, rather than
  its whole cost.
- A ski jacket is suggested as Winter Sports, not Clothing; a watch as
  Jewellery, not Clothing.
- An incomplete stored rate card is refused rather than partly applied.
- Item text that starts with `=` cannot run as a formula in Excel.
- Full price minus the amount deducted is proved to equal the payable figure,
  and all three are proved present in the panel, the prompt, the annex and the
  spreadsheet.
- Each spreadsheet total is proved to sit under its own column, so inserting a
  column cannot misalign them.
- A necessity dated after the loss is proved to be paid at full cost and to
  escape the 50% cosmetics rate; removing that logic fails eight checks.
- A perfume, watch, camera, alcohol or souvenir bought during the delay is
  proved to be neither paid at cost nor depreciated, but held for a decision;
  bypassing the necessity test fails seven checks.
- The standing rules are checked to still carry the cover-window rule, the
  necessities-only rule, the daily cap, the offset rule and the waiting
  period — none of which any UI assertion reaches.
- The daily cap is proved to apply per day rather than to the total, and the
  benefit limit to apply after it, in that order.
- A receipt with no printed time on the opening or closing day is proved to
  report UNCERTAIN rather than resolve either way.
- With no limits entered, the calculator is proved to behave exactly as it did
  before — nothing capped, nothing excluded.
- An out-of-window purchase is proved never to be labelled "paid at cost" in
  the annex or the spreadsheet.
- A figure read from a policy with no clause behind it is proved to be
  discarded; accepting one fails two checks.
- No waiting period is proved to be invented; reinstating a 12-hour default
  fails four checks.
- A policy chosen on the case but missing from the library is proved to
  resolve to nothing rather than to a different policy.
- A same-day purchase is proved to default to *owned*, so the behaviour at
  that ambiguous boundary is deliberate rather than accidental.
- Switching an item back to *owned* is proved to leave it unassessable until
  an age and category are supplied, rather than depreciating on stale values.
- Annex B is proved to sit outside Annex A's heading and note, with its own
  download, on its own page.
- Re-importing after the receipts are re-extracted in a different order is
  proved not to duplicate an item.
- A source-level check proves the figures are still wired into all six
  consumers above; the chat's context cannot be asserted through the UI
  without calling the live API, so the wiring itself is asserted.
