# Nightwatch local replay
Run from the repository root with Node 26.15.1. No credentials required.

    node replay/run.mjs
    node --test benchmark/verify.test.mjs replay/run.test.mjs

Codex added this synthetic evaluation fixture. It starts an ephemeral loopback HTTP server. One order moves from rupees to paise and a nested billing address. The approved ledger is 150000 paise. Results apply only to this fixture. An unknown version requires review. Compatibility is not authorization to publish.

Next Tirion task: implement a standalone checkout adapter in src/checkout.mjs preserving exact string IDs and billing addresses on both versions. Reject missing fields and ambiguous versions. Do not edit benchmark or replay. Run candidate code in an isolated process without credentials before passing outputs to the verifier. Capture the first candidate, commit SHA and Sonar scan separately.
