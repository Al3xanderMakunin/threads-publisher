import assert from "node:assert/strict";

const origin = process.env.SMOKE_ORIGIN || "http://localhost:3000";
const mailOrigin = process.env.SMOKE_MAIL_ORIGIN || "http://localhost:8025";
const password = "only-for-this-isolated-ci-test";

async function request(path, body, cookie) {
  return fetch(new URL(`/api/auth/${path}`, origin), {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      ...(body && { "Content-Type": "application/json" }),
      ...(cookie && { Cookie: cookie }),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
}

async function verifiedSession(name, checkUnverified = false) {
  const email = `${name}@example.test`;
  const signup = await request("sign-up/email", { name, email, password, callbackURL: "/account" });
  assert.ok(signup.ok, `Signup failed with ${signup.status}`);
  if (checkUnverified) {
    assert.equal((await request("sign-in/email", { email, password })).status, 403);
  }

  const mailbox = await fetch(new URL("/api/v1/messages", mailOrigin));
  assert.ok(mailbox.ok);
  const { messages } = await mailbox.json();
  const entry = messages.find((message) => message.To.some(({ Address }) => Address === email));
  assert.ok(entry, "Expected a verification email");
  const message = await fetch(new URL(`/api/v1/message/${entry.ID}`, mailOrigin));
  assert.ok(message.ok);
  const url = new URL((await message.json()).Text.trim());
  assert.equal(url.origin, origin);
  const verification = await fetch(url, { redirect: "manual" });
  assert.equal(verification.status, 302);
  assert.equal(new URL(verification.headers.get("location"), origin).pathname, "/account");

  const login = await request("sign-in/email", { email, password });
  assert.ok(login.ok, `Login failed with ${login.status}`);
  const cookie = login.headers.getSetCookie()
    .map((header) => header.split(";", 1)[0]).join("; ");
  assert.ok(cookie);
  return cookie;
}

const first = await verifiedSession("first", true);
const second = await verifiedSession("second");
const create = await request("organization/create", { name: "First", slug: "first" }, first);
assert.ok(create.ok);
const organization = await create.json();
assert.ok(organization.id);

const list = await request("organization/list", undefined, second);
assert.ok(list.ok);
assert.deepEqual(await list.json(), []);
assert.equal((await request("organization/set-active", { organizationId: organization.id }, second)).status, 403);
const invite = await request("organization/invite-member", {
  organizationId: organization.id,
  email: "guest@example.test",
  role: "member",
}, second);
assert.ok([400, 403].includes(invite.status), `Expected invitation denial, received ${invite.status}`);

const editorialPath = `/api/editorial/${organization.id}`;
async function editorial(cookie, command) {
  return fetch(new URL(editorialPath, origin), {
    method: command ? "POST" : "GET",
    headers: {
      Origin: origin,
      Cookie: cookie,
      ...(command && { "Content-Type": "application/json" }),
    },
    body: command ? JSON.stringify(command) : undefined,
  });
}

const draft = await editorial(first, { action: "create", text: "Первый черновик" });
assert.equal(draft.status, 201);
const { postId } = await draft.json();
assert.equal((await editorial(second)).status, 404);
assert.equal((await editorial(second, { action: "edit", postId, revision: 1, text: "Foreign" })).status, 404);

const approved = await editorial(first, { action: "review", postId, revision: 1, decision: "approved" });
assert.ok(approved.ok);
const shared = await editorial(first, { action: "share", postId, revision: 1 });
assert.equal(shared.status, 201);
const { previewId, path } = await shared.json();

const edit = await editorial(first, { action: "edit", postId, revision: 1, text: "Вторая версия" });
assert.ok(edit.ok);
const stale = await editorial(first, { action: "review", postId, revision: 1, decision: "approved" });
assert.equal(stale.status, 409);
const drafts = await (await editorial(first)).json();
assert.equal(drafts.posts[0].revisions[0].decision, null);
assert.equal(drafts.posts[0].revisions[1].decision, "approved");

const preview = await fetch(new URL(path, origin));
assert.equal(await preview.text(), "Первый черновик");
assert.equal(preview.headers.get("cache-control"), "private, no-store");
assert.match(preview.headers.get("x-robots-tag"), /noindex/);

assert.ok((await editorial(first, { action: "revoke", postId, previewId })).ok);
assert.equal((await fetch(new URL(path, origin))).status, 404);

assert.equal((await fetch(new URL(editorialPath, origin))).status, 401);
assert.equal((await editorial(first, { action: "create", text: "x".repeat(501) })).status, 400);
assert.ok((await editorial(first, { action: "review", postId, revision: 2, decision: "rejected" })).ok);
const rejected = await (await editorial(first)).json();
assert.equal(rejected.posts[0].revisions[0].decision, "rejected");

const generationPath = new URL(`/api/generation/${organization.id}`, origin);
async function generation(cookie, command) {
  return fetch(generationPath, {
    method: command ? "POST" : "GET",
    headers: { Origin: origin, Cookie: cookie, ...(command && { "Content-Type": "application/json" }) },
    body: command ? JSON.stringify(command) : undefined,
  });
}
assert.equal((await generation(second)).status, 404);
assert.equal((await generation(second, { action: "generate", brief: "Foreign" })).status, 404);
assert.equal((await generation(first, { action: "generate", brief: "Manual smoke draft" })).status, 200);
const daily = { action: "create-schedule", brief: "Scheduled smoke draft", localTime: "08:00", timeZone: "Europe/Berlin", leadMinutes: 60 };
assert.equal((await generation(first, { ...daily, timeZone: "Europe/Invalid" })).status, 400);
assert.equal((await generation(first, daily)).status, 200);
assert.equal((await generation(first, daily)).status, 409);
const { schedules, jobs, canManage } = await (await generation(first)).json();
assert.equal(canManage, true);
assert.equal(schedules.length, 1);
assert.equal(jobs[0].status, "queued");
