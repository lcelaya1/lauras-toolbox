import { createClient } from "@libsql/client";
import { randomToken, safeEqual, sha256 } from "./auth/crypto";

// Laura's steps, one total per day, sent by a shortcut on the iPhone. The shortcut can't sign in
// with Google, so it carries its own key, which is only good for this. Only the key's hash is kept.

export interface DaySteps { day: string; steps: number } // day: YYYY-MM-DD

const KEY = "steps_key_hash";
const DAY = 86_400_000;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
const back = (n: number) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10);

async function db() {
  const client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
  await client.batch([
    "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS daily_steps (day TEXT PRIMARY KEY, steps INTEGER NOT NULL, updated_at TEXT NOT NULL)",
  ], "write");
  return client;
}

/** A new key for the shortcut; the one before stops working. */
export async function newStepsKey(): Promise<string> {
  const key = randomToken();
  await (await db()).execute({ sql: "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", args: [KEY, sha256(key)] });
  return key;
}

export async function validStepsKey(key: unknown): Promise<boolean> {
  if (typeof key !== "string" || !key) return false;
  const { rows } = await (await db()).execute({ sql: "SELECT value FROM meta WHERE key = ?", args: [KEY] });
  return rows.length > 0 && safeEqual(String(rows[0].value), sha256(key.trim()));
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const ENGLISH: Record<string, string> = { jan: "ene", apr: "abr", aug: "ago", dec: "dic" };

// Shortcuts writes dates as the iPhone does ("31 dic 2026, 0:00", "Dec 31, 2026 at 12:00 AM", "31/12/26") or in ISO 8601.
function parseDay(s: string): string | null {
  const iso = s.match(/^\s*(\d{4})-(\d{2})-(\d{2})/);
  const words = s.toLowerCase().match(/(\d{1,2})\s+(?:de\s+)?([a-z]{3})[a-z]*\.?\s+(?:de\s+)?(\d{4})/);
  const us = s.toLowerCase().match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  const month = (m: string) => MONTHS.indexOf(ENGLISH[m] ?? m) + 1;
  const bars = s.match(/^\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : words ? [words[3], month(words[2]), words[1]] : us ? [us[3], month(us[1]), us[2]]
    : bars ? [bars[3].length === 2 ? `20${bars[3]}` : bars[3], bars[2], bars[1]] : [0, 0, 0];
  const day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const time = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) ? day : null;
}

// "6240", "6.240", "6240,5", "6.240,5", "6,240.5 pasos"
function parseCount(s: string): number | null {
  const n = s.match(/\d[\d.,]*/)?.[0].replace(/[.,]$/, "");
  if (!n) return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(n)) return Number(n.replace(/[.,]/g, ""));
  const i = Math.max(n.lastIndexOf("."), n.lastIndexOf(","));
  return i < 0 ? Number(n) : Math.round(Number(`${n.slice(0, i).replace(/[.,]/g, "")}.${n.slice(i + 1)}`));
}

/** One date and one count per line, in the same order. Several counts for a day are added up. Null when they don't match. */
export function parseSteps(dates: string, counts: string): DaySteps[] | null {
  const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
  const d = lines(dates).map(parseDay), c = lines(counts).map(parseCount);
  if (!d.length || d.length !== c.length || d.includes(null) || c.includes(null)) return null;
  const days = new Map<string, number>();
  d.forEach((day, i) => days.set(day!, (days.get(day!) ?? 0) + c[i]!));
  return [...days].map(([day, steps]) => ({ day, steps }));
}

/** Saves the last month's days. A day's count only goes up: the oldest day sent can come incomplete. */
export async function saveSteps(days: DaySteps[]): Promise<number> {
  const valid = days.filter((d) => d.day >= back(31) && d.day <= today() && d.steps <= 200_000);
  if (!valid.length) return 0;
  const now = new Date().toISOString();
  await (await db()).batch(valid.map((d) => ({
    sql: `INSERT INTO daily_steps (day, steps, updated_at) VALUES (?, ?, ?)
      ON CONFLICT (day) DO UPDATE SET steps = MAX(steps, excluded.steps), updated_at = excluded.updated_at`,
    args: [d.day, d.steps, now],
  })), "write");
  return valid.length;
}

/** The last seven days and today, oldest first, with null for a day without data; and when today's count was last sent. */
export async function recentSteps(): Promise<{ days: { day: string; steps: number | null }[]; sentAt: string | null }> {
  const { rows } = await (await db()).execute({ sql: "SELECT day, steps, updated_at FROM daily_steps WHERE day >= ?", args: [back(7)] });
  const saved = new Map(rows.map((r) => [String(r.day), r]));
  const now = saved.get(back(0));
  return {
    days: [7, 6, 5, 4, 3, 2, 1, 0].map(back).map((day) => ({ day, steps: saved.has(day) ? Number(saved.get(day)!.steps) : null })),
    sentAt: now ? String(now.updated_at) : null,
  };
}

/** Every day saved (for the backup). */
export async function allSteps(): Promise<DaySteps[]> {
  const { rows } = await (await db()).execute("SELECT day, steps FROM daily_steps ORDER BY day");
  return rows.map((r) => ({ day: String(r.day), steps: Number(r.steps) }));
}
