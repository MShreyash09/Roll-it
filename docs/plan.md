# Nightwatch | Execution plan

## Setup handoff
- Confirm GitHub owner/repo, default branch and clean working tree. Do not overwrite existing files. Keep the evaluator outside the repair checkout.
- Import the GitHub repository into SonarQube Cloud. Record the project URL, organization key, project key, region and analysis method. Leave the event gate intact. For CI analysis store SONAR_TOKEN in GitHub Actions secrets. Avoid simultaneous automatic and CI analysis. Confirm main and a test revision each show the intended SHA.
- On Ubuntu or WSL2 with Node >=22.18 run npm i -g @future-agi/omega then omega --version and omega setup. Select a model, set the provider credential locally and test one real call. Echo output checks wiring only.
- Install Tirion in the same environment, connect the model and run tirion --prompt "Reply READY only. Do not edit files." Keep secrets out of prompts, logs and git. Agree a cost ceiling before any paid campaign.

## Delivery order (IST)
| Date | Work | Exit evidence |
|---|---|---|
| Dec 18 | Run the public tests. Smoke-test Omega calling Tirion. Interrupt after one saved stage. | Version manifest, real model output, resumed stage and one baseline scan. |
| Dec 19 | Build original and updated providers, invoice and checkout adapters and notification control. | Reproduce a regression and retain an unaffected trace. |
| Dec 20 | Add isolated verification, scan feedback and the bounded retry. | Capture issue ID, rule, before and after scan and patch if a real finding occurs. Otherwise report none. |
| Dec 21 | Freeze held-out trials, test recovery and launch unattended campaign. | Work queue, immutable input hashes, timed pilot and separate fault log. |
| Dec 22 | Check counts and rerun interrupted campaigns. | Six consecutive unattended hours with timestamped useful work and complete outcome inventory. |
| Dec 23 | Verify license, attribution, README, gate, public repository, feedback form and video. | Submit before 11:59 PM IST. Show Tirion, Omega and actual recovery in three minutes. |

## Workload and stopping rules
Time ten independent trials. Estimate hours as total planned trials times median seconds divided by concurrency and 3600. Estimate cost from measured token use, include retry allowance and stop at the agreed ceiling. Target seven hours with meaningful additional inputs if needed. Do not pad time. Start from 12 families with five variants and two fresh candidate attempts per variant only where repair is eligible. Handle escalation and skip cases without requesting edits. Count the unattended interval separately from human-operated drills. An interrupted run cannot be combined with another to qualify.

## Source links
- https://www.wemakedevs.org/hackathons/nightshift
- https://www.wemakedevs.org/hackathons/nightshift/resources
- https://github.com/future-agi/omega
- https://docs.sonarsource.com/sonarqube-cloud/getting-started/github
- https://www.tirioncode.com/docs/platforms/
