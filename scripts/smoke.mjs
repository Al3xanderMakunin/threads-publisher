import assert from "node:assert/strict";

const origin = process.env.SMOKE_ORIGIN || "http://localhost:3000";
const home = await fetch(new URL("/", origin));
assert.equal(home.status, 200);
assert.match(await home.text(), /Threads Publisher/);

const health = await fetch(new URL("/api/health", origin));
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { status: "ok" });
