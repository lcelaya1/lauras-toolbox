"use client";

import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { CalendarOff, CATEGORY, DayOrWeek, Empty, Heading, More, post, Row } from "@/components/Lists";
import type { WeekCalendar, WeekEvent } from "@/lib/calendar";
import type { TaskView } from "@/lib/meetings-tasks";
import { KINDS, kindStyle } from "@/lib/event-kinds";
import { addDays, allDayBars, columns, lanes, mondayOf } from "@/lib/week";

const SHOWN = 8;  // undated tasks before linking to the full page
const HOUR = 44;  // pixels
const FIRST = 9, LAST = 20; // hours the grid always shows, so that every week is equally tall
const DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

const madridToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
const clock = (m: number) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, "0")}`;
const when = (e: WeekEvent) => (e.to - e.from > 60 ? `${clock(e.from)} a ${clock(e.to)}` : clock(e.from));

// "Del 11 al 17 de enero", "Del 28 de diciembre al 3 de enero"
function range(monday: string): string {
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  return `Del ${day(monday, sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" })} al ${day(sunday, { day: "numeric", month: "long" })}`;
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
  const left = (list: TaskView[]) => list.filter((t) => !checked.has(t.task_id)).length;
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
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-gray-700">
            {Object.values(KINDS).map(({ name, color }) => (
              <li key={name} className="flex items-center gap-2"><span aria-hidden="true" className="h-3.5 w-3.5 rounded" style={{ background: color }} />{name}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {monday && (
            <div className="flex items-center gap-1 text-gray-600">
              <button onClick={() => setMonday(thisWeek)} className={`btn mr-1 ${monday === thisWeek ? "max-lg:hidden lg:invisible" : ""}`}>Esta semana</button>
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

      <div>
        <section aria-label="Tu semana">
          {!monday ? null
            : !calendar ? <><Grid events={[]} monday={monday} today={today} /><div className="lg:hidden"><Empty>Cargando…</Empty></div></>
            : calendar.status !== "ok" ? <CalendarOff status={calendar.status} />
            : (
              <>
                <Grid events={calendar.events} monday={monday} today={today} />
                <DayList events={calendar.events} monday={monday} today={today} />
                {calendar.failed.length > 0 && <p className="mt-4 text-sm text-gray-600">No he podido leer estos calendarios: {calendar.failed.join(", ")}.</p>}
              </>
            )}
        </section>

        <div className="mt-10 grid gap-x-11 gap-y-9 md:grid-cols-2">
        <section className="min-w-0">
          <Heading title="Vence esta semana" count={tasks ? left(due) : undefined} />
            {tasks === null ? <Empty>{failed ? "No se ha podido cargar." : "Cargando…"}</Empty>
              : due.length === 0 ? <Empty>Nada con fecha para esta semana.</Empty>
              : due.map((t) => (
                <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} late={!!today && t.due_date! < today}
                  meta={weekday(t.due_date!).replace(/^./, (c) => c.toUpperCase())} />
              ))}
        </section>
        <section className="min-w-0">
          <Heading title="Sin fecha todavía" count={tasks ? left(undated) : undefined} />
          {tasks === null ? <Empty>{failed ? "No se ha podido cargar." : "Cargando…"}</Empty>
            : undated.length === 0 ? <Empty>Todas tus tareas tienen fecha.</Empty>
            : undated.slice(0, SHOWN).map((t) => (
              <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} meta={CATEGORY[t.category ?? ""] ?? t.category ?? "OPS"} />
            ))}
          {undated.length > SHOWN && <More href="/tasks">Ver las {undated.length} en Tareas</More>}
        </section>
        </div>
      </div>
    </div>
  );
}

interface DaysProps { events: WeekEvent[]; monday: string; today: string | null }

const Title = ({ e }: { e: WeekEvent }) => e.meet_link
  ? <a href={e.meet_link} target="_blank" rel="noopener noreferrer" title="Abrir Google Meet" className="font-medium hover:underline">{e.title}</a>
  : <span className="font-medium">{e.title}</span>;

// Today's number goes in a circle.
const DayNumber = ({ date, today }: { date: string; today: string | null }) => (
  <span aria-current={date === today ? "date" : undefined}
    className={`inline-flex h-9 items-center font-serif leading-none lining-nums ${date === today ? "w-9 shrink-0 justify-center rounded-full bg-indigo-600 text-[20px] text-white" : "text-[25px] text-gray-900"}`}>
    {Number(date.slice(8))}
  </span>
);

// On a computer: the seven days side by side, each event at its hour. What lasts all day, or
// falls outside the hours shown, goes in the strip above: one line, always there, and an arrow to see the rest (as in Google Calendar).
function Grid({ events, monday, today }: DaysProps) {
  const [open, setOpen] = useState(false); // the strip: one line, or all of them
  const outside = (e: WeekEvent) => !e.all_day && (e.to <= FIRST * 60 || e.from >= LAST * 60);
  const timed = events.filter((e) => !e.all_day && !outside(e));
  const above = lanes([...allDayBars(events), ...events.filter(outside).map((e) => ({ e, days: 1 }))]
    .sort((a, b) => a.e.day - b.e.day || b.days - a.days || a.e.from - b.e.from));
  const more = above.filter((b) => b.lane > 0).length;
  const hours = Array.from({ length: LAST - FIRST }, (_, i) => FIRST + i);
  return (
    <div className="hidden grid-cols-[42px_repeat(5,minmax(0,1.4fr))_repeat(2,minmax(0,1fr))] gap-x-2 lg:grid">
      <span />
      {DAYS.map((d, i) => {
        const date = addDays(monday, i);
        return (
          <p key={d} className="flex items-center gap-1.5 pb-2 pl-1 text-sm text-gray-600">
            <DayNumber date={date} today={today} />
            <span className={`min-w-0 truncate capitalize ${date === today ? "font-medium text-gray-900" : ""}`}>{d}</span>
          </p>
        );
      })}
      <div className="col-span-full mb-2.5 grid min-h-[24px] auto-rows-[24px] grid-cols-subgrid gap-y-1">
        {more > 0 && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Ver solo una fila" : `Ver ${more} más`} title={open ? "Ver solo una fila" : `Ver ${more} más`}
            style={{ gridColumn: 1, gridRow: 1 }} className="-ml-1.5 flex h-6 items-center gap-0.5 justify-self-start rounded-full px-1.5 text-[13px] text-gray-600 hover:bg-gray-100">
            <Icon name="chevron" className={`h-3.5 w-3.5 transition-transform ${open ? "-rotate-90" : "rotate-90"}`} />{!open && `+${more}`}
          </button>
        )}
        {above.filter((b) => open || b.lane === 0).map(({ e, days, lane }) => (
          <p key={`${e.id}-${e.day}`} title={e.all_day ? e.title : `${e.title}, ${clock(e.from)} a ${clock(e.to)}`}
            style={{ ...kindStyle(e.kind), gridColumn: `${e.day + 2} / span ${days}`, gridRow: lane + 1 }}
            className="min-w-0 truncate rounded-lg px-2 py-0.5 text-[13px] text-gray-900">{!e.all_day && `${clock(e.from)} `}<Title e={e} /></p>
        ))}
      </div>
      <div>
        {hours.map((h) => <p key={h} style={{ height: HOUR }} className="text-[13px] leading-none text-gray-600">{h}:00</p>)}
      </div>
      {DAYS.map((d, i) => (
        <div key={d} className="relative border-l border-gray-200"
          style={{ height: hours.length * HOUR, background: `repeating-linear-gradient(var(--n-200) 0 1px, transparent 1px ${HOUR}px) 0 5px` }}>
          {columns(timed.filter((e) => e.day === i)).map(({ e, column, of }) => (
            <div key={e.id} title={`${e.title}, ${clock(e.from)} a ${clock(e.to)}`}
              className={`absolute overflow-hidden hyphens-auto break-words rounded-[10px] py-1 leading-[1.35] text-gray-900 ${of > 2 ? "px-1 text-[12px]" : "px-2 text-[13px]"}`}
              style={{
                ...kindStyle(e.kind),
                top: 5 + Math.min((Math.max(e.from, FIRST * 60) - FIRST * 60) / 60 * HOUR, hours.length * HOUR - 24),
                height: Math.max(24, ((Math.min(e.to, LAST * 60) - Math.max(e.from, FIRST * 60)) / 60) * HOUR - 1),
                left: `calc(4px + ${column} * (100% - 4px) / ${of})`, width: `calc((100% - 4px) / ${of} - 2px)`,
              }}>
              <Title e={e} /><span className="block">{when(e)}</span>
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
    <div className="lg:hidden">
      {DAYS.map((d, i) => {
        const date = addDays(monday, i);
        const list = events.filter((e) => e.day === i).sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.from - b.from);
        if (i > 4 && !list.length) return null;
        return (
          <div key={d} className="flex gap-4 border-t border-gray-200 py-3.5">
            <p className="w-20 shrink-0 text-[13px] text-gray-600">
              <DayNumber date={date} today={today} />
              <span className={`mt-0.5 block capitalize ${date === today ? "font-medium text-gray-900" : ""}`}>{d}</span>
            </p>
            <div className="min-w-0 flex-1 space-y-1.5">
              {list.length === 0 && <p className="text-[15px] text-gray-500">Nada</p>}
              {list.map((e) => (
                <div key={e.id} style={kindStyle(e.kind)} className="break-words rounded-xl px-3 py-2 text-[15px] leading-snug text-gray-900">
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
