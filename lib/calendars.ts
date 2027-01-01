import type { Client } from "@libsql/client";
import { isKind, type Kind } from "./event-kinds";
import { init } from "./mail/store";

// Shared calendars of the programmes that the work account can read, shown next to Laura's own.
// They live in the database because this repository is public.

export interface ProgramCalendar { id: string; label: string; kind: Kind }

export const isCalendarId = (id: string) => /^[a-z0-9_.-]+@group\.calendar\.google\.com$/i.test(id);

async function db(): Promise<Client> {
  const c = await init();
  await c.execute(`CREATE TABLE IF NOT EXISTS program_calendars (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL)`);
  return c;
}

export async function programCalendars(): Promise<ProgramCalendar[]> {
  const { rows } = await (await db()).execute("SELECT id, label, kind FROM program_calendars ORDER BY created_at");
  return rows.flatMap((r) => {
    const kind = String(r.kind);
    return isKind(kind) ? [{ id: String(r.id), label: String(r.label), kind }] : [];
  });
}

export async function saveProgramCalendar({ id, label, kind }: ProgramCalendar): Promise<void> {
  await (await db()).execute({
    sql: "INSERT INTO program_calendars (id, label, kind, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET label = excluded.label, kind = excluded.kind",
    args: [id, label, kind, new Date().toISOString()],
  });
}

export async function removeProgramCalendar(id: string): Promise<void> {
  await (await db()).execute({ sql: "DELETE FROM program_calendars WHERE id = ?", args: [id] });
}
