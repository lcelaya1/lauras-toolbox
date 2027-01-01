import { NextRequest, NextResponse } from "next/server";
import { summarizeRecording } from "@/lib/transcribe-recording";

export const maxDuration = 60;

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const summary = await summarizeRecording((await params).id);
  return summary
    ? NextResponse.json({ summary })
    : NextResponse.json({ error: "No se ha podido hacer el resumen. Inténtalo en un minuto." }, { status: 502 });
}
