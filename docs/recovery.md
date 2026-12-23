# Omega verification and recovery

Run from the repository root with the existing Windows Omega, WSL isolation and Tirion setup. This is an opt-in follow-up to a live campaign. It never publishes code or changes the original morning report.

## Reproduce the behavioural failure

`node src/recovery.mjs --drill`

Uses the local frozen GitHub projection in `.roll-it/frozen/github.json` and the legacy branch adapter. Each new drill can spend one Tirion request. Read the printed directory's recovery.jsonl for the independent verification, recovery decision and recheck. The original drill failed upgrade and review, then passed 37 checks. A drill cannot certify a PR.

## Diagnose a live PR

With SONAR_TOKEN on the host and the GitHub CLI signed in, run after the original live campaign has recorded the PR candidate in morning.json.

```sh
node src/recovery.mjs CAMPAIGN_ID --live --quality-pr PR_NUMBER FULL_HEAD_SHA
```

Omega verifies the adapter in isolation. The host checks the PR head, exact blob, Sonar source, analysis and gate. Only unresolved adapter JavaScript rule IDs and positive line numbers can enter quality feedback. A failed gate without usable findings stays blocked. The recovery worker can request one additional Tirion generation per campaign. A durable reservation prevents repeat billing after a crash. Missing or uncertain evidence cannot authorize publication.

Inspect recovery.jsonl inside the campaign directory. Treat recovered.mjs as untrusted until a passing verification and recovery-receipt.json exist. Preserve recovery.request even after interruption. A replacement passing behaviour still needs its own PR scan. After independent review and a separately authorized adapter-only PR update, repeat the command with the new head SHA. The reader checks the replacement against the receipt and fresh PR evidence. A new failure stays quarantined. Exit 2 indicates pending or blocked work. Exit 0 means verified for human review only.

The six-hour log predates these workers. The local drill proves behavioural recovery. The automated quality-feedback tests use simulated SonarQube and Tirion endpoints.

## Automatic coordination

Append `--recover` to a live Omega PR analysis command, for example

```sh
node src/omega.mjs CAMPAIGN_ID --github --live --quality-pr PR_NUMBER ORIGINAL_FULL_SHA --recover
```

Use the same campaign ID and original SHA when resuming. This mode requires an existing campaign generated with the same pinned code and inputs. It does not run alongside remote controls. A blocked original remains blocked, including exit code 2. Inspect recoveryStatus and the separate Recovery section for the replacement.

On a confirmed failed gate the host requests scoped diagnostics and one Tirion correction. Omega verifies the replacement before showing its SHA-256. Review recovered.mjs in the campaign directory. Human approval consists of updating only adapter.mjs on the same PR with those exact bytes. The coordinator never writes to GitHub. It polls for the changed head and for SonarQube, up to 24 reads per stage, five seconds between reads. If the window expires, repeat the command. A saved receipt resumes without another generation. A reservation without a valid receipt remains blocked.

The mobile report retains the original gate and shows the replacement separately. Only verified means the replacement passed the independent checks and a matching fresh scan. Review the PR before any merge.

[Controlled private PR evidence](../runs/pr-3-recovery.md)
