import { findUnsavedMeetings, saveMeetingsIfNew } from "@/lib/meetings-sync";
import { withGranola } from "./client";
import { nextPage, parseMeetings, total, type GranolaMeeting } from "./parse";

const PER_CALL = 10; // meetings get_meetings accepts at once

type Call = (tool: string, args: Record<string, unknown>) => Promise<string>;

/** The meetings of the last 30 days, the ones the free plan gives. */
async function recent(call: Call): Promise<GranolaMeeting[]> {
  const from_date = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const out: GranolaMeeting[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 5; page++) {
    const text: string = await call("search_meetings", cursor ? { cursor } : { from_date });
    const found = parseMeetings(text);
    if (!found.length && total(text) > 0) throw new Error("Granola's list has a format we don't know");
    out.push(...found);
    cursor = nextPage(text);
    if (!cursor) break;
  }
  return out;
}

/** Reads Granola's latest meeting without saving anything, to see that its answers are still understood. */
export async function checkGranola(origin: string) {
  return withGranola(origin, async (call) => {
    const found = await recent(call);
    const [m] = found.length ? parseMeetings(await call("get_meetings", { meeting_ids: [found[0].id] })) : [];
    return { found: found.length, last: m && { id: m.id, title: m.title, createdAt: m.createdAt, url: m.url, summaryLength: m.summary.length } };
  });
}

/** Brings Granola's new meetings. One without a summary yet waits for the next time, because a saved meeting is never changed. */
export async function syncGranola(origin: string): Promise<{ added: number; waiting: number }> {
  return withGranola(origin, async (call) => {
    const listed = await recent(call);
    const unsaved = await findUnsavedMeetings(listed.map((m) => m.id));
    let added = 0, ready = 0;
    for (let i = 0; i < unsaved.length; i += PER_CALL) {
      const full = parseMeetings(await call("get_meetings", { meeting_ids: unsaved.slice(i, i + PER_CALL) }));
      const meetings = full.filter((m) => m.summary && m.createdAt).map((m) => ({
        granolaId: m.id, title: m.title || "Reunión sin título", createdAt: m.createdAt!, summaryMarkdown: m.summary,
        participants: m.participants, url: m.url || undefined, fromWeb: true,
      }));
      ready += meetings.length;
      if (meetings.length) added += (await saveMeetingsIfNew(meetings)).added.length;
    }
    return { added, waiting: unsaved.length - ready };
  });
}
