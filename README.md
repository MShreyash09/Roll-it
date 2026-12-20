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

See docs/PRD.md and docs/integration.md. Codex contributed the public evaluation code, replay, static discovery and Sonar reader. The synthetic checkout pilot supports Tirion. Omega dispatches offline verification jobs with local recovery. The public examples are not hidden benchmark results.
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

## Isolated checkout repair pilot

Use PowerShell from the repository root with Tirion on Windows and Ubuntu x64
in WSL with Bubblewrap, prlimit, timeout and unprivileged user namespaces.
Prepare the dedicated Linux runtime once. The archive and reports stay ignored.

    New-Item -ItemType Directory -Force .nightwatch/runtime
    npm.cmd pack node-linux-x64@22.24.0 --pack-destination .nightwatch/runtime --ignore-scripts
    tar -xf .nightwatch/runtime/node-linux-x64-22.24.0.tgz -C .nightwatch/runtime package/bin/node
    $env:NIGHTWATCH_ISOLATION='1'
    node --test tests/repair.test.mjs

The tests are offline. For a live run, configure a signed-in Tirion Build
profile and model. TIRION_BUILD_PROVIDER_PROFILE and TIRION_BUILD_BASE_MODEL
can override the defaults for this shell. Model calls may incur charges.

    node src/repair.mjs

Use --single to disable the retry. The pilot sends a synthetic checkout
adapter and failure categories to Tirion with tools disabled. It accepts
only a standalone module exporting synchronous adapt({v,body}). The first
candidate is saved before execution. On verification failure, the second
prompt includes that candidate and failed phases. Generation errors stop the run.

Each candidate runs in a fresh Bubblewrap namespace with no checkout mount,
no inherited environment or external network, and time and output limits.
The host compares exact IDs and billing cities across V1, V2 and rollback
to V1, plus unsupported versions and malformed inputs. Only the host has
expected outputs. This is a local pilot for synthetic inputs. It does not
apply a patch, run a candidate Sonar scan or authorize publication.

Inspect .nightwatch/checkout-*/report.json and the associated local files.
Exit 0 means the synthetic suite passed, 2 means blocked or rejected by the
verifier, and 1 indicates a runtime or provider failure.

## Offline Omega orchestration and recovery

Run from the repository root with Node 22.18+ (node:sqlite), Git, Omega
1.5.0 installed globally via npm, and the isolated checkout runtime above.
On Windows the launcher uses the default npm prefix under APPDATA.

    node src/omega.mjs morning-01 --interrupt
    node src/omega.mjs morning-01
    node src/omega.mjs morning-01

Use a fresh campaign ID for a new drill. The first command deliberately exits
73 after creating a local simulated draft and before recording its receipt.
Both resumes should report complete, reused=true for all three jobs and
created=false for the draft. Omit --interrupt for a normal uninterrupted run.
A blocked verification exits 2. Runtime errors exit 1.

Nightwatch schedules three sequential commands via Omega subagent run.
Invoice and notification use trusted HTTP replay controls. Checkout runs a
V2-only control followed by a compatible reference inside Bubblewrap.
No Tirion calls, model credentials or GitHub writes are required. Publication
stays disabled. The simulated draft tests local reconciliation only.

The ignored .nightwatch/campaign-<id>/ directory holds Omega sessions.json
and Nightwatch state.sqlite. The database stores generated fixtures,
per-consumer reports, checkout source and attempts, session IDs, hashes,
completion times, simulated drafts and receipts. A completed job is reused.
A worker interrupted before its result commits may run again. Run one
coordinator per campaign. A different Git HEAD, tracked workflow input,
Node or Omega version, or isolated runtime requires a fresh campaign ID.
Closed or conflicting simulated drafts block recovery.

## Verify a committed checkout adapter

From Nightwatch run `node replay/checkout-demo.mjs` with the isolated Linux
runtime described above. The demo creates a temporary Git repository, reads
the adapter blobs from three synthetic revisions and tests checkout across
V1, V2 and rollback. It uses trusted recorded pairs and a separate ledger.
The expected offline result is behaviour passed and quality blocked
(exit 2). No remote analysis, model request or publication occurs.

To inspect a checkout matching the approved client in replay/checkout-sample.mjs,
run the trusted CLI from the target repository root. Prepare trusted JSON
using checkoutFixtures in replay/checkout-demo.mjs with the actual full
baseline and provider commit IDs. Keep the ledger outside the candidate tree.

    Get-Content -Raw fixtures.json | node C:/path/to/night-watch/src/check-checkout.mjs CANDIDATE_SHA

To read an existing SonarQube Cloud branch analysis, append the branch name
and compute engine task ID and set SONAR_TOKEN on the trusted host. The
configured project must support branch analysis and access to analyzed
source. The reader checks the branch, analysis, Git revision, adapter bytes
and gate. Missing or mismatched evidence blocks review. Exit 0 means ready
for human review only. Exit 1 indicates an execution error. The offline
Omega recovery drill remains a separate control with a simulated draft.
