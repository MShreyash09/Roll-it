# Nightwatch

Inspect changes in an Express provider against the consumers of the baseline commit. The first release checks top-level JSON field removals. No application code runs during source discovery.

## Run from the repository root

    npm ci
    npm test
    node replay/impact-demo.mjs
    node replay/run.mjs

The first demo compares source fixtures. The invoice reads price, which disappears in the new provider. The title reads name, which remains. The second demo illustrates a change from rupees to paise that a field comparison cannot see.

## Compare commits in a checkout

Run node followed by the absolute path to src/impact.mjs from the target Git repository, then the baseline SHA and candidate SHA (default HEAD). For the current repository:

    node src/impact.mjs abc1234 HEAD

Replace abc1234 with an approved commit. To save JSON in PowerShell use a trailing > impact.json. Exit 2 means inspection required, including no detected consumers. Exit 1 indicates execution failure. Exit 0 means no detected removals for the supported reads. None authorizes publication. Preserve the baseline until reviewed. Git working tree edits are ignored.

## How to read the source

1. replay/products.mjs contains both versions of a small example.
2. src/discovery/discover.mjs parses JS, JSX, TS and TSX with Babel. It tracks Express bindings, a single literal app.use mount and simple same-file handlers returning res.json object literals.
3. src/discovery/impact.mjs matches GET paths, then intersects removed provider keys with field reads from the original consumers.
4. tests/impact.test.mjs exercises parsing, route matching, review outcomes and two real fixture commits.

## Limits

Assume a single provider and direct relative fetch calls using await and response.json(). Results are candidate impacts. Cross-repository resolution, nested mounts, imported handlers, Axios, wrappers, dynamic dispatch and full data flow are incomplete or unsupported. Unsupported patterns can be missed entirely. Changed values and units require behavioural checks. Parse errors conservatively trigger review. The prototype reads each source blob separately and targets small repositories.

See docs/PRD.md and docs/integration.md. Codex contributed the public evaluation code, replay, static discovery and Sonar reader. Live Omega orchestration and Tirion repair are pending. The public examples are not hidden benchmark results.
## Reproduce observed differences

Run node replay/reproduce-demo.mjs for both synthetic scenarios. A rename removes price. A unit change preserves the field but changes the value. Both violate the declared price expectation. A matching title says nothing about unobserved fields.

For Git snapshots, provide a trusted JSON file on stdin. In PowerShell use:

    Get-Content -Raw fixtures.json | node src/impact.mjs BASE_SHA HEAD_SHA --replay

Use full commit IDs for base and head in the JSON. Each sample targets a baseline consumer source file and call line. See replay/reproduce-demo.mjs for the sample structure. Supply the same order ID for transaction, before.id and after.id, one shared request, paired HTTP 200 bodies and independently reviewed expected field values. Provide samples for every consumer. Use synthetic data without credentials. Store reports outside the worker checkout.

Exit 2 includes differences, incomplete coverage and contradictory evidence. This checks field observations only. It cannot establish why a price changed or whether later application logic compensates. It trusts the supplied snapshot provenance and does not run arbitrary application code. Publication stays disabled.

## Check a proposed repair

From the repository being inspected, run the trusted CLI with the same replay fixtures.
Choose the approved adapter path independently of the repair worker.

    Get-Content -Raw fixtures.json | node src/impact.mjs BASE_SHA HEAD_SHA --scope CANDIDATE_SHA invoice.ts

The candidate must be a single commit directly on HEAD_SHA. The adapter must be
unchanged between BASE_SHA and HEAD_SHA and have a reproduced difference with
complete replay coverage. Only a content edit to that regular file is allowed.
The check compares committed trees only. It never runs candidate code.

Read repair.status for the scope verdict. An in-scope result records both blob
IDs and still exits 2 because the original regression needs independent verification.
A blocked result includes a reason and exits 2. Execution errors exit 1.
Scope alone cannot prove rollback compatibility, scan quality or safe behavior.
