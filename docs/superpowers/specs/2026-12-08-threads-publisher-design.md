# Threads Publisher

AI co-author: Codex

## Scope

Independent clients use isolated workspaces to generate, review, schedule, and publish text posts. A person may belong to several workspaces. Images, video, and billing are outside the first release.

## Architecture

Use a shared Next.js and TypeScript application, a separate worker, and PostgreSQL for application data and durable jobs. A shared database with tenant-scoped queries and database constraints keeps a small deployment manageable. A database per client would require provisioning and migrations per client and is an option if a client later requires dedicated infrastructure.

## Accounts and workspace access

- A verified user can register, create a workspace as its administrator, or accept an invitation tied to their email address. Membership grants access only within that workspace.
- Administrators manage membership, Threads connections, generation instructions, schedules, and publication policy. Members create and edit drafts, review them, manage preview links, and publish approved revisions using the workspace's connections. An administrator can also perform member actions.
- Check membership and permissions server-side for every workspace operation. Scope relational references and jobs by workspace. Test cross-workspace reads, writes, job creation, and invitation acceptance.
- Support password sign-in with optional TOTP, passkey registration and sign-in, and single-use recovery codes. Use a maintained authentication and WebAuthn implementation. Store recovery codes as hashes and protect TOTP secrets at rest. Use HTTPS and explicitly configure the WebAuthn origin and relying-party ID.

## Editorial workflow and previews

Posts have immutable text revisions. A review decision applies to one revision and records the reviewer and time. Editing invalidates approval for future publication. The default policy requires explicit review and allows a member to approve their own revision, so a workspace can operate with one member. Administrators can explicitly enable automatic approval for generated posts on selected schedules. Manual publishing uses the same worker and validation as scheduled publishing.

Create a public preview by issuing a random, expiring, revocable link to a specific revision. Store a hash of the link token. Expose only the selected text and keep the response out of caches and search indexes. New edits do not change an existing link's content.

## Generation and scheduling

Each schedule selects a Threads account, a generation brief, local posting times and time zone, and a generation lead time. The worker creates at most one generation job and one post per scheduled occurrence. Persist publication instants in UTC. Skip nonexistent local times during daylight-saving transitions and run repeated local times once. Missed approvals leave the draft available for manual publication or rescheduling.

Use the OpenAI Responses API with a configurable model and structured output. Validate generated text locally, cap generation per workspace, and retry transient failures within a bounded budget. Use a service-level OpenAI key in the initial release.

## Threads publishing

Workspace administrators connect accounts over Meta OAuth with the Threads basic and content publishing permissions. Encrypt tokens at rest, refresh eligible long-lived tokens, and show when reconnection is required. Permit one active workspace connection per Threads account to avoid ambiguous ownership.

Validate text against Meta's 500-character limit and check the account's current quota using the publishing-limit endpoint. Use separate container creation and publication steps. Persist the container ID before sending the publish request. Both entry points reserve the same post and revision atomically. A definitive failure may be retried under a bounded policy. An ambiguous publication result requires status reconciliation and an operator decision if the outcome stays unknown.

The public preview displays a local draft revision. It does not request or redistribute a published Threads post from Meta.

## Delivery and acceptance

1. Scaffold the web process, worker, and PostgreSQL development stack. Run checks and image builds in GitHub Actions and publish versioned images to GHCR.
2. Deliver registration, workspace management, role authorization, TOTP, and passkeys. Verify with account tests and cross-workspace authorization tests.
3. Deliver revision editing, review, and previews. Verify edit-after-approval and link expiration and revocation.
4. Deliver generation, scheduling, and Threads publication. Verify duplicate triggers, quota throttling, expired credentials, schedule time zones, and ambiguous responses with integration tests.
5. Validate the staging deployment in Dokploy behind Traefik and Cloudflare. Exercise registration, account connection, generation, review, and a test Threads publication using authorized credentials.

Use environment-injected secrets. The deployment uses persistent PostgreSQL storage and includes health checks and migration instructions. The implementer selects supported dependency versions, queue implementation, email transport, and UI details during the implementation plan.
