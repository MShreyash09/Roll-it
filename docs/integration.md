# Roll it sponsor setup

Use PowerShell 7 in the trusted Roll it repository root. Keep credentials out
of chat, screenshots, source files, and the repository. Use a fresh terminal
for each provider. Never give a candidate process a Sonar token.

## 1. SonarQube Cloud

GitHub already checks main. Keep the existing [Roll it project](https://sonarcloud.io/dashboard?id=MShreyash09_night-watch&branch=main)
and key `MShreyash09_night-watch`. The GitHub rename does not require a
second import. The hosted check works without a local token.

1. Sign in with the GitHub account that can browse this private project.
2. Open [new-code issues on main](https://sonarcloud.io/project/issues?id=MShreyash09_night-watch&branch=main&issueStatuses=OPEN,CONFIRMED&sinceLeakPeriod=true).
   Check Security and Reliability. Inspect Open issues as well as Top issues.
3. After the fixes are merged and pushed, open the new main commit on GitHub.
   Wait for SonarCloud Code Analysis. Compare its SHA with the latest analysis.
4. Verify Security **A**, Reliability **A** on new code and a **Passed** gate.
   If it fails, capture the rule, file, line and data flow of each remaining
   issue. Keep the quality profile, thresholds, tests and exclusions unchanged.

### Optional private report

Only the local reader needs a token. Follow [Sonar's token instructions](https://docs.sonarsource.com/sonarqube-cloud/managing-your-account/managing-tokens).
Open your avatar, My account, Access Tokens, Personal Tokens. Generate a
short-lived token called roll-it-local and copy it once. In a fresh PowerShell
7 session paste it only at the masked prompt.

~~~powershell
try {
    $env:SONAR_TOKEN = Read-Host 'Sonar token' -MaskInput
    node src/check.mjs
} finally {
    Remove-Item Env:SONAR_TOKEN -ErrorAction SilentlyContinue
}
~~~

Revoke the token when done. The command reads the latest main analysis and
current open issues, runs local replay and writes a private
`.roll-it/report-*.json`. It cannot start a scan. The issue table includes
all open issues. Use the web filter for the new-code subset. Share only
the needed rule IDs, file paths and lines. Keep raw descriptions private.

A dirty tree, mismatched commit, missing credentials, failed or incomplete
gate, or rejected replay causes a nonzero exit. A main report cannot certify
a candidate. The separate Omega `--sonar BRANCH TASK_ID` path reads an
existing non-main analysis and requires the right plan and permissions.

## 2. Future AGI Omega

The command workers run locally. They require no model login. See the
[Omega project](https://github.com/future-agi/omega) and the
[Windows runtime instructions](../README.md#isolated-checkout-repair-pilot).
On a new machine, install Omega 1.5.0 globally with
`npm.cmd install --global @future-agi/omega@1.5.0` at the default npm prefix.
Skip installation when the version below already works.

~~~powershell
omega.cmd --version
$id = 'demo-' + [guid]::NewGuid().ToString('N').Substring(0,8)
node src/omega.mjs $id --interrupt-after source-1
$LASTEXITCODE
node src/omega.mjs $id
~~~

Expect exit 73 on the deliberate stop. Resume with the same ID, working
files, runtime and commit. The checkout stages baseline and source-1
should show `reused: true`. Look in `.roll-it/campaign-<id>/` for the
session store and SQLite checkpoints. This uses offline controls. Model
credentials are optional for other Omega tasks. For those, run
`omega.cmd setup`, choose a provider, then check `omega.cmd auth status`
and `omega.cmd doctor`. A detected environment key alone does not prove a
model request works.

## 3. Tirion when you choose to enable it

Offline Omega drills can skip this section. A provider check or
generation may use quota, send data externally or incur charges.

1. Run `tirion auth login --setup` in a fresh terminal. Choose a working
   [provider](https://www.tirioncode.com/docs/providers/). ChatGPT sign-in
   uses an eligible plan. Gemini API needs its own key and quota. A local
   Ollama service needs a compatible model already installed and running.
2. Follow the browser sign-in or enter credentials in Tirion's own prompt.
   In Tirion, open `/config provider-profiles`. Select the connected profile
   and a supported model for Build. Replace the expired Claude selection.
   The Roll it launcher forwards saved profile and model selections, but
   omits raw provider key environment variables. Use a saved credential.
3. Run `tirion auth status`. If needed set `TIRION_BUILD_PROVIDER_PROFILE`
   and `TIRION_BUILD_BASE_MODEL` to the exact profile and model IDs for this
   terminal. Never put a key in either setting.
4. When ready for one model request, run `node src/repair.mjs --single`.
   The [headless run](https://www.tirioncode.com/docs/automation/) sends a
   synthetic checkout adapter and failure categories. The host verifies
   upgrade and rollback in isolation. Review `.roll-it/checkout-*/report.json`
   and the saved candidate. A normal run without `--single` allows one
   retry that may send the first candidate back. This pilot is separate
   from Omega's offline checkout job.
5. To run the [live Omega checkout](../README.md#live-tirion-checkout-through-omega),
   use `node src/omega.mjs checkout-live-01 --live` with a fresh ID.
   This can make up to two Tirion requests. Confirm `mode` is `live`,
   `checkout.generator` is `tirion` and the final attempt has no failed phases.
   Keep the private checkpoint database for restart verification.

### Generated adapter quality

Roll it reads an existing analysis. Only an authorized operator creates a
branch or PR. No merge, deployment or automatic source upload occurs.
A passing main gate, a Vortex connection, a successful model request and
local lint output cannot clear this check.

#### GitHub automatic analysis

This route supports a [PR targeting main](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans)
without switching off automatic analysis or obtaining a scanner task ID.

1. Inspect the verified `.roll-it/campaign-<id>/adapter.mjs` as text. For
   an authorized scan, use a separate clean branch off the private Roll-it
   repository's main. Add only that file at the root as `adapter.mjs`.
   Preserve its bytes, including the final newline. Never commit the campaign
   directory. Open a draft PR against main and leave it unmerged.
2. Wait for SonarCloud Code Analysis on the exact PR head. Use the GitHub CLI
   signed in to this repository. Run `gh auth status` and `gh pr view NUMBER`.
   The trusted host also needs a SonarQube Cloud token with project browse
   and source access. Use the short-lived token instructions above.
3. Run in the original Roll it checkout with the same ID, HEAD, workflow
   files and Build overrides. Keep the token out of chat and command history.

~~~powershell
$id = Read-Host 'Original campaign ID'
$pr = Read-Host 'PR number'
$head = gh pr view $pr --repo MShreyash09/Roll-it --json headRefOid --jq '.headRefOid'
if ($LASTEXITCODE -ne 0) { throw 'Check your GitHub CLI login and PR number' }
try {
    $env:SONAR_TOKEN = Read-Host 'Sonar token' -MaskInput
    node src/omega.mjs $id --live --quality-pr $pr $head
} finally {
    Remove-Item Env:SONAR_TOKEN -ErrorAction SilentlyContinue
}
~~~

The reader checks the one-file diff and GitHub blob SHA-256, the official
SonarQube Cloud app check for that head, the Sonar PR revision, analyzed
source and quality gate. It reads current evidence again to detect changes.
The `github-check-` prefix identifies the GitHub check run associated with
the Sonar PR snapshot. It is distinct from a Sonar Compute Engine task ID.
A missing token, unsupported API response or mismatched bytes keeps the
campaign blocked even if GitHub displays a green check. Retrying this command
on a completed campaign reuses the job results.

#### If the PR check is green but the campaign is blocked

- **Sonar token required on the host** means the private source reader
  has no credential. The GitHub login cannot grant Sonar source access.
- **Candidate scan unavailable** can mean a pending check, missing project
  permissions, an updated PR head or an unsupported API response. Confirm
  the single-file diff and that the PR is still open.
- **Candidate analysis is not current** can indicate clock drift. Compare
  `[DateTime]::UtcNow` with the Date response header from SonarQube Cloud.
  Keep the PC clock synchronized. Do not change checkpoint timestamps or
  relax the freshness checks.
- A failed `main` gate remains a separate issue. Passing the PR check does
  not fix findings already on the target branch.

#### Existing branch analysis

This alternative requires branch analysis support for your Sonar plan.

1. After isolated verification, expect exit 2 and a missing-analysis
   message. Inspect `.roll-it/campaign-<id>/morning.md` and the corresponding
   `adapter.mjs`. Treat the generated module as untrusted. Never execute
   it on the host.
2. For an approved scan, copy **only** the exported module to the root
   of a separate clean checkout of the configured project as `adapter.mjs`.
   Preserve exact bytes, including line endings. Use a dedicated non-main
   branch. Review the file before committing it there. Do not include
   the campaign directory or any credentials. Use the project's authorized
   scanner to analyze that commit. The adapter must be included in sources.
3. Record the exact branch name, 40-character commit SHA and Compute
   Engine task ID from the scanner's report-task.txt file (ceTaskId).
   A GitHub check ID is different. The host account needs access to
   the task, branch analysis, analyzed source and quality gate.
4. In PowerShell 7, restore the same runtime and Tirion profile overrides
   used for generation. Run from the original Roll it working tree. Enter
   the token only at the masked prompt.

~~~powershell
$id = Read-Host 'Original campaign ID'
$branch = Read-Host 'Scanned candidate branch'
$revision = Read-Host 'Full scanned commit SHA'
$task = Read-Host 'Sonar Compute Engine task ID'
try {
    $env:SONAR_TOKEN = Read-Host 'Sonar token' -MaskInput
    node src/omega.mjs $id --live --quality $branch $revision $task
} finally {
    Remove-Item Env:SONAR_TOKEN -ErrorAction SilentlyContinue
}
~~~

The host verifies the saved stage chain and candidate bytes, then checks
the latest analysis, project, revision, adapter hash, timestamp and gate.
Pending, inaccessible, stale, changed or failed scans stay blocked. Reuse
the same ID to refresh evidence. A different candidate requires its own
analysis. The quality result is recorded in state.sqlite and the morning
report. The gate never publishes a repair or triggers extra model requests.

## 4. Evidence for judging

Review the [rules and FAQ](https://www.wemakedevs.org/hackathons/nightshift)
and [sponsor resources](https://www.wemakedevs.org/hackathons/nightshift/resources).
Tirion must be the main development tool. Disclose Codex work in the README
and clarify eligibility with organizers given the existing development
history. Keep genuine task records and diffs. One pilot cannot establish
primary use.

Before submission, review repository history for secrets and private data
before making it public. Keep a passing main gate, visible fixes, and a
timestamped log of at least six consecutive unattended hours of real Omega
work under `runs/`. Record a separate mid-task stop and restart in the
demo (up to three minutes). Submit the repository, Sonar project, video
and feedback form. Keep raw local reports and credentials private.

## Nonstandard installations

The host resolves tools from known installation directories. For custom
locations, set `ROLL_IT_GIT_BIN`, `ROLL_IT_WSL_BIN` or `ROLL_IT_TIRION_BIN`
to an absolute trusted executable path. On Unix, `ROLL_IT_OMEGA_BIN` can
override Omega. Windows uses the default global npm launcher for Omega.
