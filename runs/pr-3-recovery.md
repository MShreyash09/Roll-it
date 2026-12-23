# Private PR 3 · Controlled quality-gate recovery

On 23 December 2026, [draft PR 3](https://github.com/MShreyash09/Roll-it/pull/3) changed only adapter.mjs. We deliberately asked Tirion to omit a string sort comparator. The scan, recovery request, isolated executions and rescan were live. This exercise was separate from the six-hour run.

| Revision | Isolated GitHub migration checks | Hosted quality gate |
| --- | --- | --- |
| b85ffd121f4b69530c41ecf59bd83688ffce02b0 | 37 passed | [Failed, reliability D](https://github.com/MShreyash09/Roll-it/runs/158156577982) |
| 68bdd5827f6f413819d966b6253f556dbd55f3a4 | 37 passed before push and again after the scan | [Passed, zero new issues](https://github.com/MShreyash09/Roll-it/runs/158158420646) |

The recovery worker received javascript:S2871 at line 2 from the private SonarQube API. One Tirion repair replaced sorted field enumeration with Object.hasOwn. The host checked the GitHub blob, PR head, Sonar source and gate against the repaired digest. Final result was verified with publication disabled.

An operator initiated the recovery function with the frozen GitHub capture, reviewed and pushed the replacement to the draft branch, and initiated verification. The worker log records the real API path (drill false), while the regression itself was intentional. No automated merge or deployment occurred.

[Worker receipts and candidate SHA-256 hashes](pr-3-recovery.jsonl)
