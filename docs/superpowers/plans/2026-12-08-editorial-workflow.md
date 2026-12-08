# Editorial workflow implementation plan

**Goal** — Let workspace members create, revise and review text posts, and share a specific revision with a revocable public link.

**Spec** — [Threads Publisher](../specs/2026-12-08-threads-publisher-design.md)

1. Extend the integration test to cover creating a draft, reading it across workspaces, approving and editing it, sharing the old revision, and revoking the link.
2. Create the PostgreSQL schema and an explicit migration command. Scope revision references to their post and workspace.
3. Add authenticated editor endpoints. Check membership inside the transaction and lock the post before checking the revision or changing editorial state.
4. Add the public text endpoint and restrict caching, indexing and referrer transmission. Persist only the token hash and set a seven-day expiry.
5. Add the editor page, document setup and run the existing Compose integration checks on CI.
