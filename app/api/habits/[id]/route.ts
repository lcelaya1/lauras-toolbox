import { NextRequest, NextResponse } from "next/server";
import { archiveHabit, isPastDay, markHabit, renameHabit } from "@/lib/habits";

type Ctx = { params: Promise<{ id: string }> };

// Protected by proxy.ts (signed-in Toolbox user only). Takes a new name, or a day and whether it was done.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (name) await renameHabit(id, name);
  else if (isPastDay(body?.day) && typeof body.done === "boolean") await markHabit(id, body.day, body.done);
  else return NextResponse.json({ error: "A name, or a day up to today, is required" }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  await archiveHabit((await params).id);
  return NextResponse.json({ ok: true });
}
