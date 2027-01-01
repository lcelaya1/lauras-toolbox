import { NextRequest, NextResponse } from "next/server";
import { summarizeRecording, transcribeRecording } from "@/lib/transcribe-recording";

export const maxDuration = 60;

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const res = await transcribeRecording(id);
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ ...res, summary: (await summarizeRecording(id)) ?? undefined });
}
