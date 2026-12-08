import assert from "node:assert/strict";
import test from "node:test";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createAuthMailer } from "../lib/auth-mail.mjs";

const postbox = {
  EMAIL_TRANSPORT: "postbox",
  SMTP_FROM: "sender@example.test",
  POSTBOX_ACCESS_KEY_ID: "test-access-key",
  POSTBOX_SECRET_ACCESS_KEY: "test-secret",
};

test("Postbox sends a UTF-8 message via SESv2 without SMTP_URL", async (t) => {
  const send = t.mock.method(SESv2Client.prototype, "send", async function (command, options) {
    const endpoint = await this.config.endpoint();
    assert.equal(endpoint.hostname, "postbox.cloud.yandex.net");
    assert.equal(endpoint.protocol, "https:");
    assert.equal(await this.config.region(), "ru-central1");
    const { accessKeyId, secretAccessKey } = await this.config.credentials();
    assert.equal(accessKeyId, postbox.POSTBOX_ACCESS_KEY_ID);
    assert.equal(secretAccessKey, postbox.POSTBOX_SECRET_ACCESS_KEY);
    assert.ok(command instanceof SendEmailCommand);
    assert.deepEqual(command.input, {
      FromEmailAddress: postbox.SMTP_FROM,
      Destination: { ToAddresses: ["recipient@example.test"] },
      Content: {
        Simple: {
          Subject: { Data: "Подтверждение адреса", Charset: "UTF-8" },
          Body: { Text: { Data: "https://example.test/verify", Charset: "UTF-8" } },
        },
      },
    });
    assert.ok(options.abortSignal instanceof AbortSignal);
    return { MessageId: "test-message" };
  });
  await createAuthMailer(postbox)("recipient@example.test", "Подтверждение адреса", "https://example.test/verify");
  assert.equal(send.mock.callCount(), 1);
});

test("Postbox failures do not expose provider error details", async (t) => {
  t.mock.method(SESv2Client.prototype, "send", async () => {
    throw new Error("private provider error");
  });
  await assert.rejects(
    createAuthMailer(postbox)("recipient@example.test", "Subject", "Body"),
    (error) => {
      assert.equal(error.message, "Email delivery failed");
      assert.equal(error.cause, undefined);
      return true;
    },
  );
});

test("existing SMTP settings still work with the default transport", () => {
  assert.equal(typeof createAuthMailer({
    SMTP_FROM: postbox.SMTP_FROM,
    SMTP_URL: "smtp://mail:1025",
  }), "function");
  assert.throws(() => createAuthMailer({ SMTP_FROM: postbox.SMTP_FROM }), /Missing environment variable SMTP_URL/);
});

test("missing Postbox credentials and unknown transports fail explicitly", () => {
  assert.throws(
    () => createAuthMailer({ ...postbox, POSTBOX_SECRET_ACCESS_KEY: "" }),
    /Missing environment variable POSTBOX_SECRET_ACCESS_KEY/,
  );
  assert.throws(
    () => createAuthMailer({ ...postbox, EMAIL_TRANSPORT: "other" }),
    /EMAIL_TRANSPORT must be smtp or postbox/,
  );
});
