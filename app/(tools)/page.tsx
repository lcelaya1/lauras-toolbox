"use client";

import { KINDS, kindStyle, type Kind } from "@/lib/event-kinds";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icons";
import { CalendarOff, CATEGORY, DayOrWeek, Empty, Heading, More, post, Row } from "@/components/Lists";
import type { TodayCalendar, TodayEvent } from "@/lib/calendar";
import type { TaskView } from "@/lib/meetings-tasks";
import { columns } from "@/lib/week";

interface PendingMail { id: string; account: string; from: string; subject: string; at: string; link: string }
interface Mail { threads: PendingMail[]; failed: string[] }

const COLUMNS = "grid gap-x-13 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"; // everything on the page follows these two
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
  const hello = now === null ? null : greeting(now);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <header className={`mb-9 items-end gap-y-5 ${COLUMNS}`}>
        <div className="min-w-0">
          <p className="mb-1.5 min-h-6 text-[15px] text-gray-600">
            {now !== null && capital(new Date(now).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }))}
          </p>
          <h1 className="min-h-[1.12em] text-balance font-serif text-[32px] leading-[1.12] tracking-tight text-gray-900 md:text-[46px]">
            {hello && <>{hello[0]}, Laura<span aria-hidden="true" className="ml-[0.3em] text-[0.78em]">{hello[1]}</span></>}
          </h1>
        </div>
        <div className="flex min-w-0 flex-col gap-3.5 lg:items-end">
          <DayOrWeek />
          <QuickTask onSaved={loadTasks} />
        </div>
      </header>

      <div className={`gap-y-9 ${COLUMNS}`}>
        <section className="min-w-0">
          <Heading title="Tu día" note={!calendar ? "Cargando…" : calendar.status === "ok" ? "Google Calendar" : undefined} />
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
            <Heading title="Esperan tu respuesta" href="/mail"
              note={mail && mail !== "error" && mail.threads.length ? `${mail.threads.length} ${mail.threads.length === 1 ? "correo" : "correos"}` : undefined} />
            <MailList mail={mail} now={now} />
          </section>
        </div>
      </div>
    </div>
  );
}

// ── Tu día ──────────────────────────────────────────────────────────────────

const HOUR = 58; // pixels
const LINE = 10; // from the top of an hour's label to its line

const madridMinutes = (moment: number | string) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(moment)).split(":");
  return Number(h) * 60 + Number(m);
};

type Timed = TodayEvent & { from: number; to: number }; // minutes since midnight in Madrid

function Day({ calendar, now }: { calendar: TodayCalendar | null; now: number | null }) {
  const [open, setOpen] = useState<string | null>(null); // the meeting whose last time is showing
  if (calendar && calendar.status !== "ok") return <CalendarOff status={calendar.status} />;

  const events = calendar?.events ?? [];
  const timed = events.filter((e) => !e.all_day).map((e): Timed => {
    const from = madridMinutes(e.start), to = madridMinutes(e.end);
    return { ...e, from, to: to < from || Date.parse(e.end) - Date.parse(e.start) >= 86_400_000 ? 24 * 60 : to };
  });
  const first = Math.min(8, ...timed.map((e) => Math.floor(e.from / 60)));
  const last = Math.max(20, ...timed.map((e) => Math.ceil(e.to / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const top = (minutes: number) => LINE + ((minutes - first * 60) / 60) * HOUR;
  const current = now === null ? null : madridMinutes(now);

  return (
    <div className="border-t border-gray-200 pt-3.5">
      {events.filter((e) => e.all_day).map((e) => (
        <p key={e.id} style={kindStyle(e.kind)} className="mb-1.5 ml-[60px] break-words rounded-xl px-3.5 py-1.5 text-[15px] leading-snug text-gray-900">
          <span className="font-medium">{e.title}</span>, todo el día<KindName kind={e.kind} />
        </p>
      ))}
      <div className="flex gap-2">
        <div aria-hidden="true" className="w-11 shrink-0">
          {hours.map((h) => <p key={h} style={{ height: HOUR }} className="text-[13px] leading-5 text-gray-600">{h}:00</p>)}
        </div>
        <div className="relative min-w-0 flex-1"
          style={{ height: hours.length * HOUR, background: `repeating-linear-gradient(var(--n-200) 0 1px, transparent 1px ${HOUR}px) 0 ${LINE}px` }}>
          {columns(timed).map(({ e, column, of }) => (
            <Event key={e.id} e={e} open={open === e.id} onOpen={(on) => setOpen((id) => (on ? e.id : id === e.id ? null : id))}
              above={last * 60 - e.to < 180 && e.from - first * 60 > 180}
              column={column} of={of} top={top(e.from)} height={Math.max(26, ((e.to - e.from) / 60) * HOUR - 3)} />
          ))}
          {current !== null && current >= first * 60 && current <= last * 60 && (
            <div aria-hidden="true" className="pointer-events-none absolute -left-1 right-0 h-0.5 bg-indigo-600" style={{ top: top(current) - 1 }}>
              <span className="absolute -top-1 left-0 h-2.5 w-2.5 rounded-full bg-indigo-600" />
            </div>
          )}
        </div>
      </div>
      {calendar?.status === "ok" && calendar.failed.length > 0 && (
        <p className="mt-3 text-sm text-gray-600">No he podido leer estos calendarios: {calendar.failed.join(", ")}.</p>
      )}
    </div>
  );
}

// The colour says it on screen.
const KindName = ({ kind }: { kind: Kind }) => <span className="sr-only">, {KINDS[kind].name}</span>;

interface EventProps { e: Timed; open: boolean; onOpen: (open: boolean) => void; above: boolean; column: number; of: number; top: number; height: number }

// What was said the last time shows while the mouse is over the meeting, with the keyboard on its "i",
// or, on a phone, from a tap on the meeting until one outside.
function Event({ e, open, onOpen, above, column, of, top, height }: EventProps) {
  const box = useRef<HTMLDivElement>(null);
  const last = e.last_time;
  const short = height < 44; // one line only

  useEffect(() => {
    if (!open) return;
    const outside = (ev: PointerEvent) => { if (!box.current?.contains(ev.target as Node)) onOpen(false); };
    const escape = (ev: KeyboardEvent) => { if (ev.key === "Escape") onOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open, onOpen]);

  const show = last && {
    onPointerEnter: (ev: React.PointerEvent) => { if (ev.pointerType === "mouse") onOpen(true); },
    onPointerLeave: (ev: React.PointerEvent) => { if (ev.pointerType === "mouse") onOpen(false); },
    onClick: () => onOpen(true),
    onBlur: (ev: React.FocusEvent) => { if (ev.relatedTarget && !box.current?.contains(ev.relatedTarget)) onOpen(false); },
  };
  return (
    <div ref={box} {...show} className={`absolute rounded-xl text-gray-900 ${open ? "z-20" : ""}`}
      style={{ ...kindStyle(e.kind), top, height, left: `calc(8px + ${column} * (100% - 8px) / ${of})`, width: `calc((100% - 8px) / ${of}${column < of - 1 ? " - 3px" : ""})` }}>
      <div className={`flex h-full items-start gap-2 overflow-hidden pl-3.5 pr-2.5 ${short ? "py-0.5" : "py-[7px]"}`}>
        <div className={`min-w-0 flex-1 ${short ? "truncate" : ""}`}>
          <p title={e.title} className={`truncate font-medium leading-[1.3] ${short ? "inline text-[15px]" : "text-base"}`}>{e.title}<KindName kind={e.kind} /></p>
          <p className={`truncate text-sm leading-[1.35] text-gray-700 ${short ? "ml-2 inline" : ""}`}>
            {e.start_label} a {e.end_label}
            {e.meet_link ? <>, <a href={e.meet_link} target="_blank" rel="noopener noreferrer" className="hover:underline">Google Meet</a></> : e.place && `, ${e.place}`}
          </p>
        </div>
        {last && (
          <button type="button" aria-label={`La última vez: ${e.title}`} aria-expanded={open}
            onFocus={(ev) => { if (ev.target.matches(":focus-visible")) onOpen(true); }}
            className={`flex shrink-0 cursor-help items-center justify-center rounded-full ${short ? "h-[22px] w-[22px]" : "h-10 w-8"}`}>
            <Icon name="info" className="h-5 w-5" />
          </button>
        )}
      </div>
      {last && open && (
        <div className={`absolute z-20 ${above ? "bottom-full pb-1.5" : "top-full pt-1.5"}`} style={{ left: `${-column * 100}%`, width: `${of * 100}%` }}>
          <div className="rounded-2xl border border-indigo-100 bg-white px-4.5 py-3.5 text-[15px] leading-[1.45] shadow-[0_10px_30px_rgba(28,32,28,0.14)]">
            <Link href="/meetings" onClick={() => localStorage.setItem("meetings_selected_id", last.meeting_id)}
              className="font-medium text-indigo-700 hover:underline">
              La última vez, el {new Date(last.date).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}
            </Link>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4.5 text-gray-700">
              {last.points.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          </div>
        </div>
      )}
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
    <form onSubmit={save} className="relative w-full">
      <label className="flex min-h-12 items-center gap-2.5 rounded-full border border-gray-300 px-4 text-gray-600 focus-within:border-indigo-400">
        <Icon name="plus" className="h-5 w-5 shrink-0" />
        <input value={text} onChange={(e) => { setText(e.target.value); setNote(null); }} aria-label="Apunta algo" placeholder="Apunta algo"
          maxLength={500} enterKeyHint="done" className="min-w-0 flex-1 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-500" />
      </label>
      <p role="status" className="absolute left-0 top-full mt-1 px-4 text-[13px] text-gray-600">
        {saving ? "Guardando…" : note?.text}
        {note?.taskId && (
          <button type="button" onClick={() => setForToday(note.taskId!)} className="ml-2 font-medium text-indigo-600 hover:underline">Es para hoy</button>
        )}
      </p>
    </form>
  );
}
