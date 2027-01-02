import { NextRequest, NextResponse } from "next/server";
import { issuer } from "@/lib/auth/config";
import { isConnected, takeTurn } from "@/lib/granola/store";
import { syncGranola } from "@/lib/granola/sync";

export const maxDuration = 60;

// Vercel calls this every evening (vercel.json; 20:00 in Madrid in winter, 21:00 in summer, up to an
// hour late on the free plan). It needs no sign-in: it takes nothing, tells nothing, and runs at
// most every 15 minutes.
export async function GET(req: NextRequest) {
  if (!req.headers.get("user-agent")?.startsWith("vercel-cron/")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    if ((await isConnected()) && (await takeTurn(15 * 60))) await syncGranola(issuer(req));
  } catch (e) {
    console.error("Evening Granola sync failed:", e instanceof Error ? e.message : "unknown error");
  }
  return NextResponse.json({ ok: true });
}
