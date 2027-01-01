import { NextRequest, NextResponse } from "next/server";
import { weekCalendar } from "@/lib/calendar";

export const maxDuration = 30;

// ?monday=YYYY-MM-DD. Protected by proxy.ts (signed-in Toolbox user only).
export async function GET(req: NextRequest) {
  const monday = req.nextUrl.searchParams.get("monday") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(monday) ? new Date(`${monday}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.getUTCDay() !== 1) return NextResponse.json({ error: "monday must be a Monday" }, { status: 400 });
  return NextResponse.json(await weekCalendar(monday), { headers: { "Cache-Control": "no-store" } });
}
