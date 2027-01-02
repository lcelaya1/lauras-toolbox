import { NextRequest, NextResponse } from "next/server";
import { issuer, TTL } from "@/lib/auth/config";
import { randomToken } from "@/lib/auth/crypto";
import { COOKIE, setSignedCookie } from "@/lib/auth/session";
import { startLogin } from "@/lib/granola/client";

export interface GranolaLogin { state: string; verifier: string }

// Sends Laura to Granola to allow the Toolbox to read their meetings. Protected by proxy.ts.
export async function GET(req: NextRequest) {
  try {
    const state = randomToken();
    const { url, verifier } = await startLogin(issuer(req), state);
    const res = NextResponse.redirect(url);
    setSignedCookie(res, COOKIE.granola, { state, verifier } satisfies GranolaLogin, TTL.pendingRequest);
    return res;
  } catch (e) {
    console.error("Granola sign-in could not start:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.redirect(new URL("/meetings?granola=error", req.nextUrl));
  }
}
