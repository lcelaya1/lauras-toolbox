// Granola answers with text in tags: <meeting id="…" title="…" date="Oct 8, 2026 12:12 PM"> with
// <known_participants> and <summary> inside.

export interface GranolaMeeting { id: string; title: string; date: string; participants: string; summary: string }

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (_, e: string) => ENTITIES[e]);

const attribute = (tag: string, name: string) => decode(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
const inside = (body: string, name: string) => decode(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(body)?.[1] ?? "").trim();

export function parseMeetings(text: string): GranolaMeeting[] {
  return [...text.matchAll(/<meeting(\s[^>]*)>([\s\S]*?)<\/meeting>/g)].map(([, tag, body]) => ({
    id: attribute(tag, "id"),
    title: attribute(tag, "title"),
    date: attribute(tag, "date"),
    participants: inside(body, "known_participants"),
    summary: inside(body, "summary"),
  })).filter((m) => m.id);
}

const madridOffset = (at: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
    .formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at / 60_000) * 60_000;
};

/** The moment a meeting started. A date that doesn't say its time zone is Madrid time. */
export function parseDate(date: string): string | null {
  const clean = date.replace(/\s+at\s+/i, " ").trim();
  const zoned = /(Z|UTC|GMT([+-]\d{1,2}(:?\d{2})?)?|[+-]\d{2}:?\d{2})$/i.test(clean);
  const at = Date.parse(zoned ? clean.replace(/GMT([+-])(\d)$/i, "GMT$10$2:00") : `${clean} UTC`);
  if (Number.isNaN(at)) return null;
  return new Date(zoned ? at : at - madridOffset(at - madridOffset(at))).toISOString();
}
