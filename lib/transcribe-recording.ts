import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { listRecordings, updateRecordingSummary, updateRecordingTranscript } from "@/lib/blob-store";
import { summarize, worthSummary } from "@/lib/summarize";

function r2Client() {
  return new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
}

// Whisper copies the spelling of the words it sees here. The title helps too, because Laura
// names her notes with context, unless it's a file name such as AUDIO-2026-10-26.
function vocabulary(name: string): string {
  const title = /^(audio|nota de voz|nueva grabaci|grabaci)/i.test(name) ? "" : `${name.slice(0, 200)}. `;
  return `${title}Teamlabs, COP, COPs, DemoDay, PFG, TFM, TiB, COPSUP, Granola, Toolbox.`;
}

/** Transcribes a stored recording with Groq and saves the text in the index. */
export async function transcribeRecording(id: string): Promise<{ transcript: string } | { error: string; status: number }> {
  const rec = (await listRecordings()).find((r) => r.id === id);
  if (!rec) return { error: "Not found", status: 404 };

  // Fetch audio from R2
  const ext = (rec.mimeType.split("/")[1] ?? "m4a").split(";")[0];
  const key = `audio/${id}.${ext}`;
  let audioBytes: Uint8Array;
  try {
    const res = await r2Client().send(
      new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME!, Key: key }),
    );
    audioBytes = await res.Body!.transformToByteArray();
  } catch {
    return { error: "Audio not found in storage", status: 404 };
  }

  // Groq's Whisper limit is 25 MB
  const MAX_BYTES = 25 * 1024 * 1024;
  if (audioBytes.length > MAX_BYTES) {
    const mb = (audioBytes.length / 1024 / 1024).toFixed(1);
    return { error: `El archivo pesa ${mb} MB y supera el límite de 25 MB de Groq. Prueba con una grabación más corta.`, status: 413 };
  }

  // Send to Groq
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return { error: "No API key", status: 500 };

  const callWhisper = (model: string) => {
    const form = new FormData();
    // Normalize MIME type — Groq doesn't accept audio/x-m4a
    const groqMime = rec.mimeType.includes("x-m4a") ? "audio/mp4" : rec.mimeType;
    const groqExt  = ext === "x-m4a" ? "m4a" : ext;
    form.append("file", new Blob([Buffer.from(audioBytes)], { type: groqMime }), `audio.${groqExt}`);
    form.append("model", model);
    form.append("language", "es");
    form.append("response_format", "text");
    form.append("prompt", vocabulary(rec.name));

    return fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
  };

  // Same free limits as the turbo model, fewer mistakes. Each model has its own limit, so if
  // this one's is used up, turbo still works.
  let groqRes = await callWhisper("whisper-large-v3");
  if (groqRes.status === 429) groqRes = await callWhisper("whisper-large-v3-turbo");

  if (!groqRes.ok) {
    const raw = await groqRes.text();

    // Parse rate-limit errors into a readable message
    if (groqRes.status === 429) {
      try {
        // Groq always sends a Retry-After header (seconds)
        const retryAfter = groqRes.headers.get("retry-after");
        let retryIn: string | null = null;

        if (retryAfter) {
          const secs = Math.ceil(parseFloat(retryAfter));
          const m = Math.floor(secs / 60);
          const s = secs % 60;
          retryIn = m > 0 ? `${m}m ${s}s` : `${s}s`;
        } else {
          // Fallback: parse from the message text
          const body = JSON.parse(raw);
          const msg: string = body?.error?.message ?? "";
          const match = msg.match(/try again in ([\d]+m\s*[\d]+s|[\d]+m|[\d]+s)/i);
          retryIn = match ? match[1] : null;
        }

        const friendly = retryIn
          ? `Límite de transcripción alcanzado. Inténtalo de nuevo en ${retryIn}.`
          : "Límite de transcripción alcanzado. Inténtalo en unos minutos.";
        return { error: friendly, status: 429 };
      } catch { /* fall through to generic */ }
    }

    return { error: "Error al transcribir. Inténtalo de nuevo.", status: 500 };
  }

  const transcript = (await groqRes.text()).trim();
  await updateRecordingTranscript(id, transcript);
  return { transcript };
}

/** Writes the summary of a transcribed recording. Returns null if it couldn't be done. */
export async function summarizeRecording(id: string): Promise<string | null> {
  try {
    const rec = (await listRecordings()).find((r) => r.id === id);
    if (!rec?.transcript || !worthSummary(rec.transcript)) return null;
    const summary = await summarize(rec.transcript);
    await updateRecordingSummary(id, summary);
    return summary;
  } catch (e) {
    console.error("Summary failed:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

/** For a recording that has just arrived. If it fails, "Transcribir ahora" is still there. */
export async function transcribeOnArrival(id: string): Promise<void> {
  try {
    const res = await transcribeRecording(id);
    if ("error" in res) console.error("Automatic transcription failed:", res.status, res.error);
    else await summarizeRecording(id);
  } catch (e) {
    console.error("Automatic transcription failed:", e instanceof Error ? e.message : "unknown error");
  }
}
