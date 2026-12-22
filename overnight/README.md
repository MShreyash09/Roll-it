# Overnight migration verification

Run from the repository root on Windows with Node, Omega, WSL and the Roll it isolation runtime installed. Keep the laptop on AC with the lid open. Use one coordinator and leave HEAD and pinned files unchanged.

Place the exact verified Tirion candidates in the ignored folder `.roll-it/frozen/` as `github.mjs` and `checkout.mjs`, plus the paired GitHub projection as `github.json`. The worker checks candidate hashes against run.mjs. These private inputs are required to repeat this particular run.

- `node overnight/run.mjs smoke` exercises both workers once. It cannot qualify.
- `pwsh -NoProfile -File overnight/start.ps1` starts a fresh six-hour attempt and requests temporary idle sleep prevention.
- `node overnight/audit.mjs` checks the published six-hour evidence offline. Exit 2 means the end record is missing. A stopped process may also have an incomplete log. Check the latest timestamp.

Each Omega session runs one isolated batch. The first includes the GitHub capture and existing branch guards. Subsequent coverage comes from deterministic generated contract cases. Every index adds baseline, upgrade, rollback and three review checks. Each contract advances by 96 indices per batch. Tirion generated the case generator and the two original repairs. No ongoing model calls, production traffic or additional Sonar scans are involved.

The plan pins the base revision and runner file hashes separately. Events record UTC time, elapsed time, session IDs, case ranges, oracle and output hashes, retry errors and mismatches. Raw sessions remain private. One infrastructure retry is allowed. A gap over two minutes, exhausted retry or changed fingerprint invalidates the attempt. Keep failed evidence. Never join interrupted attempts. Demonstrate crash recovery separately with the main Omega campaign.

After completion, review the plan, events and summary together before publishing. A successful audit checks internal consistency, not independent attestation or judge approval.

