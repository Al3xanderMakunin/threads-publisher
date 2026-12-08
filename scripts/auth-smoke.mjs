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
