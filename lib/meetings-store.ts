import { createClient } from "@libsql/client";
import { parseDigest, type Digest } from "./meeting-digest";

export type TaskCategory = "FG" | "COPSUP" | "VEN" | "4o" | "WF" | "CF" | "OPS" | "PFGs" | "TiB";

export interface Task {
  id: string;       // stable UUID so Reminders can reference back
  text: string;
  done: boolean;
  category?: TaskCategory;
  createdAt?: string;
  source?: "claude" | "manual";
  dueDate?: string;        // YYYY-MM-DD, only when a deadline was explicitly given
  originalText?: string;   // text before the first edit, so re-extraction still sees it as a duplicate
  deletedAt?: string;      // soft delete: hidden everywhere but restorable
  doneAt?: string;
  doneBy?: "laura" | "claude" | "reminders";
  doneEvidence?: string;   // why Claude marked it done (shown so Laura can undo)
}

export interface MeetingMeta {
  id: string;
  granolaId: string;
  title: string;
  summary: string;
  summaryMarkdown: string;
  transcriptJson: string;
  sessionNotes: string; // raw notes taken during the session (manually pasted)
  tasks: Task[];        // tasks extracted by Claude
  createdAt: string;
  syncedAt: string;
  rawJson: string;
  digest: Digest | null;   // main points and what others have to do, written by Claude
  actaUrl: string | null;  // the minutes of that session, in Google Docs
}

function db() {
  return createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  });
}

export async function initDb(): Promise<void> {
  const client = db();
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      granola_id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      summary_markdown TEXT NOT NULL DEFAULT '',
      transcript_json TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      raw_json TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    -- Laura's own tasks, not tied to any meeting (meeting tasks stay in meetings.tasks)
    CREATE TABLE IF NOT EXISTS standalone_tasks (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'OPS',
      due_date TEXT,
      created_at TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      done_at TEXT,
      done_by TEXT,
      done_evidence TEXT
    );
  `);
  // Add columns that may not exist in older DBs
  for (const col of [
    "ALTER TABLE meetings ADD COLUMN transcript_json TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meetings ADD COLUMN session_notes TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meetings ADD COLUMN tasks TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE meetings ADD COLUMN digest TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meetings ADD COLUMN acta_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE standalone_tasks ADD COLUMN original_text TEXT",
    "ALTER TABLE standalone_tasks ADD COLUMN deleted_at TEXT",
  ]) {
    try { await client.execute(col); } catch { /* already exists */ }
  }
}

export interface SyncStats {
  granola_total: number;
  app_total: number;
  added: number;
}

export async function listMeetings(): Promise<{
  meetings: MeetingMeta[];
  lastSyncedAt: string | null;
  syncStats: SyncStats | null;
}> {
  const client = db();
  await initDb();

  const [meetingsResult, metaResult] = await Promise.all([
    client.execute("SELECT * FROM meetings ORDER BY created_at DESC"),
    client.execute("SELECT key, value FROM meta WHERE key IN ('last_synced_at', 'last_sync_stats')"),
  ]);

  const meetings: MeetingMeta[] = meetingsResult.rows.map((r) => {
    let tasks: Task[] = [];
    try { tasks = JSON.parse((r.tasks as string) || "[]"); } catch { /* ignore */ }
    return {
      id: r.id as string,
      granolaId: r.granola_id as string,
      title: r.title as string,
      summary: r.summary as string,
      summaryMarkdown: r.summary_markdown as string,
      transcriptJson: (r.transcript_json as string) ?? "",
      sessionNotes: (r.session_notes as string) ?? "",
      tasks,
      createdAt: r.created_at as string,
      syncedAt: r.synced_at as string,
      rawJson: r.raw_json as string,
      digest: parseDigest((r.digest as string) ?? ""),
      actaUrl: (r.acta_url as string) || null,
    };
  });

  const meta: Record<string, string> = {};
  for (const row of metaResult.rows) {
    meta[row.key as string] = row.value as string;
  }

  let syncStats: SyncStats | null = null;
  try { syncStats = meta.last_sync_stats ? JSON.parse(meta.last_sync_stats) : null; } catch { /* ignore */ }

  return { meetings, lastSyncedAt: meta.last_synced_at ?? null, syncStats };
}

/** Id, title and date of every saved meeting, latest first. */
export async function listMeetingTitles(): Promise<{ id: string; title: string; date: string }[]> {
  await initDb();
  const { rows } = await db().execute("SELECT id, title, created_at FROM meetings ORDER BY created_at DESC");
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), date: String(r.created_at) }));
}

export interface PreviousMeeting { id: string; title: string; createdAt: string; summaryMarkdown: string }

const titleKey = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** For each title, the latest saved meeting with that same title before the given moment. */
export async function findPreviousMeetings(titles: string[], before: string): Promise<Map<string, PreviousMeeting>> {
  const out = new Map<string, PreviousMeeting>();
  const wanted = new Map(titles.map((t) => [titleKey(t), t]));
  wanted.delete("");
  if (!wanted.size) return out;
  await initDb();
  const client = db();
  const { rows } = await client.execute({
    sql: "SELECT id, title FROM meetings WHERE created_at < ? AND summary_markdown != '' ORDER BY created_at DESC", args: [before],
  });
  for (const r of rows) {
    const title = wanted.get(titleKey(String(r.title)));
    if (!title || out.has(title)) continue;
    const full = (await client.execute({ sql: "SELECT created_at, summary_markdown FROM meetings WHERE id = ?", args: [r.id] })).rows[0];
    if (full) out.set(title, { id: String(r.id), title: String(r.title), createdAt: String(full.created_at), summaryMarkdown: String(full.summary_markdown) });
  }
  return out;
}

/** Every standalone task exactly as stored, deleted ones included (for the backup). */
export async function listStandaloneTaskRows(): Promise<Record<string, unknown>[]> {
  await initDb();
  const { rows } = await db().execute("SELECT * FROM standalone_tasks ORDER BY created_at DESC");
  return rows.map((r) => ({ ...r }));
}

export async function createMeeting(data: { title: string; createdAt: string; summaryMarkdown: string }): Promise<MeetingMeta> {
  const client = db();
  await initDb();
  const id = crypto.randomUUID();
  const syncedAt = new Date().toISOString();
  await client.execute({
    sql: `INSERT INTO meetings (id, granola_id, title, summary, summary_markdown, transcript_json, session_notes, created_at, synced_at, raw_json)
          VALUES (?, ?, ?, ?, ?, '', '', ?, ?, '{}')`,
    args: [id, `manual_${id}`, data.title, "", data.summaryMarkdown, data.createdAt, syncedAt],
  });
  return {
    id,
    granolaId: `manual_${id}`,
    title: data.title,
    summary: "",
    summaryMarkdown: data.summaryMarkdown,
    transcriptJson: "",
    sessionNotes: "",
    tasks: [],
    createdAt: data.createdAt,
    syncedAt,
    rawJson: "{}",
    digest: null,
    actaUrl: null,
  };
}

export async function updateNotes(id: string, summaryMarkdown: string): Promise<void> {
  const client = db();
  await client.execute({
    sql: "UPDATE meetings SET summary_markdown = ? WHERE id = ?",
    args: [summaryMarkdown, id],
  });
}

export async function updateSessionNotes(id: string, notes: string): Promise<void> {
  const client = db();
  await client.execute({
    sql: "UPDATE meetings SET session_notes = ? WHERE id = ?",
    args: [notes, id],
  });
}

export async function updateTranscript(id: string, transcript: string): Promise<void> {
  const client = db();
  await client.execute({
    sql: "UPDATE meetings SET transcript_json = ? WHERE id = ?",
    args: [transcript, id],
  });
}

export async function updateDigest(id: string, digest: Digest): Promise<boolean> {
  await initDb();
  return !!(await db().execute({ sql: "UPDATE meetings SET digest = ? WHERE id = ?", args: [JSON.stringify(digest), id] })).rowsAffected;
}

/** Links the minutes of a session to its meeting; null removes the link. */
export async function updateActa(id: string, url: string | null): Promise<boolean> {
  await initDb();
  return !!(await db().execute({ sql: "UPDATE meetings SET acta_url = ? WHERE id = ?", args: [url ?? "", id] })).rowsAffected;
}

export async function removeMeeting(id: string): Promise<void> {
  const client = db();
  await client.execute({ sql: "DELETE FROM meetings WHERE id = ?", args: [id] });
}

export async function getMeeting(id: string): Promise<MeetingMeta | null> {
  const { meetings } = await listMeetings();
  return meetings.find((m) => m.id === id) ?? null;
}
