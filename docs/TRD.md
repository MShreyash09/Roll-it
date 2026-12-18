# Nightwatch | Technical requirements
## Boundaries
Use Node 22.18+ on Linux for Omega. Use Tirion as the main development tool and a headless repair worker. Codex contributed the public benchmark and planning documents. Confirm the actual provider integration and permissions before running unattended.

1. Pin provider and consumer SHAs, endpoint registry, approved mappings and test set digest. Index static reads as hints. Dynamic reads require review. Include unchanged schemas.
2. A trusted runner executes old and new providers against the same orders with mocked external effects. Compare exact paise, exact ID strings, billing city and timestamp instant. Reject missing or conflicting versions and unsafe numeric IDs. Never reconstruct missing leading zeros.
3. Omega schedules one work item per consumer. Feed Tirion the allowed adapter, public tests, approved policy and observed failure. Persist the first candidate before feedback. Allow one retry. Reject out-of-scope changes including symlinks, test edits and scanner exclusions.
4. Execute candidate code in an ephemeral environment without secrets, outbound network, repository metadata or evaluator files. Send only inputs. A separate trusted process compares outputs. The local demo subprocess does not provide this isolation.
5. Bind analysis ID, gate result, issue list and test reports to the exact candidate commit. Pending, unavailable, stale and failed checks block publication. If scanning requires a PR, use a dedicated evaluation repository or record the integration as blocked. Never substitute the main gate for a candidate scan.
6. Store campaign ID, consumer, attempt, input digest, status, output digest and evidence URI in durable storage. Unique key on campaign, consumer and input digest. Persist completed transitions transactionally. A changed SHA invalidates prior evidence.
7. One publisher holds the write credential. Use a stable branch per work item. Query open and closed PRs by head and base before creating. Reuse a matching draft, stop on a conflicting SHA or closed PR. If a write times out, reconcile before retry. An interrupted model call may incur duplicate usage. Record it.

## Public evaluator interface
Run node benchmark/run.mjs benchmark/example.mjs public-v1. Candidate reads one JSON array of {v,body} from stdin. Return one JSON array in order. Each element is {decision:"accept",value:...}, {decision:"skip"} or {decision:"review"}. Exit 0 indicates exact agreement, 1 indicates mismatch or execution failure. Require a parseable report as well as exit 0. Limit 10 seconds and 1 MiB. Run only trusted local examples here.
The SHA in the report covers the entry file only. For integrated trials also hash the full source tree, lockfile, model configuration and isolated runner image. Store raw failures privately and publish redacted evidence only.
