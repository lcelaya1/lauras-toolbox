import type { WeekEvent } from "./calendar";

// Dates and layout of the week view. Dates are YYYY-MM-DD, handled in UTC so no day is skipped.

const DAY = 86_400_000;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Monday of the week of a date. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, d === 0 ? -6 : 1 - d);
}

/** Events of one day (times in minutes) with the column each one takes, so that the ones that overlap sit side by side. */
export function columns<T extends { from: number; to: number }>(events: T[]): { e: T; column: number; of: number }[] {
  const out: { e: T; column: number; of: number }[] = [];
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

/** All-day events, each once, with how many days of the week it takes from its first one; the longest first in each day. */
export function allDayBars(events: WeekEvent[]): { e: WeekEvent; days: number }[] {
  const bars = new Map<string, { e: WeekEvent; days: number }>();
  for (const e of events.filter((x) => x.all_day).sort((a, b) => a.day - b.day)) {
    const bar = bars.get(e.id);
    if (bar) bar.days++; else bars.set(e.id, { e, days: 1 });
  }
  return [...bars.values()].sort((a, b) => a.e.day - b.e.day || b.days - a.days);
}

/** The line each bar goes on, so that none covers another. */
export function lanes<T extends { e: { day: number }; days: number }>(bars: T[]): (T & { lane: number })[] {
  const ends: number[] = []; // first free day of each line
  return bars.map((b) => {
    const free = ends.findIndex((day) => day <= b.e.day);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = b.e.day + b.days;
    return { ...b, lane };
  });
}
