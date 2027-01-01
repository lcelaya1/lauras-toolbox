import { NextResponse } from "next/server";
import { listTrays } from "@/lib/mail";

// Protected by proxy.ts (signed-in Toolbox user only).
export async function GET() {
  return NextResponse.json({ trays: await listTrays() }, { headers: { "Cache-Control": "no-store" } });
}
