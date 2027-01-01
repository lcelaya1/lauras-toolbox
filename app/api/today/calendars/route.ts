import { NextRequest, NextResponse } from "next/server";
import { isCalendarId, programCalendars, removeProgramCalendar, saveProgramCalendar } from "@/lib/calendars";
import { isKind } from "@/lib/event-kinds";

// The programmes' calendars shown in the week and today. Protected by proxy.ts (signed-in user only).
export async function GET() {
  return NextResponse.json({ calendars: await programCalendars() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as { id?: unknown; label?: unknown; kind?: unknown } | null;
  const id = String(body?.id ?? "").trim(), label = String(body?.label ?? "").trim().slice(0, 40), kind = String(body?.kind ?? "");
  if (!isCalendarId(id) || !label || !isKind(kind)) return NextResponse.json({ error: "Invalid calendar" }, { status: 400 });
  await saveProgramCalendar({ id, label, kind });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  await removeProgramCalendar(req.nextUrl.searchParams.get("id") ?? "");
  return NextResponse.json({ ok: true });
}
