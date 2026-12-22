# Policy wordings — where they come from and which one applies

CaseEval evaluates against the wording in the Policy Library. A wording is
only right for a claim if the policy was **issued** inside that wording's date
range. A different range is a different contract.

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
