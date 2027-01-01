import { createClient, type Client } from "@libsql/client";
import { madridToday } from "./habits";
import { addDays, currentWeek, menuOfWeek, planFor, type Menu, type MenuData, type Plan, type Ratings, type Recipes } from "./menu";

// The recipes live here and not in the code, because the repository is public. Each week is kept as
// it was, so that past ones can be looked up.

async function db(): Promise<Client> {
  const client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
  await client.batch([
    "CREATE TABLE IF NOT EXISTS menu_recipes (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS menu_menus (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS menu_ratings (recipe_id TEXT PRIMARY KEY, stars INTEGER NOT NULL, rated_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS menu_weeks (week TEXT PRIMARY KEY, plan TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS menu_out (week TEXT NOT NULL, slot TEXT NOT NULL, PRIMARY KEY (week, slot))",
    "CREATE TABLE IF NOT EXISTS menu_checked (week TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (week, item))",
    "CREATE TABLE IF NOT EXISTS menu_photos (id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL)",
  ], "write");
  return client;
}

async function base(client: Client) {
  const [r, m, s] = await client.batch(["SELECT data FROM menu_recipes", "SELECT data FROM menu_menus ORDER BY id DESC", "SELECT recipe_id, stars FROM menu_ratings"], "read");
  return {
    recipes: Object.fromEntries(r.rows.map((x) => JSON.parse(String(x.data))).map((x) => [x.id, x])) as Recipes,
    menus: m.rows.map((x) => JSON.parse(String(x.data)) as Menu),
    ratings: Object.fromEntries(s.rows.map((x) => [String(x.recipe_id), Number(x.stars)])) as Ratings,
  };
}

const keep = (client: Client, week: string, plan: Plan) =>
  client.execute({ sql: "INSERT OR IGNORE INTO menu_weeks (week, plan) VALUES (?, ?)", args: [week, JSON.stringify(plan)] });

/** A week of the menu, or null while there are no recipes. The week in use is kept from the first time it's seen. */
export async function readWeek(asked?: string): Promise<MenuData | null> {
  const client = await db(), today = madridToday(), current = currentWeek(today), last = addDays(current, 7);
  const week = asked && asked <= last ? asked : current;
  const [{ recipes, menus, ratings }, [weeks, out, checked, photos]] = await Promise.all([base(client), client.batch([
    "SELECT week, plan FROM menu_weeks ORDER BY week",
    { sql: "SELECT slot FROM menu_out WHERE week = ?", args: [week] },
    { sql: "SELECT item FROM menu_checked WHERE week = ?", args: [week] },
    "SELECT id FROM menu_photos",
  ], "read")]);
  if (!menus.length) return null;
  const saved = weeks.rows.find((w) => w.week === week);
  const plan: Plan = saved ? JSON.parse(String(saved.plan)) : planFor(menuOfWeek(menus, week), recipes, ratings);
  if (!saved && week === current && week <= today) await keep(client, week, plan);
  const all = [...new Set([...weeks.rows.map((w) => String(w.week)), current, last])].filter((w) => w <= last).sort();
  return {
    today, current, week, prev: all.filter((w) => w < week).at(-1) ?? null, next: all.find((w) => w > week) ?? null,
    plan, out: out.rows.map((x) => String(x.slot)), checked: checked.rows.map((x) => String(x.item)), ratings, recipes, photos: photos.rows.map((x) => String(x.id)),
    choices: week > today ? menus.map((m) => ({ id: m.id, price: m.price, plan: planFor(m, recipes, ratings) })) : [],
  };
}

/** Keeps the week as it is now, so that later ratings don't change what was already bought. */
async function settle(week: string): Promise<Client> {
  const client = await db();
  const { rows } = await client.execute({ sql: "SELECT 1 FROM menu_weeks WHERE week = ?", args: [week] });
  if (!rows.length) {
    const { recipes, menus, ratings } = await base(client);
    if (menus.length) await keep(client, week, planFor(menuOfWeek(menus, week), recipes, ratings));
  }
  return client;
}

/** Chooses one of the menus for a week that hasn't started. */
export async function chooseMenu(week: string, id: string): Promise<boolean> {
  const client = await db();
  const { recipes, menus, ratings } = await base(client);
  const menu = menus.find((m) => m.id === id);
  if (!menu || week <= madridToday()) return false;
  await client.batch([
    { sql: "INSERT INTO menu_weeks (week, plan) VALUES (?, ?) ON CONFLICT (week) DO UPDATE SET plan = excluded.plan", args: [week, JSON.stringify(planFor(menu, recipes, ratings))] },
    { sql: "DELETE FROM menu_out WHERE week = ?", args: [week] },
  ], "write");
  return true;
}

export async function markOut(week: string, slot: string, out: boolean): Promise<void> {
  await (await settle(week)).execute({ sql: out ? "INSERT OR IGNORE INTO menu_out (week, slot) VALUES (?, ?)" : "DELETE FROM menu_out WHERE week = ? AND slot = ?", args: [week, slot] });
}

export async function markBought(week: string, item: string, bought: boolean): Promise<void> {
  await (await settle(week)).execute({ sql: bought ? "INSERT OR IGNORE INTO menu_checked (week, item) VALUES (?, ?)" : "DELETE FROM menu_checked WHERE week = ? AND item = ?", args: [week, item] });
}

/** One to five stars; zero takes them off. */
export async function rateRecipe(id: string, stars: number): Promise<void> {
  await (await db()).execute(stars
    ? { sql: "INSERT INTO menu_ratings (recipe_id, stars, rated_at) VALUES (?, ?, ?) ON CONFLICT (recipe_id) DO UPDATE SET stars = excluded.stars, rated_at = excluded.rated_at", args: [id, stars, new Date().toISOString()] }
    : { sql: "DELETE FROM menu_ratings WHERE recipe_id = ?", args: [id] });
}

/** Adds recipes and menus, or replaces the ones with the same id. */
export async function saveRecipes(recipes: { id: string }[], menus: { id: string }[]): Promise<void> {
  const put = (table: string) => (x: { id: string }) => ({ sql: `INSERT INTO ${table} (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data`, args: [x.id, JSON.stringify(x)] });
  await (await db()).batch([...recipes.map(put("menu_recipes")), ...menus.map(put("menu_menus"))], "write");
}

export async function readPhoto(id: string): Promise<{ type: string; data: string } | null> {
  const { rows } = await (await db()).execute({ sql: "SELECT type, data FROM menu_photos WHERE id = ?", args: [id] });
  return rows[0] ? { type: String(rows[0].type), data: String(rows[0].data) } : null;
}

export async function savePhoto(id: string, type: string, data: string): Promise<void> {
  await (await db()).execute({ sql: "INSERT INTO menu_photos (id, type, data) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET type = excluded.type, data = excluded.data", args: [id, type, data] });
}

/** Everything but the pictures, for the backup. */
export async function allMenus(): Promise<Record<string, Record<string, unknown>[]>> {
  const tables = ["menu_recipes", "menu_menus", "menu_ratings", "menu_weeks", "menu_out", "menu_checked"];
  const results = await (await db()).batch(tables.map((t) => `SELECT * FROM ${t}`), "read");
  return Object.fromEntries(tables.map((t, i) => [t, results[i].rows.map((r) => ({ ...r }))]));
}
