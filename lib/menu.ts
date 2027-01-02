// Laura's weekly menu: seven recipes that each give two servings make fourteen meals, and there is
// one sweet. This file is the plan itself, without the database: the page uses it too.

export const SECTIONS = {
  veg: "Fruta y verdura", meat: "Carne, pescado y huevos", fridge: "Nevera y congelados", pantry: "Despensa", have: "Quizá ya lo tienes",
} as const;
export type Section = keyof typeof SECTIONS;

export interface Item { name: string; section: Section; amount?: string }
export interface Recipe {
  id: string; name: string; minutes: number; serves: number; items: Item[]; steps: string[]; link: string;
  freeze?: boolean; // its second serving can wait in the freezer
  sweet?: boolean;
  about?: string; // what the dish is like, in a sentence
  tip?: string;
  tags?: string[]; // meal, diet and how it is cooked, as its author labels it
}
/** The seven recipes go in the order of ORDER; the fourth one is the one that waits longest. */
export interface Menu { id: string; price: string; recipes: string[]; sweet: string; link: string }
export interface Plan { menu: string; recipes: string[]; sweet: string }
export type Recipes = Record<string, Recipe>;
export type Ratings = Record<string, number>;
export interface Meal { slot: string; day: number; recipe: string; cook: boolean; out: boolean; frozen: boolean }

export interface MenuData {
  today: string; current: string; week: string; prev: string | null; next: string | null;
  plan: Plan; out: string[]; checked: string[]; ratings: Ratings; recipes: Recipes;
  photos: string[]; // recipes with a picture
  choices: { id: string; price: string; plan: Plan }[]; // only for a week that hasn't started
}

export const FIRST_WEEK = "2027-01-04";
export const SWEET = "dulce";
const ORDER = [[0, 1], [2, 3], [0, 1], [2, 4], [5, 6], [3, 4], [5, 6]]; // lunch and dinner, Monday to Sunday
const LONG_WAIT = 3; // the recipe served on Tuesday and Saturday
const FREEZE_FROM = 3; // days between both servings

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
/** The week in use. Before the first one starts, it's that one. */
export const currentWeek = (today: string) => (today < FIRST_WEEK ? FIRST_WEEK : mondayOf(today));
export const isWeek = (w: unknown): w is string => typeof w === "string" && /^20\d\d-\d\d-\d\d$/.test(w) && !Number.isNaN(Date.parse(w)) && mondayOf(w) === w && w >= FIRST_WEEK;
export const isSlot = (s: unknown): s is string => typeof s === "string" && (s === SWEET || /^[0-6][cn]$/.test(s));

/** Mara's menus take turns, the newest first. */
export const menuOfWeek = (menus: Menu[], week: string) =>
  menus[Math.round((Date.parse(week) - Date.parse(FIRST_WEEK)) / (7 * 86_400_000)) % menus.length];

/**
 * A menu for a week. Whatever Laura gave one or two stars is replaced: first with what she liked
 * (four or five), then with what she hasn't rated, and last with the three-star ones.
 */
export function planFor(menu: Menu, recipes: Recipes, ratings: Ratings): Plan {
  const disliked = (id: string) => ratings[id] === 1 || ratings[id] === 2;
  const rank = (id: string) => (!ratings[id] ? 1 : ratings[id] >= 4 ? 0 : 2);
  const used = new Set([...menu.recipes, menu.sweet]);
  const swap = (id: string, mustFreeze: boolean) => {
    if (!disliked(id)) return id;
    const other = Object.values(recipes)
      .filter((r) => !!r.sweet === !!recipes[id]?.sweet && !used.has(r.id) && !disliked(r.id) && (!mustFreeze || r.freeze))
      .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))[0];
    if (!other) return id;
    used.add(other.id);
    return other.id;
  };
  return { menu: menu.id, recipes: menu.recipes.map((id, i) => swap(id, i === LONG_WAIT)), sweet: swap(menu.sweet, false) };
}

/** The fourteen meals. Each recipe is cooked the first time that it isn't skipped. */
export function mealsOf(plan: Plan, out: string[], recipes: Recipes): Meal[] {
  const cooked = new Map<string, number>();
  return ORDER.flatMap((pair, day) => pair.map((n, i) => {
    const recipe = plan.recipes[n], slot = `${day}${i ? "n" : "c"}`, skipped = out.includes(slot);
    const since = cooked.get(recipe);
    const cook = !skipped && (since === undefined || recipes[recipe]?.serves === 1);
    if (cook) cooked.set(recipe, day);
    return { slot, day, recipe, cook, out: skipped, frozen: !skipped && !cook && day - since! >= FREEZE_FROM };
  }));
}

/** What to buy, once each. Skipped dishes don't count. */
export function shopping(plan: Plan, out: string[], recipes: Recipes): Record<Section, string[]> {
  const ids = new Set(mealsOf(plan, out, recipes).filter((m) => !m.out).map((m) => m.recipe));
  if (!out.includes(SWEET)) ids.add(plan.sweet);
  const list: Record<Section, string[]> = { veg: [], meat: [], fridge: [], pantry: [], have: [] };
  const seen = new Set<string>();
  for (const id of ids) for (const { name, section } of recipes[id]?.items ?? []) {
    if (!seen.has(name)) list[section].push(name);
    seen.add(name);
  }
  return list;
}

/** What is left to buy in a week, with the amount that each dish needs. */
export function purchase({ plan, out, recipes, checked }: Pick<MenuData, "plan" | "out" | "recipes" | "checked">) {
  const portions = new Map<string, number>();
  for (const m of mealsOf(plan, out, recipes)) if (!m.out) portions.set(m.recipe, (portions.get(m.recipe) ?? 0) + 1);
  if (!out.includes(SWEET) && recipes[plan.sweet]) portions.set(plan.sweet, recipes[plan.sweet].serves);
  const dishes = [...portions].filter(([id]) => recipes[id]).map(([id, n]) => ({ ...recipes[id], portions: n }));
  const list = shopping(plan, out, recipes);
  const items = (sections: Section[]) => sections.flatMap((s) => list[s]).filter((name) => !checked.includes(name)).map((name) => ({
    name, for: dishes.flatMap((d) => d.items.filter((i) => i.name === name).map((i) => ({ dish: d.name, amount: i.amount ?? null }))),
  }));
  return {
    menu: plan.menu,
    dishes: dishes.map((d) => ({ name: d.name, portions: d.portions, recipe_serves: d.serves, link: d.link || null })),
    buy: items(["veg", "meat", "fridge", "pantry"]),
    maybe_at_home: items(["have"]).map((i) => i.name),
  };
}
