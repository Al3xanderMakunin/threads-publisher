# Scheduled generation

1. Verify Structured Outputs parsing and backoff with a fake Responses API.
2. Add PostgreSQL schedules, generation jobs, leased processing and a per-workspace UTC daily attempt budget.
3. Expose manual generation and administrator controls for daily schedules. Surface job status and intended publication time.
4. Run the worker against a fake OpenAI endpoint in Compose. Verify tenant isolation, scheduled occurrence deduplication and one draft per successful job.

Threads account binding and publication follow in the publishing stage.
