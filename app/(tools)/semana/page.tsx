"use client";

import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { CalendarOff, CATEGORY, DayOrWeek, Empty, Heading, More, post, Row } from "@/components/Lists";
import Steps from "@/components/Steps";
import type { WeekCalendar, WeekEvent } from "@/lib/calendar";
import type { TaskView } from "@/lib/meetings-tasks";
import { addDays, columns, mondayOf } from "@/lib/week";

const SHOWN = 8;  // undated tasks before linking to the full page
const HOUR = 44;  // pixels
const DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

const madridToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
const clock = (m: number) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, "0")}`;
const length = (m: number) => {
  const h = Math.floor(m / 60), rest = m % 60;
  return !h ? `${rest} min` : rest ? `${h} h ${rest}` : h === 1 ? "1 hora" : `${h} horas`;
};
const color = (e: WeekEvent) => (e.block === "incubacion" ? "bg-[#dcd3ec]" : e.block === "cuarto" ? "bg-[#cfe0d6]" : "bg-[#cfdeea]");
const and = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} y ${list.at(-1)}`);

// "Del 11 al 15 de enero", "Del 28 de diciembre al 1 de enero"
function range(monday: string): string {
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });
  const friday = addDays(monday, 4);
  const sameMonth = monday.slice(0, 7) === friday.slice(0, 7);
  return `Del ${day(monday, sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" })} al ${day(friday, { day: "numeric", month: "long" })}`;
}

export default function WeekPage() {
  const [today, setToday] = useState<string | null>(null);
  const [monday, setMonday] = useState<string | null>(null);
  const [week, setWeek] = useState<{ monday: string; data: WeekCalendar } | null>(null);
  const [tasks, setTasks] = useState<TaskView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set()); // ticked on this page, still shown crossed out

  const loadTasks = useCallback(async () => {
    const res = await fetch("/api/tasks/list", { cache: "no-store" }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; } // session expired: sign in again
    setFailed(!res?.ok);
    if (!res?.ok) return;
    setTasks((await res.json()).open ?? []);
    setChecked(new Set());
  }, []);

  useEffect(() => {
    setMonday(mondayOf(madridToday()));
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setToday(madridToday());
      loadTasks();
    };
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadTasks]);

  useEffect(() => {
    if (!monday) return;
    let current = true; // a slow answer must not replace a week chosen later
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/today/week?monday=${monday}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .catch(() => ({ status: "error", events: [] }))
        .then((data) => { if (current) setWeek({ monday, data }); });
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => { current = false; document.removeEventListener("visibilitychange", load); };
  }, [monday]);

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

  const calendar = week && week.monday === monday ? week.data : null;
  const timed = calendar?.events.filter((e) => !e.all_day && e.day < 5) ?? [];
  const weekend = calendar?.events.filter((e) => e.day >= 5) ?? [];
  const freeDays = monday && today && timed.length
    ? DAYS.slice(0, 5).filter((_, i) => addDays(monday, i) >= today && !timed.some((e) => e.day === i)) : [];
  const undated = (tasks ?? []).filter((t) => !t.due_date).sort((a, b) => b.age_days - a.age_days);
  const due = monday ? (tasks ?? []).filter((t) => t.due_date && t.due_date >= monday && t.due_date <= addDays(monday, 6))
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!)) : [];
  const weekday = (date: string) => (date === today ? "Hoy" : DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]);
  const thisWeek = today && mondayOf(today);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0 flex-[1_1_26rem]">
          <h1 className="min-h-[1.12em] text-balance font-serif text-[30px] leading-[1.12] tracking-tight text-gray-900 md:text-[40px]">
            {monday && range(monday)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {monday && (
            <div className="flex items-center gap-1 text-gray-600">
              {monday !== thisWeek && <button onClick={() => setMonday(thisWeek)} className="btn mr-1">Esta semana</button>}
              <button onClick={() => setMonday(addDays(monday, -7))} aria-label="Semana anterior" className="rounded-full p-2.5 hover:bg-gray-100">
                <Icon name="chevron" className="h-4 w-4 rotate-180" />
              </button>
              <button onClick={() => setMonday(addDays(monday, 7))} aria-label="Semana siguiente" className="rounded-full p-2.5 hover:bg-gray-100">
                <Icon name="chevron" className="h-4 w-4" />
              </button>
            </div>
          )}
          <DayOrWeek week />
        </div>
      </header>

      <div className="grid gap-x-11 gap-y-9 lg:grid-cols-[2.6fr_1fr]">
        <section className="min-w-0" aria-label="Reuniones de la semana">
          {!calendar || !monday ? <Empty>Cargando…</Empty>
            : calendar.status !== "ok" ? <CalendarOff status={calendar.status} />
            : (
              <>
                <Grid events={calendar.events} monday={monday} today={today} />
                <DayList events={calendar.events} monday={monday} today={today} />
                {weekend.length > 0 && (
                  <p className="mt-4 text-sm text-gray-600">
                    Fin de semana: {weekend.map((e) => `${e.title} (${DAYS[e.day]}${e.all_day ? "" : `, ${clock(e.from)}`})`).join(", ")}.
                  </p>
                )}
              </>
            )}
        </section>

        <section className="min-w-0">
          <Heading title={monday === thisWeek ? "Vence esta semana" : "Vence estos días"} />
          <div className="mb-8">
            {tasks === null ? <Empty>{failed ? "No se ha podido cargar." : "Cargando…"}</Empty>
              : due.length === 0 ? <Empty>Nada con fecha para estos días.</Empty>
              : due.map((t) => (
                <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} late={!!today && t.due_date! < today}
                  meta={weekday(t.due_date!).replace(/^./, (c) => c.toUpperCase())} />
              ))}
          </div>
          <Heading title="Sin fecha todavía" />
          {tasks === null ? <Empty>{failed ? "No se ha podido cargar." : "Cargando…"}</Empty>
            : undated.length === 0 ? <Empty>Todas tus tareas tienen fecha.</Empty>
            : undated.slice(0, SHOWN).map((t) => (
              <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} meta={CATEGORY[t.category ?? ""] ?? t.category ?? "OPS"} />
            ))}
          {undated.length > SHOWN && <More href="/tasks">Ver las {undated.length} en Tareas</More>}
          {freeDays.length > 0 && (
            <p className="border-t border-gray-200 pt-3.5 text-[15px] text-gray-600">
              {and(freeDays.map((d) => `el ${d}`)).replace(/^e/, "E")} no tienes ninguna reunión.
            </p>
          )}
        </section>
      </div>
      <Steps />
    </div>
  );
}

interface DaysProps { events: WeekEvent[]; monday: string; today: string | null }

const Title = ({ e }: { e: WeekEvent }) => e.meet_link
  ? <a href={e.meet_link} target="_blank" rel="noopener noreferrer" title="Abrir Google Meet" className="font-medium hover:underline">{e.title}</a>
  : <span className="font-medium">{e.title}</span>;

// On a computer: Monday to Friday side by side, each meeting at its hour.
function Grid({ events, monday, today }: DaysProps) {
  const timed = events.filter((e) => !e.all_day && e.day < 5);
  const first = Math.min(9, ...timed.map((e) => Math.floor(e.from / 60)));
  const last = Math.max(18, ...timed.map((e) => Math.ceil(e.to / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const allDay = events.some((e) => e.all_day && e.day < 5);
  return (
    <div className="hidden grid-cols-[42px_repeat(5,minmax(0,1fr))] gap-x-2.5 md:grid">
      <span />
      {DAYS.slice(0, 5).map((d, i) => {
        const date = addDays(monday, i);
        return (
          <p key={d} className="truncate px-1 pb-2.5 text-sm text-gray-600">
            <span className={`mr-1.5 font-serif text-[25px] leading-none ${date === today ? "text-indigo-600 underline decoration-2 underline-offset-4" : "text-gray-900"}`}>{Number(date.slice(8))}</span>
            <span className="capitalize">{d}</span>
          </p>
        );
      })}
      {allDay && (
        <>
          <span />
          {DAYS.slice(0, 5).map((d, i) => (
            <div key={d} className="min-w-0 space-y-1 pb-2.5">
              {events.filter((e) => e.all_day && e.day === i).map((e) => (
                <p key={e.id} title={e.title} className={`truncate rounded-lg px-2 py-1 text-[13px] text-gray-900 ${color(e)}`}>{e.title}</p>
              ))}
            </div>
          ))}
        </>
      )}
      <div>
        {hours.map((h) => <p key={h} style={{ height: HOUR }} className="text-[13px] leading-none text-gray-600">{h}:00</p>)}
      </div>
      {DAYS.slice(0, 5).map((d, i) => (
        <div key={d} className="relative border-l border-gray-200"
          style={{ height: hours.length * HOUR, background: `repeating-linear-gradient(var(--n-200) 0 1px, transparent 1px ${HOUR}px) 0 5px` }}>
          {columns(timed.filter((e) => e.day === i)).map(({ e, column, of }) => (
            <div key={e.id} title={`${e.title}, ${clock(e.from)} a ${clock(e.to)}`}
              className={`absolute overflow-hidden hyphens-auto break-words rounded-[10px] px-2 py-1 text-[13px] leading-[1.35] text-gray-900 ${color(e)}`}
              style={{
                top: 5 + ((e.from - first * 60) / 60) * HOUR, height: Math.max(24, ((e.to - e.from) / 60) * HOUR - 1),
                left: `calc(4px + ${column} * (100% - 4px) / ${of})`, width: `calc((100% - 4px) / ${of} - 2px)`,
              }}>
              <Title e={e} /><span className="block">{length(e.to - e.from)}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// On a phone: one day after another.
function DayList({ events, monday, today }: DaysProps) {
  return (
    <div className="md:hidden">
      {DAYS.slice(0, 5).map((d, i) => {
        const date = addDays(monday, i);
        const list = events.filter((e) => e.day === i).sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.from - b.from);
        return (
          <div key={d} className="flex gap-4 border-t border-gray-200 py-3.5">
            <p className="w-20 shrink-0 text-[13px] text-gray-600">
              <span className={`block font-serif text-[25px] leading-none ${date === today ? "text-indigo-600 underline decoration-2 underline-offset-4" : "text-gray-900"}`}>{Number(date.slice(8))}</span>
              <span className="mt-1.5 block capitalize">{d}</span>
            </p>
            <div className="min-w-0 flex-1 space-y-1.5">
              {list.length === 0 && <p className="text-[15px] text-gray-500">Sin reuniones</p>}
              {list.map((e) => (
                <div key={e.id} className={`break-words rounded-xl px-3 py-2 text-[15px] leading-snug text-gray-900 ${color(e)}`}>
                  <Title e={e} /><span className="block text-[13px]">{e.all_day ? "Todo el día" : `${clock(e.from)} a ${clock(e.to)}`}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
