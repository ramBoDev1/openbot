# Private OpenBot creation pilot

The separate Agent Lab route `POST /api/openbot/agents` accepts a name and workspace. It checks the existing same-origin session and workspace membership. An authorized request receives HTTP 409. There is no provisioned OpenBot identity, access token or runtime connection in this pilot.

OpenBot v0.87.0, commit `9282027f8f843577d21db687d53a312b65c6be91`, requires a nonempty initial message. Creation queues a setup turn even with the welcome capability. The loopback automation API only lists agents at this path, and the documented local child bootstrap uses an owner session. A host sandbox alone does not change these contracts.

Enabling creation requires a verified idle-create operation and a dedicated member identity for each account and workspace. An owner token must never be shared. Until then the route stops before transport, and the existing demo continues to use its normal mock entry point.

- [Pinned Team API](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/team-api.md)
- [Pinned local-server documentation](https://github.com/nightly-labs/openbot/blob/v0.87.0/docs/architecture/servers.md)
- [Pinned creation validator](https://github.com/nightly-labs/openbot/blob/v0.87.0/src/main/team-api/request-helpers.ts)
