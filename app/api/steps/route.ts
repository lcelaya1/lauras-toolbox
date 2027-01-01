import { NextRequest, NextResponse } from "next/server";
import { lastWeekSteps, parseSteps, saveSteps, validStepsKey } from "@/lib/steps";

// Protected by proxy.ts (signed-in Toolbox user only).
export async function GET() {
  return NextResponse.json({ days: await lastWeekSteps() }, { headers: { "Cache-Control": "no-store" } });
}

// From the iPhone shortcut, without a session: { clave, dias, pasos }, the last two with one line per day.
export async function POST(req: NextRequest) {
  const raw = await req.text();
  let body: { clave?: unknown; dias?: unknown; pasos?: unknown } | null = null;
  try { body = raw.length <= 200_000 ? JSON.parse(raw) : null; } catch { /* answered below */ }
  if (!(await validStepsKey(body?.clave))) return NextResponse.json({ mensaje: "La clave no es correcta." }, { status: 401 });
  const days = parseSteps(String(body?.dias ?? ""), String(body?.pasos ?? ""));
  if (!days) return NextResponse.json({ mensaje: "No he entendido los días o los pasos." }, { status: 400 });
  const saved = await saveSteps(days);
  return NextResponse.json({ mensaje: `Guardados los pasos de ${saved} ${saved === 1 ? "día" : "días"}.` });
}
