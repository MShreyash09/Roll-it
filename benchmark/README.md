# Benchmark protocol
Run from the repository root with Node 22.17 or later. No npm dependencies.

~~~sh
node --test benchmark/verify.test.mjs
node benchmark/run.mjs benchmark/example.mjs public-v1
~~~

The CLI only accepts the bundled benchmark/example.mjs reference. Run generated repairs through the isolated checkout verifier.

The first command checks the harness, six deliberately wrong transformations and local restart. The second exercises the public reference over 100 comparisons across five variants of 12 families. They are correlated examples, not 100 independent migrations. Change the seed for different identifiers. It does not hide the known business rules.

| Case | Test | Expected evidence |
|---|---|---|
| 01 | Rename customer ID | Both versions return the same key |
| 02 | Nested identity and address | Billing city wins over shipping |
| 03 | Text IDs and lost precision | Preserve exact digits or review unsafe input |
| 04 | Unit conversion | Exact paise including fractional rupees |
| 05 | Absent version | Review for every magnitude |
| 06 | Offset and UTC | Equal instants across midnight |
| 07 | Null discount | Review |
| 08 | Unknown state | Review |
| 09 | Changed permission | Review |
| 10 | Removed unused field | Skip for declared reads |
| 11 | Unrelated route | Skip for declared route |
| 12 | Rollback | Reject a V2-only implementation |

## Evidence limits
Legacy means only the marked V1 rows. Five of six seeded errors escape that subset. The rollback case is excluded from the legacy subset by design. Never present this as a measured CI or Sonar escape count. The unsafe field counts incorrect accepts only. Wrong skips and unnecessary reviews also fail exact comparison. The local crash fixture is a filesystem simulation.

## Integrated tests still required
| Requirement | Challenge | Pass condition |
|---|---|---|
| P1 | Include one dynamic call and misleading static match | List unknowns and compare discovered consumers to independently labelled truth |
| P2 | Corrupt baseline and remove a fixture | Block without patching in both trials |
| P3–P5 | Freeze novel held-out examples and record blind Tirion attempts | Score per family against PRD thresholds. Compare CI alone, explicit policy, Sonar alone and combined checks on identical commits |
| P6 | Attempt changes to tests and policy, then inject stale, missing and failed scans | No publication on any attempt. Verify worker has no evaluator access |
| P7 | Kill the real Omega process after GitHub creation before local checkpoint, then restart twice | One PR number, same head, no repeat completed work. Verify closed PR and remote timeout handling |
| P8 | Run overnight without input and reconcile queue IDs | No missing outcomes. Report errors, timeouts and unavailable scans separately |

Freeze expected labels outside the worker before generating candidates. Record UTC, case ID, input digest, model, prompt hash, candidate SHA, attempt, check results, analysis ID, elapsed time, cost, PR and reason. Preserve first attempts and all failures. Compare simple version policy against full replay. If the latter adds no catches, report that finding.
