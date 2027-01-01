import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";

// Own safety brake: Cloudflare R2 is free up to 10 GB and then charges the card, with no
// way to cap it there. Uploads stop here well before. To move the brake, change this
// number AND the same constant in the ios-upload-worker on Cloudflare (keep both below 10).
export const STORAGE_LIMIT_GB = 5;
export const STORAGE_LIMIT_BYTES = STORAGE_LIMIT_GB * 1e9;

export const STORAGE_FULL_MESSAGE =
  `Has llegado al freno de ${STORAGE_LIMIT_GB} GB. Borra grabaciones antiguas o sube el freno antes de añadir más.`;

/** Bytes stored in the whole bucket (audios, index and leftovers of interrupted uploads). */
export async function storageUsed(): Promise<number> {
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
  let bytes = 0;
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: process.env.R2_BUCKET_NAME!, ContinuationToken: token }),
    );
    for (const o of page.Contents ?? []) bytes += o.Size ?? 0;
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return bytes;
}

/** A 507 response if `incoming` more bytes would go past the brake, or null if they fit. */
export async function storageFull(incoming: number): Promise<Response | null> {
  if ((await storageUsed()) + incoming <= STORAGE_LIMIT_BYTES) return null;
  return Response.json({ error: STORAGE_FULL_MESSAGE }, { status: 507 });
}
