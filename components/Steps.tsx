"use client";

import { useEffect, useState } from "react";

interface Day { day: string; steps: number | null }

const number = (n: number) => n.toLocaleString("es-ES", { useGrouping: "always" } as Intl.NumberFormatOptions);
const weekday = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });

// The last seven days, sent by the iPhone. Nothing is shown until there is data.
export default function Steps() {
  const [days, setDays] = useState<Day[]>([]);
  useEffect(() => {
    fetch("/api/steps", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { days: [] })).then((d) => setDays(d.days ?? [])).catch(() => {});
  }, []);

  const known = days.filter((d): d is { day: string; steps: number } => d.steps !== null);
  const last = known.at(-1);
  if (!last) return null;
  const max = Math.max(1, ...known.map((d) => d.steps));
  const average = Math.round(known.reduce((sum, d) => sum + d.steps, 0) / known.length);
  const when = last.day === days.at(-1)!.day ? "Ayer" : `El ${weekday(last.day, { weekday: "long" })}`;

  return (
    <section className="mt-10 flex flex-wrap items-end gap-x-14 gap-y-5 rounded-2xl bg-indigo-50 px-6 py-5">
      <div className="flex-[1_1_15rem]">
        <h2 className="mb-2.5 font-serif text-[22px] leading-tight text-gray-900">Tus pasos</h2>
        <p className="font-serif text-[38px] leading-[1.1] text-gray-900">{number(last.steps)}</p>
        <p className="mt-1 text-sm text-gray-600">{when}.{known.length > 1 && ` La media de la semana es ${number(average)}.`}</p>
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
