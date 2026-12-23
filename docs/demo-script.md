# Roll it demo · 2 minutes 48 seconds

Record a fresh offline interruption alongside the real hosted PR evidence. Keep the distinction visible. Do not show sign-in screens, pairing links, private tokens, browser profiles or raw environment variables.

## Before recording

- Run `node replay/change-impact.mjs` and open the printed HTML report. Use this offline example for the opening, then label the separate GitHub case.

- Prepare the [runtime and sponsor tools](../README.md#pull-the-plug). Open two terminals at the repository root. Keep the same campaign ID through the restart.
- Open [the adapter diff](https://github.com/MShreyash09/Roll-it/pull/3/files), the [red](https://github.com/MShreyash09/Roll-it/runs/158156577982) and [green](https://github.com/MShreyash09/Roll-it/runs/158158420646) checks, [worker receipts](../runs/pr-3-recovery.jsonl) and the current main gate. Use the two commits on the PR to show the actual repair.
- Have a real Tirion build session or recording ready. Show a prompt and resulting source diff. If recording a new example, use a scratch copy and label it a reconstruction. A code listing alone does not demonstrate Tirion in use.
- Open the PR #3 recovery report locally in phone and square browser viewports. Label the square view as a browser preview. Keep the private report off public hosting.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:18 | Show the Git change and the two branches of the impact graph | “One provider changed. Which screens broke? Roll it traced the field reads, then replayed the same order. The invoice lost its price. The title still works. Now let’s see how we verify a repair.” |
| 0:18–0:40 | Tirion build prompt and generated adapter or worker diff | “I used Tirion to build the repair workflow. It also generates scoped adapter changes at runtime. Omega coordinates the jobs, and the verifier keeps expected answers outside the sandbox.” |
| 0:40–1:02 | Run the first command below. Show the stopped worker and saved stages. | “This is a repeatable offline drill with fixed adapters. Two jobs are finished. I’m stopping the checkout worker after its first source is saved, before verification.” |
| 1:02–1:25 | Restart with the same ID. Zoom in on reused flags and the new verification stages. | “The completed jobs keep their session IDs. Baseline and source are reused. Verification resumes, catches a rollback failure and checks the second repair.” |
| 1:25–1:58 | PR #3 initial check, line 2, feedback receipt, corrected commit, fresh green check | “In a separate live drill we deliberately introduced a sorting defect. All 37 checks passed. SonarQube still rated reliability D. Omega passed S2871 and the line number to Tirion. It removed the sort. I reviewed and pushed that change, and a new scan passed.” |
| 1:58–2:18 | Run the audit. Show the first and last UTC events and session count. | “Over six uninterrupted hours, Omega ran 16,224 verification batches on two frozen repairs. These were generated edge cases and a captured GitHub example. The audit checks the timeline and totals.” |
| 2:18–2:40 | Phone report, then square overview. Hold the original and replacement gates on screen. | “In the morning I can see what failed, which rule triggered recovery and which replacement passed. The original stays blocked. A human still decides whether to merge.” |
| 2:40–2:48 | Main SonarQube gate and README evidence links | “Roll it leaves a reviewable repair, a rollback check and a record of every decision.” |

## Terminal cues

```powershell
$id = 'demo-' + [guid]::NewGuid().ToString('N')
node src/omega.mjs $id --interrupt-after source-1
# Expected exit code 73. Now restart the same campaign.
node src/omega.mjs $id
(Get-Content ".roll-it/campaign-$id/morning.json" -Raw | ConvertFrom-Json).jobs[-1].stages | Format-Table name,reused,completed
node overnight/audit.mjs
```

Keep the cut below three minutes. Trim waiting time and label edits. Do not splice the overnight run, local restart and hosted recovery into one purported live campaign.
