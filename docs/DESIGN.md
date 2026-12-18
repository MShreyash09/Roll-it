# Nightwatch | System and reviewer design

## Flow
~~~mermaid
flowchart TD
 A[Freeze inputs] --> B[Replay original consumer]
 B --> C{Evidence}
 C -->|Unchanged and verified| D[Skip]
 C -->|Ambiguous| E[Human review]
 C -->|Known regression| F[Tirion adapter patch]
 F --> G[Independent replay and SonarQube]
 G -->|One retry| F
 G -->|Blocked or exhausted| E
 G -->|All checks passed| H[Reconcile draft PR]
 D --> I[Morning report]
 E --> I
 H --> I
~~~

## Reviewer experience
Lead with unresolved decisions, then verified drafts and unaffected consumers. Show counts of unique cases separately from attempts. A blocked analysis stays visible. Link each summary to its input, diff, baseline, raw results and recovery events. Show text labels alongside colours.

### Example evidence card (illustrative)
Invoice adapter / review required. The provider sent 1500 without a version. Both INR 15 and INR 1,500 fit this payload. Ask the provider owner for the unit discriminator. No patch published.

| Provider | Original invoice | Candidate invoice | Required |
|---|---|---|---|
| V1 / rupees | INR 1,500 | INR 1,500 | Preserve rollback |
| V2 / paise | INR 150,000 | INR 1,500 | Preserve invoice |
| Unknown | Ambiguous | Review | Never guess |

## Failure boundaries
Runner outage means blocked, never unaffected. Quarantine inconsistent baselines. A failed gate can return a rule and location to Tirion without exposing private labels. A second failure ends the item. On restart load the last completed stage and reconcile external state. Keep timestamps in UTC and display IST. Record the actor and reason for every manual intervention. Maintain separate logs for the crash drill and the uninterrupted qualifying run.
