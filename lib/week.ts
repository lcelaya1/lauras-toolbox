import type { WeekEvent } from "./calendar";

// Dates and layout of the week view. Dates are YYYY-MM-DD, handled in UTC so no day is skipped.

const DAY = 86_400_000;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Monday of the working week to show on a date: at the weekend, the one that is about to start. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, d === 0 ? 1 : d === 6 ? 2 : 1 - d);
}

/** Events of one day with the column each one takes, so that the ones that overlap sit side by side. */
export function columns(events: WeekEvent[]): { e: WeekEvent; column: number; of: number }[] {
  const out: { e: WeekEvent; column: number; of: number }[] = [];
  let group: typeof out = [], ends: number[] = []; // events that overlap in a chain, and when each column gets free
  const close = () => { for (const x of group) x.of = ends.length; group = []; ends = []; };
  for (const e of [...events].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (ends.every((end) => end <= e.from)) close();
    const free = ends.findIndex((end) => end <= e.from);
    const column = free < 0 ? ends.length : free;
    ends[column] = e.to;
    const item = { e, column, of: 1 };
    group.push(item); out.push(item);
  }
  close();
  return out;
}

const NUMBERS = ["cero", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const NOON = 14 * 60; // mornings end at two

/** One sentence about the timed events from Monday to Friday. */
export function weekHeadline(events: WeekEvent[]): string {
  const n = events.length;
  if (!n) return "Ninguna reunión de lunes a viernes";
  const meetings = n === 1 ? "Una reunión" : `${(NUMBERS[n] ?? String(n)).replace(/^./, (c) => c.toUpperCase())} reuniones`;
  if (events.every((e) => e.from >= NOON)) return `${meetings} y las mañanas libres`;
  if (events.every((e) => e.to <= NOON)) return `${meetings} y las tardes libres`;
  const free = 5 - new Set(events.map((e) => e.day)).size;
  return free === 0 ? `${meetings}, repartidas en los cinco días` : `${meetings} y ${free === 1 ? "un día" : `${NUMBERS[free]} días`} sin ninguna`;
}
