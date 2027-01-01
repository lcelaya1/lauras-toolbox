import { blockOfMeeting, type BlockId } from "./blocks";
import { accessTokenFor, CALENDAR_ACCOUNT, forgetAccessToken, ReconnectNeeded } from "./mail/google";
import { personalAccount } from "./mail/accounts";
import { getRefreshToken } from "./mail/store";
import { findPreviousMeetings } from "./meetings-store";

// Laura's own Google Calendar (read-only): the week, and today's events, each with what was said
// the last time a meeting with the same title was saved. Her personal calendar is shared with the
// work account, so the same permission reads both.

const TZ = "Europe/Madrid";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const clock = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

interface GoogleEvent {
  id: string; iCalUID?: string; status?: string; summary?: string; eventType?: string; location?: string; hangoutLink?: string;
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
}

export interface TodayEvent {
  id: string;
  title: string;
  all_day: boolean;
  start: string; end: string;              // ISO moments (or dates when all_day)
  start_label: string; end_label: string;  // Madrid time
  place: string | null;
  meet_link: string | null;
  last_time: { meeting_id: string; date: string; points: string[] } | null;
  personal: boolean;
}

export type TodayCalendar =
  | { status: "ok"; events: TodayEvent[]; personal_failed: boolean }
  | { status: "not_connected" | "api_off" | "error"; events: [] };

const plain = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\\([\\`*_{}\[\]()#+\-.!~>|])/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();

// Up to three points of a Granola summary: the next steps if it has them, else the first ones.
export function keyPoints(markdown: string, max = 3): string[] {
  const sections: { heading: string; points: string[] }[] = [{ heading: "", points: [] }];
  for (const line of markdown.replace(/\n---\n[\s\S]*$/, "").split("\n")) {
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const point = line.match(/^(?:[-*]|\d+\.)\s+(.*)$/);   // top level only
    if (heading) sections.push({ heading: heading[1], points: [] });
    else if (point && plain(point[1])) sections.at(-1)!.points.push(plain(point[1]));
  }
  const next = sections.find((s) => s.points.length && /pr[oó]ximos pasos|next steps|acciones|pendiente/i.test(s.heading));
  return (next?.points ?? sections.flatMap((s) => s.points)).slice(0, max).map((p) => (p.length > 180 ? p.slice(0, 180).trimEnd() + "…" : p));
}

// Laura's events between two moments, without the ones cancelled or declined.
async function readEvents(from: number, to: number, calendar = "primary"): Promise<GoogleEvent[] | Exclude<TodayCalendar["status"], "ok">> {
  if (!(await getRefreshToken(CALENDAR_ACCOUNT))) return "not_connected";
  const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar)}/events`);
  url.search = new URLSearchParams({
    timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(),
    singleEvents: "true", orderBy: "startTime", maxResults: "250", timeZone: TZ,
  }).toString();
  try {
    const get = async () => fetch(url, { headers: { Authorization: `Bearer ${await accessTokenFor(CALENDAR_ACCOUNT)}` }, signal: AbortSignal.timeout(10_000) });
    let res = await get();
    // The cached token may be from before the calendar was connected
    if ((res.status === 401 || res.status === 403) && forgetAccessToken(CALENDAR_ACCOUNT)) res = await get();
    if (!res.ok) {
      const body = await res.text();
      if (res.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(body)) return "api_off";
      // Connected before the calendar permission existed
      if (res.status === 401 || (res.status === 403 && /insufficient|SCOPE/i.test(body))) return "not_connected";
      console.error("Calendar request failed:", res.status);
      return "error";
    }
    const items = ((await res.json()) as { items?: GoogleEvent[] }).items ?? [];
    return items.filter((e) => e.status !== "cancelled" && (!e.eventType || ["default", "fromGmail"].includes(e.eventType))
      && !e.attendees?.some((a) => a.self && a.responseStatus === "declined"));
  } catch (e) {
    return e instanceof ReconnectNeeded ? "not_connected" : "error";
  }
}

type Mine = GoogleEvent & { personal: boolean };

// Work and personal events together, by start. An event in both calendars counts as work.
// When only the personal calendar fails, the work one still comes.
async function readBoth(from: number, to: number): Promise<{ items: Mine[]; personal_failed: boolean } | Exclude<TodayCalendar["status"], "ok">> {
  const address = personalAccount()?.email;
  const [work, personal] = await Promise.all([readEvents(from, to), address ? readEvents(from, to, address) : []]);
  if (typeof work === "string") return work;
  const known = new Set(work.map((e) => e.iCalUID).filter(Boolean));
  const own = typeof personal === "string" ? [] : personal.filter((e) => !known.has(e.iCalUID));
  const at = (e: GoogleEvent) => Date.parse(e.start?.dateTime ?? `${e.start?.date}T00:00:00Z`);
  return {
    items: [...work.map((e) => ({ ...e, personal: false })), ...own.map((e) => ({ ...e, personal: true }))].sort((a, b) => at(a) - at(b)),
    personal_failed: typeof personal === "string",
  };
}

/** Timed work events from now on, soonest first; empty when the calendar can't be read. */
export async function upcomingEvents(days: number): Promise<{ title: string; start: string }[]> {
  const now = Date.now();
  const events = await readEvents(now, now + days * 86_400_000);
  if (typeof events === "string") return [];
  return events.flatMap((e) => (e.summary && e.start?.dateTime ? [{ title: e.summary.trim(), start: e.start.dateTime }] : []));
}

export async function todayCalendar(): Promise<TodayCalendar> {
  const now = Date.now();
  const today = dayKey(new Date(now));
  // A day and a bit on each side; the exact Madrid day is picked below.
  const read = await readBoth(now - 30 * 3_600_000, now + 30 * 3_600_000);
  if (typeof read === "string") return { status: read, events: [] };
  const { items, personal_failed } = read;

  const mine = items.filter((e) => {
    if (e.start?.date && e.end?.date) return e.start.date <= today && today < e.end.date;
    return !!e.start?.dateTime && !!e.end?.dateTime && dayKey(new Date(e.start.dateTime)) === today;
  });
  const title = (e: GoogleEvent) => e.summary?.trim() || "Sin título";
  const previous = await findPreviousMeetings(
    mine.filter((e) => e.start?.dateTime && !e.personal).map(title), new Date(`${today}T00:00:00Z`).toISOString(),
  ).catch(() => new Map<string, never>());

  return {
    status: "ok",
    events: mine.map((e) => {
      const allDay = !e.start?.dateTime;
      const last = allDay || e.personal ? undefined : previous.get(title(e));
      const points = last ? keyPoints(last.summaryMarkdown) : [];
      const meet = e.hangoutLink?.startsWith("https://meet.google.com/") ? e.hangoutLink : null;
      return {
        id: e.id, title: title(e), all_day: allDay,
        start: (e.start?.dateTime ?? e.start?.date)!, end: (e.end?.dateTime ?? e.end?.date)!,
        start_label: allDay ? "" : clock(e.start!.dateTime!), end_label: allDay ? "" : clock(e.end!.dateTime!),
        place: e.location?.split("\n")[0].slice(0, 120) || null, meet_link: meet,
        last_time: last && points.length ? { meeting_id: last.id, date: last.createdAt, points } : null,
        personal: e.personal,
      };
    }),
    personal_failed,
  };
}

export interface WeekEvent {
  id: string;
  title: string;
  day: number;                 // 0 = Monday ... 6 = Sunday
  all_day: boolean;
  from: number; to: number;    // minutes since midnight in Madrid; 0 and 0 when all_day
  block: BlockId | null;
  personal: boolean;
  meet_link: string | null;
}

export type WeekCalendar =
  | { status: "ok"; events: WeekEvent[]; personal_failed: boolean }
  | { status: "not_connected" | "api_off" | "error"; events: [] };

const minutes = (iso: string) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)).split(":");
  return Number(h) * 60 + Number(m);
};

/** The seven days from the given Monday (YYYY-MM-DD). An event over several whole days comes once for each. */
export async function weekCalendar(monday: string): Promise<WeekCalendar> {
  const start = Date.parse(`${monday}T00:00:00Z`);
  const days = Array.from({ length: 7 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
  // Some hours on each side, whatever the time difference; the exact Madrid days are picked below.
  const read = await readBoth(start - 3 * 3_600_000, start + 7 * 86_400_000);
  if (typeof read === "string") return { status: read, events: [] };
  return {
    status: "ok",
    events: read.items.flatMap((e): WeekEvent[] => {
      const title = e.summary?.trim() || "Sin título";
      const base = {
        id: e.id, title, personal: e.personal, block: e.personal ? null : blockOfMeeting(title),
        meet_link: e.hangoutLink?.startsWith("https://meet.google.com/") ? e.hangoutLink : null,
      };
      if (e.start?.date && e.end?.date) {
        const { date: first } = e.start, { date: end } = e.end;
        return days.flatMap((d, day) => (first <= d && d < end ? [{ ...base, day, all_day: true, from: 0, to: 0 }] : []));
      }
      if (!e.start?.dateTime || !e.end?.dateTime) return [];
      const date = dayKey(new Date(e.start.dateTime));
      const sameDay = dayKey(new Date(e.end.dateTime)) === date;
      const day = days.indexOf(date);
      return day < 0 ? [] : [{ ...base, day, all_day: false, from: minutes(e.start.dateTime), to: sameDay ? minutes(e.end.dateTime) : 24 * 60 }];
    }),
    personal_failed: read.personal_failed,
  };
}
