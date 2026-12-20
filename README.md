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
