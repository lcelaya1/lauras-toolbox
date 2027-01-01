import { after, NextRequest, NextResponse } from "next/server";
import { listRecordings, addRecording, registerRecording, audioExists } from "@/lib/blob-store";
import { getSession } from "@/lib/auth/session";
import { storageFull } from "@/lib/storage-limit";
import { transcribeOnArrival } from "@/lib/transcribe-recording";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const maxDuration = 60;

export async function GET() {
  const recs = await listRecordings();
  return NextResponse.json(recs);
}

export async function POST(req: NextRequest) {
  // Without a session only the iPhone worker's notice (Case 1) is accepted.
  const signedIn = !!getSession(req);
  let file: File | null = null;
  let name = "Grabación";
  let durationMs: number | undefined;
  let transcript = "";

  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    let body: Record<string, string>;
    try {
      const raw = await req.text();
      body = JSON.parse(raw.replace(/[\r\n]/g, ""));
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    // Case 1: file already uploaded to R2 via presigned URL
    if (body.preUploaded === "true") {
      const { id: recId, name: recName, mimeType: recMime, ext: recExt } = body;
      const ext = (recExt ?? ((recMime ?? "").split("/")[1] ?? "m4a").split(";")[0]);
      const key = `audio/${recId}.${ext}`;
      // Only the worker (which checks its own key) can put files in the bucket, so a notice
      // is genuine when it names an audio that is there and isn't listed yet.
      if (!UUID.test(recId) || !/^[\w.+-]+$/.test(ext) || !(await audioExists(key)) ||
          (await listRecordings()).some((r) => r.id === recId)) {
        return NextResponse.json({ error: "Unknown recording" }, { status: 400 });
      }
      const rec = await registerRecording({
        id: recId,
        name: recName ?? "Grabación",
        date: new Date().toISOString(),
        transcript: "",
        audioUrl: `${process.env.R2_PUBLIC_URL!.replace(/\/$/, "")}/${key}`,
        mimeType: recMime ?? "audio/mp4",
      });
      after(() => transcribeOnArrival(rec.id));
      return NextResponse.json(rec, { status: 201 });
    }

    if (!signedIn) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

    // Case 2: iOS Shortcut — base64-encoded audio
    const b64: string = (body.audioBase64 ?? "").replace(/\s/g, "");
    const mimeType: string = body.mimeType ?? "audio/mp4";
    name = body.name ?? "Nota de voz";
    if (b64) {
      const bytes = Buffer.from(b64, "base64");
      const ext = mimeType.split("/")[1]?.split(";")[0] ?? "m4a";
      file = new File([bytes], `recording.${ext}`, { type: mimeType });
    }
  } else {
    if (!signedIn) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const formData = await req.formData();
    file = formData.get("file") as File | null;
    name = (formData.get("name") as string | null) ?? file?.name ?? "Grabación";
    transcript = (formData.get("transcript") as string | null) ?? "";
    durationMs = formData.get("durationMs") ? Number(formData.get("durationMs")) : undefined;
  }

  if (!file) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const full = await storageFull(file.size);
  if (full) return full;

  const rec = await addRecording(
    {
      id: crypto.randomUUID(),
      name,
      date: new Date().toISOString(),
      transcript,
      audioUrl: "",
      mimeType: file.type || "audio/mp4",
      durationMs,
    },
    file,
  );
  // Runs once the answer is sent, so saving stays fast.
  if (!transcript) after(() => transcribeOnArrival(rec.id));

  return NextResponse.json(rec, { status: 201 });
}
