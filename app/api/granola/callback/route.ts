import { NextRequest, NextResponse } from "next/server";
import { issuer } from "@/lib/auth/config";
import { safeEqual } from "@/lib/auth/crypto";
import { clearCookie, COOKIE, readSignedCookie } from "@/lib/auth/session";
import { finishLogin } from "@/lib/granola/client";
import type { GranolaLogin } from "../start/route";

export async function GET(req: NextRequest) {
  const back = (result: "ok" | "error") => {
    const res = NextResponse.redirect(new URL(`/meetings?granola=${result}`, req.nextUrl));
    clearCookie(res, COOKIE.granola);
    return res;
  };
  const q = req.nextUrl.searchParams;
  const pending = readSignedCookie<GranolaLogin>(req, COOKIE.granola);
  const code = q.get("code");
  if (!pending || !code || !safeEqual(q.get("state") ?? "", pending.state)) return back("error");
  try {
    await finishLogin(issuer(req), code, pending.verifier);
    return back("ok");
  } catch (e) {
    console.error("Granola connection failed:", e instanceof Error ? e.message : "unknown error");
    return back("error");
  }
}
