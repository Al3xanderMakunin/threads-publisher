import assert from "node:assert/strict";
import { test } from "node:test";
import { generateDraft } from "../worker/openai.mjs";

const response = (body, init) => new Response(JSON.stringify(body), init);

test("uses Structured Outputs and returns a validated draft", async () => {
  const generate = await generateDraft({
    brief: "Say hello",
    apiKey: "example",
    model: "gpt-5-mini",
    fetcher: async (url, request) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(request.body);
      assert.equal(body.store, false);
      assert.equal(body.text.format.type, "json_schema");
      assert.equal(body.text.format.strict, true);
      return response({ status: "completed", output: [
        { type: "reasoning" },
        { type: "message", content: [{ type: "output_text", text: '{"text":"Hello!"}' }] },
      ] });
    },
  });
  assert.equal(generate, "Hello!");
});

test("distinguishes permanent quota errors from retryable throttling", async () => {
  const options = { brief: "Hello", apiKey: "example", model: "gpt-5-mini" };
  await assert.rejects(generateDraft({
    ...options, fetcher: async () => response({}, { status: 429, headers: { "Retry-After": "42" } }),
  }), (error) => error.retryable && error.retryAfter === 42);
  await assert.rejects(generateDraft({
    ...options, fetcher: async () => response({ error: { code: "insufficient_quota" } }, { status: 429 }),
  }), (error) => error.retryable === false);
});

test("rejects refusals, incomplete responses, and text exceeding 500 characters", async () => {
  for (const body of [
    { status: "incomplete", output: [] },
    { status: "completed", output: [{ type: "message", content: [{ type: "refusal" }] }] },
    { status: "completed", output: [{ type: "message", content: [
      { type: "output_text", text: JSON.stringify({ text: "😃".repeat(501) }) },
    ] }] },
  ]) {
    await assert.rejects(generateDraft({
      brief: "Hello", apiKey: "example", model: "gpt-5-mini", fetcher: async () => response(body),
    }), (error) => error.retryable === false);
  }
});
