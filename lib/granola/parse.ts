// Granola answers with text in tags: <meeting id="…" title="…" created_at="2026-12-18T10:08:40+01:00"> with
// <known_participants> and <summary> inside, and <pagination has_more="…" total_count="…">.

export interface GranolaMeeting { id: string; title: string; createdAt: string | null; url: string; participants: string; summary: string }

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (_, e: string) => ENTITIES[e]);

const attribute = (tag: string, name: string) => decode(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
const inside = (body: string, name: string) => decode(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(body)?.[1] ?? "").trim();
const moment = (date: string) => (Number.isNaN(Date.parse(date)) ? null : new Date(date).toISOString());

export function parseMeetings(text: string): GranolaMeeting[] {
  return [...text.matchAll(/<meeting(\s[^>]*)>([\s\S]*?)<\/meeting>/g)].map(([, tag, body]) => ({
    id: attribute(tag, "id"),
    title: attribute(tag, "title"),
    createdAt: moment(attribute(tag, "created_at") || attribute(tag, "meeting_at")),
    url: attribute(tag, "url").split("?")[0],
    participants: inside(body, "known_participants"),
    summary: inside(body, "summary").replace(/^no summary\b.{0,80}$/i, ""),
  })).filter((m) => m.id);
}

const pagination = (text: string) => /<pagination(\s[^>]*)>/.exec(text)?.[1] ?? "";
export const total = (text: string) => Number(attribute(pagination(text), "total_count")) || 0;
/** What to send to get the next page, when there is one. */
export const nextPage = (text: string) => (attribute(pagination(text), "has_more") === "true" ? attribute(pagination(text), "next_cursor") || inside(text, "next_cursor") || null : null);
