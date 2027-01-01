import { createClient } from "@libsql/client";

// Laura's habits and the days each one was done. One she removes is only archived: its days stay,
// and adding it again with the same name brings them back.

export const COLORS = ["#7fb095", "#e0a09c", "#8fbce0", "#b7a2da"];
export interface Habit { id: string; name: string; color: string; days: string[] } // days: YYYY-MM-DD

export const madridToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

/** A real day, not in the future. */
export function isPastDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^20\d\d-\d\d-\d\d$/.test(day) || day > madridToday()) return false;
  const time = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day);
}

async function db() {
  const client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
  await client.batch([
    "CREATE TABLE IF NOT EXISTS habits (id TEXT PRIMARY KEY, name TEXT NOT NULL, color INTEGER NOT NULL, created_at TEXT NOT NULL, archived_at TEXT)",
    "CREATE TABLE IF NOT EXISTS habit_days (habit_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (habit_id, day))",
  ], "write");
  return client;
}

/** The habits in use, oldest first, with their days of a year. */
export async function listHabits(year: string): Promise<Habit[]> {
  const [habits, days] = await (await db()).batch([
    "SELECT id, name, color FROM habits WHERE archived_at IS NULL ORDER BY created_at",
    { sql: "SELECT habit_id, day FROM habit_days WHERE day LIKE ? ORDER BY day", args: [`${year}-%`] },
  ], "read");
  return habits.rows.map((h) => ({
    id: String(h.id), name: String(h.name), color: COLORS[Number(h.color) % COLORS.length],
    days: days.rows.filter((d) => d.habit_id === h.id).map((d) => String(d.day)),
  }));
}

/** Adds a habit, with the colour least used. Does nothing if it is already there. */
export async function addHabit(name: string): Promise<void> {
  const client = await db();
  const { rows } = await client.execute("SELECT id, name, color, archived_at FROM habits");
  const same = rows.find((h) => String(h.name).toLowerCase() === name.toLowerCase());
  if (same) {
    if (same.archived_at) await client.execute({ sql: "UPDATE habits SET archived_at = NULL, name = ? WHERE id = ?", args: [name, same.id] });
    return;
  }
  const used = COLORS.map((_, i) => rows.filter((h) => !h.archived_at && Number(h.color) === i).length);
  await client.execute({
    sql: "INSERT INTO habits (id, name, color, created_at) VALUES (?, ?, ?, ?)",
    args: [crypto.randomUUID(), name, used.indexOf(Math.min(...used)), new Date().toISOString()],
  });
}

export async function renameHabit(id: string, name: string): Promise<void> {
  await (await db()).execute({ sql: "UPDATE habits SET name = ? WHERE id = ?", args: [name, id] });
}

export async function archiveHabit(id: string): Promise<void> {
  await (await db()).execute({ sql: "UPDATE habits SET archived_at = ? WHERE id = ?", args: [new Date().toISOString(), id] });
}

export async function markHabit(id: string, day: string, done: boolean): Promise<void> {
  await (await db()).execute(done
    ? { sql: "INSERT OR IGNORE INTO habit_days (habit_id, day) SELECT id, ? FROM habits WHERE id = ?", args: [day, id] }
    : { sql: "DELETE FROM habit_days WHERE day = ? AND habit_id = ?", args: [day, id] });
}

/** Everything, archived ones included (for the backup). */
export async function allHabits(): Promise<{ habits: Record<string, unknown>[]; days: Record<string, unknown>[] }> {
  const [habits, days] = await (await db()).batch(["SELECT * FROM habits ORDER BY created_at", "SELECT * FROM habit_days ORDER BY day"], "read");
  return { habits: habits.rows.map((r) => ({ ...r })), days: days.rows.map((r) => ({ ...r })) };
}
