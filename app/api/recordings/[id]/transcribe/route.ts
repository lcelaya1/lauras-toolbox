import { NextRequest, NextResponse } from "next/server";
import { transcribeRecording } from "@/lib/transcribe-recording";

export const maxDuration = 60;

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const res = await transcribeRecording((await params).id);
  return "error" in res
    ? NextResponse.json({ error: res.error }, { status: res.status })
    : NextResponse.json(res);
}
