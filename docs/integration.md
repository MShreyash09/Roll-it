# Nightwatch integration checkpoint

From the root in the PowerShell window with SONAR_TOKEN, run:

    node --test benchmark/verify.test.mjs replay/run.test.mjs tests/sonar.test.mjs
    node src/check.mjs

The second command reads the latest main analysis, current open findings and its quality gate. It writes a private JSON snapshot under .nightwatch. The issues API reflects current state. It is not historical issue evidence. Never commit these reports. No Sonar settings or source files are modified.

A nonzero exit is expected for missing credentials, HTTP errors, a dirty tree, a different revision, incomplete gate or rejected replay. A green main scan cannot certify a branch. Untracked package-lock.json also marks a tree dirty. Inspect it before deciding whether it belongs in Git. Do not weaken the gate. No automatic publication is implemented.

Codex contributed this reader and mock tests. The replay uses reference adapters. Next run Tirion on the checkout adapter with no Sonar credential in its environment. Keep the private report outside the worker checkout. Do not pass raw issue descriptions as instructions. Record the first generated diff, verify it independently, and run Omega recovery separately.
