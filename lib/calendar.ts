import { accessTokenFor, CALENDAR_ACCOUNT, forgetAccessToken, ReconnectNeeded } from "./mail/google";
import { getRefreshToken } from "./mail/store";
import { findPreviousMeetings } from "./meetings-store";

// Today's events of Laura's own Google Calendar (read-only), each with what was said
// the last time a meeting with the same title was saved.

const TZ = "Europe/Madrid";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const clock = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

interface GoogleEvent {
  id: string; status?: string; summary?: string; eventType?: string; location?: string; hangoutLink?: string;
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
}

export type TodayCalendar =
  | { status: "ok"; events: TodayEvent[] }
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
async function readEvents(from: number, to: number): Promise<GoogleEvent[] | Exclude<TodayCalendar["status"], "ok">> {
  if (!(await getRefreshToken(CALENDAR_ACCOUNT))) return "not_connected";
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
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

/** Timed events from now on, soonest first; empty when the calendar can't be read. */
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
  const items = await readEvents(now - 30 * 3_600_000, now + 30 * 3_600_000);
  if (typeof items === "string") return { status: items, events: [] };

  const mine = items.filter((e) => {
    if (e.start?.date && e.end?.date) return e.start.date <= today && today < e.end.date;
    return !!e.start?.dateTime && !!e.end?.dateTime && dayKey(new Date(e.start.dateTime)) === today;
  });
  const title = (e: GoogleEvent) => e.summary?.trim() || "Sin título";
  const previous = await findPreviousMeetings(
    mine.filter((e) => e.start?.dateTime).map(title), new Date(`${today}T00:00:00Z`).toISOString(),
  ).catch(() => new Map<string, never>());

  return {
    status: "ok",
    events: mine.map((e) => {
      const allDay = !e.start?.dateTime;
      const last = allDay ? undefined : previous.get(title(e));
      const points = last ? keyPoints(last.summaryMarkdown) : [];
      const meet = e.hangoutLink?.startsWith("https://meet.google.com/") ? e.hangoutLink : null;
      return {
        id: e.id, title: title(e), all_day: allDay,
        start: (e.start?.dateTime ?? e.start?.date)!, end: (e.end?.dateTime ?? e.end?.date)!,
        start_label: allDay ? "" : clock(e.start!.dateTime!), end_label: allDay ? "" : clock(e.end!.dateTime!),
        place: e.location?.split("\n")[0].slice(0, 120) || null, meet_link: meet,
        last_time: last && points.length ? { meeting_id: last.id, date: last.createdAt, points } : null,
      };
    }),
  };
}
