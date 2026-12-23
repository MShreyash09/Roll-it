<h1 align="center">Roll it</h1>

<p align="center"><strong>Verify API migrations from upgrade to rollback.</strong></p>

<p align="center"><a href="https://youtu.be/eKcayksAm4o"><strong>Watch the 2:52 demo on YouTube</strong></a></p>

<p align="center">
  <img src="docs/assets/roll-it.png" width="100%" alt="Pip, the Roll it mascot. Trace the break. Verify the repair. Built with Tirion, Omega and SonarQube." />
</p>

| Module | Question | Evidence |
| --- | --- | --- |
| API impact analyser | Which consumers read the changed fields? | Git snapshots, Express routes, fetch sites and field read locations |
| Behavioural verifier | Which reads actually changed? | Revision-pinned samples, expected values and rollback checks |
| Autonomous migration agent | Can the supported adapter be repaired safely? | Tirion proposals, isolated Omega verification, candidate-specific SonarQube gates and a review decision |

A GitHub repository response used to include `master_branch`. Our newer capture only has `default_branch`. A consumer reading the old field loses the branch name. Roll it reproduces that failure, asks Tirion for a scoped adapter, then checks the upgrade and rollback in isolation. Omega saves progress. SonarQube checks the exact adapter submitted for review.

[Three-minute walkthrough](docs/demo-script.md) · [Six-hour evidence](runs/six-hours-78705b03-4e2e-4aad-bcf3-c6fb58471125/summary.json) · [Recovery evidence](runs/pr-3-recovery.md) · [SonarQube on main](https://sonarcloud.io/dashboard?id=MShreyash09_night-watch&branch=main)

## What the runs show

| Question | Evidence | Result |
| --- | --- | --- |
| Can a repair pass tests and still need work? | [PR #3](https://github.com/MShreyash09/Roll-it/pull/3) · [failed check](https://github.com/MShreyash09/Roll-it/runs/158156577982) · [fresh check](https://github.com/MShreyash09/Roll-it/runs/158158420646) | A deliberate sorting defect passed 37 behavior checks. SonarQube flagged S2871 on line 2. One Tirion repair removed the unnecessary sort. All 37 checks passed again and the new gate passed. |
| What ran unattended? | [UTC log](runs/six-hours-78705b03-4e2e-4aad-bcf3-c6fb58471125/events.jsonl) · [frozen plan](runs/six-hours-78705b03-4e2e-4aad-bcf3-c6fb58471125/plan.json) | 16,224 Omega sessions in six consecutive hours. 9,345,061 checks on two fixed Tirion repairs with zero mismatches or execution errors. Inputs included a real GitHub projection and generated contract cases. |
| How well does triage generalize? | [18 historical changes](benchmark/migrations/README.md) | Paired replay classified 15/18 correctly. Exact-path comparison scored 17/18. Review possible impacts before acting. |

The overnight run exercised verification only. The later recovery drill used real scans and an operator-approved PR update. The adapter is local to this project. No upstream GitHub code changed. Both the API version and media representation differed between captures.

## Try it in five minutes

From the repository root with Node.js 22.18+ and Git, run these commands without sponsor accounts. The log audit checks consistency of the published evidence. Repeating the overnight workload also requires the original frozen inputs.

```sh
npm ci
node replay/change-impact.mjs
node replay/run.mjs
node overnight/audit.mjs
npm test
```

### See a Git change reach two consumers

Run `node replay/change-impact.mjs`. The demo creates an isolated two-commit sample under `.roll-it/` and prints the HTML report path. The provider removes `price` and adds `amount`. Replay confirms a missing read in `invoice.ts` while `title.jsx` still receives the expected name. No model or network access is needed. Run `node replay/reproduce-demo.mjs` to see a price change that preserves the field name.

For your own Git revisions, [compare commits](#compare-commits-in-a-checkout). Supply trusted samples pinned to both revisions using `--replay` for JSON or `--report` for standalone HTML on stdout. Exit 2 means review is required. The fixture file and line identify the fetch call. Each graph edge also records the property read line. The analyser supports direct, optional and literal-key reads and simple named destructuring of top-level JSON fields. Dynamic reads and ambiguous fetch sites require review. Preserved means only the observed samples matched.

The Git comparison never runs inspected code. Automatic repair is scoped to the supported checkout and GitHub workflows. Arbitrary consumers receive evidence for human review. The GitHub graph uses local wrapper locations, not upstream source locations.

### Pull the plug

Prepare [Omega 1.5.0](docs/integration.md) and the [isolated Linux runtime](#isolated-checkout-repair-pilot) first. In PowerShell, keep the same ID for all three commands. Use a fresh ID for a new rehearsal.

```powershell
$id = 'review-' + [guid]::NewGuid().ToString('N')
node src/omega.mjs $id --interrupt-after source-1
node src/omega.mjs $id
node src/omega.mjs $id
```

1. The worker exits with code 73 after committing the first adapter. Invoice and notification have already finished.
2. On restart, find `reused: true` for those jobs and for checkout's baseline and first source. The offline fixture fails rollback, so the verifier tries the second adapter.
3. Replay reuses all three jobs and reports `created: false` for the simulated draft. Open `.roll-it/campaign-<id>/morning.html` to inspect the report.

### From a failing gate to a morning decision

- **Tirion** generated adapters, worker and verification code, recovery policy and polling logic. **Codex** coordinated development, reviewed changes and contributed implementation and tests. See [development notes](#limits).
- **Future AGI Omega** runs workers with SQLite checkpoints. The verifier sends only source and inputs into Bubblewrap. Expected results stay outside.
- **SonarQube** checks a candidate-only PR. Roll it verifies the revision, source digest and check identity. [Opt-in recovery](docs/recovery.md) sends scoped rule IDs and line numbers to Tirion for one additional attempt. A person reviews and updates the PR. The coordinator then verifies the replacement against a fresh scan.
- **Morning report** keeps the original failure and replacement verdict separate. The [private PWA](#install-roll-it-and-pair-a-device) supports monitoring and operator controls. A square-screen layout shows the gate and checks at a glance. Use a viewer session on shared displays.

No automatic merges or deployments. Live model calls may incur charges. Keep credentials, pairing links and raw session data out of Git. See [live GitHub setup](#live-github-repository-migration), [sponsor setup](docs/integration.md) and [remote controls](#private-campaign-controls).

---

## Operator reference

New reports go under .roll-it/. Existing .nightwatch/ data stays in place.
An existing Linux runtime there still works. The GitHub repository is
[Roll-it](https://github.com/MShreyash09/Roll-it). The Sonar project key
is configured independently in src/sonar.mjs.
See the [sponsor setup guide](docs/integration.md) for account steps and quality gate verification.

## Run from the repository root

    npm ci
    npm test
    node replay/impact-demo.mjs
    node replay/run.mjs

The first demo compares source fixtures. The invoice reads price, which disappears in the new provider. The title reads name, which remains. The second demo illustrates a change from rupees to paise that a field comparison cannot see.

## How to interpret a passing run

The default test command skips opt-in system tests. See the Omega section
for the two PowerShell flags that enable real Omega and Bubblewrap runs.
The suite includes input validation, deliberately broken adapters, synthetic
Git repositories, local HTTP and SQLite recovery. Sonar responses are
mocked and no live Tirion request is made.

Run the public example separately with:

    node benchmark/run.mjs benchmark/example.mjs public-v1

Its 100 comparisons cover 12 known scenario families and share a hand-written
reference adapter. They do not measure success on unseen migrations. The
archived benchmark/reference.json records an earlier adapter revision.

### Historical migration benchmark

The [18-case evaluation](benchmark/migrations/README.md) uses documented
provider changes and reconstructed payloads. Roll it paired replay got
15/18 triage decisions right, including one missed risk and two false
alarms across the run. Exact-path comparison scored 17/18. No live repair
success rate is claimed. Run the locked evaluation through Omega with
`node benchmark/migrations/run.mjs --omega`.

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

See docs/PRD.md and docs/integration.md. Codex contributed the public evaluation code, replay, static discovery and Sonar reader. Tirion generated the live Omega checkout worker, CLI routing, repair prompt, candidate verification, report writer and core tests. Codex coordinated the work, reviewed the generated changes and added integration checks. Omega uses offline controls by default. Use --live for synthetic checkout generation. The public examples are not hidden benchmark results.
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

    New-Item -ItemType Directory -Force .roll-it/runtime
    npm.cmd pack node-linux-x64@22.24.0 --pack-destination .roll-it/runtime --ignore-scripts
    tar -xf .roll-it/runtime/node-linux-x64-22.24.0.tgz -C .roll-it/runtime package/bin/node
    $env:ROLL_IT_ISOLATION='1'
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

Inspect .roll-it/checkout-*/report.json and the associated local files.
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

Roll it schedules three sequential commands via Omega subagent run.
Invoice and notification use trusted HTTP replay controls. Checkout runs a
V2-only control followed by a compatible reference inside Bubblewrap.
No Tirion calls, model credentials or GitHub writes are required. Publication
stays disabled. The simulated draft tests local reconciliation only.

The ignored .roll-it/campaign-<id>/ directory holds Omega sessions.json
and Roll it state.sqlite. The database stores generated fixtures,
per-consumer reports, checkout source and attempts, session IDs, hashes,
completion times, simulated drafts and receipts. A completed job is reused.
An unfinished checkout resumes from its saved stages. Run one
coordinator per campaign. A different Git HEAD, tracked workflow input,
Node or Omega version, or isolated runtime requires a fresh campaign ID.
Closed or conflicting simulated drafts block recovery.

## Live Tirion checkout through Omega

The default demo remains offline. With `--live`, Omega still runs invoice
and notification as trusted replay controls. Only the checkout verifier can
invoke Tirion. Follow [provider setup](docs/integration.md) and prepare the
isolated runtime above first. Use a saved Build profile. A live run can use
model quota and send synthetic source to your selected provider.

    node src/omega.mjs checkout-live-01 --live

For a restart drill, use a different fresh ID. The first command exits 73
after committing the first generated module to SQLite. The next command
reuses that source before running it in isolation. A third run reuses all
three completed jobs.

    node src/omega.mjs checkout-live-02 --live --interrupt-after source-1
    node src/omega.mjs checkout-live-02 --live
    node src/omega.mjs checkout-live-02 --live

The original must pass baseline and rollback and fail upgrade. Tirion sees
the adapter, versioned contract and failed phase names. It has no tools or
test answers. Each candidate runs in Bubblewrap. The host checks the exact
outputs. A first pass finishes verification. On failure Tirion gets one
retry with the original and previous source. Unavailable generation blocks
the job without substituting a reference. A rejected or blocked campaign
exits 2. Inspect `checkout.baselineFailures`, `checkout.attempts`, the
checkout job's stages and `publish: false`. A passing isolation result exports
`.roll-it/campaign-<id>/adapter.mjs` for an authorized scan. The live
campaign remains blocked until the host verifies matching SonarQube
evidence. It creates no draft and never uploads or commits the adapter.

For GitHub automatic analysis, an authorized operator opens a private
single-file draft PR targeting main. Resume with the PR number and exact
head SHA. The CLI only reads evidence. See [setup and token handling](docs/integration.md#github-automatic-analysis).

    node src/omega.mjs checkout-live-01 --live --quality-pr PR_NUMBER FULL_HEAD_SHA

Use the same campaign ID after a branch analysis. Replace the last three
arguments with the analyzed branch, full Git commit and Sonar Compute
Engine task ID. Follow the [scan instructions](docs/integration.md#generated-adapter-quality)
for credentials, branch support and artifact placement.

    node src/omega.mjs checkout-live-01 --live --quality BRANCH FULL_SHA TASK_ID

The host rechecks quality on every resume without asking Tirion again.
A pass means ready for human review only. Use `--candidate` with `--sonar`
for a separately committed checkout repair instead.

Keep `.roll-it/campaign-<id>/` private and intact. Each source stage in
`stages.sqlite` stores the module before verification. A separate
`stages.sqlite.request-N` file reserves each request before generation.
If a process dies after reservation but before committing a reply, recovery
blocks that attempt to avoid charging twice. Inspect the provider history
before starting a new ID. Never delete markers to retry. Keep the selected
Build profile and model stable. Set `TIRION_BUILD_PROVIDER_PROFILE` and
`TIRION_BUILD_BASE_MODEL` explicitly to pin overrides for recovery. The
launcher does not inspect credentials or track changes inside saved profiles.

## Live GitHub repository migration

Run `node src/omega.mjs react-demo --github --live` with a fresh ID, configured
Tirion profile, Omega and the isolated Linux runtime. This makes two anonymous
public GitHub API requests and allows at most two model generation attempts.
Add `--controlled` immediately before `--github` for an operator checkpoint.

One GitHub consumer replaces the three checkout demo jobs. Roll it captures
repository 10270250 under the 2022-11-28 beta and 2026-03-10 standard
representations. It verifies the selected API versions, repository identity
and original read failure. The version and representation both change.
The consumer is local. No upstream repository changes are made.

Omega persists the projected pair in the campaign's github.json. It runs
the generated adapter on old, new and rollback inputs and 34 additional
guards. The worker retains its checkpoints. The host blocks pending scan.
Use only the verified adapter.mjs as the sole file in an analysis PR against
main. Keep that PR unmerged. After the check completes, supply SONAR_TOKEN
on the host and resume without changing the runner, inputs or Git revision.

```sh
node src/omega.mjs react-demo --github --live --quality-pr PR_NUMBER FULL_HEAD_SHA
node src/monitor.mjs .roll-it/campaign-react-demo
```

The mobile page and morning.html distinguish the three captured-response
checks from the guard cases. The standalone `node replay/github-branch.mjs`
command demonstrates a manual field change and is separate from generation.

## Live campaign monitor

Start Omega as usual. In another terminal, run the monitor from the repository
root once the campaign directory exists. For example, to follow an offline
drill with a new ID, use these commands in separate terminals.

```sh
node src/omega.mjs demo-watch --interrupt-after verify-1
node src/monitor.mjs .roll-it/campaign-demo-watch
```

Open the private link printed by the second command in a browser on the same
machine. Resume the drill with `node src/omega.mjs demo-watch` in the first
terminal. Keep the monitor open across the restart. Use a fresh ID for each
new drill. The same monitor works with existing live and candidate campaigns.

- The link grants read access to one campaign. Keep it out of logs and recordings.
  Its token is removed from the address bar and kept only in memory. Reopen
  the link after reloading. Ctrl+C stops the server and invalidates access. Close the tab to
  discard the last displayed snapshot. The server binds only to 127.0.0.1.
- Visible tabs refresh every two seconds. The top bar shows the monitor
  connection and last sync in browser time. Timeline events use IST.
  A runner heartbeat older than ten seconds leaves execution unconfirmed.
  Older reports may have no heartbeat. A heartbeat shows process liveness,
  not progress. A disconnected page retains the last snapshot.
- Pending checkout stages come from committed checkpoint metadata. Once the
  job finishes, its own stage records take precedence. Reused work retains
  its original timestamp. The report retains up to 32 recent resume boundaries.
  The progress bar counts job records. Check the overall status and quality
  result before reviewing a repair.
- Monitoring is read-only. It never launches a repair or publishes a change.
  Use the static morning report for a portable copy.

## Private campaign controls

Controls are opt-in. Use a new ID for this offline rehearsal. Start the runner
in one terminal and wait for it to create the campaign directory.

```sh
node src/omega.mjs phone-demo --controlled
```

It starts paused before the first job. For local use, open another terminal
and run `node src/monitor.mjs .roll-it/campaign-phone-demo --control`.
For phone access, use the following command instead.

```sh
node src/monitor.mjs .roll-it/campaign-phone-demo --control --tailnet
```

1. Connect both devices to Tailscale with the same user login. The runner
   machine must have a Tailscale HTTPS domain. Only the machine owner's
   Tailscale login is accepted through the private proxy.
2. Check `tailscale serve status` first. Use an unused HTTPS port 8443.
   Run the printed `tailscale serve --https=8443 <local-port>` command in
   a third terminal. Leave it in the foreground. Use [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve).
   Never use Funnel. HTTPS certificate issuance can make the device's DNS
   name visible in public certificate logs.
3. Transfer the appropriate private link securely to the phone and open it
   in Safari. The first link grants viewing. The operator link also grants
   control. Anyone with the same login and that link can operate the run.
   Keep both links out of recordings. Reopen the link after a full refresh.
4. Tap **Resume**. A pause or confirmed stop is acknowledged between jobs.
   The current job can finish first. A paused runner remains alive and needs
   the host to stay awake. Stopping saves an interrupted report and exits
   with code 73. Restart with the original command to reuse checkpoints.
   Once final checks begin, controls close.
5. Stop Serve first with Ctrl+C, then stop the monitor. Closing the monitor
   leaves Omega alone. Restart the monitor to rotate both links. If the
   proxy is unavailable, use a local monitor with the same campaign.

The same flags work with an existing Omega invocation. Place `--controlled`
immediately after the ID, before other flags. Omitting `--control` on the
monitor keeps it read-only. A monitor cannot enable control on a normal run.

A failed invoice or notification worker allows one operator-requested retry
per campaign, shared across restarts. The request window lasts five minutes.
No remote retry is available for checkout generation, failed verification
or quality gates. A command specifies the runner and state version. Stale
heartbeats, duplicate requests and outdated versions are rejected.
The most recent 12 accepted commands and runner transitions are visible
in the operator's audit view. The local `controls.sqlite` retains the history.
No controls accept shell commands, change test inputs or publish repairs.

## Install Roll it and pair a device

Run the private HTTPS monitor described above. The host must stay awake
with the monitor and Tailscale Serve running. Use the same Tailscale login
on the phone. The loopback-only monitor has no persistent authentication.

1. On iPhone open the private link in Safari and choose Share → Add to Home
   Screen. On Android use Chrome's Install app or Add to Home screen.
2. Launch Roll it from the new icon. If asked, enter only the secret after
   the link's # in the token field. Choose the viewer or operator credential
   carefully. Pair inside the installed app if it has separate browser storage.
3. Below the report, tap **Pair this device**. The device panel shows its role,
   ID and expiry. Close and reopen the app to verify. **Forget device** removes
   access from this session. Close other tabs containing temporary links.
4. To review or revoke access from the host, use the full device ID from
   the first command in the second command.

```sh
node src/pairing.mjs .roll-it/campaign-phone-demo list
node src/pairing.mjs .roll-it/campaign-phone-demo revoke <device-id>
```

Pairing is optional and lasts seven days for that campaign. The browser
stores a Secure, HttpOnly, SameSite=Strict cookie. The host keeps its digest
in devices.sqlite. One browser profile has one current pairing on the host.
Restarting the monitor rotates temporary links but preserves pairings.
Revoking a device does not invalidate a copied temporary link, so restart
the monitor too if a link was exposed. Operator commands still require
both --control on the monitor and a controlled runner. Use a trusted
dedicated HTTPS host. Cookies on a hostname are shared across ports.

An open disconnected page labels its last snapshot. An offline relaunch
offers a retry page. The service worker does not cache reports or queue commands.

### Optional Web Push

Set ROLL_IT_PUSH_CONTACT to a real mailto: contact you are willing to share
with the push provider before starting the monitor. For example, in PowerShell
replace the example address with your own.

```powershell
$env:ROLL_IT_PUSH_CONTACT = 'mailto:you@example.com'
node src/monitor.mjs .roll-it/campaign-phone-demo --tailnet --control
```

Use **Enable notifications** in the paired app and allow the OS prompt.
For a rehearsal, subscribe before resuming a paused offline drill. Put the app
in the background and finish the drill. Tap the alert to reopen the monitor.
Use **Disable notifications** to opt out. A new campaign may need a new
subscription. Never share push.sqlite, device stores or pairing links.

The monitor checks every ten seconds for a report that ended in the last
five minutes. Alerts cover completion, review readiness, blocked work,
errors and interruptions. Messages omit private evidence and identifiers.
Delivery uses the browser's Apple, Google or Mozilla push service. The host
stores the subscription and VAPID keys locally in push.sqlite. Keep the host
online and Tailscale connected to view the report. Delivery is best effort.

## Morning report

Open `.roll-it/campaign-<id>/morning.html` in a browser for the phone or
desktop view. Expand a consumer for decisions and original completion
times. Open **Review evidence** for baseline failures, repair attempts,
candidate hashes and the quality check. **Run details** identifies the
campaign and its original Git revision. Times are shown in IST.

Omega writes this self-contained page alongside the JSON and Markdown
reports. Reload the page to see a newer snapshot. A copied page stays
frozen and contains private run identifiers. Transfer only the HTML file
to a trusted device and keep it private. It works offline without a server,
scripts or credentials. It cannot approve, publish or control a run.

For an older saved report, run `node src/report.mjs .roll-it/campaign-<id>`
with the actual directory name. This replaces only `morning.html` from
the saved `morning.json`. It does not rerun or revalidate the campaign.

Open `.roll-it/campaign-<id>/morning.md` for the current status, next action,
original completion times in IST, job reuse and failed checkout phases.
`morning.json` contains the same evidence with UTC timestamps, full hashes
and session IDs. These private summaries omit source code and fixture
payloads. Keep the SQLite stores and session records for inspection.

The coordinator replaces each summary as work progresses. Resuming
retains the original start and completed jobs. A deliberate stop records
an interrupted report. A hard kill can leave the last running snapshot.
The elapsed time across restarts is not evidence of continuous operation.
Offline completion demonstrates only the recovery drill.

## Verify a committed checkout adapter

From Roll it run `node replay/checkout-demo.mjs` with the isolated Linux
runtime described above. The demo creates a temporary Git repository, reads
the adapter blobs from three synthetic revisions and tests checkout across
V1, V2 and rollback. It uses trusted recorded pairs and a separate ledger.
The expected offline result is behaviour passed and quality blocked
(exit 2). No remote analysis, model request or publication occurs.

To inspect a checkout matching the approved client in replay/checkout-sample.mjs,
run the trusted CLI from the target repository root. Prepare trusted JSON
using checkoutFixtures in replay/checkout-demo.mjs with the actual full
baseline and provider commit IDs. Keep the ledger outside the candidate tree.

    Get-Content -Raw fixtures.json | node C:/path/to/Roll-it/src/check-checkout.mjs CANDIDATE_SHA

To read an existing SonarQube Cloud branch analysis, append the branch name
and compute engine task ID and set SONAR_TOKEN on the trusted host. The
configured project must support branch analysis and access to analyzed
source. The reader checks the branch, analysis, Git revision, adapter bytes
and gate. Missing or mismatched evidence blocks review. Exit 0 means ready
for human review only. Exit 1 indicates an execution error. The offline
Omega recovery drill remains a separate control with a simulated draft.

## Check a candidate through Omega

Run from the Roll it root with the same WSL runtime, Omega installation
and trusted checkout fixtures described above. Use synthetic records. The
target repo must contain the approved checkout sample client and a single
adapter repair commit directly on the provider revision.

    node src/omega.mjs review-01 --candidate REPO FULL_CANDIDATE_SHA FIXTURES_JSON

Supply the local target repository path, the full lowercase candidate SHA
and a trusted JSON file outside the target tree. Its base and head must be
full commit IDs. Omega still runs invoice and notification as reference
controls. The checkout worker now inspects the specified Git history,
checks repair scope, and executes the actual committed adapter in isolation.
This mode never generates a patch, uses Tirion, or creates a draft.

Without scan evidence the result stays blocked (exit 2). To check an
existing analysis with SONAR_TOKEN on the host, repeat the same command
with the Sonar branch and compute engine task ID.

    node src/omega.mjs review-01 --candidate REPO FULL_CANDIDATE_SHA FIXTURES_JSON --sonar BRANCH TASK_ID

The host reads Sonar only after all three jobs pass. Every resume checks
quality again. A previously passing scan cannot substitute for missing or
stale evidence. Exit 0 means ready for human review. Publication stays
disabled. Exit 1 indicates an execution error.

For a recovery drill add --interrupt to the first candidate invocation.
It exits 73 after saving the behaviour result. Resume without --interrupt.
The same campaign reuses completed work and can take a new scan task ID.
Changed fixtures, candidate, paths, verifier inputs or mode require a new
campaign ID. The private state.sqlite file records worker output in jobs
and host quality checks in decisions. Treat Omega session logs and reports
as private because they may contain synthetic ledger values.

To test both the real Omega interruption and Bubblewrap locally in PowerShell:

    $env:ROLL_IT_OMEGA_TEST='1'
    $env:ROLL_IT_ISOLATION='1'
    npm.cmd test

## Resume inside an unfinished checkout job

Run a fresh offline drill from the repository root. These commands use
fixed reference adapters and never contact a model.

    node src/omega.mjs stages-01 --interrupt-after source-1
    node src/omega.mjs stages-01 --interrupt-after verify-1
    node src/omega.mjs stages-01

Each deliberate stop exits 73 after a new checkpoint commits. On the final
run, inspect the checkout job's stages array. Baseline, source-1 and verify-1
should show reused=true. Only source-2 and verify-2 should be new. Each
stage retains its completion timestamp and digest. The job-level reused flag
indicates a completed job was loaded in full. In that case the stages array
describes the invocation that originally completed that job.

| Mode | Available checkpoints in execution order |
|---|---|
| Offline | baseline, source-1, verify-1, source-2, verify-2 |
| Live checkout | baseline, source-1, verify-1, then source-2 and verify-2 only if needed |
| Committed candidate | scope, baseline, candidate |

For candidate mode append --interrupt-after baseline to the candidate
command, then repeat without that option. The worker reuses discovery,
scope and original evaluation. The host always refreshes the quality
decision. A missing scan still blocks review. Use --interrupt separately
for the existing whole-job drill. A saved stage never triggers a second stop.

Keep the private stages.sqlite file alongside state.sqlite under the same
ignored campaign directory. Each stage commits independently and checks
the pinned job inputs, order and previous result digest on reuse. A crash
during an uncommitted stage can repeat that stage. Corrupted evidence
blocks recovery. Use one coordinator at a time and a new ID after input
changes. Invoice and notification remain single replay jobs. These drills
do not establish exactly-once execution of an external model request.
