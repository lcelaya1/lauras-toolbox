import { NextResponse } from "next/server";
import { STORAGE_LIMIT_BYTES, storageUsed } from "@/lib/storage-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ usedBytes: await storageUsed(), limitBytes: STORAGE_LIMIT_BYTES });
}
