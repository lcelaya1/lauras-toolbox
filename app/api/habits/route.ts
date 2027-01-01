import { NextRequest, NextResponse } from "next/server";
import { addHabit, listHabits, madridToday } from "@/lib/habits";

const current = async () => {
  const today = madridToday();
  return NextResponse.json({ today, habits: await listHabits(today.slice(0, 4)) }, { headers: { "Cache-Control": "no-store" } });
};

// Laura's habits and this year's days. Protected by proxy.ts (signed-in Toolbox user only).
export const GET = current;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (!name) return NextResponse.json({ error: "A name is required" }, { status: 400 });
  await addHabit(name);
  return current();
}
