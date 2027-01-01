import type { TaskView } from "./meetings-tasks";

// Laura's tasks as an agenda: what is late, then day by day. Dates are YYYY-MM-DD.

export const todayInMadrid = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

const format = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const NUMBERS = ["cero", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const count = (n: number) => NUMBERS[n] ?? String(n);

export interface DayGroup { key: string; title: string; note: string; tasks: TaskView[] }

/** Late tasks together, then one group for each day that has any. Tasks without a date aren't here. */
export function agenda(tasks: TaskView[], today: string): DayGroup[] {
  const days = new Map<string, TaskView[]>();
  for (const t of tasks.filter((x) => x.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!) || b.age_days - a.age_days)) {
    const key = t.due_date! < today ? "late" : t.due_date!;
    days.set(key, [...(days.get(key) ?? []), t]);
  }
  return [...days].map(([key, list]) => {
    const amount = `${list.length} ${list.length === 1 ? "tarea" : "tareas"}`;
    if (key === "late") return { key, title: "Ya tocaba", note: amount, tasks: list };
    const n = daysBetween(today, key);
    if (n < 2) return { key, title: n ? "Mañana" : "Hoy", note: amount, tasks: list };
    return {
      key, title: capital(`${format(key, { weekday: "long" })} ${Number(key.slice(8))}`),
      note: n === 7 ? "En una semana" : n < 14 ? `En ${count(n)} días` : capital(format(key, key.slice(0, 4) === today.slice(0, 4) ? { month: "long" } : { month: "long", year: "numeric" })),
      tasks: list,
    };
  });
}

/** "hoy", "mañana", "el viernes" within a week, and "el 14 de enero" later. */
export function dayName(date: string, today: string): string {
  const n = daysBetween(today, date);
  return n === 0 ? "hoy" : n === 1 ? "mañana" : n > 1 && n < 8 ? `el ${format(date, { weekday: "long" })}` : `el ${format(date, { day: "numeric", month: "long" })}`;
}

export const title = (n: number) => (n === 0 ? "Nada por hacer" : `${capital(count(n))} ${n === 1 ? "cosa" : "cosas"} por hacer`);

/** What comes first: the late ones and the next day with tasks. */
export function subtitle(groups: DayGroup[], today: string): string {
  const late = groups.find((g) => g.key === "late")?.tasks.length ?? 0;
  const next = groups.find((g) => g.key !== "late");
  const parts = [
    late ? `${count(late)} ya ${late === 1 ? "tocaba" : "tocaban"}` : "",
    next ? `${count(next.tasks.length)} ${next.tasks.length === 1 ? "es" : "son"} para ${dayName(next.key, today)}` : "",
  ].filter(Boolean);
  return capital(parts.join(" y "));
}
