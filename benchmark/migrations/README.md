# Roll it | Blind migration benchmark v1

**Paired replay classified 15 of 18 consumer reads correctly.** It flagged 13 of 14 cases requiring attention, missed one and raised two false alarms among four unaffected reads. Exact comparison of the supplied leaf path scored 17 of 18. A blanket alert on every migration would score 14 of 18.

[First run including all predictions](first-run.json) · [Frozen inputs and code](freeze-v1.json) · [Pre-scoring rules](protocol.md)

## What was measured

Three separate fixture authors worked without the checker or one another's cases. They used published provider changes to construct synthetic before/after responses, legacy reads and business policies. Each supplied six cases. All three source-file hashes matched their submissions before the run. The labels are the authors' judgments. They have not been independently adjudicated by maintainers.

The first run used Omega 1.5.0 to dispatch a deterministic Node worker. Its input had the response pair and legacy path only. It received no labels, case notes or model instructions. The host saved predictions before scoring. A direct Node rerun matched the prediction digest. Labels are now public. Future runs are regression checks.

This is a **binary triage test**. Eight cases required repairs and six needed human judgment. A flag counts for either. The other four should pass through. The detector did not decide which repair to write. No live provider traffic, generated patch, rollback, Sonar analysis or six-hour campaign was tested here. The actual code under test is the repo's impact and reproduction logic, with normalized Express and Fetch source and a trusted old-value baseline. The generated wrappers simplify discovery. The exact comparator is given the full path, so its result shows the value of retaining that information.

| Method | Detected of 14 | Missed | False alarms of 4 | Correct of 18 |
|---|---:|---:|---:|---:|
| Legacy read exists | 11 | 3 | 0 | 15 |
| Any response shape loss or type change | 11 | 3 | 4 | 11 |
| Exact legacy path value | 13 | 1 | 0 | 17 |
| Roll it static discovery | 6 | 8 | 0 | 10 |
| Roll it paired replay | 13 | 1 | 2 | 15 |

No execution errors or abstentions occurred. Eight of eight repair cases were flagged. Five of six review cases were flagged. The small, hand-selected set is concentrated in five provider ecosystems. Do not extrapolate these rates to production.

## Failures worth reproducing

1. **Miss · infra-02.** The empty selector on a newly created Kubernetes disruption budget changes from matching zero pods to matching every pod in its namespace. The legacy read and enclosing spec are identical. None of the five methods knows this version-dependent meaning. See the [official Kubernetes migration guide](https://kubernetes.io/docs/reference/using-api/deprecation-guide/#poddisruptionbudget-v125).
2. **False alarm · infra-03.** Endpoint zone moves. The consumer reads only readiness, which stays false. Comparing the entire endpoints list creates a spurious alert.
3. **False alarm · stripe-03.** Stripe changes a different role on the relationship object. The consumer's executive flag stays false. The parent object comparison again raises an alert. See [Stripe's migration note](https://docs.stripe.com/changelog/2019-10-08/renames-person-object-relationship-attribute).

Paired replay added two useful catches over presence alone. GitLab stopped populating runner IP addresses and Stripe changed the identity represented by a balance transaction's source. Both remain strings. See [GitLab](https://docs.gitlab.com/api/rest/deprecations/#runner-will-not-return-ip_address) and [Stripe](https://docs.stripe.com/changelog/2015-08-19/balance-transactions-refunds-disputes-specify-source).

## Case inventory

Each fixture includes the specific primary-source URL, version, reconstructed data, consumer policy and reasoning.

| Dataset | Changes |
|---|---|
| [Kubernetes](infra.json) | Ingress, disruption budget, EndpointSlice, autoscaler, custom resource schema, flow control |
| [Developer platforms](platform.json) | GitHub default branch, GitLab runner IP, Jira owner, GitHub assignees, repository downloads and advisory scores |
| [Stripe](stripe.json) | Product features, subscriptions, Person roles, checkout shipping, refund identity, fuel quantity |

The GitHub CVSS case models the migration away from a deprecated property. It assumes a response without that property. The [GitHub change notice](https://docs.github.com/en/rest/about-the-rest-api/breaking-changes?apiVersion=2026-03-10) describes the replacement. The sample is not evidence of removal from every endpoint.

## Reproduce

The [v1.1 regression manifest](freeze-v1.1.json) pins the updated runner and predictor. Tirion generated the input validation fix. The worker now checks the three required fields directly, independent of their order. All cases, labels, scoring rules and detector code are unchanged. To reproduce the original v1 run, use commit `67645cc` in a separate checkout.

From the repository root, install the locked dependencies and choose one command.

    node benchmark/migrations/run.mjs --omega
    node benchmark/migrations/run.mjs

The first uses the installed Omega CLI. The second uses Node alone. Both create a fresh ignored directory under .roll-it containing inputs, predictions and report.json. The runner refuses changes to the frozen inputs or detector. Exit zero means the measurement completed, even if predictions were wrong. Read metrics and errors. Keep the historical v1 manifest and report intact.

## Next experiment

Retain nested paths when statically resolvable and add a version-aware policy input for changes in meaning. Escalate unknown semantics. Compare against the same exact-path baseline using a new unseen set. Separately test generated candidates on actual consumer repositories with independently supplied expected business outcomes and rollback checks.
