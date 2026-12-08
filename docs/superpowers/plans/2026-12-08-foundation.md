# Foundation Implementation Plan

AI co-author: Codex

Build the first independently deployable stage of the approved [design](../specs/2026-12-08-threads-publisher-design.md).

- Add an acceptance check that requests the home page and the health endpoint. Expect HTTP 200 and `{"status":"ok"}` from health.
- Add the Next.js shell and a separate worker process. Use PostgreSQL to check whether the worker can connect. Keep publication behavior for the scheduling stage.
- Build separate non-root Docker targets. Run both with PostgreSQL in Compose and repeat the web acceptance check. Verify that PostgreSQL and the worker become healthy.
- Run type checking, builds and the Compose smoke test in GitHub Actions. Publish the verified images to GHCR with commit SHA tags on pushes to `main`.
- Verify the staged diff, sign the commit and open a PR to `main`.
