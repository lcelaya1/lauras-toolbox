"use client";

import { useEffect, useState } from "react";

interface Day { day: string; steps: number | null }

const number = (n: number) => n.toLocaleString("es-ES", { useGrouping: "always" } as Intl.NumberFormatOptions);
const weekday = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });

// Today's steps so far and the week, sent by the iPhone. Before today's first ones arrive, the week
// ends yesterday. Nothing is shown until there is data.
export default function Steps() {
  const [all, setAll] = useState<Day[]>([]);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [onPhone, setOnPhone] = useState(false);
  useEffect(() => {
    setOnPhone(/iPhone/.test(navigator.userAgent));
    const load = () => {
      if (document.hidden) return;
      fetch("/api/steps", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { setAll(d.days); setSentAt(d.sentAt); } }).catch(() => {});
    };
    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, []);

  const isKnown = (d: Day): d is { day: string; steps: number } => d.steps !== null;
  const before = all.slice(0, -1).filter(isKnown); // whole days
  const live = all.length > 0 && all.at(-1)!.steps !== null;
  const days = live ? all.slice(1) : all.slice(0, -1);
  const known = days.filter(isKnown);
  const last = known.at(-1);
  if (!last) return null;
  const max = Math.max(1, ...known.map((d) => d.steps));
  const average = Math.round(before.reduce((sum, d) => sum + d.steps, 0) / Math.max(1, before.length));
  const when = live ? `Hasta las ${new Date(sentAt!).toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit", timeZone: "Europe/Madrid" })}`
    : last.day === days.at(-1)!.day ? "Ayer" : `El ${weekday(last.day, { weekday: "long" })}`;

  return (
    <section className="mt-7 flex flex-wrap items-end gap-x-14 gap-y-5 rounded-2xl bg-indigo-50 px-6 py-5">
      <div className="flex-[1_1_15rem]">
        <h2 className="mb-2.5 font-serif text-[22px] leading-tight text-gray-900">{live ? "Hoy" : "Tu semana"}</h2>
        <p className="font-serif text-[38px] leading-[1.1] text-gray-900">{number(last.steps)}</p>
        <p className="mt-1 text-sm text-gray-600">{when}.{before.length > 1 && ` Tu media es ${number(average)}.`}</p>
        {onPhone && <a href="shortcuts://run-shortcut?name=Mis%20pasos" className="btn mt-3 inline-flex min-h-11 items-center">Actualizar ahora</a>}
      </div>
      <div className="flex min-w-0 flex-[1.4_1_16rem] gap-2.5">
        {days.map((d) => (
          <div key={d.day} title={d.steps === null ? "Sin datos" : `${number(d.steps)} pasos`} className="flex-1 text-center text-[13px] text-gray-600">
            <div className="flex h-16 items-end">
              {d.steps !== null && (
                <div className={`w-full rounded-md ${d === last ? "bg-indigo-600" : "bg-indigo-200"}`} style={{ height: Math.max(4, (d.steps / max) * 64) }} />
              )}
            </div>
            <span aria-hidden="true" className="mt-1 block uppercase">{weekday(d.day, { weekday: "narrow" })}</span>
            <span className="sr-only">{weekday(d.day, { weekday: "long" })}: {d.steps === null ? "sin datos" : `${number(d.steps)} pasos`}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
