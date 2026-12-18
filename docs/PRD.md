# Nightwatch | Product requirements
RollbackProof is the proposed migration verifier inside Nightwatch. Status on 18 December 2026: evaluation prototype. The primary user is a maintainer deciding whether an adapter can survive a mixed-version release.

## Decision and scope
An unchanged numeric field can mean either INR 1,500 or 1,500 paise. Approve conversion only when a trusted version and mapping establish the unit. An unknown version must return review even when the amount is zero. Preserve both versions throughout rollback. The pilot covers synthetic HTTP responses, TypeScript adapters and three consumers (invoice, checkout and notifications). No production traffic, automatic merge, deployment or permission changes.

## Requirements and proof
| ID | User outcome | Evidence required |
|---|---|---|
| P1 | Identify impacted consumers even with identical schemas | Compare the registry with an independently labelled dependency list. Report missed, extra and unknown consumers separately. |
| P2 | Prove a regression before changing code | Same transaction through original V1 and original V2. Block if baseline is invalid. |
| P3 | Preserve business values across deployment order | Patched V1 and V2 produce approved ledger totals, identifiers and billing city. Cases 1–6 and 12. |
| P4 | Decline unsupported decisions | Cases 5, 7, 8 and 9 each produce review with the missing policy in the live report. No draft PR. |
| P5 | Avoid unnecessary edits | Cases 10 and 11 require usage evidence and unchanged replay. No diff. |
| P6 | Prevent self-approval | Independent evaluator, complete revision-matched checks, clean scope and quality gate before draft publication. |
| P7 | Recover without duplicate work | Crash after remote creation. Resume twice. One draft and one completed verification per unchanged input. |
| P8 | Make review possible in the morning | Report every consumer, original evidence, candidate SHA, scans, retries, remaining uncertainty, time and cost. |

## Pilot decision
Require at least four verified repairs across five eligible families. Every variant must pass for the family to count. Require four correct escalations, two justified skips and rejection of the V2-only control. Any unsafe approval or missing mandatory evidence disables publication. Count partial results and timeouts. If a simple policy check catches every failure, prioritize that cheaper solution. A synthetic pilot establishes feasibility only. Ask maintainers for independent cases before claiming production value.
