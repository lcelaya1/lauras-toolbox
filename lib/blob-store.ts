import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";

export interface RecordingMeta {
  id: string;
  name: string;
  date: string;
  transcript: string;
  summary?: string; // short text shown above the transcript
  audioUrl: string;
  mimeType: string;
  durationMs?: number;
}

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

const BUCKET = () => process.env.R2_BUCKET_NAME!;
const PUBLIC_URL = () => process.env.R2_PUBLIC_URL!.replace(/\/$/, "");
const INDEX_KEY = "recordings.json";

const MAX_ATTEMPTS = 6;

// Only a missing file counts as an empty index. Any other failure is thrown, so a failed
// read can never lead to the whole list being overwritten with an empty one.
async function readIndex(): Promise<{ recs: RecordingMeta[]; etag: string | null }> {
  try {
    const res = await r2Client().send(
      new GetObjectCommand({ Bucket: BUCKET(), Key: INDEX_KEY }),
    );
    const body = await res.Body!.transformToString();
    return { recs: JSON.parse(body), etag: res.ETag ?? null };
  } catch (e) {
    if ((e as { name?: string }).name === "NoSuchKey") return { recs: [], etag: null };
    throw e;
  }
}

// Every change to the index goes through here: it is written only if nobody else changed it
// since it was read (If-Match), and otherwise retried on the fresh version.
async function modifyIndex(fn: (recs: RecordingMeta[]) => RecordingMeta[]): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const { recs, etag } = await readIndex();
    try {
      await r2Client().send(
        new PutObjectCommand({
          Bucket: BUCKET(),
          Key: INDEX_KEY,
          Body: JSON.stringify(fn(recs)),
          ContentType: "application/json",
          ...(etag ? { IfMatch: etag } : { IfNoneMatch: "*" }),
        }),
      );
      return;
    } catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if ((status !== 412 && status !== 409) || attempt >= MAX_ATTEMPTS) throw e;
      await new Promise((r) => setTimeout(r, 100 * attempt + Math.random() * 100));
    }
  }
}

export async function listRecordings(): Promise<RecordingMeta[]> {
  return (await readIndex()).recs;
}

export async function addRecording(
  rec: RecordingMeta,
  audioBlob: Blob,
): Promise<RecordingMeta> {
  const ext = (rec.mimeType.split("/")[1] ?? "webm").split(";")[0];
  const key = `audio/${rec.id}.${ext}`;

  await r2Client().send(
    new PutObjectCommand({
      Bucket: BUCKET(),
      Key: key,
      Body: Buffer.from(await audioBlob.arrayBuffer()),
      ContentType: rec.mimeType,
    }),
  );

  const withUrl: RecordingMeta = {
    ...rec,
    audioUrl: `${PUBLIC_URL()}/${key}`,
  };

  await modifyIndex((recs) => [withUrl, ...recs]);
  return withUrl;
}

/** Whether an audio file is in the bucket. Any failure other than "not there" is thrown. */
export async function audioExists(key: string): Promise<boolean> {
  try {
    await r2Client().send(new HeadObjectCommand({ Bucket: BUCKET(), Key: key }));
    return true;
  } catch (e) {
    if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return false;
    throw e;
  }
}

/** Register a recording whose audio file is already stored in R2. */
export async function registerRecording(rec: RecordingMeta): Promise<RecordingMeta> {
  await modifyIndex((recs) => [rec, ...recs]);
  return rec;
}

export async function updateRecordingTranscript(id: string, transcript: string): Promise<void> {
  await modifyIndex((recs) => recs.map((r) => r.id === id ? { ...r, transcript } : r));
}

export async function updateRecordingSummary(id: string, summary: string): Promise<void> {
  await modifyIndex((recs) => recs.map((r) => r.id === id ? { ...r, summary } : r));
}

export async function updateRecordingName(id: string, name: string): Promise<void> {
  await modifyIndex((recs) => recs.map((r) => r.id === id ? { ...r, name } : r));
}

export async function removeRecording(id: string): Promise<void> {
  const { recs } = await readIndex();
  const rec = recs.find((r) => r.id === id);

  if (rec) {
    // Derive the key from the stored audioUrl so we always delete the right
    // object regardless of how the extension was normalised at upload time.
    let key: string;
    if (rec.audioUrl) {
      const publicBase = PUBLIC_URL();
      key = rec.audioUrl.startsWith(publicBase)
        ? rec.audioUrl.slice(publicBase.length).replace(/^\//, "")
        : `audio/${id}.${(rec.mimeType.split("/")[1] ?? "webm").split(";")[0]}`;
    } else {
      key = `audio/${id}.${(rec.mimeType.split("/")[1] ?? "webm").split(";")[0]}`;
    }

    try {
      await r2Client().send(
        new DeleteObjectCommand({ Bucket: BUCKET(), Key: key }),
      );
    } catch { /* ignore if already gone */ }
  }

  await modifyIndex((current) => current.filter((r) => r.id !== id));
}
