"use client";

import { KINDS, kindStyle, type Kind } from "@/lib/event-kinds";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { CalendarOff, CATEGORY, DayOrWeek, Empty, Heading, More, post, Row } from "@/components/Lists";
import type { TodayCalendar, TodayEvent } from "@/lib/calendar";
import type { TaskView } from "@/lib/meetings-tasks";

interface PendingMail { id: string; account: string; from: string; subject: string; at: string; link: string }
interface Mail { threads: PendingMail[]; failed: string[] }

const SHOWN = 5;            // rows per list before linking to the full page
const OLD_WITHOUT_DATE = 14; // days

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const days = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

// By the time in Madrid: morning from 6 to 13, afternoon to 20, and night.
function greeting(now: number): [text: string, emoji: string] {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h >= 6 && h < 13 ? ["Buenos días", "☀️"] : h >= 13 && h < 20 ? ["Buenas tardes", "🌤️"] : ["Buenas noches", "🌙"];
}

export default function TodayPage() {
  const [tasks, setTasks] = useState<TaskView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set()); // ticked on this page, still shown crossed out
  const [calendar, setCalendar] = useState<TodayCalendar | null>(null);
  const [mail, setMail] = useState<Mail | "error" | null>(null);
  const [now, setNow] = useState<number | null>(null);

  const loadTasks = useCallback(async () => {
    const res = await fetch("/api/tasks/list", { cache: "no-store" }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; } // session expired: sign in again
    if (!res?.ok) { setFailed(true); return; }
    const data = await res.json();
    setFailed(false);
    setChecked(new Set());
    setTasks(data.open ?? []);
  }, []);

  useEffect(() => {
    const loadCalendar = () => fetch("/api/today/calendar", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setCalendar).catch(() => setCalendar({ status: "error", events: [] }));
    const loadMail = () => fetch("/api/today/mail", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setMail).catch(() => setMail("error"));
    let mailAt = 0;
    const load = () => {
      setNow(Date.now());
      loadTasks();
      loadCalendar();
      // Reading every inbox is slow: at most every ten minutes.
      if (Date.now() - mailAt > 600_000) { mailAt = Date.now(); loadMail(); }
    };
    load();
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    const clock = setInterval(() => setNow(Date.now()), 60_000); // the greeting changes with the page open
    return () => { document.removeEventListener("visibilitychange", onVisible); clearInterval(clock); };
  }, [loadTasks]);

  async function toggle(t: TaskView) {
    const done = !checked.has(t.task_id);
    const mark = (on: boolean) => setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(t.task_id); else next.delete(t.task_id);
      return next;
    });
    mark(done);
    const res = await post("/api/tasks/toggle", { taskId: t.task_id, done }).catch(() => null);
    if (!res?.ok) { mark(!done); alert("No se ha podido guardar. Vuelve a intentarlo."); }
  }

  const due = (tasks ?? []).filter((t) => t.days_until_due === 0);
  const late = (tasks ?? []).filter((t) => t.is_overdue || (!t.due_date && t.age_days >= OLD_WITHOUT_DATE))
    .sort((a, b) => Number(b.is_overdue) - Number(a.is_overdue) || (a.days_until_due ?? 0) - (b.days_until_due ?? 0) || b.age_days - a.age_days);
  const dueLeft = due.filter((t) => !checked.has(t.task_id)).length;
  const lateLeft = late.filter((t) => !checked.has(t.task_id)).length;
  const hello = now === null ? null : greeting(now);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 flex-[1_1_26rem]">
          <p className="mb-1.5 min-h-6 text-[15px] text-gray-600">
            {now !== null && capital(new Date(now).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }))}
          </p>
          <h1 className="min-h-[1.12em] text-balance font-serif text-[32px] leading-[1.12] tracking-tight text-gray-900 md:text-[46px]">
            {hello && <>{hello[0]}, Laura<span aria-hidden="true" className="ml-[0.3em] text-[0.78em]">{hello[1]}</span></>}
          </h1>
        </div>
        <div className="flex w-full flex-col gap-4 sm:w-72 sm:items-end">
          <DayOrWeek />
          <QuickTask onSaved={loadTasks} />
        </div>
      </header>

      <div className="mb-10 grid gap-x-13 gap-y-3.5 lg:grid-cols-[1.15fr_1fr]">
        <Summary href="/mail" icon="mail" {...mailSummary(mail, now)} />
        <Summary href="/tasks" icon="check" {...taskSummary(tasks && dueLeft, lateLeft, failed)} />
      </div>

      <div className="grid gap-x-13 gap-y-9 lg:grid-cols-[1.15fr_1fr]">
        <section className="min-w-0">
          <Heading title="Tu día" note={calendar?.status === "ok" ? "Google Calendar" : undefined} />
          <Day calendar={calendar} now={now} />
        </section>

        <div className="flex min-w-0 flex-col gap-8">
          <section>
            <Heading title="Vence hoy" note={due.length ? (dueLeft ? `${dueLeft === 1 ? "Queda" : "Quedan"} ${dueLeft}` : "Todo hecho") : undefined} />
            {tasks === null ? <Empty>{failed ? "No se ha podido cargar." : "Cargando…"}</Empty>
              : due.length === 0 ? <Empty>Nada para hoy.</Empty>
              : due.map((t) => (
                <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} meta={CATEGORY[t.category ?? ""] ?? t.category ?? "OPS"} />
              ))}
          </section>

          {late.length > 0 && (
            <section>
              <Heading title="Se está quedando atrás" />
              {late.slice(0, SHOWN).map((t) => (
                <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} late
                  meta={t.is_overdue ? `${days(-t.days_until_due!)} tarde` : `${days(t.age_days)} sin fecha`} />
              ))}
              {late.length > SHOWN && <More href="/tasks">Ver las {late.length} en Tareas</More>}
            </section>
          )}

          <section>
            <Heading title="Esperan tu respuesta" note={mail && mail !== "error" && mail.threads.length ? "Última semana" : undefined} />
            <MailList mail={mail} now={now} />
          </section>
        </div>
      </div>
    </div>
  );
}

// ── Lo pendiente, en dos números ────────────────────────────────────────────

interface SummaryText { n?: number; title: string; detail?: string }

function mailSummary(mail: Mail | "error" | null, now: number | null): SummaryText {
  if (mail === null || now === null) return { title: "Mirando tus buzones…" };
  if (mail === "error") return { title: "No se han podido leer tus buzones" };
  const n = mail.threads.length;
  if (!n) return { title: "Nada pendiente", detail: mail.failed.length ? "Falta algún buzón por leer" : "Nadie espera tu respuesta" };
  const age = Math.floor((now - Math.min(...mail.threads.map((m) => Date.parse(m.at)))) / 86_400_000);
  const when = age < 1 ? "de hoy" : `de hace ${days(age)}`;
  return n === 1 ? { n, title: "correo espera tu respuesta", detail: capital(when) } : { n, title: "correos esperan tu respuesta", detail: `El más antiguo, ${when}` };
}

function taskSummary(due: number | null, late: number, failed: boolean): SummaryText {
  if (due === null) return { title: failed ? "No he podido cargar tus tareas" : "Mirando tus tareas…" };
  const behind = late === 0 ? "Lo llevas todo al día"
    : `${due ? (late === 1 ? "Otra" : `Otras ${late}`) : late} se ${late === 1 ? "está" : "están"} quedando atrás`;
  return due ? { n: due, title: due === 1 ? "tarea vence hoy" : "tareas vencen hoy", detail: behind } : { title: "Nada vence hoy", detail: behind };
}

const Summary = ({ href, icon, n, title, detail }: SummaryText & { href: string; icon: React.ComponentProps<typeof Icon>["name"] }) => (
  <Link href={href} className="flex min-h-[76px] items-center gap-4 rounded-[18px] bg-indigo-50 px-5 py-4 hover:bg-indigo-100">
    {n !== undefined && <span className="min-w-7 font-serif text-[44px] lining-nums leading-none text-gray-900">{n}</span>}
    <span className="min-w-0 flex-1">
      <span className="block font-medium leading-snug text-gray-900">{title}</span>
      {detail && <span className="block text-sm text-gray-600">{detail}</span>}
    </span>
    <Icon name={icon} className="h-5 w-5 shrink-0 text-indigo-600" />
  </Link>
);

// ── Tu día ──────────────────────────────────────────────────────────────────

function Day({ calendar, now }: { calendar: TodayCalendar | null; now: number | null }) {
  if (!calendar || now === null) return <Empty>Cargando…</Empty>;
  if (calendar.status !== "ok") return <CalendarOff status={calendar.status} />;
  if (calendar.events.length === 0) return <Empty>No tienes nada en la agenda.</Empty>;
  const timed = calendar.events.filter((e) => !e.all_day);
  const lastEnd = timed.reduce<TodayEvent | null>((a, b) => (a && Date.parse(a.end) >= Date.parse(b.end) ? a : b), null);
  return (
    <>
      {calendar.events.filter((e) => e.all_day).map((e) => (
        <p key={e.id} className="border-t border-gray-200 py-3 text-[15px] text-gray-700">
          <Mark kind={e.kind} />{e.title}<span className="text-gray-500"> · todo el día</span>
        </p>
      ))}
      {timed.map((e) => <Event key={e.id} e={e} past={Date.parse(e.end) <= now} />)}
      {calendar.failed.length > 0 && <Empty>No he podido leer estos calendarios: {calendar.failed.join(", ")}.</Empty>}
      {lastEnd && (
        <div className="flex gap-5 border-t border-gray-200 py-4 text-gray-600">
          <span className="w-16 shrink-0 font-serif text-[25px] leading-none">{lastEnd.end_label}</span>
          <span className="pt-0.5 text-[15px]">Nada más en la agenda.</span>
        </div>
      )}
    </>
  );
}

// The colour of what the event is about; the personal ones also say so.
const Mark = ({ kind }: { kind: Kind }) => (
  <span title={KINDS[kind].name} style={kindStyle(kind)}
    className={`mr-2.5 inline-block rounded align-middle ${kind === "personal" ? "px-2 py-0.5 text-[13px] font-normal" : "h-3.5 w-3.5"}`}>
    <span className={kind === "personal" ? "" : "sr-only"}>{KINDS[kind].name}</span>
  </span>
);

function Event({ e, past }: { e: TodayEvent; past: boolean }) {
  return (
    <div className="flex gap-5 border-t border-gray-200 py-4">
      <div className={`w-16 shrink-0 ${past ? "text-gray-400" : "text-gray-900"}`}>
        <p className="font-serif text-[25px] leading-none">{e.start_label}</p>
        <p className="mt-1.5 text-[13px] text-gray-500">{e.end_label}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className={`break-words text-[17px] font-medium leading-snug ${past ? "text-gray-500" : "text-gray-900"}`}><Mark kind={e.kind} />{e.title}</p>
        {e.meet_link
          ? <a href={e.meet_link} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-600 hover:underline">Google Meet</a>
          : e.place && <p className="truncate text-sm text-gray-500">{e.place}</p>}
        {e.last_time && !past && (
          <div className="mt-3 rounded-2xl bg-indigo-50 px-4 py-3.5 text-sm">
            <Link href="/meetings" onClick={() => localStorage.setItem("meetings_selected_id", e.last_time!.meeting_id)}
              className="font-medium text-indigo-700 hover:underline">
              La última vez, el {new Date(e.last_time.date).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}
            </Link>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-gray-700">
              {e.last_time.points.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Correos ─────────────────────────────────────────────────────────────────

function MailList({ mail, now }: { mail: Mail | "error" | null; now: number | null }) {
  const [all, setAll] = useState(false);
  if (mail === null || now === null) return <Empty>Mirando tus buzones…</Empty>;
  if (mail === "error") return <Empty>No se han podido leer tus buzones.</Empty>;
  const ago = (iso: string) => { const n = Math.floor((now - Date.parse(iso)) / 86_400_000); return n < 1 ? "Hoy" : days(n); };
  return (
    <>
      {mail.threads.length === 0 && <Empty>Nadie espera tu respuesta.</Empty>}
      {(all ? mail.threads : mail.threads.slice(0, SHOWN)).map((m) => (
        <a key={m.id} href={m.link} target="_blank" rel="noopener noreferrer" title={m.account}
          className="group flex gap-3 border-t border-gray-200 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium text-gray-900 group-hover:text-indigo-600">{m.from}</span>
            <span className="block truncate text-sm text-gray-600">{m.subject}</span>
          </span>
          <span className="shrink-0 pt-0.5 text-[13px] text-gray-500">{ago(m.at)}</span>
        </a>
      ))}
      {!all && mail.threads.length > SHOWN && (
        <button onClick={() => setAll(true)} className="block w-full border-t border-gray-200 py-3 text-left text-sm font-medium text-indigo-600 hover:text-indigo-800">
          Ver los {mail.threads.length}
        </button>
      )}
      {mail.failed.length > 0 && <More href="/mail/cuentas">No he podido leer {mail.failed.join(", ")}</More>}
    </>
  );
}

// ── Apunta algo ─────────────────────────────────────────────────────────────

function QuickTask({ onSaved }: { onSaved: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ text: string; taskId?: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (value.length < 3 || saving) return;
    setSaving(true);
    const res = await post("/api/tasks/add", { text: value }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) { setNote({ text: "No se ha podido guardar." }); return; }
    setText("");
    setNote(data.duplicate ? { text: "Ya la tenías en Tareas." } : { text: "Guardada en Tareas.", taskId: data.task_id });
    await onSaved();
  }

  async function setForToday(taskId: string) {
    const dueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
    const res = await post("/api/tasks/due-date", { taskId, dueDate }).catch(() => null);
    setNote({ text: res?.ok ? "Vence hoy." : "No se ha podido poner la fecha." });
    if (res?.ok) await onSaved();
  }

  return (
    <form onSubmit={save} className="w-full sm:w-72">
      <label className="flex min-h-12 items-center gap-2.5 rounded-full border border-gray-300 px-4 text-gray-600 focus-within:border-indigo-400">
        <Icon name="plus" className="h-5 w-5 shrink-0" />
        <input value={text} onChange={(e) => { setText(e.target.value); setNote(null); }} aria-label="Apunta algo" placeholder="Apunta algo"
          maxLength={500} enterKeyHint="done" className="min-w-0 flex-1 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-500" />
      </label>
      <p role="status" className="mt-1.5 h-5 px-4 text-[13px] text-gray-600">
        {saving ? "Guardando…" : note?.text}
        {note?.taskId && (
          <button type="button" onClick={() => setForToday(note.taskId!)} className="ml-2 font-medium text-indigo-600 hover:underline">Es para hoy</button>
        )}
      </p>
    </form>
  );
}
