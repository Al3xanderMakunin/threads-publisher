"use client";

import { useEffect, useState, type FormEvent } from "react";

type Schedule = {
  id: string;
  brief: string;
  localTime: string;
  timeZone: string;
  leadMinutes: number;
  nextSlot: string;
};

type Job = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  publishAt: string | null;
  errorCode: string | null;
};

type State = { schedules: Schedule[]; jobs: Job[]; canManage: boolean };
const jobStatus = { queued: "В очереди", running: "Генерируется", done: "Черновик создан", failed: "Ошибка" };
const errors: Record<string, string> = {
  provider_unreachable: "OpenAI недоступен",
  provider_busy: "OpenAI перегружен",
  provider_rejected: "OpenAI отклонил запрос",
  invalid_draft: "OpenAI не вернул допустимый текст",
  attempts_exhausted: "Попытки исчерпаны",
};

function datetime(value: string) {
  return new Date(value).toLocaleString("ru-RU");
}

export function Generation({ workspace, onDraftsChanged }: {
  workspace: string;
  onDraftsChanged: () => Promise<void>;
}) {
  const path = `/api/generation/${encodeURIComponent(workspace)}`;
  const [state, setState] = useState<State>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh(signal?: AbortSignal) {
    const response = await fetch(path, { signal, cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить генерацию.");
    const data: State = await response.json();
    if (!signal?.aborted) setState(data);
  }

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [path]);

  async function change(command?: Record<string, unknown>) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      if (command) {
        const response = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || "Не удалось сохранить изменения.");
        }
        setNotice(command.action === "generate" ? "Задание добавлено в очередь." : "Расписание обновлено.");
      }
      await refresh();
      if (!command) await onDraftsChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не удалось выполнить действие.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, scheduled: boolean) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const brief = fields.get("brief");
    void change(scheduled ? {
      action: "create-schedule",
      brief,
      localTime: fields.get("localTime"),
      timeZone: fields.get("timeZone"),
      leadMinutes: Number(fields.get("leadMinutes")),
    } : { action: "generate", brief });
  }

  return (
    <section aria-labelledby="generation-title">
      <h2 id="generation-title">Генерация черновиков</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {state && <>
        <form onSubmit={(event) => submit(event, false)}>
          <label>Задание для OpenAI<br /><textarea name="brief" maxLength={4000} rows={4} required /></label>
          <div><button disabled={busy}>Поставить в очередь</button></div>
        </form>
        <h3>Ежедневные расписания</h3>
        {state.canManage && (
          <form onSubmit={(event) => submit(event, true)}>
            <label>Задание для расписания<br /><textarea name="brief" maxLength={4000} rows={4} required /></label>
            <div><label>Время публикации <input name="localTime" type="time" required /></label></div>
            <div><label>Часовой пояс IANA <input name="timeZone" placeholder="Asia/Tbilisi" required /></label></div>
            <div><label>Генерировать за минут <input name="leadMinutes" type="number" min={1} max={720} defaultValue={60} required /></label></div>
            <button disabled={busy}>Добавить расписание</button>
          </form>
        )}
        {state.schedules.length === 0 ? <p>Активных расписаний нет.</p> : (
          <ul>{state.schedules.map((schedule) => <li key={schedule.id}>
            {schedule.localTime} · {schedule.timeZone} · за {schedule.leadMinutes} мин.
            <p>{schedule.brief}</p>
            {state.canManage && <button disabled={busy} onClick={() => void change({
              action: "disable-schedule", id: schedule.id,
            })}>Отключить расписание</button>}
          </li>)}</ul>
        )}
        <h3>Последние задания</h3>
        {state.jobs.length === 0 ? <p>Заданий пока нет.</p> : (
          <ul>{state.jobs.map((job) => <li key={job.id}>
            {jobStatus[job.status]}
            {job.errorCode && errors[job.errorCode] ? ` · ${errors[job.errorCode]}` : ""}
            {job.publishAt ? ` · слот ${datetime(job.publishAt)}` : ""}
          </li>)}</ul>
        )}
      </>}
      <button disabled={busy} onClick={() => void change()}>Обновить задания и черновики</button>
    </section>
  );
}
