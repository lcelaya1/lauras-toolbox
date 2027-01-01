import { NextRequest, NextResponse } from "next/server";
import { issuer, TTL } from "@/lib/auth/config";
import { pkceS256, randomToken } from "@/lib/auth/crypto";
import { COOKIE, setSignedCookie } from "@/lib/auth/session";
import { findAccount, isWorkspaceAccount } from "@/lib/mail/accounts";
import { gmailAuthUrl, personalClientReady } from "@/lib/mail/google";

export interface MailOauthState { state: string; verifier: string; account: string; from?: "hoy" }

// Starts the Gmail (read-only) connection for one of the accounts on the list.
// Protected by proxy.ts: only a signed-in Toolbox user gets here.
export async function GET(req: NextRequest) {
  const account = (req.nextUrl.searchParams.get("account") ?? "").trim().toLowerCase();
  if ((await findAccount(account))?.kind !== "oauth") return NextResponse.redirect(new URL("/mail/cuentas?error=unknown_account", req.nextUrl));
  if (!isWorkspaceAccount(account) && !personalClientReady()) return NextResponse.redirect(new URL("/mail/cuentas?error=not_ready", req.nextUrl));
  const pending: MailOauthState = { state: randomToken(), verifier: randomToken(48), account,
    ...(req.nextUrl.searchParams.get("from") === "hoy" ? { from: "hoy" as const } : {}) };
  const res = NextResponse.redirect(gmailAuthUrl({
    redirectUri: `${issuer(req)}/api/mail/oauth/callback`,
    state: pending.state,
    codeChallenge: pkceS256(pending.verifier),
    loginHint: account,
  }));
  setSignedCookie(res, COOKIE.mailOauth, pending, TTL.pendingRequest);
  return res;
}
