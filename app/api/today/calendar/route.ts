import { NextResponse } from "next/server";
import { todayCalendar } from "@/lib/calendar";

export const maxDuration = 30;

// Protected by proxy.ts (signed-in Toolbox user only).
export async function GET() {
  return NextResponse.json(await todayCalendar(), { headers: { "Cache-Control": "no-store" } });
}
