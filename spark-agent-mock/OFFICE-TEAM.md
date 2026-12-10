# OpenBot office team

This opt-in web mode uses OpenBot 0.87.0 and a tool-free ACP model named `office/nemotron-3.5-lightning`. The browser can create and edit role profiles and run one bounded office exercise. Select a lead and reviewer, approve the draft, approve the handoff and approve the return to the lead. Refresh the channel to see the native task states and agent replies.

The web application saves the role as the OpenBot title and writes instructions into the description and the agent's native instruction file. It reads those values back after saving. Each assignment is an explicitly addressed message in the same native OpenBot channel. The web operator confirms the routing. This release has no autonomous delegation, external actions, or general-purpose channel editor.

## Private setup

Start from the isolated setup in [OPENBOT-PILOT.md](OPENBOT-PILOT.md). Use a fresh web process, database, private bridge and native runtime for each account/workspace pair. Persist the OpenBot home in a dedicated owner-only directory. The service requires these settings:

- Build with `NEXT_PUBLIC_OPENBOT_OFFICE=1`; run with `OPENBOT_OFFICE_MODE=1`. Retain the existing authenticated session configuration and bind the web server to loopback.
- Set `OPENBOT_PILOT_ACCOUNT_ID`, `OPENBOT_PILOT_WORKSPACE` and `OPENBOT_PILOT_BRIDGE` for each dedicated process. The bridge contains a private session file and Team API socket. Keep mock endpoints unavailable in office mode.
- Register ACP source `office` in the dedicated runtime. Its command is an isolated Python interpreter running the original adapter in `office/acp.py`. The adapter implements model discovery and text completion. It exposes no tools.
- Run `office/broker.py` outside the OpenBot network namespace with a private `OFFICE_MODEL_SOCKET`, the dedicated `AGENT_LAB_DB_PATH` and the authorized loopback `AI_BASE_URL` and `AI_API_KEY`. Mount the private model socket directory read-only at `/model` inside that team's sandbox. Provider credentials stay with the broker.
- Retain the private database across web and broker restarts. Each confirmation consumes a scoped operation. Native messages carry short-lived tickets. The broker builds a fixed-model request from approved data and permits a single generation per ticket. Repeated delivery may read its cached answer. After an uncertain failure, inspect the runtime before submitting fresh work.
- The broker uses standard-library HTTP with a literal loopback destination and has no cloud fallback. The runtime requires neither LAN access nor access to the operator's home. Provision production tenant isolation, service management and retention separately before expanding beyond this local pilot.

## Verification

Run `node --test test/*.test.js` and `python3 -B test/office-broker.py`. The opt-in integration test `node test/pilot/office-live.mjs` expects two installed disposable teams. Set `OFFICE_TEST_ORIGIN`, `OFFICE_TEST_LOGIN`, `OFFICE_PEER_ORIGIN`, and `OFFICE_PEER_LOGIN`. Each login file contains two lines, username then password, and should be readable only by the operator. Set `OFFICE_EVIDENCE_DIR` to an existing private directory to capture browser screens and real runtime records. The test creates two native profiles and a real channel, so run it only against designated synthetic workspaces.

[Pinned Team API](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/team-api.md) · [Agents](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/agents.md) · [Channels](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/channels-and-messaging.md)

## Direct chat

Select an office agent, type a message and press the send arrow. The agent conversation opens by default. The plus menu retains profile setup and confirmed channel assignments. Direct messages go through the native OpenBot agent messages route with a team-bound, single-use inference ticket. The broker sends at most ten preceding native messages from that agent and the current text to local Nemotron. It supplies no model tools.

A message can contain up to 2,000 characters. The client polls native conversation state while waiting for a reply. A failed send leaves the draft editable. Retrying the same text after a lost acknowledgement reuses its request ID, including after reloading the same browser tab. If native delivery is uncertain the server blocks resubmission under that ID; refresh history before proceeding. The tab stores only a digest and pending request ID.

With two disposable teams and the same environment settings as the office integration test, run `node test/pilot/direct-chat-live.mjs` after `node test/pilot/office-live.mjs`. The tests send synthetic text and verify native replies, recall after reload, replay, account isolation and acknowledgement loss.

### Agent skills, memory and teammates

Select an agent, open **Skills & memory**, and save its office settings. Use **Find skills** to search the bundled catalog and preview the source and instructions. Install an editable workspace copy, or use **Installed → Create skill** to write your own. Under **Agent**, select the skills and save. Editing a catalog copy affects enabled agents in this workspace. Catalog updates do not overwrite it. Removing a skill disables it for every agent; reinstalling starts disabled. Skills provide text guidance. Private notes are entered and removed by the user.
Both guide direct replies. Channel tasks receive the assigned agent's skills
and the explicitly previewed draft, without its private notes. A reply may
quote reference material, so review the actual draft before confirming a handoff.
Removing a note affects future context; existing chat messages retain their history.

Teammate approval is directional. Enable the reviewer on the lead for a
handoff, and enable the lead on the reviewer for a return. Existing agents
start with an empty allowlist. Changes apply to pending confirmations too.

These settings belong to the Office adapter and its account/workspace/agent
SQLite record. OpenBot 0.87.0 documents filesystem-based provider skills and
optional memory selection endpoints. This implementation needs neither plugin
installation nor changes to native memory inclusion. Actual agents,
conversations, channel tasks, and replies still use the native Team API.

Run the Node tests and the Python broker tests first. On two disposable office
teams, run `test/pilot/custom-skills-live.mjs` with the same origin, login file
and evidence directory variables as `test/pilot/direct-chat-live.mjs`.
The test creates synthetic agents and a three-step channel assignment.
