import { NextRequest, NextResponse } from "next/server";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { issuer } from "@/lib/auth/config";
import { forget, isConnected, takeTurn } from "@/lib/granola/store";
import { checkGranola, syncGranola } from "@/lib/granola/sync";

export const maxDuration = 60;

const AUTO = 15 * 60; // seconds between the syncs that opening the page starts (Granola's free plan: 10 reads an hour)

export async function GET(req: NextRequest) {
  return NextResponse.json({ last: await checkGranola(issuer(req)) });
}

// The Reuniones button, and opening the page ({ auto: true }).
export async function POST(req: NextRequest) {
  const auto = (await req.json().catch(() => null))?.auto === true;
  if (!(await isConnected())) return NextResponse.json({ status: "not_connected" });
  if (!(await takeTurn(auto ? AUTO : 20))) return NextResponse.json({ status: "recent" });
  try {
    return NextResponse.json({ status: "ok", ...(await syncGranola(issuer(req))) });
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      await forget("tokens");
      return NextResponse.json({ status: "not_connected" });
    }
    console.error("Granola sync failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ status: "error" }, { status: 502 });
  }
}
