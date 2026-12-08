import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createTransport } from "nodemailer";

/** @param {NodeJS.ProcessEnv} env */
export function createAuthMailer(env = process.env) {
  /** @param {string} name */
  function required(name) {
    const value = env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  }

  const transport = env.EMAIL_TRANSPORT || "smtp";
  const from = required("SMTP_FROM");
  /** @type {(to: string, subject: string, text: string) => Promise<unknown>} */
  let send;
  if (transport === "smtp") {
    const smtp = createTransport(required("SMTP_URL"));
    send = (to, subject, text) => smtp.sendMail({ from, to, subject, text });
  } else if (transport === "postbox") {
    const client = new SESv2Client({
      endpoint: "https://postbox.cloud.yandex.net",
      region: "ru-central1",
      credentials: {
        accessKeyId: required("POSTBOX_ACCESS_KEY_ID"),
        secretAccessKey: required("POSTBOX_SECRET_ACCESS_KEY"),
      },
      maxAttempts: 1,
    });
    send = (to, subject, text) => client.send(new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: "UTF-8" },
          Body: { Text: { Data: text, Charset: "UTF-8" } },
        },
      },
    }), { abortSignal: AbortSignal.timeout(10000) });
  } else {
    throw new Error("EMAIL_TRANSPORT must be smtp or postbox");
  }

  /** @type {(to: string, subject: string, text: string) => Promise<void>} */
  const sendEmail = async (to, subject, text) => {
    try {
      await send(to, subject, text);
    } catch {
      throw new Error("Email delivery failed");
    }
  };

  return sendEmail;
}
