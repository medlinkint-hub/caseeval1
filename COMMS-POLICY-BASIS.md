# The policy wording in client emails

A client told their claim is limited or declined is entitled to see **the
words that say so**. Before this, the drafted email had the evaluation but no
policy wording, so the best it could do was paraphrase a clause or fall back on
"according to the policy terms" — which the comms rules already forbade.

Both client-facing emails now receive a **POLICY BASIS** block: the drafted
email (**AI Draft**) and the patient reply.

## What the block contains

| | |
|---|---|
| **Decision** | as recorded on the case |
| **Policy** | the wording that applies to this case |
| **Clause cited** | taken from the `POLICY CLAUSE:` line the evaluation produced |
| **Verbatim wording** | up to three passages **cut out of the stored policy**, not written |

The email is told to quote the relevant sentence **inside quotation marks** and
name the section, so the client can find it in their own policy document — and
to quote only what genuinely supports the decision, briefly.

## Nothing is generated

The clause reference comes from the evaluation, which has already been through
its own QA checklist (*"POLICY CLAUSE above is quoted or closely paraphrased
from the real policy wording, not invented"*). The passages are **slices of the
stored wording**, located by searching it for the clause reference's own
numbers and distinctive words. No model writes them.

## When there is nothing to quote

This is the part that matters. Three cases, and in each the email is told to
cite **nothing**:

- **No policy wording stored for the case.** The block says so and instructs:
  do not quote, cite, paraphrase or reconstruct any clause, section number or
  policy term; tell the client the exact wording will be sent on request.
- **The clause reference matches nothing in the wording.** No passage is
  offered and reconstruction is forbidden.
- **The evaluation cited "NOT APPLICABLE — no policy provided".** Treated as no
  clause at all, so it can never become a citation.

A policy chosen on the case but missing from the library resolves to *nothing*,
never to a different insurer's wording.

The rules add: *"A quotation mark around words the policy does not contain is a
serious error."*

## Tests

```
npm run test:comms
```

20 checks. The two that carry the weight:

- **Every passage offered is proved to be a verbatim slice of the stored
  wording.** Making it paraphrase instead fails three checks.
- **With no policy stored, no wording is offered at all.** Removing that guard
  fails a check.

Also checked: a clause matching nothing yields no passage; a "NOT APPLICABLE"
clause never becomes a citation; a case with no evaluation still produces a
safe block; and both email paths actually receive it.
