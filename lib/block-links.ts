import { createClient } from "@libsql/client";
import type { BlockId } from "./blocks";

// "Dónde está cada cosa": the links Laura keeps on each block's page.

export interface BlockLink { id: string; title: string; url: string }

async function db() {
  const client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
  await client.execute(`CREATE TABLE IF NOT EXISTS block_links (
    id TEXT PRIMARY KEY, block TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, created_at TEXT NOT NULL)`);
  return client;
}

export async function listLinks(block: BlockId): Promise<BlockLink[]> {
  const { rows } = await (await db()).execute({ sql: "SELECT id, title, url FROM block_links WHERE block = ? ORDER BY created_at", args: [block] });
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), url: String(r.url) }));
}

export async function addLink(block: BlockId, title: string, url: string): Promise<BlockLink> {
  const link = { id: crypto.randomUUID(), title, url };
  await (await db()).execute({
    sql: "INSERT INTO block_links (id, block, title, url, created_at) VALUES (?, ?, ?, ?, ?)",
    args: [link.id, block, title, url, new Date().toISOString()],
  });
  return link;
}

export async function deleteLink(block: BlockId, id: string): Promise<void> {
  await (await db()).execute({ sql: "DELETE FROM block_links WHERE block = ? AND id = ?", args: [block, id] });
}
