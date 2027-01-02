import { decryptToken, encryptToken } from "@/lib/mail/store";
import { createClient, type Client } from "@libsql/client";

// The Toolbox's own connection to Granola: one row per piece (client registration, tokens),
// encrypted like the mail tokens. Never logged.

type Key = "client" | "tokens";
let client: Client | null = null;
let ready: Promise<unknown> | null = null;

async function db(): Promise<Client> {
  client ??= createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
  ready ??= client.batch([
    "CREATE TABLE IF NOT EXISTS granola_auth (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS granola_runs (id INTEGER PRIMARY KEY CHECK (id = 1), started_at INTEGER NOT NULL)",
  ], "write").catch((e) => { ready = null; throw e; });
  await ready;
  return client;
}

export async function read<T>(key: Key): Promise<T | undefined> {
  const { rows } = await (await db()).execute({ sql: "SELECT value FROM granola_auth WHERE key = ?", args: [key] });
  return rows[0] ? JSON.parse(decryptToken(String(rows[0].value), `granola:${key}`)) : undefined;
}

export async function write(key: Key, value: unknown): Promise<void> {
  await (await db()).execute({
    sql: "INSERT OR REPLACE INTO granola_auth (key, value) VALUES (?, ?)",
    args: [key, encryptToken(JSON.stringify(value), `granola:${key}`)],
  });
}

export async function forget(...keys: Key[]): Promise<void> {
  const c = await db();
  for (const key of keys) await c.execute({ sql: "DELETE FROM granola_auth WHERE key = ?", args: [key] });
}

export async function isConnected(): Promise<boolean> {
  return (await (await db()).execute("SELECT 1 FROM granola_auth WHERE key = 'tokens'")).rows.length > 0;
}

/** Takes the turn to sync, unless another run started less than `seconds` ago (two at once would renew the same token twice). */
export async function takeTurn(seconds: number): Promise<boolean> {
  const now = Date.now();
  const res = await (await db()).execute({
    sql: "INSERT INTO granola_runs (id, started_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at WHERE granola_runs.started_at < ?",
    args: [now, now - seconds * 1000],
  });
  return res.rowsAffected > 0;
}
