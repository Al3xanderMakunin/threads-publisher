import { betterAuth } from "better-auth";
import { organization, twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { Pool } from "pg";
import { createTransport } from "nodemailer";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function createAuth() {
  const origin = new URL(required("BETTER_AUTH_URL"));
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "localhost")) {
    throw new Error("BETTER_AUTH_URL must use HTTPS or HTTP on localhost");
  }

  const mail = createTransport(required("SMTP_URL"));
  const from = required("SMTP_FROM");
  const send = async (to: string, subject: string, url: string) => {
    try {
      await mail.sendMail({ from, to, subject, text: url });
    } catch {
      throw new Error("Email delivery failed");
    }
  };

  return betterAuth({
    appName: "Threads Publisher",
    baseURL: origin.origin,
    secret: required("BETTER_AUTH_SECRET"),
    database: new Pool({ connectionString: required("DATABASE_URL") }),
    rateLimit: { enabled: true, storage: "database" },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user, url }) => send(user.email, "Подтверждение адреса", url),
    },
    plugins: [
      organization({
        requireEmailVerificationOnInvitation: true,
        sendInvitationEmail: ({ id, email }) => {
          const url = new URL("/account", origin);
          url.searchParams.set("invitation", id);
          return send(email, "Приглашение в рабочее пространство", url.href);
        },
      }),
      twoFactor(),
      passkey({ rpID: origin.hostname, rpName: "Threads Publisher", origin: origin.origin }),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  return instance ??= createAuth();
}
