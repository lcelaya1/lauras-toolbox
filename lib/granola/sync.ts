import { findUnsavedMeetings, saveMeetingsIfNew } from "@/lib/meetings-sync";
import { withGranola } from "./client";
import { parseDate, parseMeetings } from "./parse";

const PER_CALL = 10; // meetings get_meetings accepts at once

// The tags of an answer and their attributes, each tag once, without the notes inside.
const shape = (text: string) => {
  const seen = new Map<string, Record<string, string>>();
  for (const [, tag, rest] of text.replace(/<summary>[\s\S]*?<\/summary>/g, "<summary>").matchAll(/<([a-z_]+)((?:\s+[a-z_]+="[^"]*")*)\s*\/?>/g)) {
    if (!seen.has(tag)) seen.set(tag, Object.fromEntries([...rest.matchAll(/([a-z_]+)="([^"]*)"/g)].map((a) => [a[1], a[2].slice(0, 40)])));
  }
  return Object.fromEntries(seen);
};

/** Reads Granola's latest meeting without saving anything, to see that its answers are still understood. */
export async function checkGranola(origin: string) {
  return withGranola(origin, async (call, tools) => {
    const schema = (await tools()).find((t) => t.name === "search_meetings")?.inputSchema.properties;
    const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const search = await call("search_meetings", { from_date: from }).catch((e) => String(e));
    const list = await call("list_meetings", { time_range: "last_30_days" });
    const [last] = parseMeetings(list);
    const full = last ? await call("get_meetings", { meeting_ids: [last.id] }) : "";
    return { schema, search: shape(search), found: parseMeetings(search).length, error: search.startsWith("Error") ? search.slice(0, 300) : null, list: shape(list), full: shape(full) };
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
