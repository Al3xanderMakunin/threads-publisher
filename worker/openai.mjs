class GenerationError extends Error {
  constructor(code, retryable = false, retryAfter = 0) {
    super(code);
    this.retryable = retryable;
    this.retryAfter = retryAfter;
  }
}

function retryDelay(header) {
  if (!header) return 0;
  const seconds = /^\d+(?:\.\d+)?$/.test(header)
    ? Number(header)
    : (Date.parse(header) - Date.now()) / 1000;
  return Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
}

export async function generateDraft({ brief, apiKey, model, fetcher = fetch }) {
  let response;
  let payload;
  try {
    response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model,
        input: brief,
        instructions: "Write one Threads post in the language requested or used in the brief. Return plain text at most 500 characters, without surrounding quotation marks. Do not invent facts.",
        store: false,
        max_output_tokens: 1024,
        text: { format: {
          type: "json_schema",
          name: "threads_draft",
          strict: true,
          schema: {
            type: "object",
            properties: { text: { type: "string" } },
            required: ["text"],
            additionalProperties: false,
          },
        } },
      }),
    });
    payload = await response.json().catch(() => null);
  } catch {
    throw new GenerationError("provider_unreachable", true);
  }

  if (!response.ok) {
    const retryable = response.status === 408 || response.status === 409 || response.status >= 500 ||
      (response.status === 429 && payload?.error?.code !== "insufficient_quota");
    throw new GenerationError(retryable ? "provider_busy" : "provider_rejected", retryable,
      retryDelay(response.headers.get("retry-after")));
  }

  try {
    if (payload?.status !== "completed") throw new Error();
    const contents = payload.output.filter((item) => item.type === "message").flatMap((item) => item.content);
    if (contents.some((item) => item.type === "refusal")) throw new Error();
    const result = JSON.parse(contents.filter((item) => item.type === "output_text").map((item) => item.text).join(""));
    const text = result.text.trim().toWellFormed();
    if (!text || text.includes("\0") || [...text].length > 500) throw new Error();
    return text;
  } catch {
    throw new GenerationError("invalid_draft");
  }
}
