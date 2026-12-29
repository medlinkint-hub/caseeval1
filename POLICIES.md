# Policy wordings — where they come from and which one applies

CaseEval evaluates against the wording in the Policy Library. A wording is
only right for a claim if the policy was **issued** inside that wording's date
range **and** the insured lives in the territory that wording is written for.
A different range, or a different territory, is a different contract.

## Which HWA accounts need a wording at all

Not every HWA account is one where a claim is adjudicated against a policy. The
Policy Library only needs the accounts where it is.

| Account | HWA's role | Wording needed |
|---|---|---|
| Globelink / Globeinsure | **claims administrator** — HWA Claims is named in the wording | **yes** — 13 wordings, below |
| DCare (AKD, Cyprus) | medical insurance claims | **yes** — below |
| ADAC | HWA *supplies* vehicle assistance and medical transport; issues GOPs and cost estimates | no — HWA does not adjudicate ADAC member policies |
| IASO | HWA is embedded in the hospital's international patient department | no — IASO is a provider, not an insurer |
| MAWDY (MAPFRE) | account development | not yet a claims account |
| Ethniki | clinical triage and a commercial proposal | not currently claims adjudication |

Neither Ethniki nor MAWDY publishes a full wording openly; what is online is a
brochure or an IPID summary, which is explicitly *not* the contract. If either
becomes a claims account, the wording comes from the insurer direct and is
loaded through **Import library file**.

Lloyd's is a market, not an insurer: there is no single Lloyd's wording, and
Lloyd's publishes no depreciation table (see `DEPRECIATION.md`).

## Globelink International — EU/EEA residents

Published by the insurer at <https://www.globelink.eu/policy-wording.html>.
Verified 22 December 2026 against that index and against each document's own
text.

| Policies **issued** | Wording | Insurer named in the document |
|---|---|---|
| 03 Dec 2026 onwards | `Globelink_Wording_EU_V1_01-12-2026.pdf` | HDI Global Specialty SE |
| 01 Dec 2025 – 02 Dec 2026 | `Globelink_Wording_EU_V1_01-12-2025.pdf` | HDI Global Specialty SE |
| 12 Mar 2025 – 30 Nov 2025 | `Globelink_Wording_EU_V2_07.03.2025.pdf` | HDI Global Specialty SE |
| 29 Nov 2023 – 11 Mar 2025 | `Globelink_Wording_EU_V1_29_11_2023.pdf` | HDI Global Specialty SE |
| 01 Nov 2023 – 28 Nov 2023 | `EU_Globelink_Policy_Wording_V7_01_11_2023_C_and_C_ESFI.pdf` | Collinson Insurance Europe Limited |
| 20 Mar 2023 – 31 Oct 2023 | `EU_Globelink_Policy_Wording_28.04.2023.pdf` | Collinson Insurance Europe Limited |
| 01 Oct 2022 – 19 Mar 2023 | `EU_Globelink_Policy_Wording_01.10.2022_FINAL.pdf` | Collinson Insurance Europe Limited |
| before 01 Oct 2022 | not published — request from Globelink | — |

All seven are arranged by Globelink (Cyprus) Insurance Agency & Sub-Agency Ltd
and name Healthwatch Assistance as the claims administrator.

### The insurer changed on 29 November 2023

Policies issued **before** that date are underwritten by **Collinson Insurance
Europe Limited** (Malta, company C89977). Policies issued **on or after** it are
underwritten by **HDI Global Specialty SE** (Hannover). This decides the
complaints route, the regulator and the party a recovery runs against, so the
insurer must be read off the wording that matches the issue date — not assumed.

Note that <https://globeinsure.eu/en/policy-wording> still names Collinson as
the insurer for all sections. That page agrees with the pre-29/11/2023
wordings, not the current one, so treat it as out of date and go to
globelink.eu for the live document.

### Do not use a broker's copy

`minoanins.gr` hosts a file named `Globeinsure-Policy-Wording-V1-29-11-2023`.
It is **not** the same document as the insurer's own `V1 29_11_2023`: it is
about 16,000 characters shorter and is missing **Section S1 End Supplier
Failure Insurance** entirely. Download wordings from the insurer's own site.

## Globelink International — UK residents (living in the UK only)

Published at <https://www.globelink.co.uk/policy-wording.html>. A **separate set
of documents** from the EU one.

| Policies **issued** | Wording | Insurer named in the document |
|---|---|---|
| 03 Dec 2026 onwards | `Globelink_Wording_UK_V1_01-12-2026.pdf` | HDI Global Specialty SE |
| 01 Dec 2025 – 02 Dec 2026 | `Globelink_Wording_UK_V1_01-12-2025.pdf` | HDI Global Specialty SE |
| 12 Mar 2025 – 30 Nov 2025 | `Globelink_Wording_UK_V5_07.03.2025.pdf` | HDI Global Specialty SE |
| 29 Nov 2023 – 11 Mar 2025 | `Globelink_Wording_UK_V3_08_01_2024.pdf` | HDI Global Specialty SE |
| 01 Oct 2023 – 28 Nov 2023 | `Globelink_policy_wording_UK_V7_01_10_2023.pdf` | Astrenska Insurance |
| 01 Jun 2022 – 30 Sep 2023 | `UK_Travel_PW_1_06_22.pdf` | Astrenska Insurance |
| before 01 Jun 2022 | not published — request from Globelink | — |

### UK and EU are not interchangeable

For the same issue date the UK and EU wordings are different documents with
different version numbers and, before 29 Nov 2023, **different insurers**: the
EU side came from Collinson Insurance Europe (Malta), the UK side from
Astrenska Insurance. Both are Collinson group companies but they are separate
legal entities under separate regulators. So residency has to be read off the
certificate before a wording is chosen — citing the EU wording on a UK-resident
policy names the wrong contract and the wrong insurer.

Globelink also publishes separate **car hire excess** wordings for EU and UK
residents. Those are not in the library; add them if a car hire excess claim
comes in.

## DCare International Medical Insurance (AKD Insurance, Larnaca)

Published at <https://www.dcaremedical.eu/eng/Important-Documents.html>.

Unlike Globelink, AKD publishes **no dated version index** — only the current
wording (`7925.pdf`, "DCare Plan A4 2026", 25 pages) and the current benefits
tables (`7927.pdf`, marked V.2026). So the wording version cannot be matched to
an issue date from the website; confirm it against the Certificate of Insurance.

The wording also does **not** name the risk carrier — it names AKD Insurance as
the provider. Read the insurer off the Certificate of Insurance rather than
assuming it.

One further trap: the wording is **common to all six plans** (Prime, Prime Plus,
Classic, Classic Plus, Core, Basic) and carries almost none of the monetary
limits. Those live in the benefits tables, one column per plan. The library
entry therefore holds the wording **and** the tables together, because an
evaluation needs both. "No cover" in a plan's column is an exclusion for that
plan, not a gap in the table.

## Importing them

Settings → Policy Library → **Import library file**. It takes a `.json` file
holding a list of `{ "name": ..., "wording": ... }` entries. A policy whose
name already exists is replaced and keeps its id, so the shared Firebase copy
is updated rather than duplicated. Entries with no name or no wording are
skipped and reported.

Each wording imported here carries a version-control header naming the issue
date range, the insurer and the source URL, so a wording still identifies
itself even if its library name is later changed.

After importing, use **Push to Team** to share them.

## Choosing the right version on a case

With one wording per insurer, CaseEval could auto-match a policy from the case's
insurer name. With every **version** of a wording in the library it cannot: the
insurer name "Globelink" fits all thirteen Globelink entries equally.

So auto-match now **refuses to guess**. When more than one library policy fits
the insurer, no wording is applied, the evaluation is **held for review**, and
the hold lists every candidate it found. It does not pick one.

What that means in practice: for any insurer with more than one wording in the
library — Globelink, always — **lock the policy on the case** before evaluating.
Open the case, choose the wording whose issue-date range and territory match the
Validation Certificate, and the lock takes priority over auto-match. An insurer
with a single wording in the library still auto-matches exactly as before.

### The issue date is now checked for you

Each imported wording carries its range in its header, and the case carries a
**Policy Issued** date (next to Policy Start — the date on the Validation
Certificate, *not* the date cover begins). When both are present the two are
compared before the evaluation runs:

- **Issue date inside the range** — the version is confirmed in the prompt.
- **Issue date outside it** — the evaluation is **held for review**, the model
  is told not to settle against that wording, and the report says which range
  is needed instead.
- **No issue date recorded** — nothing is assumed. The model is given the
  wording's range and told to read the issue date off the Validation
  Certificate itself, and to report a mismatch if it finds one.
- **Wording with no dated header** — no check at all. Most hand-added wordings
  are in that position, and inventing a range for them would be worse than
  having none.

The **cover start date is not** treated as the issue date. A policy bought on
20 November for a December trip was issued under the previous wording, and
before 29 Nov 2023 that means a different insurer. Cover start settles exactly
one case on its own: a policy cannot be issued after its cover has begun, so a
wording whose range opens *after* cover started cannot be that policy's. Every
other combination reads as unknown rather than as a pass.

This is deliberate. Citing the wrong issue-date range names the wrong contract,
and before 29 Nov 2023 it names the wrong insurer as well — which decides the
complaints route and who a recovery runs against. A held evaluation costs a
minute; a decision issued against the wrong contract costs more.

## Size

A full travel wording is about 150,000 characters. `POLICY_WORDING_CHAR_CAP`
is 250,000, which clears one with room to spare, and the same constant governs
the evaluation prompt, the clause auditor and the Firebase copies so they
cannot drift apart.

If a wording ever does exceed it, the trimming is **not** silent: the status
line says only part was sent, the model is told the remainder was withheld and
that a clause it cannot find may be past the cut rather than absent, and the
evaluation is held for review so it cannot be communicated as final. The
earlier behaviour was a silent 100,000-character cut that dropped the General
Definitions and the sports appendices while reporting the trimmed size as if it
were the whole document.
