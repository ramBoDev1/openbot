# Private OpenBot creation pilot

This opt-in workflow creates an agent in OpenBot 0.87.0 (commit `9282027f8f843577d21db687d53a312b65c6be91`). A signed-in user enters a name, reviews the exact synthetic first task and clicks **Create and send first task**. OpenBot queues that task during creation. Cancel invalidates the preview. The normal Agent Lab build keeps the pilot hidden.

## Isolation and configuration

Use one dedicated Agent Lab web process and one disposable OpenBot instance per authenticated account/workspace pair. Configure each web process with its own `OPENBOT_PILOT_ACCOUNT_ID`, `OPENBOT_PILOT_WORKSPACE` and absolute `OPENBOT_PILOT_BRIDGE` directory. Build the pilot with `NEXT_PUBLIC_OPENBOT_PILOT=1`. Set the usual `AGENT_LAB_DB_PATH` and loopback `AGENT_LAB_ORIGIN` explicitly. The browser never selects a runtime or receives a runtime credential.

Provision independent runtime state, network and filesystem namespaces. Bind only the dedicated private bridge, read-only runtime dependencies and the tool-free ACP fixture into each sandbox. Use disposable home and workspace directories. Keep external network access disabled. Supply a separate dedicated owner session for each instance in a private bridge file named `session` and expose its Team API through a private Unix socket named `team.sock`. Never connect a shared or existing owner instance. Only the web process and its operator should have access to the host bridge. The web adapter exposes only the confirmed creation operation. This setup requires operator provisioning and is intended for a private synthetic pilot.

## Confirmation and recovery

A five-minute preview binds the authenticated account, workspace, name and task to a random operation ID. An atomic SQLite update claims the operation before the Team API request. A simultaneous submission receives a conflict or the recorded ID. Successful replay returns the saved ID. A timeout, disconnected socket or unexpected reply leaves the operation claimed. Inspect the dedicated runtime list before making a fresh preview. Keep the intent database across web restarts. Dispose of each binding and its intent state together before provisioning a replacement runtime.

## Verification

Run `npm test` for route, authorization and failure-path coverage. For the opt-in live browser test, provision two fresh isolated runtimes with the synthetic fixture, build the pilot, and copy static assets into the standalone server's adjacent `.next/static`. Set `PILOT_WEB_SERVER` to the built server entry point, `PILOT_BRIDGE_OPS` and `PILOT_BRIDGE_FIELD` to the two separate bridge directories, then run `node test/pilot/live.mjs`. The test starts temporary loopback web servers and uses a fresh shared SaaS authentication database. It checks cancellation, review, cross-account access, duplicate submissions, replay and both official runtime lists. Optionally set `PILOT_PROOF_FILE` to a new private file for the synthetic results.

The upstream provider in this test is the deterministic ACP fixture. The recorded runtime identity verifies agent creation. It does not establish model-generated output.

[Pinned Team API](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/team-api.md) · [Pinned local-server documentation](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/servers.md)
