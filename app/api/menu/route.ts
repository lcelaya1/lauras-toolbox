import { NextRequest, NextResponse } from "next/server";
import { madridToday } from "@/lib/habits";
import { addDays, currentWeek, isSlot, isWeek } from "@/lib/menu";
import { chooseMenu, markBought, markOut, rateRecipe, readWeek, saveRecipes } from "@/lib/menu-store";

// Laura's weekly menu. Protected by proxy.ts (signed-in Toolbox user only).
export async function GET(req: NextRequest) {
  const week = req.nextUrl.searchParams.get("week");
  return NextResponse.json({ data: await readWeek(isWeek(week) ? week : undefined) }, { headers: { "Cache-Control": "no-store" } });
}

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

// One change: the stars of a recipe or, in a week, its menu, a meal out or something bought.
export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => null);
  if (typeof b?.recipe === "string" && Number.isInteger(b.stars) && b.stars >= 0 && b.stars <= 5) {
    await rateRecipe(b.recipe.slice(0, 100), b.stars);
    return NextResponse.json({ ok: true });
  }
  if (!isWeek(b?.week) || b.week > addDays(currentWeek(madridToday()), 7)) return bad("A week of the menu is required");
  if (typeof b.menu === "string") { if (!(await chooseMenu(b.week, b.menu))) return bad("That menu can't be chosen for that week"); }
  else if (isSlot(b.slot) && typeof b.out === "boolean") await markOut(b.week, b.slot, b.out);
  else if (typeof b.item === "string" && b.item && typeof b.bought === "boolean") await markBought(b.week, b.item.slice(0, 80), b.bought);
  else return bad("Nothing to change");
  return NextResponse.json({ ok: true });
}

// Loads recipes and menus.
export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => null);
  const ok = (list: unknown, keys: string[]) => Array.isArray(list) && list.every((x) => x && typeof x.id === "string" && keys.every((k) => Array.isArray(x[k])));
  if (!ok(b?.recipes, ["items", "steps"]) || !ok(b?.menus, ["recipes"])) return bad("Recipes and menus are required");
  await saveRecipes(b.recipes, b.menus);
  return NextResponse.json({ recipes: b.recipes.length, menus: b.menus.length });
}
