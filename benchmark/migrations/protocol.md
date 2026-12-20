# Roll it | First migration evaluation

## Question

Given an old consumer read and two versions of the same record, will the existing detector flag a change that needs engineering attention? A flag asks a maintainer to investigate. This experiment measures detection only. It cannot establish the safety or success rate of a generated repair.

## Rules set before scoring

- Three separate case authors each supply six documented breaking changes, with no access to the detector or one another's cases. No author may adjust a case in response to a score. This is an internal blind evaluation, not an external certification.
- The historical changes must have primary sources. Fixtures are small synthetic reconstructions, not recordings of real customer traffic. Business policies and labels belong to the benchmark authors, not the API providers.
- Score each migration once. Repair means an unambiguous consumer change is needed. Review means the mapping requires a decision. Both require attention. Skip means this specific consumer remains correct.
- Freeze the cases, runner, scoring rules and original detector with SHA-256 before execution. Never edit v1 to improve results. Keep failure rows. After labels are disclosed, reruns are regression tests.
- The prediction worker receives only before, after and the legacy path, in deterministic shuffled order. The controller records predictions before joining labels. No model, provider calls or project writes are needed in prediction. The separation is procedural, not a security sandbox.
- Normalize each case to a GET and synthetic Express / Fetch source. Both responses are successful and represent the same transaction. Give Roll it the old value of the top-level read as its baseline, not a hand-written transformation. No provider-specific logic. This favorable setup isolates detection from discovery coverage and transport errors.
- Compare legacy path presence, inferred shape loss or type change anywhere in the response, exact legacy leaf equality, Roll it static discovery and Roll it paired replay. Shape comparison considers earlier array indices and ignores additions. These simple baselines are not claims about a commercial tool.
- Flag on repair or review is a hit. Clear on either is a miss. Flag on skip is a false alarm. Clear on skip is a correct skip. An abstention or worker error earns no correct credit. Report both errors and unresolved cases. Exact accuracy counts all 18. Count a review routed to a human separately from an explicit detection.
- Keep the current checker unchanged. Report missed cases, avoidable reviews, family imbalance and any limitations. No optimization against these results.
