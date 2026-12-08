"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "../../lib/auth-client";

type Fields = Record<string, string>;
type Result = { error?: { message?: string } | null };

function Form({ children, label, action, onError }: {
  children: ReactNode;
  label: string;
  action: (fields: Fields) => Promise<void>;
  onError: (error: string) => void;
}) {
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget)) as Fields;
    setPending(true);
    onError("");
    try {
      await action(fields);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Не удалось выполнить действие");
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit}><fieldset disabled={pending}>{children}<button type="submit" className={children ? "form-primary" : "form-secondary"}>{pending ? "Подождите…" : label}</button></fieldset></form>;
}

function check(result: Result) {
  if (result.error) throw new Error(result.error.message || "Не удалось выполнить действие");
}

function Email() {
  return <label>Электронная почта <input name="email" type="email" autoComplete="email" required /></label>;
}

function Password({ registration = false }: { registration?: boolean }) {
  return <label>Пароль <input name="password" type="password" autoComplete={registration ? "new-password" : "current-password"} minLength={registration ? 12 : undefined} required /></label>;
}

export function Account({ invitation }: { invitation?: string }) {
  const session = authClient.useSession();
  const organizations = authClient.useListOrganizations();
  const active = authClient.useActiveOrganization();
  const activeId = active.data?.id;
  const membership = active.data?.members.find((member) => member.userId === session.data?.user.id);
  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] }>();
  const callbackURL = invitation ? `/account?invitation=${encodeURIComponent(invitation)}` : "/account";
  const form = (label: string, action: (fields: Fields) => Promise<void>, children?: ReactNode) =>
    <Form key={label} label={label} action={action} onError={setError}>{children}</Form>;
  const code = <label>Код <input name="code" autoComplete="one-time-code" required /></label>;

  const heading = session.data || session.isPending ? "Учётная запись" :
    { login: "Войти в редакцию", register: "Создать учётную запись", verify: "Подтвердить вход" }[mode];
  function changeMode(nextMode: typeof mode) {
    setError("");
    setNotice("");
    setMode(nextMode);
  }

  return <main id="main-content" className={session.data ? "frame account account-signed-in" : "frame account"} tabIndex={-1}>
    <div className="account-heading">
      <h1>{heading}</h1>
      {!session.isPending && !session.data && mode === "login" && <p>Войдите, чтобы открыть своё рабочее пространство.</p>}
    </div>
    {error && <p className="feedback feedback-error" role="alert">{error}</p>}
    {notice && <p className="feedback" role="status">{notice}</p>}
    {session.isPending ? <p role="status">Загрузка…</p> : !session.data ? <div className="account-card">
      {mode === "login" && <>
        {form("Войти", async ({ email, password }) => {
          const result = await authClient.signIn.email({ email, password });
          check(result);
          if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) setMode("verify");
        }, <><Email /><Password /></>)}
        {form("Войти с Passkey", async () => check(await authClient.signIn.passkey()))}
        <button type="button" className="text-button" onClick={() => changeMode("register")}>Создать учётную запись</button>
      </>}
      {mode === "register" && <>
        {form("Зарегистрироваться", async ({ name, email, password }) => {
          check(await authClient.signUp.email({ name, email, password, callbackURL }));
          setNotice("Проверьте почту и подтвердите адрес.");
          setMode("login");
        }, <><label>Имя <input name="name" autoComplete="name" required /></label><Email /><Password registration /></>)}
        <button type="button" className="text-button" onClick={() => changeMode("login")}>Вернуться ко входу</button>
      </>}
      {mode === "verify" && <>
        {form("Подтвердить TOTP", async ({ code }) => check(await authClient.twoFactor.verifyTotp({ code })), code)}
        {form("Использовать резервный код", async ({ code }) => check(await authClient.twoFactor.verifyBackupCode({ code })), code)}
      </>}
    </div> : <>
      <div className="profile-bar">
        <p>{session.data.user.email}</p>
        <Link className="nav-account" href="/posts">Перейти к постам</Link>
        {form("Выйти", async () => {
          check(await authClient.signOut());
          setSetup(undefined);
          setMode("login");
        })}
      </div>
      <div className="account-grid">
        <section className="account-card" aria-labelledby="workspaces-title">
          <h2 id="workspaces-title">Рабочие пространства</h2>
          {invitation && form("Принять приглашение", async () => {
            check(await authClient.organization.acceptInvitation({ invitationId: invitation }));
            window.history.replaceState(null, "", "/account");
            setNotice("Приглашение принято.");
          })}
          <ul className="workspace-list">{organizations.data?.map((organization) =>
            <li key={organization.id}>
              {active.data?.id === organization.id ? <strong aria-current="true">{organization.name} <small>Активное</small></strong> :
                form(organization.name, async () => check(await authClient.organization.setActive({ organizationId: organization.id })))}
            </li>)}</ul>
          {form("Создать пространство", async ({ name, slug }) => {
            const result = await authClient.organization.create({ name, slug });
            check(result);
            if (result.data) check(await authClient.organization.setActive({ organizationId: result.data.id }));
          }, <><label>Название <input name="name" required maxLength={100} /></label><label>Идентификатор <input name="slug" required pattern="[a-z0-9\-]+" maxLength={64} /></label></>)}
          {activeId && (membership?.role === "owner" || membership?.role === "admin") && form("Пригласить участника", async ({ email, role }) => {
            if (role !== "admin" && role !== "member") throw new Error("Недопустимая роль");
            check(await authClient.organization.inviteMember({ email, role, organizationId: activeId }));
            setNotice("Приглашение отправлено.");
          }, <><Email /><label>Роль <select name="role"><option value="member">Пользователь</option><option value="admin">Администратор</option></select></label></>)}
        </section>
        <section className="account-card" aria-labelledby="security-title">
          <h2 id="security-title">Безопасность</h2>
          {form("Добавить Passkey", async () => {
            check(await authClient.passkey.addPasskey());
            setNotice("Ключ доступа добавлен.");
          })}
          {!session.data.user.twoFactorEnabled && !setup && form("Настроить TOTP", async ({ password }) => {
            const result = await authClient.twoFactor.enable({ password });
            check(result);
            if (result.data?.method === "totp") setSetup(result.data);
          }, <Password />)}
          {setup && <>
            <p>Добавьте ключ в приложение-аутентификатор и сохраните резервные коды.</p>
            <p><code>{new URL(setup.totpURI).searchParams.get("secret")}</code></p>
            <ul>{setup.backupCodes.map((backupCode) => <li key={backupCode}><code>{backupCode}</code></li>)}</ul>
            {form("Включить TOTP", async ({ code }) => {
              check(await authClient.twoFactor.verifyTotp({ code }));
              setSetup(undefined);
              setNotice("TOTP включён.");
            }, code)}
          </>}
          {session.data.user.twoFactorEnabled && form("Отключить TOTP", async ({ password }) => {
            check(await authClient.twoFactor.disable({ password }));
            setNotice("TOTP отключён.");
          }, <Password />)}
        </section>
      </div>
    </>}
  </main>;
}
