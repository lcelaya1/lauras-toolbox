import { findUnsavedMeetings, saveMeetingsIfNew } from "@/lib/meetings-sync";
import { withGranola } from "./client";
import { parseDate, parseMeetings } from "./parse";

const PER_CALL = 10; // meetings get_meetings accepts at once

/** Reads Granola's latest meeting without saving anything, to see that its answers are still understood. */
export async function checkGranola(origin: string) {
  return withGranola(origin, async (call) => {
    const list = await call("list_meetings", { time_range: "last_30_days" });
    const [last] = parseMeetings(list);
    if (!last) return null;
    const text = await call("get_meetings", { meeting_ids: [last.id] });
    const [full] = parseMeetings(text);
    return { listed: list.slice(0, 500), tags: text.replace(/<summary>[\s\S]*<\/summary>/, "<summary/>").slice(0, 900), id: last.id, date: full?.date, createdAt: full && parseDate(full.date), title: full?.title, summaryLength: full?.summary.length };
  });
}

/** Brings Granola's new meetings. One without a summary yet waits for the next time, because a saved meeting is never changed. */
export async function syncGranola(origin: string): Promise<{ added: number; waiting: number }> {
  return withGranola(origin, async (call) => {
    const text = await call("list_meetings", { time_range: "last_30_days" });
    const listed = parseMeetings(text);
    if (!listed.length && /<meeting\s|count="[1-9]/.test(text)) throw new Error("Granola's list has a format we don't know");
    const unsaved = await findUnsavedMeetings(listed.map((m) => m.id));
    let added = 0, ready = 0;
    for (let i = 0; i < unsaved.length; i += PER_CALL) {
      const full = parseMeetings(await call("get_meetings", { meeting_ids: unsaved.slice(i, i + PER_CALL) }));
      const meetings = full.flatMap((m) => {
        const createdAt = parseDate(m.date);
        return m.summary && createdAt
          ? [{ granolaId: m.id, title: m.title || "Reunión sin título", createdAt, summaryMarkdown: m.summary, participants: m.participants, fromWeb: true }] : [];
      });
      ready += meetings.length;
      if (meetings.length) added += (await saveMeetingsIfNew(meetings)).added.length;
    }
    return { added, waiting: unsaved.length - ready };
  });
}
