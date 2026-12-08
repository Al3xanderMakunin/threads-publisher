"use client";

import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "../../lib/auth-client";
import { Generation } from "./generation";

type Revision = {
  revision: number;
  text: string;
  decision: "approved" | "rejected" | null;
};
type Post = {
  postId: string;
  revisions: Revision[];
  previews: { id: string; revision: number; expiresAt: string }[];
};
type Command = Record<string, string | number>;
type Mutation = (command: Command) => Promise<{ path?: string; previewId?: string; postId?: string; revoked?: boolean }>;

const decisions = { approved: "Одобрен", rejected: "Отклонён" };

function TextForm({ initial = "", label, onSubmit, busy }: {
  initial?: string;
  label: string;
  onSubmit: (text: string) => Promise<unknown>;
  busy: boolean;
}) {
  const [text, setText] = useState(initial);
  const length = [...text.trim()].length;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await onSubmit(text);
    if (result && !initial) setText("");
  }

  return (
    <form onSubmit={submit}>
      <label>Текст поста<br />
        <textarea rows={5} value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} required />
      </label>
      <div aria-live="polite">{length} / 500</div>
      <button disabled={busy || length === 0 || length > 500}>{label}</button>
    </form>
  );
}

function PostCard({ post, mutate, busy }: { post: Post; mutate: Mutation; busy: boolean }) {
  const current = post.revisions[0];
  const [preview, setPreview] = useState<{ href: string; id: string }>();
  async function share(revision: number) {
    const response = await mutate({ action: "share", postId: post.postId, revision });
    if (response.path && response.previewId) {
      setPreview({ href: new URL(response.path, window.location.origin).href, id: response.previewId });
    }
  }

  return (
    <article>
      <h3>Версия {current.revision} · {current.decision ? decisions[current.decision] : "На проверке"}</h3>
      <TextForm
        key={current.revision}
        initial={current.text}
        label="Сохранить новую версию"
        busy={busy}
        onSubmit={(text) => mutate({ action: "edit", postId: post.postId, revision: current.revision, text })}
      />
      <button disabled={busy} onClick={() => void mutate({ action: "review", postId: post.postId, revision: current.revision, decision: "approved" })}>Одобрить</button>
      <button disabled={busy} onClick={() => void mutate({ action: "review", postId: post.postId, revision: current.revision, decision: "rejected" })}>Отклонить</button>
      <button disabled={busy} onClick={() => void share(current.revision)}>Создать ссылку предпросмотра</button>
      {preview && (
        <p><label>Ссылка предпросмотра <input readOnly value={preview.href} onFocus={(event) => event.target.select()} /></label></p>
      )}
      {post.previews.length > 0 && (
        <ul>
          {post.previews.map((link) => (
            <li key={link.id}>
              Версия {link.revision}, до {new Date(link.expiresAt).toLocaleString("ru-RU")}{" "}
              <button disabled={busy} onClick={async () => {
                const result = await mutate({ action: "revoke", postId: post.postId, previewId: link.id });
                if (result.revoked && preview?.id === link.id) setPreview(undefined);
              }}>Отозвать ссылку</button>
            </li>
          ))}
        </ul>
      )}
      {post.revisions.length > 1 && (
        <details>
          <summary>История версий</summary>
          <ol reversed>
            {post.revisions.slice(1).map((revision) => (
              <li key={revision.revision}>
                <strong>Версия {revision.revision} · {revision.decision ? decisions[revision.decision] : "Без решения"}</strong>
                <p style={{ whiteSpace: "pre-wrap" }}>{revision.text}</p>
                <button disabled={busy} onClick={() => void share(revision.revision)}>Создать ссылку предпросмотра версии {revision.revision}</button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </article>
  );
}

async function request(path: string, command?: Command, signal?: AbortSignal) {
  const response = await fetch(path, command ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  } : { signal, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Не удалось выполнить действие.");
  return data;
}

function WorkspaceEditor({ workspace }: { workspace: string }) {
  const path = `/api/editorial/${encodeURIComponent(workspace)}`;
  const [posts, setPosts] = useState<Post[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request(path, undefined, controller.signal)
      .then((data) => setPosts(data.posts))
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [path]);

  const mutate: Mutation = async (command) => {
    setBusy(true);
    setError("");
    try {
      const result = await request(path, command);
      setPosts((await request(path)).posts);
      return result;
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось выполнить действие.");
      return {};
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {posts && <>
        <h2>Новый черновик</h2>
        <TextForm label="Создать черновик" busy={busy} onSubmit={async (text) => {
          const result = await mutate({ action: "create", text });
          return result.postId;
        }} />
        <Generation workspace={workspace} onDraftsChanged={async () => setPosts((await request(path)).posts)} />
        <h2>Посты</h2>
        {posts.length === 0 && <p>Черновиков пока нет.</p>}
        {posts.map((post) => <PostCard key={post.postId} post={post} mutate={mutate} busy={busy} />)}
      </>}
    </>
  );
}

export function Editor() {
  const session = authClient.useSession();
  const organizations = authClient.useListOrganizations();
  const [selection, setSelection] = useState<string>();
  const workspaces = organizations.data ?? [];
  const workspace = workspaces.find((item) => item.id === (selection ?? session.data?.session.activeOrganizationId))
    ?? workspaces[0];
  return (
    <main>
      <nav><a href="/account">Учётная запись</a></nav>
      <h1>Посты</h1>
      {session.isPending || (session.data && organizations.isPending) ? <p>Загрузка…</p>
        : !session.data ? <p><a href="/account">Войдите, чтобы работать с черновиками</a></p>
        : organizations.error ? <p role="alert">Не удалось загрузить рабочие пространства.</p>
        : workspace ? <>
          <label>Рабочее пространство{" "}
            <select value={workspace.id} onChange={(event) => setSelection(event.target.value)}>
              {workspaces.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <WorkspaceEditor key={workspace.id} workspace={workspace.id} />
        </> : <p><a href="/account">Создайте рабочее пространство</a></p>}
    </main>
  );
}
